"""Hi-res pilot: street background layers at 2x (sky_night, far_city, mid_street, ground_street, shopfront_1..3),
re-downscaled from the same Meta / H3 sources as batch 4 (build_batch04.py); every size and row constant x2.

  python tools/art/ai/build_hires_street.py      # -> art/ai/out/hires/scenery_*.png
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_batch04 as b4  # noqa: E402
import build_pilot as bp  # noqa: E402
import build_props as pr  # noqa: E402

K = 2
OUT = b4.ROOT / "art/ai/out/hires"
SRC = b4.SRC


def sky() -> Image.Image:
    src = Image.open(SRC / "seamless/G1_sky_seamless.png").convert("RGB")
    W, H = 640 * K, 206 * K
    sm = np.array(b4.wrap_resize(src.crop((0, 0, src.width, 600)), (W, H))).astype(np.float64)
    lum = sm.mean(-1)
    det = lum - np.array([np.median(r) for r in lum])[:, None]
    top, hor = np.array((14, 17, 28)), np.array((58, 64, 84))
    t = (np.arange(H) / (H - 1)) ** 1.4
    base = top[None] * (1 - t[:, None]) + hor[None] * t[:, None]
    out = np.clip(base[:, None, :] + (det * 0.55)[..., None] * np.array((0.8, 0.85, 1.0))[None, None], 0, 255)
    img = Image.fromarray(out.astype(np.uint8)).convert("RGBA")
    d = ImageDraw.Draw(img)
    mx, my, r = 500 * K, 42 * K, 12 * K
    for rr, c in ((r + 10 * K, (40, 46, 62)), (r + 5 * K, (52, 58, 76))):
        d.ellipse((mx - rr, my - rr, mx + rr, my + rr), fill=c + (255,))
    d.ellipse((mx - r, my - r, mx + r, my + r), fill=(214, 216, 200, 255))
    d.ellipse((mx - r + 2 * K, my - r + 2 * K, mx + r - K, my + r - K), fill=(232, 232, 216, 255))
    for cx, cy, cr in ((-4, -3, 3), (4, 3, 2), (-2, 6, 2), (5, -5, 1), (-6, 4, 1), (1, -7, 1)):
        d.ellipse((mx + cx * K - cr * K, my + cy * K - cr * K, mx + cx * K + cr * K, my + cy * K + cr * K),
                  fill=(188, 190, 176, 255))
    a = np.array(img)
    yy, xx = np.mgrid[:H, :W]
    cloud = (np.abs(yy - (my + 6 * K + (xx - mx) * 0.04)) < 2.2 * K) & (np.abs(xx - mx) < 34 * K)
    a[cloud, :3] = (a[cloud, :3] * 0.35 + np.array((30, 34, 48)) * 0.65).astype(np.uint8)
    rng = np.random.default_rng(4)
    for _ in range(90):
        x, y = rng.integers(0, W), rng.integers(2, 90 * K)
        if abs(det[y, x]) < 3 and (x - mx) ** 2 + (y - my) ** 2 > (30 * K) ** 2:
            a[y, x, :3] = (150, 156, 176) if rng.random() < 0.7 else (200, 204, 220)
    img = Image.fromarray(a, "RGBA")
    pal = np.concatenate([b4.pal_k(img, 20),
                          np.array([[232, 232, 216], [214, 216, 200], [188, 190, 176], [200, 204, 220]], np.uint8)])
    return b4.quant(img, pal)


def far() -> Image.Image:
    src = Image.open(SRC / "seamless/G1_sky_seamless.png").convert("RGB")
    W = 512 * K
    sm = np.array(b4.wrap_resize(src.crop((0, 560, src.width, 1008)), (W, round(448 * W / src.width)))).astype(float)
    lum = sm.mean(-1)
    h = sm.shape[0]
    alpha = (lum < 150) | (np.arange(h)[:, None] > h - 12 * K)
    for x in range(W):
        col = alpha[:, x]
        top = h - 1
        while top > 0 and col[top - 1]:
            top -= 1
        col[:top] = False
        alpha[:, x] = col
    t = np.clip((lum - 60) / 100, 0, 1)
    lo, hi = np.array((22, 27, 40)), np.array((58, 66, 88))
    rgb = lo[None, None] * (1 - t[..., None]) + hi[None, None] * t[..., None]
    lit = np.random.default_rng(7).random(lum.shape) < 0.002
    lit = lit | np.roll(lit, 1, 1)   # windows are 2x1 at this scale
    rgb[lit & alpha & (np.arange(h)[:, None] < h - 6 * K)] = (150, 128, 70)
    img = np.zeros((206 * K, W, 4), np.uint8)
    img[206 * K - h:, :, :3] = rgb.astype(np.uint8)
    img[206 * K - h:, :, 3] = np.where(alpha, 255, 0)
    im = Image.fromarray(img, "RGBA")
    return b4.quant(im, np.concatenate([b4.pal_k(im, 9), np.array([[150, 128, 70]], np.uint8)]))


def mid() -> Image.Image:
    s = b4.auto_pick_mid()
    obj = pr.key_all(Image.open(b4.canvas_of("mid", s)).convert("RGB"), 0.002)
    x0, y0, x1, y1 = pr.trim_box(obj)
    obj = obj.crop((0, y0, obj.width, y1))
    th = min(150, round(obj.height * 0.36)) * K
    sc = th / obj.height
    small = bp.dark_preserving_resize(obj, (round(obj.width * sc), th), 50, 0.5)
    tile = b4.make_tile(small, 512 * K, 40 * K)
    a = np.array(tile).astype(np.float64)
    op = a[..., 3] > 0
    t = np.clip(a[..., :3].mean(-1) / 120, 0, 1)
    lo, hi = np.array((14, 17, 26)), np.array((40, 46, 62))
    a[..., :3] = lo * (1 - t[..., None]) + hi * t[..., None]
    c = np.zeros((206 * K, 512 * K, 4), np.uint8)
    c[206 * K - a.shape[0]:] = a.clip(0, 255).astype(np.uint8)
    c[206 * K - a.shape[0]:, :, 3] = np.where(op, 255, 0)
    im = Image.fromarray(c, "RGBA")
    return b4.quant(im, b4.pal_k(im, 9))


def ground() -> Image.Image:
    src = Image.open(SRC / "seamless/G3_ground_seamless.png").convert("RGB")
    W2 = src.width // 4 * K
    walk = b4.wrap_resize(src.crop((0, 0, src.width, 186)), (W2, 14 * K))
    curb = b4.wrap_resize(src.crop((0, 186, src.width, 292)), (W2, 6 * K))
    road = b4.wrap_resize(src.crop((0, 296, src.width, src.height)), (W2, 134 * K))
    full = np.concatenate([np.array(walk), np.array(curb), np.array(road)], 0)
    a = np.array(b4.make_tile(Image.fromarray(full).convert("RGBA"), 256 * K, 32 * K)).astype(np.float64)
    H = a.shape[0]
    g = np.ones(H)
    g[:14 * K] = 0.62
    g[14 * K:20 * K] = 0.6
    g[20 * K:] = 0.46 + 0.16 * np.linspace(0, 1, H - 20 * K)
    a[..., :3] = a[..., :3] * g[:, None, None] * np.array((0.96, 0.98, 1.06))[None, None]
    a[19 * K:20 * K, :, :3] = (26, 28, 32)
    my = 20 * K + int((H - 20 * K) * 0.55)
    rng = np.random.default_rng(3)
    for x0 in range(0, 256 * K, 64 * K):
        for x in range(x0 + 4 * K, x0 + 40 * K):
            for y in range(my, my + 3 * K):
                if rng.random() < 0.9:
                    a[y, x, :3] = a[y, x, :3] * 0.2 + np.array((200, 184, 96)) * 0.8
    a[..., 3] = 255
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")
    return b4.quant(im, np.concatenate([b4.pal_k(im, 24), np.array([[176, 162, 88], [140, 128, 74]], np.uint8)]))


def shop(sid: str) -> Image.Image:
    """Same as build_batch04.shop_frame at 2x: sign board rows 202..250, sidewalk rows 412..415."""
    w = b4.SHOPS[sid][0] * K
    s = b4.picks().get(sid) or min((x for x in b4.SEEDS if list(b4.fdir(sid, x).glob("*.png"))),
                                   key=lambda x: b4.shop_score(sid, x))
    obj = pr.key_all(Image.open(b4.canvas_of(sid, s)).convert("RGB"), 0.03)
    small = bp.dark_preserving_resize(obj.crop(pr.trim_box(obj)), (w, 206 * K), 60, 0.45)
    a = np.array(small)
    a[..., 3] = np.where(a[..., 3] > 0, 255, 0)
    # find the board on the 1x version (same thresholds), then remap at 2x
    a1 = np.array(small.resize((w // K, 206), Image.BOX))
    board = b4.find_board(a1, w // K)
    sign = (b4.SIGN_Y[0] * K, b4.SIGN_Y[1] * K)
    if board:
        a = b4.remap_rows(a, ((board[0] - 1) * K, (board[1] + 1) * K), sign, H=206 * K)
    a[..., :3] = (a[..., :3].astype(np.float64) * np.array((0.78, 0.82, 0.92))).clip(0, 255).astype(np.uint8)
    c = np.zeros((208 * K, w, 4), np.uint8)
    c[:206 * K] = a
    c[206 * K:, :, :3] = (74, 76, 80)
    c[206 * K:, :, 3] = 255
    i = int(sid.rsplit("_", 1)[1]) - 1
    sc = np.array(b4.SIGN_COLS[i % len(b4.SIGN_COLS)], np.float64)
    y0, y1 = sign
    if board:
        reg = c[y0 + K:y1 - K, :, :3].astype(np.float64)
        lum = reg.mean(-1)
        flat = lum > np.median(lum[:, w // 4:w - w // 4]) * 0.75
        tint = (lum / max(1.0, np.median(lum)))[..., None] * sc[None, None]
        reg[flat] = tint[flat]
        c[y0 + K:y1 - K, :, :3] = reg.clip(0, 255).astype(np.uint8)
    im = Image.fromarray(c, "RGBA")
    pal = np.concatenate([b4.pal_k(im, 28), np.array([sc, sc * 0.75, (sc * 1.25).clip(0, 255)], np.uint8)])
    q = np.array(b4.quant(im, pal, outline_edges=True))
    if not board:
        x0, x1 = 6 * K, w - 6 * K
        q[y0:y1, x0:x1, :3] = b4.OUTLINE
        q[y0 + K:y1 - K, x0 + K:x1 - K, :3] = sc
    return Image.fromarray(q, "RGBA")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fn in (("sky_night", sky), ("far_city", far), ("mid_street", mid), ("ground_street", ground)):
        im = fn()
        im.save(OUT / f"scenery_{name}.png")
        print(name, im.size)
    for sid in ("shopfront_1", "shopfront_2", "shopfront_3"):
        im = shop(sid)
        im.save(OUT / f"scenery_{sid}.png")
        print(sid, im.size)


if __name__ == "__main__":
    main()
