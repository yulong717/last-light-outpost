"""Prop fixes (Meta AI, style = top-right cell of the propsfix matrix = A1 with rust and grime): four props whose
128 versions had the wrong proportions -- fuse box (body too small, hung on a pole), floor hole (top view, too flat),
watchtower (too short for its 56x204 cell), spike trap (too small). Cell sizes and anchors are unchanged.

  python tools/art/ai/build_propsfix.py   # -> public/assets/sprites/hires/prop_fusebox.png, prop_hole.png,
                                          #    prop_watchtower.png, bld_spikes.png

Sources: C:/AI/llo-tools/art/meta/raw/propsfix/sheet.png (fuse box on, hole, watchtower, spikes intact) and
sheet_b.png (same sheet edited: fuse box off, spikes broken). Not in git.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).parent))
sys.path.append("C:/AI/llo-tools/tools/art/ai")
sys.path.append("C:/AI/llo-tools/tools")
import build_bg02 as g  # noqa: E402

bp, b4 = g.bp, g.b4
K = 2
RAW = Path("C:/AI/llo-tools/art/meta/raw/propsfix")
REPO = Path(__file__).resolve().parents[3]
OUT = REPO / "public/assets/sprites/hires"
ORDER = ["fusebox", "hole", "watchtower", "spikes"]  # left to right on both sheets


def keyed(name: str) -> np.ndarray:
    src = np.array(Image.open(RAW / f"{name}.png").convert("RGB"))[24:-24, 24:-24]  # Meta's white frame
    a = src.astype(int)
    ref = np.median(np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]), 0)
    near = np.sqrt(((a - ref[None, None]) ** 2).sum(-1)) < 70
    r, gg, b = a[..., 0], a[..., 1], a[..., 2]
    mag = (r > 140) & (b > 100) & (gg < 90) & (r - gg > 80) & (b - gg > 50)
    alpha = np.where(near | mag, 0, 255).astype(np.uint8)
    return np.dstack([src, alpha])


def objects(a: np.ndarray) -> list[np.ndarray]:
    """the four objects, left to right, each cut to its own connected part."""
    m = ndimage.binary_closing(a[..., 3] > 0, np.ones((15, 15)))
    lab, n = ndimage.label(m)
    sl = [(s, k) for k, s in enumerate(ndimage.find_objects(lab), 1) if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > m.size * 0.004]
    out = []
    for s, k in sorted(sl, key=lambda t: t[0][1].start):
        o = a[s].copy()
        o[..., 3] = np.where(lab[s] == k, o[..., 3], 0)
        out.append(o)
    assert len(out) == 4, len(out)
    return out


def bbox(o: np.ndarray) -> np.ndarray:
    ys, xs = np.where(o[..., 3] > 0)
    return o[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def place(o: np.ndarray, W: int, H: int, size: tuple[int, int]) -> Image.Image:
    small = bp.dark_preserving_resize(Image.fromarray(o, "RGBA"), size, 60, 0.45)
    c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    c.alpha_composite(small, ((W - size[0]) // 2, H - size[1]))
    return c


def slab_top(o: np.ndarray) -> int:
    """first row where the slab (not the rebar) starts: the opaque width jumps above half the object width."""
    wid = (o[..., 3] > 0).sum(1)
    return int(np.argmax(wid > o.shape[1] * 0.45))


def tower(o: np.ndarray, W: int, H: int) -> np.ndarray:
    """stretch only the shaft (below the cabin floor) so the tower fills the tall cell at full width."""
    h, w = o.shape[:2]
    need = round(w * H / W)
    if need <= h:
        return o
    wid = (o[..., 3] > 0).sum(1)
    cab = int(np.argmax(wid > w * 0.8)) + 1  # railing / cabin floor: the widest band
    cab = max(cab, int(h * 0.38))  # shaft starts below the cabin and its brackets
    shaft = o[cab:]
    s = Image.fromarray(shaft, "RGBA").resize((w, shaft.shape[0] + need - h), Image.NEAREST)
    return np.concatenate([o[:cab], np.array(s)], 0)


def main():
    A = [objects(keyed("sheet")), objects(keyed("sheet_b"))]
    res = {}
    # fuse box 18x22, on / off, same scale, keep aspect
    W, H = 18 * K, 22 * K
    fb = [bbox(A[i][0]) for i in (0, 1)]
    s = min(W / fb[0].shape[1], H / fb[0].shape[0])
    res["prop_fusebox"] = [place(o, W, H, (min(W, round(o.shape[1] * s)), min(H, round(o.shape[0] * s)))) for o in fb]
    # hole 76x18: side cross-section, rebar cut down to stubs, fill the cell width
    W, H = 76 * K, 18 * K
    o = bbox(A[0][1])
    t = slab_top(o)
    o = bbox(o[max(0, t - round((o.shape[0] - t) * 0.35)):])
    res["prop_hole"] = [place(o, W, H, (W, H))]
    # watchtower 56x204
    W, H = 56 * K, 204 * K
    o = tower(bbox(A[0][2]), W, H)
    res["prop_watchtower"] = [place(o, W, H, (W, H))]
    # spikes 32x12: intact / broken, fill the cell (stakes a little squatter)
    W, H = 32 * K, 12 * K
    sp = [bbox(A[i][3]) for i in (0, 1)]
    sx, sy = (W - 4) / sp[0].shape[1], H / sp[0].shape[0]
    res["bld_spikes"] = [place(o, W, H, (min(W, round(o.shape[1] * sx)), min(H, round(o.shape[0] * sy)))) for o in sp]
    for name, frames in res.items():
        W, H = frames[0].size
        strip = Image.new("RGBA", (W * len(frames), H), (0, 0, 0, 0))
        for i, f in enumerate(frames):
            strip.alpha_composite(f, (i * W, 0))
        q = b4.quant(strip, b4.pal_k(strip, 24), outline_edges=True)
        q.save(OUT / f"{name}.png")
        print(name, q.size, len(frames))


if __name__ == "__main__":
    main()
