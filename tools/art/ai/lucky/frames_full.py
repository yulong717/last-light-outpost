"""frames_full.py <dir> <refs> [height=116]

和 frames.py 一樣的後處理，但輸入是一張完整截圖 <dir>/full.(png|jpg)（不用 4 塊拼），
縮放基準改成「第 ref 格（站姿）的高度＝height」，舉手、舉刀那幾格可以比站姿高。
refs 可以每列一個（逗號分隔，「4@114」＝第 4 格那列以第 4 格高 114 為準）：Meta 同一張圖的兩列人物大小常不一樣。
輸出 <dir>/fNN.png（含 1 px 外框）與 fNN.cx（頭與上身重心 x），由 compose_actions.py 排成動作表。
"""
import sys, glob, colorsys
import numpy as np
from PIL import Image
from scipy import ndimage

d = sys.argv[1]; refs = sys.argv[2].split(','); TH = int(sys.argv[3]) if len(sys.argv) > 3 else 116
src = (glob.glob(f'{d}/full.png') + glob.glob(f'{d}/full.jpg'))[0]
a = np.asarray(Image.open(src).convert('RGB')).astype(int)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
fg = ~((r - g > 60) & (b - g > 50))
fg = ndimage.binary_opening(fg, iterations=1)
lab, n = ndimage.label(ndimage.binary_dilation(fg, iterations=3))
H = a.shape[0]
objs = [(s, i + 1) for i, s in enumerate(ndimage.find_objects(lab)) if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > 8000]
# 由上而下分列（列高約 H/列數），列內由左而右
rows = sorted({round(s[0].stop / (H / 4)) for s, _ in objs})
objs.sort(key=lambda t: (rows.index(round(t[0][0].stop / (H / 4))), t[0][1].start))
def row_of(s):
    return rows.index(round(s[0].stop / (H / 4)))
scale_by_row = {}
for rf in refs:
    i, _, hh = rf.partition('@')
    s0 = objs[int(i)][0]
    scale_by_row[row_of(s0)] = (int(hh) if hh else TH) / (s0[0].stop - s0[0].start)
print(src, len(objs), 'figures, scale', {k: round(v, 4) for k, v in scale_by_row.items()})
figs = []
for s, li in objs:
    sc = scale_by_row.get(row_of(s), next(iter(scale_by_row.values())))
    crop = a[s].astype(np.uint8)
    m = ndimage.binary_erosion(fg[s] & (lab[s] == li), iterations=1)
    w = max(1, round(crop.shape[1] * sc)); h = max(1, round(crop.shape[0] * sc))
    pm = np.dstack([crop, (m * 255).astype(np.uint8)]).astype(float); pm[..., :3] *= pm[..., 3:] / 255
    sm = np.asarray(Image.fromarray(pm.astype(np.uint8), 'RGBA').resize((w, h), Image.BOX)).astype(float)
    al = sm[..., 3]; rgb = np.where(al[..., None] > 0, sm[..., :3] * 255 / np.maximum(al[..., None], 1), 0)
    mask = al > 120
    out = rgb.copy()
    for yy, xx in zip(*np.nonzero(mask)):
        hh, l, sat = colorsys.rgb_to_hls(*np.clip(rgb[yy, xx] / 255, 0, 0.996)); sat *= 0.82
        rr, gg, bb = colorsys.hls_to_rgb(hh, l, sat); t = max(0, 0.45 - l) / 0.45 * 0.35
        out[yy, xx] = [(rr * (1 - t) + 0.18 * t) * 255, (gg * (1 - t) + 0.22 * t) * 255, (bb * (1 - t) + 0.32 * t) * 255]
    # 水平基準：上 45%（頭＋上身）的中位數 x（比平均不受伸直的手臂、槍影響）
    top = mask[:int(h * 0.45)]
    ys, xs = np.nonzero(top)
    cx = np.median(xs)
    figs.append((out.clip(0, 255).astype(np.uint8), mask, cx))
allpx = np.concatenate([f[0][f[1]] for f in figs])[None]
pal = Image.fromarray(allpx.astype(np.uint8), 'RGB').quantize(40, method=Image.MEDIANCUT)
for i, (rgb, mask, cx) in enumerate(figs):
    qi = np.asarray(Image.fromarray(rgb, 'RGB').quantize(palette=pal, dither=Image.NONE).convert('RGB'))
    h, w = mask.shape
    pad = np.zeros((h + 2, w + 2, 4), np.uint8); pad[1:-1, 1:-1, :3] = qi; pad[1:-1, 1:-1, 3] = mask * 255
    mk = pad[..., 3] > 0; ring = ndimage.binary_dilation(mk) & ~mk; pad[ring] = [22, 20, 30, 255]
    Image.fromarray(pad, 'RGBA').save(f'{d}/f{i:02d}.png'); open(f'{d}/f{i:02d}.cx', 'w').write(str(cx + 1))
    print(i, pad.shape[1], 'x', pad.shape[0])
