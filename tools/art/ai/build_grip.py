"""Empty-hand grip attacks for Akai (new style, 64x64, foot row 62) + hand point / weapon angle per frame.

  python tools/art/ai/build_grip.py keys swing [--seeds 1 2 3 4]      # H3 Image key poses (raise, end)
  python tools/art/ai/build_grip.py keys-post swing
  python tools/art/ai/build_grip.py videos swing RAISE_SEED END_SEED [--seeds ..]   # H3 video in-betweens
  python tools/art/ai/build_grip.py post swing                         # all seeds -> 6-frame candidates + sheet
  python tools/art/ai/build_grip.py pick swing SEED                    # -> art/ai/out/grip/akai_grip_swing.*
  python tools/art/ai/build_grip.py seamless                           # G1_sky / G3_ground left-right seamless

Frames (6): 0 wind-up (halfway stand -> raise), 1 raise key, 2 hit (halfway raise -> end), 3 end key,
4-5 recover (1/3 and 2/3 of end -> stand). Keys 1 and 3 are the H3 Image stills themselves; 0, 2, 4, 5 come from
three H3 videos (stand->raise, raise->end, end->stand), picked by silhouette progress between the two end frames.
Hands are empty fists (the weapon is drawn by the game from `hand` and `angle`).

hand  = centre of the skin pixels that are not the face (the clenched fists; both fists together for swing).
angle = direction the weapon would point from the hand: the forearm axis (elbow -> fist), i.e. the weapon
        continues the forearm. Akai's sleeves are rolled up, so forearm + fist are the non-face skin pixels; PCA
        gives the axis, the fist is the end farther from the torso. 0 = right, clockwise positive (y down).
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
import build_pilot as bp  # noqa: E402
import build_zombie9 as z9  # noqa: E402
from pick_frames import dist_matrix, features  # noqa: E402

ROOT = bp.ROOT
RAW = bp.RAW
OUT = ROOT / "art/ai/out/grip"
S, FOOT = bp.S, bp.FOOT
EMPTY = ("Both hands are EMPTY clenched fists, holding nothing, no weapon, no stick, no bat, no object in the hands. ")
MOVES = {
    "swing": {
        "raise": ("akai", "stand", "Redraw " + bp.AKAI + " winding up a big two-handed swing: both clenched fists held "
                  "together, raised high behind his right shoulder above head height, elbows bent, the body twisted "
                  "back, weight on the back foot, facing right. " + EMPTY),
        "end": ("akai", "stand", "Redraw " + bp.AKAI + " at the end of a big two-handed downward swing to the right: both "
                "clenched fists held together low in front of his body at knee height, arms extended forward and down, "
                "the body leaning forward, weight on the front foot. " + EMPTY),
        "motion": "swings both clasped empty fists in a big two-handed strike from behind his right shoulder down and "
                  "forward to the lower right, like swinging an invisible baseball bat",
    },
    "stab": {
        "raise": ("akai", "stand", "Redraw " + bp.AKAI + " ready to stab: his front (right) hand is a clenched fist pulled "
                  "back and held low at his right hip, elbow bent back, the other hand raised in front of his chest as a "
                  "guard, knees slightly bent, weight on the back foot, facing right. " + EMPTY),
        "end": ("akai", "stand", "Redraw " + bp.AKAI + " at the end of a straight forward stab to the right: his front "
                "(right) arm fully extended straight forward at chest height with the hand a clenched fist, the other "
                "hand held near his chest, the body leaning forward, weight on the front foot, facing right. " + EMPTY),
        "motion": "thrusts his front clenched empty fist straight forward at chest height in a fast stabbing punch, "
                  "like stabbing with an invisible knife",
    },
    "chop": {
        "raise": ("akai", "stand", "Redraw " + bp.AKAI + " winding up a one-handed overhead chop: his right hand a "
                  "clenched fist raised high above and behind his head on the right side, elbow up, the left arm forward "
                  "for balance, the body leaning back slightly, weight on the back foot, facing right. " + EMPTY),
        "end": ("akai", "stand", "Redraw " + bp.AKAI + " at the end of a one-handed downward chop to the right: his right "
                "arm swung down and forward, the right hand a clenched fist low in front of his hips, the left arm "
                "pulled back, the body leaning forward, weight on the front foot, facing right. " + EMPTY),
        "motion": "chops his raised right clenched empty fist down and forward in a hard one-handed overhead strike, "
                  "like chopping with an invisible machete",
    },
}
VPROMPT = ("Pixel art game sprite animation of the young man from <Picture 1>: messy black hair, white shirt with rolled "
           "sleeves and dirt stains, dark jeans, grey sneakers; keep his colours, proportions and near-black outlines "
           "exactly. Three-quarter view facing right, fixed camera, no zoom, no pan, full body visible at all times. The "
           "background stays plain solid magenta in every frame. His hands are EMPTY clenched fists the whole time: no "
           "weapon, no stick, no bat, no object, no motion trail, no effects. Feet stay on the ground line. ")
SEGMENTS = {  # name: (first key, last key, description)
    "windup": ("stand", "raise", "He slowly raises both clasped empty fists up behind his right shoulder, twisting back."),
    "strike": ("raise", "end", "He {motion}."),
    "recover": ("end", "stand", "He pulls his clasped empty fists back up and returns to a relaxed standing pose."),
}


def key_path(move: str, k: str) -> Path:
    return RAW / ("akai_stand.png" if k == "stand" else f"grip_{move}_{k}.png")


def keys(move: str, seeds):
    for k in ("raise", "end"):
        bp.STILLS[f"grip_{move}_{k}"] = MOVES[move][k]
        bp.still_gen(f"grip_{move}_{k}", seeds)


def keys_post(move: str):
    for k in ("raise", "end"):
        bp.STILLS[f"grip_{move}_{k}"] = MOVES[move][k]
        bp.still_post(f"grip_{move}_{k}")


def videos(move: str, raise_seed: int, end_seed: int, seeds):
    for k, s in (("raise", raise_seed), ("end", end_seed)):
        im = Image.open(RAW / f"still_grip_{move}_{k}_s{s}" / "pose.png").convert("RGBA")
        im.save(key_path(move, k))
    for k in ("stand", "raise", "end"):
        im = Image.open(key_path(move, k)).convert("RGBA")
        bg = Image.new("RGBA", (S, S), (255, 0, 255, 255))
        bg.alpha_composite(im)
        bg.convert("RGB").resize((512, 512), Image.NEAREST).save(RAW / f"grip_{move}_{k}_512.png")
    (RAW / f"grip_{move}_keys.json").write_text(json.dumps({"raise": raise_seed, "end": end_seed}), encoding="utf-8")
    for seg, (a, b, desc) in SEGMENTS.items():
        for s in seeds:
            d = RAW / f"grip_{move}_{seg}_s{s}"
            if list(d.glob("pilot_*.png")):
                continue
            prompt = VPROMPT + desc.format(motion=MOVES[move]["motion"])
            print(seg, s, z9.run([bp.PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_video_i2v.json",
                                  "--image", f"first={RAW / f'grip_{move}_{a}_512.png'}",
                                  "--image", f"last={RAW / f'grip_{move}_{b}_512.png'}",
                                  "--set", "cond.length=39", "--set", f"noise.noise_seed={s}",
                                  "--set", f"cond.prompt={prompt}",
                                  "--set", f"save.filename_prefix=ai_art/pilot_grip_{move}_{seg}_s{s}",
                                  "--out", d, "--tag", f"grip {move} {seg} seed {s}"])[:70], flush=True)


def progress_frames(frames: list[Path], targets) -> list[int]:
    D = dist_matrix(np.stack([features(p, 1.0) for p in frames]))
    d0, d1 = D[0], D[-1]
    prog = d0 / np.maximum(d0 + d1, 1e-6)
    out, last = [], 0
    for t in targets:
        cand = list(range(last + 1, len(frames) - 1)) or [len(frames) - 1]
        i = min(cand, key=lambda k: abs(prog[k] - t))
        out.append(i)
        last = i
    return out


def to64(frame: Path, ref_h: int, first: Path, pal) -> Image.Image:
    small = bp.downscale([frame], ref_h, first)[0]
    return bp.remove_islands(bp.quantize(small, pal), 1)[0]


def build_candidate(move: str, s: int) -> tuple[list[Image.Image], dict]:
    pal = np.load(RAW / "akai_palette.npy")
    stand_h = 60
    seg_frames = {}
    for seg in SEGMENTS:
        seg_frames[seg] = sorted((RAW / f"grip_{move}_{seg}_s{s}").glob("pilot_*.png"))
    raise_k = Image.open(key_path(move, "raise")).convert("RGBA")
    end_k = Image.open(key_path(move, "end")).convert("RGBA")

    def h_of(im):
        ys = np.where(np.array(im)[..., 3] > 0)[0]
        return int(ys.max() - ys.min() + 1)
    picks = {}
    f = seg_frames["windup"]
    i0 = progress_frames(f, [0.5])[0]
    picks["windup"] = [i0]
    fr0 = to64(f[i0], stand_h, f[0], pal)
    f = seg_frames["strike"]
    # chop: at progress 0.5 the fist is still above the head in every seed; the hit is later in the downswing
    i2 = progress_frames(f, [0.6 if move == "chop" else 0.5])[0]
    picks["strike"] = [i2]
    fr2 = to64(f[i2], h_of(raise_k), f[0], pal)
    f = seg_frames["recover"]
    i4, i5 = progress_frames(f, [0.33, 0.66])
    picks["recover"] = [i4, i5]
    fr4 = to64(f[i4], h_of(end_k), f[0], pal)
    fr5 = to64(f[i5], h_of(end_k), f[0], pal)
    frames = [fr0, raise_k, fr2, end_k, fr4, fr5]
    return frames, {"video_frames": picks}


def grip_info(img: Image.Image) -> dict:
    """hand = centre of non-face skin; angle = shoulder -> hand ray."""
    import colorsys
    from scipy import ndimage
    pal = np.load(RAW / "akai_palette.npy")
    skin = {tuple(int(v) for v in c) for c in pal
            if 10 <= colorsys.rgb_to_hsv(*(c / 255))[0] * 360 <= 35 and colorsys.rgb_to_hsv(*(c / 255))[1] > 0.25}
    a = np.array(img.convert("RGBA"))
    op = a[..., 3] > 0
    sk = np.zeros(op.shape, bool)
    for y, x in zip(*np.where(op)):
        sk[y, x] = tuple(int(v) for v in a[y, x, :3]) in skin
    lab, n = ndimage.label(sk, structure=np.ones((3, 3)))
    if not n:
        return {"hand": None, "angle": None}
    # face = the skin blob under the hair: columns of the top 7 rows of the silhouette (black hair), within the top
    # 40% of the figure. (The topmost skin pixel is not always the face: in the raise pose the fists are higher.)
    ys_, xs_ = np.where(op)
    top_y = ys_.min()
    hair = np.where(op[top_y:top_y + 7].any(0))[0]
    lim = top_y + int((ys_.max() - top_y) * 0.4)
    best, face = -1, np.zeros_like(sk)
    for k in range(1, n + 1):
        m = lab == k
        yy, xx = np.where(m)
        score = int(((xx >= hair.min()) & (xx <= hair.max()) & (yy <= lim)).sum())
        if score > best:
            best, face = score, m
    hands = sk & ~face
    if not hands.any():
        return {"hand": None, "angle": None}
    # forearm axis: Akai's sleeves are rolled up, so the non-face skin is forearm + fist. PCA axis of that skin;
    # the fist is the end of the axis farthest from the torso centre (shirt pixels); the weapon continues the
    # forearm beyond the fist (elbow -> fist direction). hand = centre of the skin within 3 px of that end.
    pts = np.argwhere(hands)[:, ::-1].astype(float)
    shirt = np.zeros(op.shape, bool)
    for y, x in zip(*np.where(op)):
        c = a[y, x, :3].astype(int)
        shirt[y, x] = c.min() > 150 and c.max() - c.min() < 30
    sy, sx = np.where(shirt)
    torso = np.array([sx.mean(), sy.mean()]) if len(sx) else pts.mean(0)
    c0 = pts.mean(0)
    if len(pts) >= 4:
        ev, evec = np.linalg.eigh(np.cov((pts - c0).T))
        axis = evec[:, 1]
    else:
        axis = (c0 - torso) / max(np.linalg.norm(c0 - torso), 1e-6)
    proj = (pts - c0) @ axis
    e1, e2 = c0 + axis * proj.max(), c0 + axis * proj.min()
    fist_end, elbow_end = (e1, e2) if np.linalg.norm(e1 - torso) >= np.linalg.norm(e2 - torso) else (e2, e1)
    near = pts[np.hypot(*(pts - fist_end).T) <= 3]
    hand = near.mean(0) if len(near) else fist_end
    v = fist_end - elbow_end
    ang = float(np.degrees(np.arctan2(v[1], v[0]))) % 360
    return {"hand": [int(round(hand[0])), int(round(hand[1]))], "angle": int(round(ang)),
            "_forearm": [[round(float(elbow_end[0]), 1), round(float(elbow_end[1]), 1)],
                         [round(float(fist_end[0]), 1), round(float(fist_end[1]), 1)]]}


def check_image(frames: list[Image.Image], infos: list[dict], path: Path, sc: int = 3, extra: int = 22):
    cw = S * sc
    out = Image.new("RGB", (cw * len(frames), cw + 16), (20, 20, 20))
    d = ImageDraw.Draw(out)
    for i, (f, inf) in enumerate(zip(frames, infos)):
        t = bp.tile(f, sc).convert("RGB")
        td = ImageDraw.Draw(t)
        if inf["hand"] is not None:
            hx, hy = inf["hand"]
            cx, cy = hx * sc + sc / 2, hy * sc + sc / 2
            rad = np.radians(inf["angle"])
            td.line([(cx, cy), (cx + np.cos(rad) * extra * sc, cy + np.sin(rad) * extra * sc)], fill=(255, 255, 0), width=2)
            td.ellipse([cx - 5, cy - 5, cx + 5, cy + 5], outline=(0, 255, 255), width=2)
        out.paste(t, (i * cw, 16))
        d.text((i * cw + 3, 2), f"{i} hand {inf['hand']} {inf['angle']}deg", fill=(255, 255, 255))
    out.save(path)


def post(move: str):
    OUT.mkdir(parents=True, exist_ok=True)
    rows = []
    for s in (1, 2, 3, 4):
        if not all(list((RAW / f"grip_{move}_{seg}_s{s}").glob("pilot_*.png")) for seg in SEGMENTS):
            continue
        frames, info = build_candidate(move, s)
        d = RAW / f"grip_{move}_cand_s{s}"
        if d.exists():
            shutil.rmtree(d)
        d.mkdir()
        for i, f in enumerate(frames):
            f.save(d / f"{i:02d}.png")
        infos = [grip_info(f) for f in frames]
        (d / "info.json").write_text(json.dumps({"frames": infos, **info}), encoding="utf-8")
        rows.append((s, frames, infos))
        print(s, info, [(i["hand"], i["angle"]) for i in infos])
    sc, cw = 3, S * 3
    sheet = Image.new("RGB", (6 * cw, len(rows) * (cw + 18)), (20, 20, 20))
    dd = ImageDraw.Draw(sheet)
    for r, (s, frames, infos) in enumerate(rows):
        y = r * (cw + 18)
        dd.text((3, y + 3), f"seed {s}", fill=(255, 255, 255))
        for i, f in enumerate(frames):
            sheet.paste(bp.tile(f, sc), (i * cw, y + 18))
    sheet.save(OUT / f"akai_grip_{move}_seeds_x3.png")


# hand-annotated frames where the automatic forearm estimate is wrong (read off the 3x check image): in the
# backswing the fists are above / behind the head and the forearm end nearer the torso was taken for the fist
MANUAL = {"swing": {0: {"hand": [30, 26], "angle": 240}, 1: {"hand": [24, 12], "angle": 210},
                    # swing end and recovery: weapon pointing further down as the arms come back (owner OK 2026-11-30)
                    3: {"angle": 45}, 4: {"angle": 60}, 5: {"angle": 80}},
          # stab: recovery frames point the blade down
          "stab": {4: {"angle": 50}, 5: {"angle": 75}},
          # chop: wind-up / hit / end / recovery set by eye on the 3x check image (the forearm axis misreads the
          # raised arm and the arm crossing the body)
          "chop": {0: {"angle": 260}, 2: {"angle": 40}, 3: {"angle": 55}, 4: {"angle": 65}, 5: {"angle": 80}}}


def pick(move: str, seed: int):
    d = RAW / f"grip_{move}_cand_s{seed}"
    frames = [Image.open(d / f"{i:02d}.png").convert("RGBA") for i in range(6)]
    infos = json.loads((d / "info.json").read_text(encoding="utf-8"))
    for i, v in MANUAL.get(move, {}).items():
        infos["frames"][i] = {**infos["frames"][i], **v, "_manual": True}
    st = Image.new("RGBA", (S * 6, S), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        st.paste(f, (S * i, 0))
    OUT.mkdir(parents=True, exist_ok=True)
    st.save(OUT / f"akai_grip_{move}.png")
    js = {"frameWidth": S, "frameHeight": S, "footRow": FOOT,
          "frames": [{"hand": f["hand"], "angle": f["angle"]} for f in infos["frames"]],
          "_notes": {"frames": "0-1 wind-up (1 = raise key), 2 hit, 3 end key, 4-5 recover",
                     "hand": "centre pixel of the fist(s) that would hold the weapon",
                     "angle": "weapon direction from the hand, 0 = right, clockwise positive (screen y down), "
                              "estimated from the shoulder -> hand ray",
                     "manual_frames": sorted(MANUAL.get(move, {})),
                     "seed": seed, "keys": json.loads((RAW / f"grip_{move}_keys.json").read_text()),
                     "video_frames": infos.get("video_frames")}}
    (OUT / f"akai_grip_{move}.json").write_text(json.dumps(js, indent=1), encoding="utf-8")
    check_image(frames, infos["frames"], OUT / f"akai_grip_{move}_check_x3.png")
    # gif preview
    big = []
    for f in frames:
        bg = Image.new("RGBA", (S, S), (58, 62, 74, 255))
        bg.alpha_composite(f)
        big.append(bg.convert("RGB").resize((S * 4, S * 4), Image.NEAREST))
    big[0].save(OUT / f"akai_grip_{move}.gif", save_all=True, append_images=big[1:], duration=100, loop=0)
    print("picked", move, seed, js["frames"])


def seamless():
    src = ROOT / "art/meta/raw/batch4"
    od = src / "seamless"
    od.mkdir(exist_ok=True)
    for n in ("G1_sky", "G3_ground"):
        a = np.array(Image.open(src / f"{n}.jpg").convert("RGB")).astype(np.float64)
        H, W, _ = a.shape
        ov = W // 4
        # cross-fade: the last `ov` columns fade into the first `ov` columns, then the overlap is cut off.
        # result[x] (x < ov) = lerp(a[W-ov+x], a[x], x/ov); result[ov:W-ov] = a[ov:W-ov]; width = W - ov
        t = (np.arange(ov) / ov)[None, :, None]
        head = a[:, W - ov:] * (1 - t) + a[:, :ov] * t
        out = np.concatenate([head, a[:, ov:W - ov]], axis=1)
        im = Image.fromarray(np.clip(out, 0, 255).round().astype(np.uint8))
        im.save(od / f"{n}_seamless.png")
        o = np.array(im).astype(int)
        seam = np.abs(o[:, 0] - o[:, -1]).mean()
        inner = np.abs(np.diff(o, axis=1)).mean()
        tiled = Image.new("RGB", (im.width * 2, im.height))
        tiled.paste(im, (0, 0))
        tiled.paste(im, (im.width, 0))
        tiled.thumbnail((2400, 2400))
        tiled.save(od / f"{n}_tiled_x2_preview.jpg", quality=88)
        print(n, im.size, "edge diff", round(seam, 2), "mean neighbour diff", round(inner, 2))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("args", nargs="*")
    ap.add_argument("--seeds", nargs="*", type=int, default=[1, 2, 3, 4])
    a = ap.parse_args()
    x = a.args
    if a.cmd == "keys":
        keys(x[0], a.seeds)
    elif a.cmd == "keys-post":
        keys_post(x[0])
    elif a.cmd == "videos":
        videos(x[0], int(x[1]), int(x[2]), a.seeds)
    elif a.cmd == "post":
        post(x[0])
    elif a.cmd == "pick":
        pick(x[0], int(x[1]))
    elif a.cmd == "seamless":
        seamless()


if __name__ == "__main__":
    main()
