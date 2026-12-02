"""Hi-res pilot: Akai ready_idle / ready_walk at 128x128 per frame (foot row 125), generated from a 128-level key
(not an upscaled 64 sprite).

  python tools/art/ai/build_hires_akai.py key                 # 1024 H3 still (ready s3) -> 128 key + palette
  python tools/art/ai/build_hires_akai.py video NAME [--seeds 1 2]   # H3 i2v, first=last=key128 x4 (512)
  python tools/art/ai/build_hires_akai.py post NAME SEED      # pick loop frames -> 128 strip + json + check

Output: art/ai/out/hires/akai_<NAME>_128.png/.json/_check_x2.png (copy to the game's public/assets/sprites/hires/).
"""
from __future__ import annotations

import argparse
import colorsys
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_akai_new as an  # noqa: E402
import build_pilot as bp  # noqa: E402
import build_zombie9 as z9  # noqa: E402

ROOT = bp.ROOT
RAW = bp.RAW
HR = ROOT / "art/ai/raw/hires"
OUT = ROOT / "art/ai/out/hires"
S, FOOT = 128, 125
VS = 512  # video canvas (key x4)
OUTLINE = (20, 18, 22)


def outline(a: np.ndarray) -> np.ndarray:
    op = a[..., 3] > 0
    tr = ~op
    edge = np.zeros_like(op)
    edge[1:] |= tr[:-1]
    edge[:-1] |= tr[1:]
    edge[:, 1:] |= tr[:, :-1]
    edge[:, :-1] |= tr[:, 1:]
    edge[0] |= op[0]
    edge &= op
    # keep near-black pixels that already are an outline; darken the rest of the silhouette edge
    a = a.copy()
    a[edge, :3] = OUTLINE
    return a


def finish(img: Image.Image, pal: np.ndarray) -> Image.Image:
    q = bp.quantize(img, pal)
    q = bp.remove_islands(q, 2)[0]
    return Image.fromarray(outline(np.array(q.convert("RGBA"))), "RGBA")


def key():
    HR.mkdir(parents=True, exist_ok=True)
    src = sorted((RAW / "still_an_ready_s3").glob("hires_*.png"))[0]
    k = bp.key(Image.open(src))
    a = np.array(k)[..., 3] > 0
    ys, xs = np.where(a)
    k = k.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    # 64 key body height x2 (keeps the same proportion of the 64 sprite inside its frame)
    k64 = np.array(Image.open(RAW / "an_ready_idle_key.png"))[..., 3] > 0
    yy, xx = np.where(k64)
    h = int((yy.max() - yy.min() + 1) * 2)
    w = round(k.width * h / k.height)
    small = bp.dark_preserving_resize(k, (w, h), 60, 0.30)
    pal = bp.palette_from(small, 24)
    np.save(HR / "akai128_palette.npy", pal)
    cx = float(np.median(xx)) * 2 + 1
    can = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    can.alpha_composite(small, (round(cx - w / 2), FOOT + 1 - h))
    can = finish(can, pal)
    can.save(HR / "key128.png")
    bg = Image.new("RGBA", (S, S), (255, 0, 255, 255))
    bg.alpha_composite(can)
    bg.convert("RGB").resize((VS, VS), Image.NEAREST).save(HR / "key128_512.png")
    bp.tile(can, 4).save(HR / "key128_x4.png")
    print("key128", h, w, len(pal))


def video(name: str, seeds):
    p = HR / "key128_512.png"
    for s in seeds:
        d = HR / f"{name}_s{s}"
        if list(d.glob("hires_*.png")):
            continue
        print(name, s, z9.run([bp.PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_video_i2v.json",
                               "--image", f"first={p}", "--image", f"last={p}", "--set", "cond.length=56",
                               "--set", f"noise.noise_seed={s}", "--set", f"cond.prompt={an.VPROMPT + an.VIDEOS[name][0]}",
                               "--set", f"save.filename_prefix=ai_art/hires_{name}_s{s}",
                               "--out", d, "--tag", f"hires akai {name} seed {s}"])[:80], flush=True)


def down4(img: Image.Image, pal: np.ndarray) -> Image.Image:
    """512 video frame -> 128: palette at full size, then the most common colour of each 4x4 block (k-centroid)."""
    k = bp.key(img)
    a = np.array(bp.quantize(k, pal).convert("RGBA"))
    H = a.shape[0] // 4
    out = np.zeros((H, H, 4), np.uint8)
    for y in range(H):
        for x in range(H):
            blk = a[y * 4:y * 4 + 4, x * 4:x * 4 + 4].reshape(-1, 4)
            on = blk[blk[:, 3] > 0]
            if len(on) < 7:
                continue
            cols, cnt = np.unique(on[:, :3], axis=0, return_counts=True)
            out[y, x, :3] = cols[cnt.argmax()]
            out[y, x, 3] = 255
    return Image.fromarray(out, "RGBA")


