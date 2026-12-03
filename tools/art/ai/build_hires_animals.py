"""Animals 128 (2x): fog dog 9 x 48x32, fog crow 7 x 32x24, fog bear 9 x 80x56 (src/art/AnimalArt.ts).

Same trace method as the fog zombies (build_hires_zombie.py): every frame of the current procedural sheet is placed on
magenta, scaled up, and redrawn by H3 Image (local ComfyUI) keeping the exact pose, outline and position; the result is
scaled to exactly 2x the old frame's bounding box (same position, foot row, size), snapped to the old palette plus two
in-between fur tones, outlined, so ANIMAL_FRAMES anchors stay valid. Coat variants are palette swaps of variant 0.

  python tools/art/ai/build_hires_animals.py dump-old    # (done in the browser, see docs/ai-art/ANIMALS128.md)
  python tools/art/ai/build_hires_animals.py gen [dog crow bear] [--seed N] [--frames 3 7]
  python tools/art/ai/build_hires_animals.py post [--pick dog_3=2]
-> public/assets/sprites/hires/animal_<kind>_<v>.png ; raw H3 output in C:/AI/llo-tools/art/ai/raw/animals01 (not in git)
"""
from __future__ import annotations

import argparse
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.append("C:/AI/llo-tools/tools/art/ai")
sys.path.append("C:/AI/llo-tools/tools")
import build_pilot as bp  # noqa: E402
import build_zombie9 as z9  # noqa: E402

TOOLS = Path("C:/AI/llo-tools")
RAW = TOOLS / "art/ai/raw/animals01"
OLD = RAW / "old"
REPO = Path(__file__).resolve().parents[3]
OUT = REPO / "public/assets/sprites/hires"
CHK = RAW / "check"
K = 2
# kind -> (frame w, h, frames, variants, upscale for H3)
KINDS = {"dog": (48, 32, 9, 4, 20), "crow": (32, 24, 7, 2, 32), "bear": (80, 56, 9, 2, 12)}
WHO = {
    "dog": "a rotting undead stray dog (fog-infected): matted brown fur, exposed red flesh wounds and bare ribs, "
           "glowing red eye, bared teeth",
    "crow": "an undead black crow (fog-infected): ragged dark feathers, glowing red eye, grey beak and claws",
    "bear": "a huge rotting undead brown bear (fog-infected): shaggy fur, exposed bare ribs and red flesh wounds, "
            "glowing red eye, white claws and teeth",
}
TRACE = ("Redraw <Picture 1> as a high-detail side-view pixel art game sprite at four times the resolution. It is {who}. "
         "Keep EXACTLY the same pose, silhouette, outline shape, leg positions, position and size, and the same colours "
         "as <Picture 1>; only add finer detail: fur clumps and strands, torn skin, muscle and rib shapes, eye and "
         "mouth details, shading from the upper left, near-black outlines. Plain solid magenta background, nothing "
         "else, no shadow, no blood splatter. ")


def old_frames(kind: str, v: int = 0) -> list[Image.Image]:
    w, h, n, *_ = KINDS[kind]
    st = Image.open(OLD / f"animal_{kind}_{v}.png").convert("RGBA")
    return [st.crop((i * w, 0, i * w + w, h)) for i in range(n)]


def gen(kinds, seed: int, only=None):
    for kind in kinds:
        w, h, n, _, up = KINDS[kind]
        for i, f in enumerate(old_frames(kind)):
            if only and i not in only:
                continue
            d = RAW / f"{kind}_{i:02d}_s{seed}"
            if list(d.glob("*.png")):
                continue
            # a little margin so the redraw has room; layout is still the old frame, x up
            m = 4
            bg = Image.new("RGBA", (w + 2 * m, h + 2 * m), (255, 0, 255, 255))
            bg.alpha_composite(f, (m, m))
            W, H = (w + 2 * m) * up // 16 * 16, (h + 2 * m) * up // 16 * 16
            p1 = RAW / f"layout_{kind}_{i:02d}.png"
            RAW.mkdir(parents=True, exist_ok=True)
            bg.convert("RGB").resize((W, H), Image.NEAREST).save(p1)
            print(kind, i, z9.run([bp.PY, "-I", TOOLS / "tools/art/ai/run_comfy.py", TOOLS / "art/ai/workflows/h3_image_edit.json",
                                   "--image", f"load1={p1}", "--image", f"load2={p1}",
                                   "--set", f"scale1.width={W}", "--set", f"scale1.height={H}",
                                   "--set", f"scale2.width={W}", "--set", f"scale2.height={H}",
                                   "--set", f"cond.width={W}", "--set", f"cond.height={H}",
                                   "--set", f"sampler.seed={seed}", "--set", f"cond.prompt={TRACE.format(who=WHO[kind])}",
                                   "--set", f"save.filename_prefix=ai_art/animals_{kind}_{i:02d}_s{seed}",
                                   "--out", d, "--tag", f"animals {kind} {i} seed {seed}"])[:60], flush=True)


def hexc(c) -> int:
    return (int(c[0]) << 16) | (int(c[1]) << 8) | int(c[2])


