"""武器展示圖（軍械庫陳列牆、詳細頁大圖、身上欄）：Meta AI 畫風 2（厚塗像素、舊化金屬、冷藍輪廓光）。

  python tools/art/ai/build_weapon_display.py [原圖資料夾]   # 預設 art/meta/raw/weapons01
  -> public/assets/sprites/weapons/display/wpn_<id>_disp.png  牆上用（邏輯尺寸 = 1 倍貼圖 2 倍，貼圖再 2 倍密度）
     public/assets/sprites/weapons/display/wpn_<id>_big.png   詳細頁展示框用（邏輯寬 = 1 倍貼圖 4 倍，上限 176×40）
     docs/screenshots/armory/weapons_display_sheet.png          總覽

原圖（不進 git）：long.jpg（5 把長槍，2×3 格）、small.jpg（MP5／雙管／十字弓／M1911／左輪）、melee.jpg（5 把近戰）。
每張洋紅底，依連通區塊切出每把武器；顯示尺寸以遊戲裡 1 倍貼圖的寬為準（json 的 width），高度照原圖比例。
貼圖一律 2 倍密度：遊戲裡以 setDisplaySize(寬/2, 高/2) 顯示。
"""
from __future__ import annotations

import json
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
RAW = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "art/meta/raw/weapons01"
OUT = ROOT / "public/assets/sprites/weapons/display"
SHEET = ROOT / "docs/screenshots/armory/weapons_display_sheet.png"
OL = (18, 17, 16)

# 每張原圖裡的武器，依「由上到下、由左到右」的連通區塊順序
SHEETS = {
    "long": ["ak47", "m4a1", "m1014", "m249", "barrett"],
    "small": ["mp5", "coach", "crossbow", "m1911", "python"],
    "melee": ["knife", "machete", "bat", "axe", "katana"],
}
MELEE = {"knife", "machete", "bat", "axe", "katana"}
# 近戰在牆上刀刃朝上直掛，長度另外定（邏輯 px），不然武士刀放不進格子
MELEE_WALL_LEN = {"knife": 28, "machete": 40, "bat": 44, "axe": 44, "katana": 50}
BIG_MAX = (176, 40)


def logical_width(wid: str) -> int:
    d = ROOT / "public/assets/sprites/weapons"
    f = d / (f"wpn_{wid}_body.json" if wid in MELEE else f"gun_{wid}.json")
    return int(json.loads(f.read_text(encoding="utf8"))["width"])


def bg_mask(a: np.ndarray) -> np.ndarray:
    r, g, b = (a[..., i].astype(int) for i in range(3))
    return (r > 110) & (b > 110) & (g < 0.55 * np.minimum(r, b))


