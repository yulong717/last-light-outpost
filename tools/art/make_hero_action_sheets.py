#!/usr/bin/env python3
"""主角武器動作影格表後處理（批次1）。

輸入：art/ai/out/hero_action/<hero>_raw.webp（圖像生成 4x6 格、洋紅底）
輸出：
  public/assets/sprites/char168/act_<hero>.webp  168 密度格狀 atlas（6 欄 x 4 列）
  public/assets/sprites/hires/act_<hero>.png     2 倍單列
  public/assets/sprites/act_<hero>.png           1 倍單列（?hires=0 降級）
影格邏輯尺寸 96x72，角色高依體型（阿凱/好運姐 56、馬克 60），
腳底中心固定在邏輯 (40, 69)，錨點一致（Player 用 origin 40/96, 69/72）。
同時印出每格槍口估計位置（邏輯座標，相對腳底中心）供 HeroActionArt.ts 使用。
"""
import json
import os
import sys
from collections import deque

from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
HEROES = {"akai": 56, "mark": 60, "lucky": 56}
COLS, ROWS = 4, 6
FW, FH = 96, 72          # 邏輯影格
FOOT_X, FOOT_Y = 40, 69  # 邏輯腳底中心


def chroma_key(im: Image.Image) -> Image.Image:
    """洋紅去背 + 去溢色。"""
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            # 洋紅程度：r、b 高而 g 低
            m = min(r, b) - g
            if m > 90 and r > 120 and b > 120:
                px[x, y] = (0, 0, 0, 0)
            elif m > 35 and r > 90 and b > 90:
                # 邊緣半透明 + 去溢色（壓低 r、b 到接近 g）
                alpha = max(0, 255 - (m - 35) * 4)
                px[x, y] = (min(r, g + 40), g, min(b, g + 40), alpha)
    return im


