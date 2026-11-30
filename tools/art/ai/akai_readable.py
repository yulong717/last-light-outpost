"""'Readable at 64 px' clean-up for Akai sprites (new style). Applied after build_pilot's quantize.

readable(frames, face_ref) does, per frame:
1. Regions by colour: outline (v<0.12), skin (hue 5-40, s>=0.2, v>=0.45), shirt (s<0.15, v>=0.45, above the
   bottom 12% of the figure), pants (blue hue 180-245 & s>=0.15, or dark with b>r), shoes (light/mid greys in the
   bottom 12%), dark (hair and everything else dark).
2. Fixed small palette per region (taken from Akai's 16-colour palette): shirt 3 tones, pants 3, skin 2, hair 2,
   shoes 2, outline 1 -> 13 colours. Levels by lightness inside the region.
3. Speck clean-up: a pixel whose level differs from all 8 neighbours of the same region takes the neighbours'
   most common level (dirt dots on the shirt / jeans disappear, folds that are 2+ px stay).
4. Face lock: the head of face_ref (idle frame 0: hair + face + eye dots, above the neck) is found in each frame by
   a translation search (+-8 x, +-6 y) and pasted there, so the face is the same set of pixels in every frame.
   Frames where it does not match (head turned / lying) keep their own head.
5. Hands: skin pixels that are not the face become one flat skin tone; skin pieces of 1 px are removed.
6. Outline: every opaque pixel touching transparency becomes the outline colour (1 px near-black outline).
"""
from __future__ import annotations

import colorsys
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_zombie10 as z10  # noqa: E402

OUTLINE = (0x12, 0x11, 0x10)
PAL = {
    "shirt": [(0x8a, 0x89, 0x7a), (0xb8, 0xba, 0xad), (0xe2, 0xe4, 0xdb)],
    "pants": [(0x16, 0x1f, 0x28), (0x24, 0x30, 0x3b), (0x2f, 0x3e, 0x4a)],
    "skin": [(0xd6, 0x9e, 0x82), (0xf0, 0xbc, 0x99)],
    "dark": [(0x12, 0x11, 0x10), (0x28, 0x2c, 0x29)],
    "shoes": [(0x8a, 0x89, 0x7a), (0xb8, 0xba, 0xad)],
    "outline": [OUTLINE],
}
CUTS = {"shirt": [0.62, 0.80], "pants": [0.11, 0.16], "skin": [0.78], "dark": [0.13], "shoes": [0.62], "outline": []}


def region(rgb, y, foot_band) -> str:
    r, g, b = [int(v) for v in rgb]
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    hd = h * 360
    if v < 0.12:
        return "outline"
    if 5 <= hd <= 40 and s >= 0.2 and v >= 0.45:
        return "skin"
    if y >= foot_band and s < 0.15 and v >= 0.35:
        return "shoes"
    if s < 0.15 and v >= 0.45:
        return "shirt"
    if (180 <= hd <= 245 and s >= 0.15) or (v < 0.35 and b > r + 4):
        return "pants"
    return "dark"


# ---- zombie profile (batch 2, zombie_new): every colour sits safely inside one ZombieComposer region
# (outline v<0.11 | shirt s<0.07 & v>0.58 | pants hue 165-230 & s>0.15 | skin hue 70-165 & s>=0.07 | other)
Z_PAL = {
    "shirt": [(0x9c, 0x9b, 0x94), (0xbf, 0xbe, 0xb6), (0xe0, 0xdf, 0xd7)],
    "pants": [(0x23, 0x3c, 0x4d), (0x37, 0x54, 0x63), (0x4d, 0x71, 0x86)],
    "skin": [(0x56, 0x69, 0x4e), (0x7f, 0x93, 0x70), (0xa9, 0xba, 0x98)],
    "dark": [(0x2c, 0x28, 0x24), (0x45, 0x3d, 0x35)],
    "shoes": [(0x4a, 0x3a, 0x2c), (0x6e, 0x58, 0x42)],
    "outline": [OUTLINE],
}
Z_CUTS = {"shirt": [0.65, 0.80], "pants": [0.34, 0.43], "skin": [0.50, 0.62], "dark": [0.20], "shoes": [0.36],
          "outline": []}