def variant_map(kind: str, v: int) -> dict[int, int]:
    """colour of variant 0 -> colour of variant v (by pixel correspondence; the geometry is the same)."""
    a = np.array(Image.open(OLD / f"animal_{kind}_0.png").convert("RGBA"))
    b = np.array(Image.open(OLD / f"animal_{kind}_{v}.png").convert("RGBA"))
    op = (a[..., 3] > 0) & (b[..., 3] > 0)
    pairs = Counter(zip(map(hexc, a[op][:, :3]), map(hexc, b[op][:, :3])))
    best: dict[int, tuple[int, int]] = {}
    for (x, y), n in pairs.items():
        if n > best.get(x, (0, 0))[1]:
            best[x] = (y, n)
    return {x: y for x, (y, _) in best.items()}


def rgb(c: int) -> np.ndarray:
    return np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255], np.uint8)


def mid(c1: int, c2: int) -> int:
    return hexc((rgb(c1).astype(int) + rgb(c2).astype(int)) // 2)


def fur_ramp(kind: str) -> list[int]:
    """the four fur tones of variant 0, dark -> light (the colours that change between variants)."""
    m1 = variant_map(kind, 1)
    fur = [c for c, d in m1.items() if c != d]
    return sorted(fur, key=lambda c: rgb(c).astype(int).sum())


def palettes(kind: str):
    a = np.array(Image.open(OLD / f"animal_{kind}_0.png").convert("RGBA"))
    base = sorted({hexc(c) for c in a[a[..., 3] > 0][:, :3]})
    ramp = fur_ramp(kind)
    extra = [mid(ramp[i], ramp[i + 1]) for i in range(len(ramp) - 1)]
    pal0 = base + extra
    swaps = []
    for v in range(KINDS[kind][3]):
        m = variant_map(kind, v) if v else {c: c for c in base}
        mp = {c: m.get(c, c) for c in base}
        for i, e in enumerate(extra):
            mp[e] = mid(mp[ramp[i]], mp[ramp[i + 1]])
        swaps.append(mp)
    return np.array([rgb(c) for c in pal0]), swaps


def post_frame(kind: str, i: int, old: Image.Image, pal: np.ndarray, seed: int) -> Image.Image:
    w, h, *_ = KINDS[kind]
    d = RAW / f"{kind}_{i:02d}_s{seed}"
    src = sorted(d.glob("*.png"))
    if not src:
        return old.resize((w * K, h * K), Image.NEAREST)
    k = bp.key(Image.open(src[-1]))
    a = np.array(k)[..., 3] > 0
    ys, xs = np.where(a)
    k = k.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    o = np.array(old)[..., 3] > 0
    oy, ox = np.where(o)
    bw, bh = (ox.max() - ox.min() + 1) * K, (oy.max() - oy.min() + 1) * K
    small = bp.dark_preserving_resize(k, (bw, bh), 60, 0.40)
    can = Image.new("RGBA", (w * K, h * K), (0, 0, 0, 0))
    can.alpha_composite(small, (ox.min() * K, oy.min() * K))
    q = bp.quantize(can, pal)
    q = bp.remove_islands(q, 2)[0]
    qa = np.array(q.convert("RGBA"))
    op = qa[..., 3] > 0
    tr = ~op
    edge = np.zeros_like(op)
    edge[1:] |= tr[:-1]
    edge[:-1] |= tr[1:]
    edge[:, 1:] |= tr[:, :-1]
    edge[:, :-1] |= tr[:, 1:]
    qa[edge & op, :3] = rgb(0x120D0A)
    return Image.fromarray(qa, "RGBA")


def swap(img: Image.Image, mp: dict[int, int]) -> Image.Image:
    a = np.array(img)
    hx = (a[..., 0].astype(int) << 16) | (a[..., 1].astype(int) << 8) | a[..., 2].astype(int)
    out = a.copy()
    for s, t in mp.items():
        if s != t:
            out[(hx == s) & (a[..., 3] > 0), :3] = rgb(t)
    return Image.fromarray(out, "RGBA")


def post(kinds, seeds: dict):
    CHK.mkdir(parents=True, exist_ok=True)
    for kind in kinds:
        w, h, n, nv, _ = KINDS[kind]
        pal, swaps = palettes(kind)
        olds = old_frames(kind)
        fr = [post_frame(kind, i, f, pal, seeds.get(f"{kind}_{i}", 1)) for i, f in enumerate(olds)]
        st = Image.new("RGBA", (w * K * n, h * K), (0, 0, 0, 0))
        for i, f in enumerate(fr):
            st.paste(f, (i * w * K, 0))
        for v in range(nv):
            swap(st, swaps[v]).save(OUT / f"animal_{kind}_{v}.png")
        W, H = w * K, h * K
        chk = Image.new("RGBA", (W * n, H * 2 + 12), (58, 60, 72, 255))
        dr = ImageDraw.Draw(chk)
        for i, (o, f) in enumerate(zip(olds, fr)):
            chk.alpha_composite(o.resize((W, H), Image.NEAREST), (i * W, 12))
            chk.alpha_composite(f, (i * W, H + 12))
            dr.text((i * W + 2, 0), str(i), fill=(255, 255, 255))
        chk.save(CHK / f"{kind}_check.png")
        print(kind, n, "frames,", len(pal), "colours,", nv, "coats")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("kinds", nargs="*")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--frames", nargs="*", type=int)
    ap.add_argument("--pick", nargs="*", default=[], help="kind_frame=seed")
    a = ap.parse_args()
    kinds = a.kinds or list(KINDS)
    if a.cmd == "gen":
        gen(kinds, a.seed, a.frames)
    elif a.cmd == "post":
        post(kinds, {p.split("=")[0]: int(p.split("=")[1]) for p in a.pick})


if __name__ == "__main__":
    main()