def components(alpha, w, h):
    """連通元件（4 連通），回傳 [(size, bbox, pixels_set)] 只回 bbox 與大小。"""
    seen = bytearray(w * h)
    comps = []
    for start in range(w * h):
        if seen[start] or alpha[start] < 24:
            continue
        q = deque([start])
        seen[start] = 1
        size = 0
        x0 = x1 = start % w
        y0 = y1 = start // w
        pts = []
        while q:
            i = q.popleft()
            size += 1
            pts.append(i)
            x, y = i % w, i // w
            x0, x1 = min(x0, x), max(x1, x)
            y0, y1 = min(y0, y), max(y1, y)
            for j in (i - 1, i + 1, i - w, i + w):
                if 0 <= j < w * h and not seen[j] and alpha[j] >= 24:
                    if abs((j % w) - x) + abs((j // w) - y) == 1:
                        seen[j] = 1
                        q.append(j)
        comps.append((size, (x0, y0, x1, y1), pts))
    return comps


def clean_cell(cell: Image.Image) -> Image.Image:
    """移除小碎片（飛殼、火花）：只留最大元件與夠大的元件（火光、掉落彈匣）。"""
    w, h = cell.size
    alpha = cell.getchannel("A").tobytes()
    comps = components(alpha, w, h)
    if not comps:
        return cell
    comps.sort(key=lambda c: -c[0])
    keep = set()
    main = comps[0][0]
    for size, bbox, pts in comps:
        # 主體 + 大於主體 2% 的元件（火光/彈匣）保留；小飛殼移除
        # 貼著左緣的小元件是隔壁格火光溢出，一律移除
        if bbox[0] <= 1 and size < main * 0.05:
            continue
        if size >= max(120, main * 0.02):
            keep.update(pts)
    px = cell.load()
    for i in range(w * h):
        if i not in keep and alpha[i] >= 24:
            px[i % w, i // w] = (0, 0, 0, 0)
    return cell


def bbox_of(im: Image.Image):
    return im.getchannel("A").point(lambda a: 255 if a >= 24 else 0).getbbox()


def process(hero: str, char_h: int):
    raw = Image.open(os.path.join(ROOT, "art/ai/out/hero_action", f"{hero}_raw.webp"))
    sheet = chroma_key(raw)
    W, H = sheet.size
    cw, ch = W / COLS, H / ROWS
    cells = []
    for r in range(ROWS):
        for c in range(COLS):
            box = (round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch))
            cells.append(clean_cell(sheet.crop(box)))
    # 以第 0 格（步槍瞄準站姿）bbox 高為角色高基準，全部同倍率
    b0 = bbox_of(cells[0])
    scale = (char_h * 3) / (b0[3] - b0[1])  # 直接縮到 char168 像素（邏輯 x3）
    frames = []
    muzzles = []
    for i, cell in enumerate(cells):
        bb = bbox_of(cell)
        if not bb:
            raise SystemExit(f"{hero} cell {i} empty")
        crop = cell.crop(bb)
        nw = max(1, round(crop.width * scale))
        nh = max(1, round(crop.height * scale))
        crop = crop.resize((nw, nh), Image.LANCZOS)
        frame = Image.new("RGBA", (FW * 3, FH * 3), (0, 0, 0, 0))
        # 腳底對齊：bbox 底 = 腳底；水平用下半身（腿部）重心對齊 FOOT_X，
        # 不受武器長度影響（長矛格和手槍格身體位置一致，不跳位）
        alpha = crop.getchannel("A")
        apx = alpha.load()
        leg_top = round(nh * 0.68)
        sx = sn = 0
        for yy in range(leg_top, nh):
            for xx in range(nw):
                if apx[xx, yy] >= 64:
                    sx += xx
                    sn += 1
        leg_cx = sx / sn if sn else nw / 2
        left = round(FOOT_X * 3 - leg_cx)
        top = FOOT_Y * 3 - nh
        frame.alpha_composite(crop, (left, top))
        frames.append(frame)
        # 槍口估計：右半部、角色肩高附近最右的非火光像素（邏輯座標相對腳底中心）
        muzzles.append(estimate_muzzle(frame, char_h))
    # char168 格狀 atlas 6x4
    atlas = Image.new("RGBA", (FW * 3 * 6, FH * 3 * 4), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        atlas.alpha_composite(f, ((i % 6) * FW * 3, (i // 6) * FH * 3))
    out168 = os.path.join(ROOT, "public/assets/sprites/char168", f"act_{hero}.webp")
    atlas.save(out168, quality=90, method=6)
    # hires 2 倍單列 / base 1 倍單列
    for k, path in [(2, f"public/assets/sprites/hires/act_{hero}.png"),
                    (1, f"public/assets/sprites/act_{hero}.png")]:
        strip = Image.new("RGBA", (FW * k * 24, FH * k), (0, 0, 0, 0))
        for i, f in enumerate(frames):
            strip.alpha_composite(f.resize((FW * k, FH * k), Image.LANCZOS), (i * FW * k, 0))
        strip.save(os.path.join(ROOT, path), optimize=True)
    sizes = {p: os.path.getsize(os.path.join(ROOT, p)) for p in
             [f"public/assets/sprites/char168/act_{hero}.webp",
              f"public/assets/sprites/hires/act_{hero}.png",
              f"public/assets/sprites/act_{hero}.png"]}
    print(hero, {k: f"{v//1024}KB" for k, v in sizes.items()})
    print(hero, "muzzles", json.dumps(muzzles))
    return muzzles


def estimate_muzzle(frame: Image.Image, char_h: int):
    """在肩高帶（腳底往上 char_h*0.62..0.95）找最右不透明像素；火光格會偏右，取捨見註解。"""
    w, h = frame.size
    alpha = frame.getchannel("A")
    px = alpha.load()
    y_top = round((FOOT_Y - char_h * 0.95) * 3)
    y_bot = round((FOOT_Y - char_h * 0.60) * 3)
    best_x, best_y = 0, 0
    for y in range(max(0, y_top), min(h, y_bot)):
        for x in range(w - 1, 0, -1):
            if px[x, y] >= 128:
                if x > best_x:
                    best_x, best_y = x, y
                break
    return [round(best_x / 3 - FOOT_X), round(best_y / 3 - FOOT_Y)]


if __name__ == "__main__":
    heroes = sys.argv[1:] or list(HEROES)
    for hero in heroes:
        process(hero, HEROES[hero])
