"""compose_actions.py <work>：把 frames_full.py 切好的格排成 128 動作表，寫進 art/lucky/。

<work>/hide、stab、gun 各是一張 Meta 截圖的輸出（見 docs/ai-art/LUCKY128.md）。
開槍的格另外量槍口位置（最右邊的不透明像素，只看上 60%），寫進 art/lucky/lucky_gun.json，
遊戲用它決定子彈、槍口火光從哪裡出來。
"""
import sys, json
from pathlib import Path
import numpy as np
from PIL import Image

work = Path(sys.argv[1])
REPO = Path(__file__).resolve().parents[4]
OUT = REPO / 'art/lucky'


def load(d, i):
    im = Image.open(work / d / f'f{i:02d}.png')
    cx = float(open(work / d / f'f{i:02d}.cx').read())
    return im, cx


def strip(frames, name):
    out = Image.new('RGBA', (128 * len(frames), 128), (0, 0, 0, 0))
    pos = []
    for k, (im, cx) in enumerate(frames):
        x = round(64 - cx); x = min(max(x, 0), 128 - im.width); y = 127 - im.height
        out.alpha_composite(im, (k * 128 + x, y))
        pos.append((x, y))
    out.save(OUT / f'{name}.png')
    return out, pos


strip([load('hide', i) for i in range(4)], 'lucky_hide')
strip([load('stab', i) for i in range(4)], 'lucky_stab')
muzzles = {}
for name, idx in (('lucky_gun', [0, 1, 2, 3]), ('lucky_gun_walk', [4, 5, 6, 7])):
    sheet, _ = strip([load('gun', i) for i in idx], name)
    a = np.asarray(sheet)[..., 3] > 0
    mz = []
    for k in range(len(idx)):
        f = a[:, k * 128:(k + 1) * 128].copy()
        f[int(127 - 0.6 * 116):, :] = False  # 只看肩膀以上（槍在這裡）
        ys, xs = np.nonzero(f)
        x = xs.max()
        y = int(np.median(ys[xs >= x - 1]))
        mz.append([int(x), y])
    muzzles[name] = mz
json.dump(muzzles, open(OUT / 'lucky_gun.json', 'w'))
print(muzzles)
