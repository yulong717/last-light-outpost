"""Batch 2 (art/ai/out/zombie_new): the new-style fog zombies as the game's 26-frame sheet.

Frame order (src/art/ZombieComposer.ts): 0-3 walk, 4-5 attack, 6-14 death (last = flat on the back, head left),
15-17 hit (A/B/A), 18 rise, 19 fall, 20 bounce, 21 down, 22-25 getup.

  python tools/art/ai/build_zombie_new.py prep basic          # walk0 face ref + pose layouts (before the specs)
  python tools/art/ai/build_zombie_new.py prep brute          # 72 canvas: stand, walk0, layouts from basic's poses
  python tools/art/ai/build_zombie_new.py pick-down basic|brute   # picked "down" still -> <char>_downpick.png
  python tools/art/ai/build_zombie_new.py sheet basic|brute

Specs: specs/zombie/{basic,brute}_*.json, run with run_action.py (profile "zombie").
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import akai_readable as ar  # noqa: E402
import build_pilot as bp  # noqa: E402
import run_action as ra  # noqa: E402

ROOT, RAW = bp.ROOT, bp.RAW
OUT = ROOT / "art/ai/out/zombie_new"
OLD26 = ROOT / "art/ai/out/zombie_m/zombie_basic_26.png"
POSES = ["atkA", "atkB", "hitA", "hitB", "rise", "fall", "bounce", "down"]
CFG = {
    "basic": {"char": "zombie2", "canvas": (64, 62, 60), "name": "zombie_basic"},
    "brute": {"char": "brute2", "canvas": (72, 69, 66), "name": "zombie_brute"},
}
RANGES = {"walk": [0, 3], "attack": [4, 5], "death": [6, 14], "hit": [15, 17], "rise": [18, 18], "fall": [19, 19],
          "bounce": [20, 20], "down": [21, 21], "getup": [22, 25]}


def frames_of(path: Path, s: int) -> list[Image.Image]:
    st = Image.open(path).convert("RGBA")
    return [st.crop((s * i, 0, s * i + s, s)) for i in range(st.width // s)]


def place(fig: Image.Image, s: int, foot: int, scale: float = 1.0) -> Image.Image:
    """Re-place a cropped figure on an s x s canvas, bottom on the foot row, centred (nearest scale)."""
    fig = bp.crop(fig)
    if scale != 1.0:
        fig = fig.resize((max(1, round(fig.width * scale)), max(1, round(fig.height * scale))), Image.NEAREST)
    c = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    c.alpha_composite(fig, (max(0, (s - fig.width) // 2), max(0, foot + 1 - fig.height)))
    return c


def fatten(img: Image.Image, px: int) -> Image.Image:
    """Grow the silhouette by px (new pixels copy a 4-neighbour): turns the normal zombie's poses into brute-sized
    pose layouts (H3 follows the layout's body width; plain scaling gave the brute a normal man's body)."""
    a = np.array(img.convert("RGBA"))
    for _ in range(px):
        op = a[..., 3] > 0
        b = a.copy()
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            src = np.roll(np.roll(a, dy, 0), dx, 1)
            m = ~op & (src[..., 3] > 0) & (b[..., 3] == 0)
            b[m] = src[m]
        a = b
    return Image.fromarray(a, "RGBA")


def prep(kind: str):
    c = CFG[kind]
    bp.set_canvas(*c["canvas"])
    S, FOOT = bp.S, bp.FOOT
    if kind == "basic":
        pilot = frames_of(ROOT / "art/ai/out/pilot/zombie2_walk.png", 64)
        walk = [pilot[i] for i in (0, 2, 4, 6)]
        walk, _ = ar.readable(walk, walk[0], profile="zombie")
        st = Image.new("RGBA", (S * 4, S), (0, 0, 0, 0))
        for i, f in enumerate(walk):
            st.paste(f, (S * i, 0))
        st.save(RAW / "zombie2_walk4.png")
        walk[0].save(RAW / "zombie2_walk0.png")
        old = frames_of(OLD26, 64)
        for nm, i in (("rise", 18), ("fall", 19), ("bounce", 20), ("down", 21)):
            place(old[i], S, FOOT).save(RAW / f"zombie2_{nm}.png")
    else:
        if not (RAW / "brute2_stand.png").exists():
            bp.keys_one("brute2")
        rp = OUT / "zombie_basic_poses_report.json"
        rep = json.loads(rp.read_text(encoding="utf-8")) if rp.exists() else {"stills": []}
        for i, nm in list(enumerate(POSES[4:], 4))[:max(0, len(rep["stills"]) - 4)]:
            seed = rep["stills"][i]["picked"]
            src = RAW / f"still_ra_zombie_basic_poses_{i}_s{seed}" / "pose.png"
            place(fatten(place(Image.open(src).convert("RGBA"), S, FOOT, 66 / 60), 2), S, FOOT).save(RAW / f"brute2_{nm}.png")
        place(fatten(place(Image.open(RAW / "zombie2_walk0.png"), S, FOOT, 66 / 60), 3), S, FOOT).save(RAW / "brute2_stride.png")
        # falling-backward layout for the death stills: the normal zombie's death frame 11 (body tilted back)
        tilt = frames_of(OUT / "zombie_basic.png", 64)[11]
        place(fatten(place(tilt, S, FOOT, 66 / 60), 2), S, FOOT).save(RAW / "brute2_tilt.png")
        walk = OUT / "zombie_brute_walk.png"
        if walk.exists():
            frames_of(walk, S)[0].save(RAW / "brute2_walk0.png")
    print("prep", kind, "ok")


def pick_down(kind: str):
    c = CFG[kind]
    rep = json.loads((OUT / f"{c['name']}_poses_report.json").read_text(encoding="utf-8"))
    i = POSES.index("down")
    seed = rep["stills"][i]["picked"]
    src = RAW / f"still_ra_{c['name']}_poses_{i}_s{seed}" / "pose.png"
    Image.open(src).save(RAW / f"{c['char']}_downpick.png")
    print("down pick", kind, seed)


def pick_pose(spec_name: str, i: int, out: str):
    """Picked raw pose of still i of a stills spec -> RAW/out.png (key for a following video)."""
    rep = json.loads((OUT / f"{spec_name}_report.json").read_text(encoding="utf-8"))
    seed = rep["stills"][i]["picked"]
    Image.open(RAW / f"still_ra_{spec_name}_{i}_s{seed}" / "pose.png").save(RAW / f"{out}.png")
    print("pose pick", spec_name, i, seed)


def clamp_shirt(f: Image.Image, ref: Image.Image) -> tuple[Image.Image, int]:
    """H3 washes the brute's arms out to off-white in the death video, and they read as shirt. The shirt may only be
    where the reference frame's shirt is (best translation, grown 2 px); shirt pixels elsewhere take the skin tone
    of the same level, so the arms recolour with the skin."""
    from scipy import ndimage
    sh, sk = ar.Z_PAL["shirt"], ar.Z_PAL["skin"]
    a = np.array(f.convert("RGBA"))
    ra_ = np.array(ref.convert("RGBA"))

    def m_of(x, cols):
        key = x[..., 0].astype(int) * 65536 + x[..., 1].astype(int) * 256 + x[..., 2].astype(int)
        return np.isin(key, [c[0] * 65536 + c[1] * 256 + c[2] for c in cols]) & (x[..., 3] > 0)
    fm, rm = m_of(a, sh), m_of(ra_, sh)
    best = (0, 0, -1)
    for dy in range(-8, 9):
        for dx in range(-10, 11):
            ov = int((fm & np.roll(np.roll(rm, dy, 0), dx, 1)).sum())
            if ov > best[2]:
                best = (dx, dy, ov)
    allowed = ndimage.binary_dilation(np.roll(np.roll(rm, best[1], 0), best[0], 1), np.ones((5, 5)))
    bad = fm & ~allowed
    for lv, c in enumerate(sh):
        m = bad & (a[..., 0] == c[0]) & (a[..., 1] == c[1]) & (a[..., 2] == c[2])
        a[m, :3] = sk[lv]
    return Image.fromarray(a, "RGBA"), int(bad.sum())


def best_walk(name: str) -> str:
    """zombie_brute_walk or the re-run zombie_brute_walk2, whichever has fewer fails / lower total."""
    cands = []
    for nm in (name, name + "2"):
        p = OUT / f"{nm}_report.json"
        if p.exists():
            r = json.loads(p.read_text(encoding="utf-8"))
            sd = r["seeds"][str(r["picked"])]
            cands.append((len(sd["fails"]), sd["total"], nm))
    return min(cands)[2]


def head_top(f: Image.Image, S: int):
    a = np.array(f)[..., 3] > 0
    ys = np.where(a.any(1))[0]
    if not len(ys) or (ys.max() - ys.min() + 1) < 0.6 * S:
        return None   # lying / airborne / sitting: no hat (same convention as ZombieComposer HEAD_ANCHORS)
    xs = np.where(a[ys.min()])[0]
    return [int(round(xs.mean())), int(ys.min())]


def sheet(kind: str):
    c = CFG[kind]
    bp.set_canvas(*c["canvas"])
    S, FOOT, name = bp.S, bp.FOOT, c["name"]
    if kind == "basic":
        walk = frames_of(RAW / "zombie2_walk4.png", S)
        walk_src = "art/ai/out/pilot/zombie2_walk.png frames 0,2,4,6"
    else:
        wn = best_walk("zombie_brute_walk")
        walk = [frames_of(OUT / f"{wn}.png", S)[i] for i in (0, 2, 4, 6)]
        walk_src = f"{wn}.png frames 0,2,4,6"
    poses = dict(zip(POSES, frames_of(OUT / f"{name}_poses.png", S)))
    death = frames_of(OUT / f"{name}_death.png", S)
    death_src = f"{name}_death.png"
    clamped = []
    if (OUT / f"{name}_death_fall.png").exists():   # brute: 3 stills (recoil, knees buckle, tilt) + fall video
        death = frames_of(OUT / f"{name}_death_stills.png", S) + frames_of(OUT / f"{name}_death_fall.png", S)
        death_src = f"{name}_death_stills.png (3) + {name}_death_fall.png (6)"
    if kind == "brute":
        out_d = []
        for f in death:
            n = 0
            if ra.hfeet(f)[0] >= 0.7 * S:
                f, n = clamp_shirt(f, walk[0])
            clamped.append(n)
            out_d.append(f)
        death = out_d
    getup = frames_of(OUT / f"{name}_getup.png", S)
    fr = walk + [poses["atkA"], poses["atkB"]] + death + [poses["hitA"], poses["hitB"], poses["hitA"]] + \
        [poses[k] for k in ("rise", "fall", "bounce", "down")] + getup
    assert len(fr) == 26, len(fr)
    st = Image.new("RGBA", (S * 26, S), (0, 0, 0, 0))
    for i, f in enumerate(fr):
        st.paste(f, (S * i, 0))
    st.save(OUT / f"{name}.png")
    mk, cnt = ra.region_mask(st)
    mk.save(OUT / f"{name}_mask.png")
    reps = {}
    for part in ("poses", "death", "getup") + (("walk", "walk2", "death_stills", "death_fall") if kind == "brute" else ()):
        p = OUT / f"{name}_{part}_report.json"
        if p.exists():
            r = json.loads(p.read_text(encoding="utf-8"))
            if "stills" in r:
                reps[part] = {k: {"picked": v.get("picked"), "score": v.get("seeds", {}).get(str(v.get("picked")),
                                                                                          v.get("seeds", {}).get(v.get("picked"), {})).get("score")}
                              for k, v in zip(["recoil", "buckle", "tilt"] if part == "death_stills" else POSES,
                                              r["stills"])}
            else:
                sd = r.get("seeds", {}).get(str(r["picked"]), {})
                reps[part] = {"seed": r["picked"], "total": sd.get("total"), "fails": sd.get("fails"),
                              "needs_review": r.get("needs_review")}
    feet = [ra.hfeet(f)[1] for f in fr]
    meta = {"frameWidth": S, "frameHeight": S, "footRow": FOOT, "frames": 26, "ranges": RANGES,
            "headTop": [head_top(f, S) for f in fr],
            "source": {"walk": walk_src, "attack": "poses atkA, atkB", "death": death_src,
                       "hit": "poses hitA, hitB, hitA", "rise/fall/bounce/down": "poses",
                       "getup": f"{name}_getup.png"}}
    (OUT / f"{name}.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    report = {"parts": reps, "death_shirt_to_skin_px": clamped, "region_px": cnt, "colours": ar.n_colours(fr),
              "feet_not_on_foot_row": [i for i, y in enumerate(feet) if y != FOOT]}
    (OUT / f"{name}_report.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    # small overview: sprite row + mask row, x2, frame numbers
    sc, cw = 2, S * 2
    ov = Image.new("RGB", (cw * 26, cw * 2 + 12), (58, 62, 74))
    d = ImageDraw.Draw(ov)
    mf = frames_of(OUT / f"{name}_mask.png", S)
    for i, (f, m) in enumerate(zip(fr, mf)):
        for row, im in ((0, f), (1, m)):
            bg = Image.new("RGBA", (S, S), (58, 62, 74, 255))
            bg.alpha_composite(im)
            ov.paste(bg.convert("RGB").resize((cw, cw), Image.NEAREST), (i * cw, 12 + row * cw))
        d.text((i * cw + 2, 0), str(i), fill=(255, 255, 255))
    ov.save(OUT / f"{name}_overview_x2.png")
    print(json.dumps({"sheet": name, **report}, ensure_ascii=False))


if __name__ == "__main__":
    cmd, kind = sys.argv[1], sys.argv[2]
    if cmd == "pick-pose":
        pick_pose(sys.argv[2], int(sys.argv[3]), sys.argv[4])
    else:
        {"prep": prep, "pick-down": pick_down, "sheet": sheet}[cmd](kind)
