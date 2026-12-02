"""128 stage 2: Akai's whole new-style set at 128x128 (foot row 125), regenerated from 128-level keys.

Sheets (game keys): akai_walk 8, akai_run 8, akai_hit 3 (A/B/A stills), akai_death 6, akai_ai_idle 4 / akai_ai_walk 8
(no-arms gun bodies), akai_grip_swing/stab/chop 6 (+ json, hand x2 frame pixels, "scale": 2).
akai_ready_idle / akai_ready_walk were done in the pilot (build_hires_akai.py).

  python tools/art/ai/build_hires_akai2.py stills          # H3 Image 1024 for the keys that only exist at 64
  python tools/art/ai/build_hires_akai2.py keys            # every 1024 still -> 128 key (shared akai128 palette)
  python tools/art/ai/build_hires_akai2.py videos [names]  # H3 i2v at key x4 (512), seeds 1 2
  python tools/art/ai/build_hires_akai2.py post [names]    # -> art/ai/out/hires/<key>.png (+ .json, _check_x2.png)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_akai_new as an  # noqa: E402
import build_grip as bg  # noqa: E402
import build_hires_akai as ha  # noqa: E402
import build_pilot as bp  # noqa: E402
import build_zombie9 as z9  # noqa: E402

ROOT, RAW, HR, OUT = bp.ROOT, bp.RAW, ha.HR, ha.OUT
S, FOOT, VS = ha.S, ha.FOOT, ha.VS

# new 1024 stills (layout = the 64 key x16, Picture 2 = the Meta design sheet)
NEW_STILLS = {
    "stand": ("akai_stand.png", "Redraw " + bp.AKAI + " standing still in a relaxed idle pose, both arms hanging "
              "relaxed at his sides with empty hands, feet a little apart, facing right. "),
    "run": ("akai_run.png", "Redraw " + bp.AKAI + " running fast to the right, captured mid-stride with the legs widest "
            "apart, arms pumping with empty hands, body leaning slightly forward, facing right. "),
    "down": ("akai_down.png", "Redraw " + bp.AKAI + " lying flat on his back on the ground after collapsing, the head "
             "on the left and the feet on the right, arms at his sides, eyes closed, completely still. "),
}


def g(move, k):
    return json.loads((RAW / f"grip_{move}_keys.json").read_text())[k]


# 128 keys: name -> (1024 still, 64 reference key for height / x centre)
def key_sources() -> dict:
    ks = {
        "stand": (HR / "still_stand_s1", RAW / "akai_stand.png"),
        "run": (HR / "still_run_s1", RAW / "akai_run.png"),
        "down": (HR / "still_down_s1", RAW / "akai_down.png"),
        "walk": (RAW / "still_akai_walk_s3", RAW / "akai_walk.png"),
        "hitA": (RAW / "still_akai_hitA_s1", None),
        "hitB": (RAW / "still_akai_hitB_s1", None),
        "idle_noarms": (RAW / f"still_an_idle_noarms_s{json.loads((RAW / 'an_idle_noarms_key.json').read_text())['seed']}",
                        RAW / "an_idle_noarms_key.png"),
        "walk_noarms": (RAW / f"still_an_walk_noarms_s{json.loads((RAW / 'an_walk_noarms_key.json').read_text())['seed']}",
                        RAW / "an_walk_noarms_key.png"),
    }
    for m in ("swing", "stab", "chop"):
        for k in ("raise", "end"):
            ks[f"{m}_{k}"] = (RAW / f"still_grip_{m}_{k}_s{g(m, k)}", RAW / f"grip_{m}_{k}.png")
    return ks


# videos: name -> (first key, last key, prompt, length)
def video_specs() -> dict:
    v = {
        "walk": ("walk", "walk", an.VPROMPT + an.VIDEOS["walk"][0], 56),
        "run": ("run", "run", bp.ACTIONS["akai_run"]["prompt"], 56),
        "death": ("stand", "down", bp.ACTIONS["akai_death"]["prompt"], 56),
        "idle_noarms": ("idle_noarms", "idle_noarms", an.VPROMPT + an.VIDEOS["idle_noarms"][0], 56),
        "walk_noarms": ("walk_noarms", "walk_noarms", an.VPROMPT + an.VIDEOS["walk_noarms"][0], 56),
    }
    for m in ("swing", "stab", "chop"):
        for seg, (a, b, desc) in bg.SEGMENTS.items():
            ka = "stand" if a == "stand" else f"{m}_{a}"
            kb = "stand" if b == "stand" else f"{m}_{b}"
            v[f"{m}_{seg}"] = (ka, kb, bg.VPROMPT + desc.format(motion=bg.MOVES[m]["motion"]), 39)
    return v


def stills(seeds=(1, 2)):
    HR.mkdir(parents=True, exist_ok=True)
    G = 1024
    meta = RAW / "akai_meta_1024.png"
    for name, (lay, prompt) in NEW_STILLS.items():
        k = Image.open(RAW / lay).convert("RGBA")
        bg_ = Image.new("RGBA", (64, 64), (255, 0, 255, 255))
        bg_.alpha_composite(k)
        p1 = HR / f"layout_{name}_{G}.png"
        bg_.convert("RGB").resize((G, G), Image.NEAREST).save(p1)
        for s in seeds:
            d = HR / f"still_{name}_s{s}"
            if list(d.glob("*.png")):
                continue
            print(name, s, z9.run([bp.PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_image_edit.json",
                                   "--image", f"load1={p1}", "--image", f"load2={meta}",
                                   "--set", f"scale1.width={G}", "--set", f"scale1.height={G}",
                                   "--set", f"scale2.width={G}", "--set", f"scale2.height={G}",
                                   "--set", f"cond.width={G}", "--set", f"cond.height={G}",
                                   "--set", f"sampler.seed={s}", "--set", f"cond.prompt={prompt + bp.STILL_STYLE}",
                                   "--set", f"save.filename_prefix=ai_art/hires_still_{name}_s{s}",
                                   "--out", d, "--tag", f"hires still {name} seed {s}"])[:80], flush=True)


def make_key(name: str, src_dir: Path, ref64: Path | None, pal) -> Image.Image:
    src = sorted(p for p in src_dir.glob("*.png") if p.name != "pose.png")[-1]
    k = bp.key(Image.open(src))
    a = np.array(k)[..., 3] > 0
    ys, xs = np.where(a)
    k = k.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    if ref64 is not None:
        r = np.array(Image.open(ref64).convert("RGBA"))[..., 3] > 0
        ry, rx = np.where(r)
        h = int((ry.max() - ry.min() + 1) * 2)
        cx = float(np.median(rx)) * 2 + 1
    else:  # H3 keeps the layout's scale: 1024 = 64 x 16 -> 128 = /8
        h = round(k.height / 8)
        cx = (xs.min() + xs.max()) / 2 / 8
    w = round(k.width * h / k.height)
    small = bp.dark_preserving_resize(k, (w, h), 60, 0.30)
    can = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    can.alpha_composite(small, (round(cx - w / 2), FOOT + 1 - h))
    return ha.finish(can, pal)


def keys():
    pal = np.load(HR / "akai128_palette.npy")
    rows = []
    for name, (d, ref) in key_sources().items():
        if not d.exists() or not list(d.glob("*.png")):
            print("missing", name, d)
            continue
        k = make_key(name, d, ref, pal)
        k.save(HR / f"key_{name}.png")
        bg_ = Image.new("RGBA", (S, S), (255, 0, 255, 255))
        bg_.alpha_composite(k)
        bg_.convert("RGB").resize((VS, VS), Image.NEAREST).save(HR / f"key_{name}_512.png")
        rows.append((name, k))
    sheet = Image.new("RGBA", (len(rows) * S * 2, S * 2 + 14), (58, 60, 72, 255))
    dr = ImageDraw.Draw(sheet)
    for i, (n, k) in enumerate(rows):
        sheet.alpha_composite(k.resize((S * 2, S * 2), Image.NEAREST), (i * S * 2, 14))
        dr.text((i * S * 2 + 2, 1), n, fill=(255, 255, 255))
    OUT.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT / "akai128_keys_x2.png")
    print("keys", [r[0] for r in rows])


def videos(names=None, seeds=(1, 2)):
    for name, (a, b, prompt, length) in video_specs().items():
        if names and name not in names:
            continue
        for s in seeds:
            d = HR / f"v_{name}_s{s}"
            if list(d.glob("*.png")):
                continue
            print(name, s, z9.run([bp.PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_video_i2v.json",
                                   "--image", f"first={HR / f'key_{a}_512.png'}", "--image", f"last={HR / f'key_{b}_512.png'}",
                                   "--set", f"cond.length={length}", "--set", f"noise.noise_seed={s}",
                                   "--set", f"cond.prompt={prompt}",
                                   "--set", f"save.filename_prefix=ai_art/hires_v_{name}_s{s}",
                                   "--out", d, "--tag", f"hires akai {name} seed {s}"])[:80], flush=True)


def frames_of(name: str, s: int) -> list[Path]:
    return sorted((HR / f"v_{name}_s{s}").glob("*.png"))


def small(p: Path, pal, foot=True) -> Image.Image:
    f = ha.down4(Image.open(p), pal)
    if foot:
        a = np.array(f)[..., 3] > 0
        if a.any():
            ys = np.where(a.any(1))[0]
            can = Image.new("RGBA", (S, S), (0, 0, 0, 0))
            can.alpha_composite(f, (0, FOOT - int(ys.max())))
            f = can
    return ha.finish(f, pal)


def strip(frames: list[Image.Image], key: str, meta: dict | None = None, hands=None):
    st = Image.new("RGBA", (S * len(frames), S), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        st.paste(f, (S * i, 0))
    OUT.mkdir(parents=True, exist_ok=True)
    st.save(OUT / f"{key}.png")
    if meta is not None:
        (OUT / f"{key}.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    sc = 2
    chk = Image.new("RGBA", (S * sc * len(frames), S * sc), (60, 60, 70, 255))
    dr = ImageDraw.Draw(chk)
    for i, f in enumerate(frames):
        chk.alpha_composite(f.resize((S * sc, S * sc), Image.NEAREST), (i * S * sc, 0))
        dr.line([i * S * sc, FOOT * sc, (i + 1) * S * sc, FOOT * sc], fill=(255, 80, 80))
        if hands and hands[i]:
            h = hands[i]
            dr.ellipse([i * S * sc + h[0] * sc - 4, h[1] * sc - 4, i * S * sc + h[0] * sc + 4, h[1] * sc + 4], outline=(0, 255, 255))
    chk.save(OUT / f"{key}_check_x2.png")


def best_seed(name: str) -> int:
    for s in (1, 2):
        if frames_of(name, s):
            return s
    raise SystemExit(f"no video for {name}")


def post(names=None, seeds: dict | None = None):
    pal = np.load(HR / "akai128_palette.npy")
    seeds = seeds or {}
    want = lambda n: not names or n in names  # noqa: E731
    # loops
    for name, key, n in (("walk", "akai_walk", 8), ("run", "akai_run", 8), ("idle_noarms", "akai_ai_idle", 4),
                         ("walk_noarms", "akai_ai_walk", 8)):
        if not want(name):
            continue
        s = seeds.get(name, best_seed(name))
        fr = frames_of(name, s)
        idx, _ = an.loop_pick(fr, n)
        strip([small(fr[i], pal) for i in idx], key)
        print(key, s, idx)
    # hit: A / B / A stills
    if want("hit"):
        a = Image.open(HR / "key_hitA.png").convert("RGBA")
        b = Image.open(HR / "key_hitB.png").convert("RGBA")
        strip([a, b, a], "akai_hit")
        print("akai_hit")
    # death: stand -> down, 6 frames by progress; the last one is the lying key
    if want("death"):
        s = seeds.get("death", best_seed("death"))
        fr = frames_of("death", s)
        idx = bg.progress_frames(fr, [0.12, 0.3, 0.5, 0.7, 0.88])
        out = [small(fr[i], pal, foot=False) for i in idx] + [Image.open(HR / "key_down.png").convert("RGBA")]
        strip(out, "akai_death")
        print("akai_death", s, idx)
    # grip: [windup 0.5, raise key, strike 0.5 (chop 0.6), end key, recover 0.33, 0.66]
    for m in ("swing", "stab", "chop"):
        if not want(m):
            continue
        s = seeds.get(m, best_seed(f"{m}_windup"))
        w = frames_of(f"{m}_windup", s)
        st = frames_of(f"{m}_strike", s)
        rc = frames_of(f"{m}_recover", s)
        i0 = bg.progress_frames(w, [0.5])[0]
        i2 = bg.progress_frames(st, [seeds.get(f"{m}_t", 0.6 if m == "chop" else 0.5)])[0]
        i4, i5 = bg.progress_frames(rc, [0.33, 0.66])
        out = [small(w[i0], pal), Image.open(HR / f"key_{m}_raise.png").convert("RGBA"), small(st[i2], pal),
               Image.open(HR / f"key_{m}_end.png").convert("RGBA"), small(rc[i4], pal), small(rc[i5], pal)]
        old = json.loads((ROOT / f"art/ai/out/akai_new/../grip/akai_grip_{m}.json").read_text(encoding="utf-8")) \
            if (ROOT / f"art/ai/out/grip/akai_grip_{m}.json").exists() else None
        if old is None:
            old = json.loads(Path(f"C:/AI/last-light-outpost/public/assets/sprites/grip/akai_grip_{m}.json").read_text(encoding="utf-8"))
        hands = []
        for i, f in enumerate(out):
            h = ha.hand_of(f)
            manual = bg.MANUAL.get(m, {}).get(i, {})
            if "hand" in manual or h is None:
                h = [v * 2 + 1 for v in old["frames"][i]["hand"]]
            hands.append(h)
        meta = {"frameWidth": S, "frameHeight": S, "footRow": FOOT, "scale": 2,
                "frames": [{"hand": hands[i], "angle": old["frames"][i]["angle"]} for i in range(6)],
                "_notes": {"frames": "0-1 wind-up (1 = raise key), 2 hit, 3 end key, 4-5 recover",
                           "hand": "128-frame pixels (game divides by scale); angle kept from the 64 sheet",
                           "seed": s, "video_frames": {"windup": i0, "strike": i2, "recover": [i4, i5]}}}
        strip(out, f"akai_grip_{m}", meta, hands)
        print(f"akai_grip_{m}", s, hands)


def main():
    cmd = sys.argv[1]
    rest = sys.argv[2:]
    if cmd == "stills":
        stills()
    elif cmd == "keys":
        keys()
    elif cmd == "videos":
        videos(rest or None)
    elif cmd == "post":
        sd = {}
        names = []
        for r in rest:
            if "=" in r:
                k, v = r.split("=")
                sd[k] = float(v) if k.endswith('_t') else int(v)
            else:
                names.append(r)
        post(names or None, sd)


if __name__ == "__main__":
    main()