def region_zombie(rgb, y, foot_band) -> str:
    r, g, b = [int(v) for v in rgb]
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    hd = h * 360
    if v < 0.12:
        return "outline"
    if 165 <= hd <= 245 and s >= 0.15:
        return "pants"
    # pale skin highlights (the brute) have s ~0.05-0.1 but a clearly green hue; the off-white shirt is yellowish (<75)
    if v >= 0.30 and ((80 <= hd < 165 and s >= 0.05) or (60 <= hd < 80 and s >= 0.12)):
        return "skin"
    if y >= foot_band and 10 <= hd <= 50 and s >= 0.2:
        return "shoes"
    if s < 0.15 and v >= 0.45:
        return "shirt"
    if v < 0.35 and b > r + 4:
        return "pants"
    return "dark"


PROFILES = {"akai": (dict(PAL), dict(CUTS), region, True), "zombie": (Z_PAL, Z_CUTS, region_zombie, False)}
FLATTEN_HANDS = True


def use_profile(name: str):
    global PAL, CUTS, region, FLATTEN_HANDS
    PAL, CUTS, region, FLATTEN_HANDS = PROFILES[name]


def absorb_specks(op, reg, lev, max_px: int = 4):
    """Dirt on the clothes: a small piece (<= max_px) of another region that is mostly surrounded by shirt or pants
    joins that region (eyes / mouth sit in skin and are kept)."""
    from scipy import ndimage
    H, W = op.shape
    for r in ("dark", "skin", "shoes", "shirt", "pants"):
        lab, n = ndimage.label(op & (reg == r), structure=np.ones((3, 3)))
        for k in range(1, n + 1):
            m = lab == k
            # skin-green dirt on the jeans and pale highlights in the skin come in bigger blobs; hands in front of
            # the jeans are bigger still (>= 8 px), so skin -> pants stays small
            lim = {"skin": 6, "shirt": 10, "shoes": 6}.get(r, max_px)
            if m.sum() > lim:
                continue
            ring = ndimage.binary_dilation(m, np.ones((3, 3))) & ~m & op
            rr = [reg[y, x] for y, x in zip(*np.where(ring)) if reg[y, x] != "outline"]
            for cl in ("shirt", "pants") + (("skin",) if r != "dark" else ()):   # eyes / mouth stay dark
                if cl != r and rr and rr.count(cl) / len(rr) >= 0.7:
                    nb = [lev[y, x] for y, x in zip(*np.where(ring)) if reg[y, x] == cl]
                    reg[m] = cl
                    lev[m] = max(set(nb), key=nb.count)
                    break
    return reg, lev


def level(rgb, reg) -> int:
    v = max(rgb) / 255
    return int(sum(v > c for c in CUTS[reg]))


def classify(img: Image.Image):
    a = np.array(img.convert("RGBA"))
    op = a[..., 3] > 0
    ys = np.where(op.any(1))[0]
    if not len(ys):
        return a, op, None, None
    foot_band = ys.max() - int((ys.max() - ys.min()) * 0.12)
    reg = np.full(op.shape, "", dtype=object)
    lev = np.zeros(op.shape, int)
    for y, x in zip(*np.where(op)):
        r = region(a[y, x, :3], y, foot_band)
        reg[y, x] = r
        lev[y, x] = level(a[y, x, :3], r)
    return a, op, reg, lev


def render(a, op, reg, lev) -> np.ndarray:
    out = np.zeros_like(a)
    for y, x in zip(*np.where(op)):
        out[y, x, :3] = PAL[reg[y, x]][min(lev[y, x], len(PAL[reg[y, x]]) - 1)]
        out[y, x, 3] = 255
    return out


def despeckle(op, reg, lev):
    H, W = op.shape
    lev2 = lev.copy()
    for y, x in zip(*np.where(op)):
        r = reg[y, x]
        nb = [lev[yy, xx] for yy in range(y - 1, y + 2) for xx in range(x - 1, x + 2)
              if (yy, xx) != (y, x) and 0 <= yy < H and 0 <= xx < W and op[yy, xx] and reg[yy, xx] == r]
        if len(nb) >= 3 and lev[y, x] not in nb:
            lev2[y, x] = max(set(nb), key=nb.count)
    return lev2


def head_of(ref: Image.Image):
    hm, neck = z10.head_mask(ref)
    a = np.array(ref.convert("RGBA"))
    return hm, a


