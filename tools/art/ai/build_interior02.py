"""Interior batch 2 (Meta AI, style A of the interior02 matrix): the lottery-shop rooms of the Lucky Sister campaign.

  python tools/art/ai/build_interior02.py [RAW_DIR]

Sources (not in git; project files interior-art/batch02/raw/):
  <room>_lit.jpg / <room>_dark.jpg  -- one room per image (2048x1152); dark = Meta "Edit this image ... power is out"
  props.jpg / props_open.jpg        -- 7 interactive objects in a row on magenta; the edit has the open / powered states

Outputs:
  public/assets/sprites/scenery/lt_<room>_<lit|dark>.png  (1x, worldW x BG_H)
  public/assets/sprites/hires/scenery_lt_<room>_<lit|dark>.png  (2x)
  public/assets/sprites/props/prop_lt_<id>.png  (1x sheet, frames side by side) and hires/prop_lt_<id>.png (2x)

Rooms are wider than a 16:9 picture once the wall is scaled to the room height, so the picture is widened by repeating
hand-picked plain wall bands (same column map for the lit and dark versions; mirrored folds, so no seams).
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

REPO = Path(__file__).resolve().parents[3]
RAW = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/mnt/project-files/interior-art/batch02/raw")
OUT1 = REPO / "public/assets/sprites/scenery"
OUT2 = REPO / "public/assets/sprites/hires"
OUTP = REPO / "public/assets/sprites/props"

# room.ts: wall bottom (wallY) = 253, the picture keeps FLOOR px of floor under it -> 1x height
WALL_Y, FLOOR = 253, 14
BG_H = WALL_Y + FLOOR
# room id -> (worldW in src/data/interiors.ts, wall/floor line in the 2048x1152 source,
#             plain-wall bands to repeat in 2x px of the height-scaled picture: (start, end))
ROOMS = {
    "shop": (600, 1072, [(445, 470), (855, 922)]),
    "back": (590, 1100, [(60, 300)]),
    "living": (600, 1082, [(300, 450)]),
    "bath": (520, 1112, [(200, 380)]),
    "bedroom": (600, 1084, [(40, 240)]),
}
COLORS2, COLORS1 = 64, 48


def quant(im: Image.Image, n: int) -> Image.Image:
    return im.convert("RGB").quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")


def column_map(w: int, target_w: int, bands: list[tuple[int, int]]) -> list[int]:
    """Source column for every output column. Each band gets folds inserted at its right end: walk back n/2 columns
    (mirrored) and forward again, so brightness and texture stay continuous at both ends (no seams to hide)."""
    need = target_w - w
    if need <= 0:
        off = -need // 2
        return list(range(off, off + target_w))
    share = [need // len(bands)] * len(bands)
    share[-1] += need - sum(share)
    cols: list[int] = []
    prev = 0
    for (b0, b1), n in zip(bands, share):
        cols += list(range(prev, b1))
        while n > 0:
            half = min(b1 - b0, n // 2 or 1)
            back = list(range(b1 - 1, b1 - 1 - half, -1))
            cols += back + back[::-1][: n - half]
            n -= half + min(half, n - half)
        prev = b1
    cols += list(range(prev, w))
    return cols


def remap(img: np.ndarray, cols: list[int]) -> np.ndarray:
    return img[:, cols]


def build_room(rid: str, world_w: int, floor_src: int, bands: list[tuple[int, int]]) -> None:
    H2, W2 = BG_H * 2, world_w * 2
    s = (WALL_Y * 2) / floor_src
    crop_h = int(round(H2 / s))
    imgs = {}
    for st in ("lit", "dark"):
        im = Image.open(RAW / f"{rid}_{st}.jpg").convert("RGB")
        if im.size != (2048, 1152):
            im = im.resize((2048, 1152), Image.LANCZOS)
        im = im.crop((0, 0, 2048, min(1152, crop_h)))
        if im.height < crop_h:  # pad the floor with its last rows
            pad = Image.new("RGB", (2048, crop_h))
            pad.paste(im, (0, 0))
            last = im.crop((0, im.height - 1, 2048, im.height)).resize((2048, crop_h - im.height))
            pad.paste(last, (0, im.height))
            im = pad
        im = im.resize((int(round(2048 * s)), H2), Image.LANCZOS)
        imgs[st] = np.asarray(im)
    cols = column_map(imgs["lit"].shape[1], W2, bands)
    for st, a in imgs.items():
        out = Image.fromarray(remap(a, cols))
        q2 = quant(out, COLORS2)
        q2.save(OUT2 / f"scenery_lt_{rid}_{st}.png")
        q1 = quant(out.resize((world_w, BG_H), Image.BOX), COLORS1)
        q1.save(OUT1 / f"lt_{rid}_{st}.png")
    print(rid, "scale", round(s, 3), "src w", imgs["lit"].shape[1], "->", W2)


# ── props ──
# id -> (1x height of the closed state, frames); order = left to right on the sheets
PROPS = [("wardrobe", 66, 2), ("counter", 40, 1), ("safe", 32, 2), ("fusebox", 26, 2), ("radio", 22, 1), ("calendar", 20, 1), ("switch", 9, 1)]
# props_open has the objects touching: cut columns in its own (2096 wide) pixels
OPEN_CUTS = [0, 412, 880, 1210, 1486, 1662, 1950, 99999]
# the radio's antenna pokes up behind the open fuse-box door: erase it (x0, y0, x1, y1)
OPEN_ERASE = [(1430, 0, 1486, 628)]


def fg_mask(a: np.ndarray) -> np.ndarray:
    r, g, b = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int)
    bg = (r > 150) & (b > 150) & (g < 120) & (r - g > 70) & (b - g > 70)
    m = ndimage.binary_opening(~bg, iterations=2)
    return m


def objects_closed(a: np.ndarray) -> list[tuple[int, int, int, int]]:
    m = fg_mask(a)
    lab, _ = ndimage.label(m)
    boxes = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        if (lab[sl] == i + 1).sum() > 3000:
            boxes.append((sl[1].start, sl[0].start, sl[1].stop, sl[0].stop))
    return sorted(boxes)


def objects_open(a: np.ndarray) -> list[tuple[int, int, int, int]]:
    m = fg_mask(a)
    for x0, y0, x1, y1 in OPEN_ERASE:
        m[y0:y1, x0:x1] = False
    boxes = []
    for x0, x1 in zip(OPEN_CUTS[:-1], OPEN_CUTS[1:]):
        x1 = min(x1, a.shape[1])
        sub = m[:, x0:x1]
        ys, xs = np.nonzero(sub)
        boxes.append((x0 + xs.min(), ys.min(), x0 + xs.max() + 1, ys.max() + 1))
    return boxes


def cut(im: Image.Image, box, mask_full: np.ndarray) -> Image.Image:
    x0, y0, x1, y1 = box
    rgba = im.crop(box).convert("RGBA")
    a = np.asarray(rgba).copy()
    a[..., 3] = np.where(mask_full[y0:y1, x0:x1], 255, 0)
    return Image.fromarray(a)


def to_px(im: Image.Image, w: int, h: int) -> Image.Image:
    """Resize RGBA, hard alpha, limited palette."""
    r = im.resize((w, h), Image.LANCZOS)
    a = np.asarray(r).copy()
    alpha = a[..., 3] > 140
    rgb = Image.fromarray(a[..., :3])
    q = np.asarray(quant(rgb, 32)).copy()
    out = np.zeros((h, w, 4), np.uint8)
    out[..., :3] = q
    out[..., 3] = np.where(alpha, 255, 0)
    return Image.fromarray(out)


def build_props() -> list[tuple[str, int, int]]:
    c_im = Image.open(RAW / "props.jpg").convert("RGB")
    o_im = Image.open(RAW / "props_open.jpg").convert("RGB")
    c_a, o_a = np.asarray(c_im), np.asarray(o_im)
    c_boxes, o_boxes = objects_closed(c_a), objects_open(o_a)
    assert len(c_boxes) == len(PROPS), c_boxes
    c_m, o_m = fg_mask(c_a), fg_mask(o_a)
    for x0, y0, x1, y1 in OPEN_ERASE:
        o_m[y0:y1, x0:x1] = False
    # the edit came back at a slightly different size: scale its pixels to the closed sheet's
    o_k = c_im.width / o_im.width
    sizes = []
    for (pid, h1, frames), cb, ob in zip(PROPS, c_boxes, o_boxes):
        k = (h1 * 2) / (cb[3] - cb[1])  # src px -> 2x px
        parts = [cut(c_im, cb, c_m)]
        if frames > 1:
            parts.append(cut(o_im, ob, o_m))
        dims = []
        for i, p in enumerate(parts):
            kk = k * (o_k if i == 1 else 1)
            dims.append((max(1, round(p.width * kk)), max(1, round(p.height * kk))))
        fw2 = max(d[0] for d in dims)
        fh2 = max(d[1] for d in dims)
        fw2 += fw2 % 2
        fh2 += fh2 % 2
        sheet2 = Image.new("RGBA", (fw2 * frames, fh2))
        for i, (p, d) in enumerate(zip(parts, dims)):
            px = to_px(p, *d)
            sheet2.paste(px, (i * fw2 + (fw2 - d[0]) // 2, fh2 - d[1]), px)
        sheet2.save(OUT2 / f"prop_lt_{pid}.png")
        sheet1 = sheet2.resize((sheet2.width // 2, sheet2.height // 2), Image.NEAREST)
        sheet1.save(OUTP / f"prop_lt_{pid}.png")
        sizes.append((f"lt_{pid}", fw2 // 2, fh2 // 2))
        print("prop", pid, fw2 // 2, fh2 // 2, frames)
    return sizes


if __name__ == "__main__":
    for rid, (w, f, bands) in ROOMS.items():
        build_room(rid, w, f, bands)
    print(build_props())