def align(frames: list[Image.Image]) -> list[Image.Image]:
    """Same horizontal centre as the key; feet on FOOT."""
    k = np.array(Image.open(HR / "key128.png"))[..., 3] > 0
    kcx = float(np.median(np.where(k)[1]))
    out = []
    for f in frames:
        a = np.array(f)[..., 3] > 0
        ys, xs = np.where(a)
        band = a[ys.min() + int((ys.max() - ys.min()) * 0.35): ys.min() + int((ys.max() - ys.min()) * 0.6)]
        cx = float(np.median(np.where(band)[1]))
        can = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        can.alpha_composite(f, (round(kcx - cx), FOOT - int(ys.max())))
        out.append(can)
    return out


def hand_of(img: Image.Image) -> list[int] | None:
    """Centre of the skin blobs that are not the face (fists)."""
    a = np.array(img)
    op = a[..., 3] > 0
    sk = np.zeros(op.shape, bool)
    for y, x in zip(*np.where(op)):
        h, s, v = colorsys.rgb_to_hsv(*(a[y, x, :3] / 255))
        sk[y, x] = 8 <= h * 360 <= 40 and s > 0.22 and v > 0.3
    lab, n = ndimage.label(sk, structure=np.ones((3, 3)))
    if not n:
        return None
    ys = np.where(op.any(1))[0]
    top = ys.min()
    hair = np.where(op[top:top + 14].any(0))[0]
    lim = top + int((ys.max() - top) * 0.4)
    blobs = []
    for k in range(1, n + 1):
        yy, xx = np.where(lab == k)
        face = ((xx >= hair.min()) & (xx <= hair.max()) & (yy <= lim)).sum()
        blobs.append((face, len(yy), yy, xx))
    blobs.sort(key=lambda b: -b[0])
    rest = [b for b in blobs[1:] if b[1] >= 6]
    if not rest:
        return None
    yy = np.concatenate([b[2] for b in rest])
    xx = np.concatenate([b[3] for b in rest])
    # the fists are the front-most (right-most) skin; the forearms trail behind them
    m = xx >= xx.max() - 9
    return [int(round(xx[m].mean())), int(round(yy[m].mean()))]


def post(name: str, seed: int):
    pal = np.load(HR / "akai128_palette.npy")
    d = HR / f"{name}_s{seed}"
    frames = sorted(d.glob("hires_*.png"))
    idx, info = an.loop_pick(frames, an.VIDEOS[name][1])
    small = align([down4(Image.open(frames[i]), pal) for i in idx])
    fin = [finish(f, pal) for f in small]
    OUT.mkdir(parents=True, exist_ok=True)
    st = Image.new("RGBA", (S * len(fin), S), (0, 0, 0, 0))
    for i, f in enumerate(fin):
        st.paste(f, (S * i, 0))
    st.save(OUT / f"akai_{name}_128.png")
    old = json.loads((ROOT / f"art/ai/out/akai_new/akai_{name}.json").read_text(encoding="utf-8")) \
        if (ROOT / f"art/ai/out/akai_new/akai_{name}.json").exists() else {}
    hands = [hand_of(f) for f in fin]
    of = old.get("frames") or [{}] * len(fin)
    meta = {"frameWidth": S, "frameHeight": S, "footRow": FOOT, "fps": old.get("fps", 6 if len(fin) <= 4 else 8),
            "loop": True, "scale": 2,
            "frames": [{"hand": h if h else [v * 2 for v in (of[i % len(of)].get("hand") or [42, 24])],
                        "angle": of[i % len(of)].get("angle", 300)} for i, h in enumerate(hands)],
            "_notes": "128 px frame = 2x the 64 sprite; hand in 128-frame pixels (game divides by scale)",
            "_source": {"video": f"{name}_s{seed}", "picked": idx}}
    (OUT / f"akai_{name}_128.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    sc = 2
    chk = Image.new("RGB", (S * sc * len(fin), S * sc), (60, 60, 70))
    dr = ImageDraw.Draw(chk)
    for i, f in enumerate(fin):
        chk.paste(f.resize((S * sc, S * sc), Image.NEAREST), (i * S * sc, 0), f.resize((S * sc, S * sc), Image.NEAREST))
        h = meta["frames"][i]["hand"]
        dr.ellipse([i * S * sc + h[0] * sc - 4, h[1] * sc - 4, i * S * sc + h[0] * sc + 4, h[1] * sc + 4], outline=(0, 255, 255))
        dr.line([i * S * sc, FOOT * sc, (i + 1) * S * sc, FOOT * sc], fill=(255, 80, 80))
    chk.save(OUT / f"akai_{name}_128_check_x2.png")
    print("post", name, seed, idx, hands)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("args", nargs="*")
    ap.add_argument("--seeds", nargs="*", type=int, default=[1, 2])
    a = ap.parse_args()
    if a.cmd == "key":
        key()
    elif a.cmd == "video":
        video(a.args[0], a.seeds)
    elif a.cmd == "post":
        post(a.args[0], int(a.args[1]))


if __name__ == "__main__":
    main()