def track(frame_a, hm, ref_a, rx=8, ry=6):
    ys, xs = np.where(hm)
    best = (0, 0, 1e9)
    H, W = frame_a.shape[:2]
    for dy in range(-ry, ry + 1):
        for dx in range(-rx, rx + 1):
            ty, tx = ys + dy, xs + dx
            ok = (ty >= 0) & (ty < H) & (tx >= 0) & (tx < W)
            if ok.mean() < 0.97:
                continue
            px = frame_a[ty[ok], tx[ok]].astype(int)
            rp = ref_a[ys[ok], xs[ok]].astype(int)
            err = np.where(px[:, 3:] > 0, np.abs(px[:, :3] - rp[:, :3]).mean(1, keepdims=True), 255).mean()
            if err < best[2]:
                best = (dx, dy, float(err))
    return best


def readable(frames: list[Image.Image], face_ref: Image.Image | None, face_err: float = 45.0, profile: str = "akai"):
    """Returns (frames, info list)."""
    use_profile(profile)
    out_frames, infos = [], []
    ref = None
    if face_ref is not None:
        r = face_ref.convert("RGBA")
        ra, rop, rreg, rlev = classify(r)
        if not FLATTEN_HANDS:
            rreg, rlev = absorb_specks(rop, rreg, rlev)
        rlev = despeckle(rop, rreg, rlev)
        r_clean = Image.fromarray(render(ra, rop, rreg, rlev), "RGBA")
        hm, ref_a = head_of(r_clean)
        ref = (hm, ref_a)
    for f in frames:
        a, op, reg, lev = classify(f)
        if reg is None:
            out_frames.append(f)
            infos.append({})
            continue
        if not FLATTEN_HANDS:
            reg, lev = absorb_specks(op, reg, lev)
        lev = despeckle(op, reg, lev)
        b = render(a, op, reg, lev)
        info = {}
        face_mask = np.zeros(op.shape, bool)
        if ref is not None:
            hm, ref_a = ref
            dx, dy, err = track(b, hm, ref_a)
            info = {"face_dx": dx, "face_dy": dy, "face_err": round(err, 1), "face_locked": err < face_err}
            if err < face_err:
                ys, xs = np.where(hm)
                ty, tx = ys + dy, xs + dx
                okk = (ty >= 0) & (ty < b.shape[0]) & (tx >= 0) & (tx < b.shape[1])
                b[ty[okk], tx[okk]] = ref_a[ys[okk], xs[okk]]
                face_mask[ty[okk], tx[okk]] = True
        # hands: non-face skin -> one flat tone; 1-px skin pieces removed (take the neighbour colour)
        from scipy import ndimage
        a2 = b
        op2 = a2[..., 3] > 0
        skin = np.zeros(op2.shape, bool)
        for y, x in zip(*np.where(op2)):
            skin[y, x] = tuple(int(v) for v in a2[y, x, :3]) in PAL["skin"]
        if not face_mask.any():
            # no face lock: the face is the skin blob highest up
            lab, n = ndimage.label(skin, structure=np.ones((3, 3)))
            if n:
                top = np.argwhere(skin)[0]
                face_mask = lab == lab[top[0], top[1]]
        hands = skin & ~face_mask
        if not FLATTEN_HANDS:   # zombie: bare arms keep their shading, only 1-px skin pieces go
            hands &= np.zeros_like(hands)
        lab, n = ndimage.label(hands, structure=np.ones((3, 3)))
        for k in range(1, n + 1):
            m = lab == k
            if m.sum() <= 1:
                y, x = np.argwhere(m)[0]
                nb = [tuple(a2[yy, xx, :3]) for yy in range(y - 1, y + 2) for xx in range(x - 1, x + 2)
                      if 0 <= yy < a2.shape[0] and 0 <= xx < a2.shape[1] and op2[yy, xx] and not hands[yy, xx]]
                if nb:
                    a2[y, x, :3] = max(set(nb), key=nb.count)
            else:
                a2[m, :3] = PAL["skin"][1]
        # outline
        edge = op2 & ~(np.roll(op2, 1, 0) & np.roll(op2, -1, 0) & np.roll(op2, 1, 1) & np.roll(op2, -1, 1))
        a2[edge, :3] = OUTLINE
        out_frames.append(Image.fromarray(a2, "RGBA"))
        infos.append(info)
    return out_frames, infos


def n_colours(frames) -> int:
    cols = set()
    for f in frames:
        a = np.array(f.convert("RGBA"))
        cols |= {tuple(c) for c in a[a[..., 3] > 0][:, :3]}
    return len(cols)
