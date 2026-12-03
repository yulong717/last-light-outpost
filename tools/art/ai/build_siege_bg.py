"""圍困救援（SiegeScene）背景：Meta AI 正式圖（矩陣左欄：粗外框、髒舊、冷藍配暖窗光）。

  python tools/art/ai/build_siege_bg.py [raw 資料夾]
  # -> public/assets/sprites/scenery/siege_*.png（1 倍）與 public/assets/sprites/hires/scenery_siege_*.png（2 倍）

原圖（不進 git）：/mnt/project-files/game/siege-bg/raw/ 的 street_night、bus_side、store_night（1600 寬）。
- street：整張縮成 640×360。
- bus：洋紅底與下方紫色地面影去背，裁到車身；車窗的純黑挖空（車裡的司機畫在後面）。
- store：裁掉外圍黑框；左邊玻璃門、右邊整面玻璃、後牆兩扇高窗的純黑挖空（外面的屍群從洞裡看得到）。
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[3]
RAW = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/mnt/project-files/game/siege-bg/raw")
OUT1 = REPO / "public/assets/sprites/scenery"
OUT2 = REPO / "public/assets/sprites/hires"

# 便利店：黑框裡面的房間（原圖座標），以及要挖空的玻璃／窗（原圖座標，只挖其中夠暗的像素）
STORE_BOX = (112, 112, 1488, 798)
STORE_HOLES = [(118, 280, 250, 790), (1216, 260, 1486, 790), (410, 300, 520, 410), (996, 300, 1106, 410)]
STORE_W = 480  # 邏輯寬（640 畫面裡 80..560）
BUS_W = 344  # 邏輯寬（148..492）
HOLE_LUM = 30
COLORS = 48


def quant(img: Image.Image, k: int = COLORS) -> Image.Image:
    """限色（保留透明）：不透明的像素做中位切割，透明的維持透明"""
    rgba = img.convert("RGBA")
    a = np.asarray(rgba)[:, :, 3]
    q = rgba.convert("RGB").quantize(k, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    out = np.dstack([np.asarray(q), np.where(a > 127, 255, 0)]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def magenta_key(a: np.ndarray) -> np.ndarray:
    """洋紅底與洋紅系的陰影（JPEG 壓過邊緣會髒）：r、b 都明顯大於 g"""
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    return (r - g > 60) & (b - g > 50) & (np.abs(r - b) < 90)


def save(img: Image.Image, name: str, w: int) -> None:
    for K, d, prefix in ((1, OUT1, ""), (2, OUT2, "scenery_")):
        h = round(img.height * w * K / img.width)
        s = img.resize((w * K, h), Image.BOX)
        # 縮圖後的半透明邊：一律二值化
        q = quant(s)
        q.save(d / f"{prefix}{name}.png")
        print(prefix + name, q.size)


def holes(img: Image.Image, rects, lum=HOLE_LUM) -> Image.Image:
    a = np.asarray(img.convert("RGBA")).copy()
    l = a[:, :, :3].astype(int).mean(2)
    for x0, y0, x1, y1 in rects:
        sub = l[y0:y1, x0:x1] < lum
        a[y0:y1, x0:x1, 3][sub] = 0
    return Image.fromarray(a, "RGBA")


def street():
    im = Image.open(RAW / "street_night.png").convert("RGB")
    save(im, "siege_street", 640)


def bus():
    a = np.asarray(Image.open(RAW / "bus_side.png").convert("RGBA")).copy()
    key = magenta_key(a[:, :, :3].astype(int))
    a[:, :, 3][key] = 0
    ys, xs = np.where(a[:, :, 3] > 0)
    im = Image.fromarray(a, "RGBA").crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    # 車窗：上半部（車窗帶）裡夠暗的像素挖空
    h = im.height
    im = holes(im, [(0, int(h * 0.1), im.width, int(h * 0.55))], 26)
    save(im, "siege_bus", BUS_W)


# 地板延伸：圖裡的地板只到腳下一點點，畫面下緣還有一段，把後牆腳以下的地板帶往下拉長（越前面越暗）
FLOOR_FROM = 734
FLOOR_STRETCH = 3.3


def store():
    im = Image.open(RAW / "store_night.png").convert("RGBA")
    im = holes(im, STORE_HOLES).crop(STORE_BOX)
    y0 = FLOOR_FROM - STORE_BOX[1]
    strip = im.crop((0, y0, im.width, im.height))
    tall = strip.resize((im.width, round(strip.height * FLOOR_STRETCH)), Image.NEAREST)
    a = np.asarray(tall).astype(float)
    shade = np.linspace(1, 0.55, a.shape[0])[:, None, None]
    a[:, :, :3] *= shade
    out = Image.new("RGBA", (im.width, y0 + tall.height))
    out.paste(im.crop((0, 0, im.width, y0)), (0, 0))
    out.paste(Image.fromarray(a.astype(np.uint8), "RGBA"), (0, y0))
    save(out, "siege_store", STORE_W)


if __name__ == "__main__":
    street()
    bus()
    store()
