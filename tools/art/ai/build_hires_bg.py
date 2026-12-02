"""128 stage 5c: background batch 2 at 2x (facade modules, far hills / industrial, mid suburb, grounds, 7 localised
barricades), same Meta sources as build_bg02.py with every size, row and plate rect x2.

  python tools/art/ai/build_hires_bg.py      # -> C:/AI/llo-tools/art/ai/out/hires/scenery_*.png, barricade_*.png
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
sys.path.append("C:/AI/llo-tools/tools/art/ai")
sys.path.append("C:/AI/llo-tools/tools")
import build_bg02 as g  # noqa: E402

b4, bp, pr = g.b4, g.bp, g.pr
K = 2
OUT = Path("C:/AI/llo-tools/art/ai/out/hires")
H, B = g.H * K, g.B * K


def fac_raw(fid: str) -> np.ndarray:
    w, box, _, bands = g.FAC[fid]
    w *= K
    x0, y0, x1, y1 = box
    x0, y0, y1 = x0 * K, y0 * K, y1 * K
    x1 = w if x1 is None else x1 * K
    obj = g.keyed(fid)
    bw, bh = x1 - x0, y1 - y0
    if fid in g.TILEABLE:
        s = bh / obj.height
        small = bp.dark_preserving_resize(obj, (max(bw + 40 * K, round(obj.width * s)), bh), 60, 0.45)
        small = b4.make_tile(small, bw, 32 * K)
    else:
        small = bp.dark_preserving_resize(obj, (bw, bh), 60, 0.45)
    a = np.zeros((H, w, 4), np.uint8)
    sa = np.array(small)
    sa[..., 3] = np.where(sa[..., 3] > 127, 255, 0)
    a[y0:y1, x0:x1] = sa
    a[..., :3] = (a[..., :3].astype(np.float64) * g.NIGHT).clip(0, 255).astype(np.uint8)
    op = a[..., 3] > 0
    med = float(np.median(a[op][:, :3].mean(-1))) if op.any() else 0
    if med > g.MAX_MED:
        a[..., :3] = (a[..., :3].astype(np.float64) * (g.MAX_MED / med)).clip(0, 255).astype(np.uint8)
    for by0, by1, rgb in bands:
        g.tint_rows(a, by0 * K, by1 * K, rgb)
    a[B:H, :, :3] = g.SIDEWALK
    a[B:H, :, 3] = 255
    return a


def plate(a, x, y, w, h, rgb, rng):
    """build_bg02.plate at 2x: 1 px outline, 2 px lit / dark rows."""
    c = np.array(rgb, np.float64)
    a[y:y + h, x:x + w, :3] = g.OUTLINE
    a[y:y + h, x:x + w, 3] = 255
    a[y + 1:y + h - 1, x + 1:x + w - 1, :3] = c
    a[y + 1:y + 1 + K, x + 1:x + w - 1, :3] = (c * 1.2).clip(0, 255)
    a[y + h - 1 - K:y + h - 1, x + 1:x + w - 1, :3] = c * 0.72
    for _ in range(max(2, w * h // 90)):
        gx, gy = rng.integers(x + 1, x + w - 1), rng.integers(y + 2, y + h - 2)
        a[gy, gx, :3] = c * 0.8
    for gx in rng.integers(x + 2, x + w - 2, size=max(1, w // 40)):
        for gy in range(y + h, min(a.shape[0] - 3, y + h + rng.integers(2 * K, 5 * K))):
            if a[gy, gx, 3]:
                a[gy, gx, :3] = (a[gy, gx, :3] * 0.6 + np.array((90, 50, 30)) * 0.4).astype(np.uint8)


def facades() -> dict:
    out = {}
    styles: dict[str, list[str]] = {}
    for fid in g.FAC:
        if g.src_of(fid):
            styles.setdefault(g.STYLE_OF(fid), []).append(fid)
    for st, fids in styles.items():
        raws = {f: fac_raw(f) for f in fids}
        strip = Image.fromarray(np.concatenate([raws[f] for f in fids], 1), "RGBA")
        pal = b4.pal_k(strip, 32)
        rng = np.random.default_rng(11)
        for f in fids:
            q = np.array(b4.quant(Image.fromarray(raws[f], "RGBA"), pal, outline_edges=True))
            for x, y, w, h, rgb in g.FAC[f][2]:
                plate(q, x * K, y * K, w * K, h * K, rgb, rng)
            out[f"fac_{f}"] = Image.fromarray(q, "RGBA")
    return out


def silhouettes() -> dict:
    out = {}
    for name, (ids, h, lo, hi, k, lights) in g.FAR.items():
        ids = [i for i in ids if g.src_of(i)]
        if not ids:
            continue
        hh = h * K
        strips = []
        for fid in ids:
            obj = g.keyed(fid, 0.002)
            s = hh / obj.height
            strips.append(bp.dark_preserving_resize(obj, (round(obj.width * s), hh), 50, 0.5))
        joined = g.chain(strips, 24 * K) if len(strips) > 1 else strips[0]
        if joined.width < 512 * K + 40 * K:
            joined = g.chain([joined, joined.transpose(Image.FLIP_LEFT_RIGHT)], 24 * K)
        tile = b4.make_tile(joined, 512 * K, 40 * K)
        a = np.array(tile).astype(np.float64)
        op = a[..., 3] > 0
        lum = a[..., :3].mean(-1)
        t = np.clip(lum / 140, 0, 1)
        a[..., :3] = np.array(lo)[None, None] * (1 - t[..., None]) + np.array(hi)[None, None] * t[..., None]
        if lights:
            lit = np.random.default_rng(7).random(lum.shape) < lights / 2
            lit = lit | np.roll(lit, 1, 1)
            a[lit & op & (np.arange(hh)[:, None] < hh - 6 * K)] = (150, 128, 70, 255)
        c = np.zeros((206 * K, 512 * K, 4), np.uint8)
        c[206 * K - hh:] = a.clip(0, 255).astype(np.uint8)
        c[206 * K - hh:, :, 3] = np.where(op, 255, 0)
        im = Image.fromarray(c, "RGBA")
        pal = b4.pal_k(im, k + 3)
        if lights:
            pal = np.concatenate([pal, np.array([[150, 128, 70]], np.uint8)])
        out[name] = b4.quant(im, pal)
    return out


def grounds() -> dict:
    out = {}
    for name, (g_walk, g_rest) in g.GROUND.items():
        if not g.src_of(name):
            continue
        im = Image.open(g.src_of(name)).convert("RGB")
        c = g.crops().get(name)
        if c:
            im = im.crop(tuple(c))
        Hh = 154 * K
        s = Hh / im.height
        small = im.resize((max(330 * K, round(im.width * s)), Hh), Image.BOX).convert("RGBA")
        t = b4.make_tile(small, 256 * K, 32 * K)
        a = np.array(t).astype(np.float64)
        gg = np.ones(Hh)
        gg[:20 * K] = g_walk
        gg[20 * K:] = g_rest + 0.16 * np.linspace(0, 1, Hh - 20 * K)
        a[..., :3] = a[..., :3] * gg[:, None, None] * np.array((0.96, 0.98, 1.06))[None, None]
        a[..., 3] = 255
        img = Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")
        out[name] = b4.quant(img, b4.pal_k(img, 26))
    st = OUT / "scenery_ground_street.png"
    if st.exists():
        a = np.array(Image.open(st).convert("RGBA"))
        rgb = a[..., :3].astype(int)
        yellow = (rgb[..., 0] > 120) & (rgb[..., 0] - rgb[..., 2] > 50)
        for y, x in zip(*np.where(yellow)):
            a[y, x, :3] = a[y - 4 * K, x, :3] if not yellow[y - 4 * K, x] else a[y + 4 * K, x, :3]
        out["ground_asphalt"] = Image.fromarray(a, "RGBA")
    return out


def barricades() -> dict:
    out = {}
    W, Hh = 28 * K, 56 * K
    for st in g.BARR:
        ids = [f"barricade_{st}_{n}" for n in range(3)]
        if not all(g.src_of(i) for i in ids):
            continue
        frames, s0 = [], None
        for n, fid in enumerate(ids):
            obj = g.keyed(fid, 0.03)
            bw, bh = obj.size
            if n == 0:
                sx, sy = W / bw, Hh / bh
                s = min(sx, sy)
                s0 = (sx, sy) if max(sx, sy) / s < 1.18 else (s, s)
            tw, th = min(W, max(1, round(bw * s0[0]))), min(Hh, max(1, round(bh * s0[1])))
            small = bp.dark_preserving_resize(obj, (tw, th), 60, 0.45)
            c = Image.new("RGBA", (W, Hh), (0, 0, 0, 0))
            c.alpha_composite(small, ((W - tw) // 2, Hh - th))
            frames.append(c)
        out[f"barricade_{st}"] = pr.strip_of(pr.finish(frames, min(32, pr.k_of((28, 56)) * 2)))
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, im in {**facades(), **silhouettes(), **grounds()}.items():
        im.save(OUT / f"scenery_{name}.png")
        print(name, im.size)
    for name, im in barricades().items():
        im.save(OUT / f"{name}.png")
        print(name, im.size)


if __name__ == "__main__":
    main()