def components(fg: np.ndarray, k: int = 4, minpx: int = 120) -> tuple[list[tuple[int, int, int, int, int]], np.ndarray]:
    """連通區塊（先縮 k 倍算）：回傳 [(x0, y0, x1, y1, 編號)] 與放大回原尺寸的編號圖。"""
    h, w = fg.shape
    m = fg[: h // k * k, : w // k * k].reshape(h // k, k, w // k, k).mean((1, 3)) > 0.3
    H, W = m.shape
    lab = np.zeros((H, W), int)
    out = []
    n = 0
    for y in range(H):
        for x in range(W):
            if not m[y, x] or lab[y, x]:
                continue
            n += 1
            q = deque([(y, x)])
            lab[y, x] = n
            ys, xs = [], []
            while q:
                cy, cx = q.popleft()
                ys.append(cy)
                xs.append(cx)
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < H and 0 <= nx < W and m[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = n
                            q.append((ny, nx))
            if len(ys) >= minpx:
                out.append((min(xs) * k, min(ys) * k, (max(xs) + 1) * k, (max(ys) + 1) * k, n))
    # 由上到下分列（列高一半以內算同一列），列內由左到右
    out.sort(key=lambda c: c[1])
    rows: list[list[tuple[int, int, int, int, int]]] = []
    for c in out:
        if rows and c[1] < rows[-1][0][3] - (rows[-1][0][3] - rows[-1][0][1]) // 2:
            rows[-1].append(c)
        else:
            rows.append([c])
    full = np.zeros(fg.shape, int)
    full[: H * k, : W * k] = np.repeat(np.repeat(lab, k, 0), k, 1)
    return [c for r in rows for c in sorted(r)], full


def cutout(a: np.ndarray, box: tuple[int, int, int, int, int], lab: np.ndarray) -> np.ndarray:
    """切出一把武器（只留這個區塊，鄰居伸進來的部分不要）：洋紅底變透明、邊緣去洋紅溢色。
    回傳 RGBA float（0..1，已預乘）。"""
    x0, y0, x1, y1, n = box
    p = 6
    sl = (slice(max(0, y0 - p), y1 + p), slice(max(0, x0 - p), x1 + p))
    c = a[sl][..., :3].astype(np.float32) / 255
    mine = lab[sl] == n
    # 區塊編號圖是縮圖算的，邊緣往外放 6 px 再和前景取交集
    grow = mine.copy()
    for _ in range(6):
        grow |= np.roll(grow, 1, 0) | np.roll(grow, -1, 0) | np.roll(grow, 1, 1) | np.roll(grow, -1, 1)
    fg = ~bg_mask((c * 255).astype(np.uint8)) & grow
    # 邊緣往內收 1 px：吃掉洋紅混色的那圈
    core = fg & np.roll(fg, 1, 0) & np.roll(fg, -1, 0) & np.roll(fg, 1, 1) & np.roll(fg, -1, 1)
    alpha = core.astype(np.float32)
    # 去溢色：偏洋紅（紅、藍都比綠高很多）的像素把紅藍壓回綠附近
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    pink = np.clip((np.minimum(r, b) - g - 0.08) / 0.3, 0, 1)
    c[..., 0] = r - pink * (r - np.maximum(g, b * 0.6))
    c[..., 2] = b - pink * (b - np.maximum(g, r * 0.6))
    ys, xs = np.nonzero(alpha)
    c = c[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]
    alpha = alpha[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]
    return np.dstack([c * alpha[..., None], alpha])


def shrink(pm: np.ndarray, w: int, h: int, colors: int = 28) -> np.ndarray:
    """預乘 RGBA 縮到 w×h（面積平均），alpha 二值化、限色、加 1 px 外框。輸出 (h+2)×(w+2) RGBA uint8。"""
    im = Image.fromarray((pm * 255).astype(np.uint8), "RGBA")
    # 先用 BOX 縮到 2 倍再 LANCZOS 到目標：細節保留、不起振鈴
    im = im.resize((w * 2, h * 2), Image.BOX).resize((w, h), Image.LANCZOS)
    s = np.array(im).astype(np.float32) / 255
    a = s[..., 3]
    op = a >= 0.45
    rgb = np.where(op[..., None], s[..., :3] / np.maximum(a[..., None], 1e-3), 0)
    rgb = np.clip(rgb, 0, 1)
    # 限色（只算不透明像素）
    q = Image.fromarray((rgb * 255).astype(np.uint8), "RGB").quantize(colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    rgb_q = np.array(q.convert("RGB"))
    out = np.zeros((h + 2, w + 2, 4), np.uint8)
    out[1:-1, 1:-1, :3] = rgb_q
    m = np.zeros((h + 2, w + 2), bool)
    m[1:-1, 1:-1] = op
    out[m, 3] = 255
    ring = (np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)) & ~m
    out[ring, :3] = OL
    out[ring, 3] = 255
    return out


def fit(pm: np.ndarray, lw: float, max_h: float | None = None) -> tuple[int, int]:
    """邏輯寬 lw（可再被高度上限壓）→ 2 倍密度貼圖內容尺寸（不含外框）。"""
    h0, w0 = pm.shape[:2]
    w = lw * 2
    h = w * h0 / w0
    if max_h and h > max_h * 2:
        h = max_h * 2
        w = h * w0 / h0
    return max(4, round(w) - 2), max(3, round(h) - 2)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    made: list[tuple[str, Image.Image, Image.Image]] = []
    for sheet, ids in SHEETS.items():
        src = RAW / f"{sheet}.jpg"
        if not src.exists():
            print("skip", src)
            continue
        a = np.array(Image.open(src).convert("RGB"))
        boxes, lab = components(~bg_mask(a))
        if len(boxes) != len(ids):
            raise SystemExit(f"{sheet}: 找到 {len(boxes)} 塊，預期 {len(ids)}：{boxes}")
        for wid, box in zip(ids, boxes):
            pm = cutout(a, box, lab)
            w1 = logical_width(wid)
            wall_w = MELEE_WALL_LEN[wid] if wid in MELEE else w1 * 2
            disp = shrink(pm, *fit(pm, wall_w, 26))
            big = shrink(pm, *fit(pm, min(w1 * 4, BIG_MAX[0]), BIG_MAX[1]), colors=40)
            Image.fromarray(disp, "RGBA").save(OUT / f"wpn_{wid}_disp.png")
            Image.fromarray(big, "RGBA").save(OUT / f"wpn_{wid}_big.png")
            made.append((wid, Image.fromarray(disp, "RGBA"), Image.fromarray(big, "RGBA")))
            print(wid, "disp", disp.shape[1], disp.shape[0], "big", big.shape[1], big.shape[0])
    sheet_png(made)


def sheet_png(made) -> None:
    """總覽：舊 2 倍貼圖｜新牆上｜新大圖，各放大 2 倍並排。"""
    font = None
    for f in ["/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", "C:/Windows/Fonts/msjh.ttc"]:
        if Path(f).exists():
            font = ImageFont.truetype(f, 16)
            break
    rows = []
    for wid, disp, big in made:
        old_p = ROOT / "public/assets/sprites/hires" / f"wpn_{wid}_body.png"
        old = Image.open(old_p).convert("RGBA") if old_p.exists() else Image.new("RGBA", (1, 1))
        rows.append((wid, [old, disp, big]))
    k = 2
    colw = [max(r[1][i].width for r in rows) * k + 24 for i in range(3)]
    H = sum(max(im.height for im in r[1]) * k + 12 for r in rows) + 36
    W = 90 + sum(colw)
    s = Image.new("RGBA", (W, H), (43, 47, 54, 255))
    d = ImageDraw.Draw(s)
    for i, t in enumerate(["舊 128（程式畫）", "新：牆上", "新：詳細頁大圖"]):
        d.text((90 + sum(colw[:i]) + 6, 8), t, fill=(245, 215, 110), font=font)
    y = 36
    for wid, ims in rows:
        rh = max(im.height for im in ims) * k
        d.text((8, y + rh // 2 - 8), wid, fill=(208, 212, 218), font=font)
        for i, im in enumerate(ims):
            big = im.resize((im.width * k, im.height * k), Image.NEAREST)
            s.alpha_composite(big, (90 + sum(colw[:i]) + 6, y + (rh - big.height) // 2))
        y += rh + 12
    SHEET.parent.mkdir(parents=True, exist_ok=True)
    s.save(SHEET)
    print("sheet", SHEET)


if __name__ == "__main__":
    main()
