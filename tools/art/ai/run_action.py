"""One command = one finished action:  generate -> auto-score -> pick -> clean up -> output + score report.

  python tools/art/ai/run_action.py --spec specs/akai/walk.json            # full run (skips work already on disk)
  python tools/art/ai/run_action.py --spec specs/akai/walk.json --stage key|video|post
  python tools/art/ai/run_action.py --spec ... --key-seed 3 --video-seed 2  # override the automatic picks

Spec (JSON, see specs/README.md):
  name        output name, e.g. "akai_walk"
  character   "akai" (palette art/ai/raw/pilot/<character>_palette.npy, Meta stand image from build_pilot.CHARS)
  frames      number of output frames
  kind        "loop" (walk / run / idle), "oneshot" (attack / death, picked by build_zombie12.pick_indices),
              "stills" (frames = H3 Image poses listed in "stills", no video)
  fps, loop   for the json
  extra       "none" | "noarms" (shoulder per frame) | "grip" (hand + angle per frame)
  key         {"png": existing 64px key}  or  {"layout": "<character>_<pose>", "prompt": "...", "seeds": [1,2,3,4]}
  last_key    optional second key for oneshot videos (same shape as key); default = key
  video       {"prompt": "...", "length": 56, "seeds": [1,2,3,4], "dir_prefix": optional existing raw dir prefix
              (reuse frames already generated, e.g. "an_walk")}
  stills      for kind "stills": list of {"layout": ..., "prompt": ...}; frame order = list order
  expect_h    expected figure height in px (default 60); out_dir (default art/ai/out/<character>_new)
  canvas      [size, foot_row, body_h] (default [64, 62, 60]; brute [72, 69, 66]: H3 Image size*16, video size*8)
  profile     readable clean-up profile: "akai" (default) or "zombie" (fixed 3-region palette + _mask.png)
  face_ref    png (frame 0 of the walk) whose head is pasted into every frame; default = the action's frame 0

Scores (lower = better; each seed gets a total and a pass/fail list), all from numbers, no image viewing:
  feet       every frame's lowest pixel on row 62
  height     max |height - expected| (loops) / first frame vs key (oneshot)
  stray      saturated brown pixels above the knees, relative to the key (weapons drawn by H3)  -> > 150 fails
  trail      very light pixels: brightest frame / median frame (white slash arcs / motion trails) -> > 1.6x fails
  gait       8-frame loops: frames 0/4 widest, 2/6 narrowest, |s0-s4|<=3, |s2-s6|<=3
  closure    loop seam distance from pick_frames (smaller = smoother loop)
Only when no seed passes does the report say "needs_review": then look at overview_x2.png.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import akai_readable as ar  # noqa: E402
import build_pilot as bp  # noqa: E402
import build_zombie10 as z10  # noqa: E402
import build_zombie12 as z12  # noqa: E402
import build_zombie9 as z9  # noqa: E402

ROOT = bp.ROOT
RAW = bp.RAW
S, FOOT = bp.S, bp.FOOT
VPROMPT_HEAD = ("Pixel art game sprite animation of the character from <Picture 1>; keep the colours, proportions and "
                "near-black outlines exactly. Three-quarter view facing right, fixed camera, no zoom, no pan, full body "
                "visible at all times. The background stays plain solid magenta in every frame. Nothing else appears: "
                "no weapon unless described, no objects, no motion trails, no effects. ")


# ---------------------------------------------------------------- helpers

def hfeet(img: Image.Image):
    ys = np.where(np.array(img)[..., 3] > 0)[0]
    return (int(ys.max() - ys.min() + 1), int(ys.max())) if len(ys) else (0, -1)


def light_count(path_or_img) -> int:
    im = path_or_img if isinstance(path_or_img, Image.Image) else bp.key(Image.open(path_or_img))
    a = np.array(im.convert("RGBA")).astype(int)
    op = a[..., 3] > 0
    return int((op & (a[..., :3].min(-1) > 215)).sum())


def set_canvas(spec):
    global S, FOOT
    bp.set_canvas(*spec.get("canvas", [64, 62, 60]))
    S, FOOT = bp.S, bp.FOOT


def game_region(rgb) -> str:
    """ZombieComposer.classify() (src/art/ZombieComposer.ts)."""
    import colorsys
    h, s, v = colorsys.rgb_to_hsv(*(int(c) / 255 for c in rgb))
    hd = h * 360
    if v < 0.11:
        return "outline"
    if s < 0.07 and v > 0.58:
        return "shirt"
    if 165 <= hd <= 230 and s > 0.15:
        return "pants"
    if 70 <= hd <= 165 and s >= 0.07:
        return "skin"
    return "other"


def region_mask(img: Image.Image) -> tuple[Image.Image, dict]:
    a = np.array(img.convert("RGBA"))
    out = np.zeros_like(a)
    cnt = {k: 0 for k in ("skin", "shirt", "pants", "other", "outline")}
    cache = {}
    for y, x in zip(*np.where(a[..., 3] > 0)):
        c = tuple(int(v) for v in a[y, x, :3])
        r = cache.setdefault(c, game_region(c))
        cnt[r] += 1
        out[y, x] = (*bp.REGION_COLOUR[r], 255)
    return Image.fromarray(out, "RGBA"), cnt


def still_key(name: str, k: dict, seeds, expect_h: int) -> tuple[Path, dict]:
    """H3 Image key pose: generate (skips existing), post, score, pick. Returns the picked 64px png + scores."""
    if "png" in k:
        return ROOT / k["png"], {"given": k["png"]}
    tag = f"ra_{name}"
    if "expect_h" not in k:   # H3 keeps the layout's size: lying / airborne poses are scored against the layout
        expect_h = hfeet(Image.open(RAW / f"{k.get('character', 'akai')}_{k['layout']}.png"))[0]
    bp.STILLS[tag] = (k.get("character", "akai"), k["layout"], k["prompt"])
    bp.still_gen(tag, seeds)
    bp.still_post(tag)
    scores = {}
    for s in seeds:
        p = RAW / f"still_{tag}_s{s}" / "pose.png"
        if not p.exists():
            continue
        im = Image.open(p)
        h, feet = hfeet(im)
        raws = sorted((RAW / f"still_{tag}_s{s}").glob("pilot_*.png"))
        stray = z12.stray_object(raws[-1]) if raws else 0
        sc = abs(h - k.get("expect_h", expect_h)) + (0 if feet == FOOT else 10) + (5 if stray > 400 else 0)
        scores[s] = {"height": h, "feet": feet, "stray": stray, "score": sc}
    best = min(scores, key=lambda s: scores[s]["score"])
    return RAW / f"still_{tag}_s{best}" / "pose.png", {"seeds": scores, "picked": best}


def key512(png: Path, out: Path) -> Path:
    im = Image.open(png).convert("RGBA")
    bg = Image.new("RGBA", (S, S), (255, 0, 255, 255))
    bg.alpha_composite(im)
    bg.convert("RGB").resize((S * 8, S * 8), Image.NEAREST).save(out)
    return out


def gen_video(name: str, first: Path, last: Path, v: dict):
    prefix = v.get("dir_prefix", f"ra_{name}")
    for s in v.get("seeds", [1, 2, 3, 4]):
        d = RAW / f"{prefix}_s{s}"
        if list(d.glob("pilot_*.png")):
            continue
        print("video", name, s, z9.run([bp.PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_video_i2v.json",
                                         "--image", f"first={first}", "--image", f"last={last}",
                                         "--set", f"cond.length={v.get('length', 56)}", "--set", f"noise.noise_seed={s}",
                                         *sum((["--set", f"{n}.{wh}={S * 8}"] for n in ("scale_first", "scale_last", "cond")
                                               for wh in ("width", "height")), []),
                                         "--set", f"cond.prompt={VPROMPT_HEAD + v['prompt']}",
                                         "--set", f"save.filename_prefix=ai_art/pilot_ra_{name}_s{s}",
                                         "--out", d, "--tag", f"run_action {name} seed {s}"])[:60], flush=True)


def pick_frames(spec, frames: list[Path]):
    n = spec["frames"]
    if spec["kind"] == "loop":
        if n == 8:
            info = z10.gait_pick(frames)
            return [i % len(frames) for i in info["picked"]], info
        info = json.loads(subprocess.run([str(bp.PY), "-I", str(ROOT / "tools/art/ai/pick_frames.py"), "loop",
                                          *map(str, frames), "-n", str(n), "--min-period", "16", "--max-period", "48",
                                          "--out", str(frames[0].parent / "pick_loop")], capture_output=True, text=True,
                                         cwd=ROOT, encoding="utf-8").stdout.strip().splitlines()[-1])
        return info["picked"], info
    act = spec.get("pick_as", "attack")
    old = z12.ACTIONS[act]["n"]
    z12.ACTIONS[act]["n"] = n
    base = z12.stray_object(frames[0])
    orig = z12.stray_object
    z12.stray_object = lambda p: max(0, orig(p) - base)
    try:
        idx, info = z12.pick_indices(act, frames)
    finally:
        z12.stray_object = orig
        z12.ACTIONS[act]["n"] = old
    info.pop("d_start", None)
    return idx, info


def score_seed(spec, frames_raw: list[Path], fin: list[Image.Image], info: dict, key_png: Path) -> dict:
    expect = spec.get("expect_h", 60)
    hs = [hfeet(f)[0] for f in fin]
    feet = [hfeet(f)[1] for f in fin]
    base_stray = z12.stray_object(frames_raw[0])
    stray = max(max(0, z12.stray_object(p) - base_stray) for p in frames_raw)
    # white trails appear in a few frames only: compare the brightest-count frame with the median frame
    # (comparing with the raw key over-counted, because the readable clean-up brightens the shirt)
    lc = [light_count(f) for f in fin]
    trail = max(lc) / max(1, float(np.median(lc)))
    res = {"heights": hs, "feet": feet, "stray": stray, "trail": round(trail, 2), "fails": []}
    if any(ft != FOOT for ft in feet):
        res["fails"].append("feet")
    if spec["kind"] == "loop" and max(abs(h - expect) for h in hs) > 4:
        res["fails"].append("height")
    if stray > 150:
        res["fails"].append("stray")
    if trail > 1.6:
        res["fails"].append("trail")
    total = sum(abs(h - expect) for h in hs) / len(hs) + 20 * len(res["fails"])
    if spec["kind"] == "loop" and spec["frames"] == 8:
        sp = [z10.leg_spread_small(f) for f in fin]
        order = np.argsort(sp)
        ok = set(order[-2:].tolist()) == {0, 4} and set(order[:2].tolist()) == {2, 6} and \
            abs(sp[0] - sp[4]) <= 3 and abs(sp[2] - sp[6]) <= 3
        res["spread"] = sp
        if not ok:
            res["fails"].append("gait")
        total += (0 if ok else 10) + abs(sp[0] - sp[4]) + abs(sp[2] - sp[6])
    if "closure" in info:
        res["closure"] = round(float(info["closure"]), 4)
        total += 50 * float(info["closure"])
    res["total"] = round(total, 2)
    return res


def overview(rows, path: Path, sc: int = 2):
    cw = S * sc
    n = max(len(r[1]) for r in rows)
    out = Image.new("RGB", (n * cw, len(rows) * (cw + 14)), (20, 20, 20))
    d = ImageDraw.Draw(out)
    for r, (tag, frames, txt) in enumerate(rows):
        y = r * (cw + 14)
        d.text((2, y + 1), f"{tag} {txt}", fill=(255, 255, 255))
        for i, f in enumerate(frames):
            out.paste(bp.tile(f, sc), (i * cw, y + 14))
    out.save(path)


# ---------------------------------------------------------------- annotations

def annotate(spec, frames):
    extra = spec.get("extra", "none")
    if extra == "noarms":
        import build_akai_new as an
        return [{"shoulder": an.shoulder_of(f)} for f in frames]
    if extra == "grip":
        import build_grip as bg
        out = []
        for i, f in enumerate(frames):
            g = bg.grip_info(f)
            m = spec.get("manual", {}).get(str(i), {})
            out.append({"hand": m.get("hand", g["hand"]), "angle": m.get("angle", g["angle"]),
                        **({"_manual": True} if m else {})})
        return out
    return None


def check_img(frames, ann, path: Path, sc: int = 2):
    cw = S * sc
    out = Image.new("RGB", (cw * len(frames), cw), (20, 20, 20))
    for i, f in enumerate(frames):
        t = bp.tile(f, sc).convert("RGB")
        dr = ImageDraw.Draw(t)
        a = ann[i] if ann else {}
        if a.get("shoulder") and a["shoulder"][0] is not None:
            x, y = a["shoulder"]
            dr.ellipse([x * sc - 3, y * sc - 3, x * sc + 4, y * sc + 4], outline=(0, 255, 255), width=1)
        if a.get("hand"):
            x, y = a["hand"]
            r = np.radians(a["angle"])
            dr.line([(x * sc, y * sc), (x * sc + np.cos(r) * 40, y * sc + np.sin(r) * 40)], fill=(255, 255, 0), width=1)
            dr.ellipse([x * sc - 3, y * sc - 3, x * sc + 4, y * sc + 4], outline=(0, 255, 255), width=1)
        out.paste(t, (i * cw, 0))
    out.save(path)


def write_outputs(spec, frames, ann, report, out_dir: Path):
    out_dir.mkdir(parents=True, exist_ok=True)
    name = spec["name"]
    st = Image.new("RGBA", (S * len(frames), S), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        st.paste(f, (S * i, 0))
    st.save(out_dir / f"{name}.png")
    if spec.get("profile") == "zombie":
        mk, cnt = region_mask(st)
        mk.save(out_dir / f"{name}_mask.png")
        report["region_px"] = cnt
    meta = {"frameWidth": S, "frameHeight": S, "footRow": FOOT, "fps": spec.get("fps", 8), "loop": spec.get("loop", True)}
    if ann is not None:
        meta["frames"] = ann
    meta["_report"] = f"{name}_report.json"
    (out_dir / f"{name}.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    (out_dir / f"{name}_report.json").write_text(json.dumps(report, indent=1, ensure_ascii=False, default=str),
                                                 encoding="utf-8")
    check_img(frames, ann, out_dir / f"{name}_check_x2.png")
    big = []
    for f in frames:
        bg = Image.new("RGBA", (S, S), (58, 62, 74, 255))
        bg.alpha_composite(f)
        big.append(bg.convert("RGB").resize((S * 3, S * 3), Image.NEAREST))
    big[0].save(out_dir / f"{name}.gif", save_all=True, append_images=big[1:],
                duration=int(1000 / spec.get("fps", 8)), loop=0)


# ---------------------------------------------------------------- main flow

def run(spec_path: Path, stage: str | None, key_seed: int | None, video_seed: int | None):
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    set_canvas(spec)
    name = spec["name"]
    prof = spec.get("profile", "akai")
    face_ref = Image.open(ROOT / spec["face_ref"]).convert("RGBA") if spec.get("face_ref") else None
    out_dir = ROOT / spec.get("out_dir", f"art/ai/out/{spec['character']}_new")
    pal = np.load(RAW / f"{spec['character']}_palette.npy")
    report = {"spec": str(spec_path).replace("\\", "/")}

    if spec["kind"] == "stills":
        frames, scores = [], []
        for i, st in enumerate(spec["stills"]):
            sub = {"layout": st["layout"], "prompt": st["prompt"], "character": spec["character"],
                   **({"expect_h": st["expect_h"]} if "expect_h" in st else {})}
            png, sc = still_key(f"{name}_{i}", sub, st.get("seeds", [1, 2, 3, 4]), spec.get("expect_h", 60))
            frames.append(Image.open(png).convert("RGBA"))
            scores.append(sc)
        order = spec.get("order", list(range(len(frames))))
        frames = [frames[i] for i in order]
        frames, finfo = ar.readable(frames, face_ref or frames[0], profile=prof)
        report.update(stills=scores, readable=finfo, colours=ar.n_colours(frames))
        ann = annotate(spec, frames)
        write_outputs(spec, frames, ann, report, out_dir)
        print("done", name, "(stills)")
        return

    seeds = spec["key"].get("seeds", [1, 2, 3, 4])
    if key_seed:
        key_png, ks = RAW / f"still_ra_{name}_key_s{key_seed}" / "pose.png", {"picked": key_seed, "manual": True}
    else:
        key_png, ks = still_key(f"{name}_key", {**spec["key"], "character": spec["character"]}, seeds,
                                spec.get("expect_h", 60))
    report["key"] = ks
    first = key512(key_png, RAW / f"ra_{name}_first_512.png")
    last = first
    if spec.get("last_key"):
        lk_png, ls = still_key(f"{name}_last", {**spec["last_key"], "character": spec["character"]},
                               spec["last_key"].get("seeds", [1, 2, 3, 4]), spec.get("expect_h", 60))
        report["last_key"] = ls
        last = key512(lk_png, RAW / f"ra_{name}_last_512.png")
    if stage == "key":
        print("key done", report)
        return
    gen_video(name, first, last, spec["video"])
    if stage == "video":
        return
    kh = hfeet(Image.open(key_png))[0]
    rows, cand = [], {}
    prefix = spec["video"].get("dir_prefix", f"ra_{name}")
    for s in spec["video"].get("seeds", [1, 2, 3, 4]):
        d = RAW / f"{prefix}_s{s}"
        frames = sorted(d.glob("pilot_*.png"))
        if not frames:
            continue
        frames = [p for p in frames if p.suffix == ".png"]
        idx, info = pick_frames(spec, frames)
        small = bp.downscale([frames[i] for i in idx], kh, frames[0])
        fin = [bp.remove_islands(bp.quantize(f, pal), 1)[0] for f in small]
        fin, finfo = ar.readable(fin, face_ref or fin[0], profile=prof)
        sc = score_seed(spec, [frames[i] for i in idx], fin, info, key_png)
        sc["picked_frames"] = [int(i) for i in idx]
        cand[s] = (fin, sc, finfo)
        rows.append((f"s{s}", fin, f"total {sc['total']} fails {sc['fails']}"))
    report["seeds"] = {s: c[1] for s, c in cand.items()}
    passing = [s for s, c in cand.items() if not c[1]["fails"]]
    best = video_seed or min(passing or cand, key=lambda s: cand[s][1]["total"])
    report["picked"] = best
    report["needs_review"] = not passing and not video_seed
    fin, sc, finfo = cand[best]
    report["readable"] = finfo
    report["colours"] = ar.n_colours(fin)
    ann = annotate(spec, fin)
    out_dir.mkdir(parents=True, exist_ok=True)
    overview(rows, out_dir / f"{name}_overview_x2.png")
    write_outputs(spec, fin, ann, report, out_dir)
    print(f"done {name}: seed {best} total {sc['total']} fails {sc['fails']} needs_review {report['needs_review']}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--stage", choices=["key", "video", "post"])
    ap.add_argument("--key-seed", type=int)
    ap.add_argument("--video-seed", type=int)
    a = ap.parse_args()
    run(ROOT / a.spec, a.stage, a.key_seed, a.video_seed)


if __name__ == "__main__":
    main()
