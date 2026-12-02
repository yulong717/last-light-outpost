"""128 stage 5d: signs at 2x. Sign boards are re-painted by build_signs.py's procedural styles at 2x size (finer
rivets, rust and grime); the 16x16 icon maps and the awnings (fixed stripe / scallop pixel geometry) are 2x nearest.

  python tools/art/ai/build_hires_signs.py      # -> public/assets/sprites/hires/{sign,vsign,awning}_*.png, sign_icons.png
"""
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import build_signs as bs  # noqa: E402

K = 2
OUT = bs.ROOT / "public/assets/sprites/hires"
for si, st in enumerate(bs.H_STYLES):
    for w in bs.H_WIDTHS:
        bs.sign_sheet(st, w * K, 24 * K, 1000 + si * 37 + w).save(OUT / f"sign_{st}_{w}.png")
for si, st in enumerate(bs.V_STYLES):
    for (w, h) in bs.V_SIZES:
        bs.sign_sheet(st, w * K, h * K, 2000 + si * 37 + w, vertical=True).save(OUT / f"vsign_{st}_{w}.png")
src = bs.OUT
for p in [src / "sign_icons.png", *sorted(src.glob("awning_*.png"))]:
    im = Image.open(p)
    im.resize((im.width * K, im.height * K), Image.NEAREST).save(OUT / p.name)
print("signs x2 ->", OUT)
