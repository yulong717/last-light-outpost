"""public/assets/sprites/hires/ の 2 倍素材 -> src/render/hiresManifest.ts（手で書いた阿凱・霧屍以外の画像と影格表）。

  python tools/hires/gen_manifest.py
"""
import re
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parents[2]
D = REPO / "public/assets/sprites/hires"
boot = (REPO / "src/scenes/BootScene.ts").read_text(encoding="utf8")
pa = (REPO / "src/art/PropArt.ts").read_text(encoding="utf8")
prop_art = {m[0]: (int(m[1]), int(m[2])) for m in re.findall(r"^  (\w+): \{\s*\n\s*w: (\d+),\s*\n\s*h: (\d+),", pa, re.M)}
ba = (REPO / "src/art/BuildingArt.ts").read_text(encoding="utf8")
bld = {m[0]: (int(m[1]), int(m[2])) for m in re.findall(r"sheet\(scene, '(bld_\w+)', (\d+), (\d+),", ba)}
props = {m[0]: (int(m[1]), int(m[2])) for m in re.findall(r"\['(\w+)', (\d+), (\d+)\]", boot[boot.index("NEW_PROPS"):boot.index("];", boot.index("NEW_PROPS"))])}
HAND = re.findall(r"\['(\w+)', \d+, \d+, (?:true|false)\]", (REPO / "src/render/HiResAssets.ts").read_text(encoding="utf8"))
HAND += re.findall(r"^  '(\w+)',$", (REPO / "src/render/HiResAssets.ts").read_text(encoding="utf8"), re.M)
images, sheets = [], []
for p in sorted(D.glob("*.png")):
    k = p.stem
    if k in HAND:
        continue
    if k.startswith("prop_") and k[5:] in props:
        sheets.append((k, *props[k[5:]]))
    elif k.startswith("prop_") and k[5:] in prop_art:
        sheets.append((k, *prop_art[k[5:]]))
    elif k in bld:
        sheets.append((k, *bld[k]))
    elif k == "barricade" or k.startswith("barricade_"):
        sheets.append((k, 28, 56))
    elif k.startswith("sign_") and k != "sign_icons":
        sheets.append((k, int(k.rsplit("_", 1)[1]), 24))
    elif k.startswith("vsign_"):
        w = int(k.rsplit("_", 1)[1])
        sheets.append((k, w, {18: 64, 22: 88}[w]))
    elif k.startswith("animal_"):
        sheets.append((k, *{"dog": (48, 32), "crow": (32, 24), "bear": (80, 56)}[k.split("_")[1]]))
    elif k == "sign_icons":
        sheets.append((k, 16, 16))
    else:
        images.append(k)
out = ["// 自動產生：python tools/hires/gen_manifest.py（public/assets/sprites/hires/ 的 2 倍素材）",
       "export const HIRES_GEN_IMAGES: string[] = [", *[f"  '{k}'," for k in images], "];",
       "/** key、64 版影格寬高 */",
       "export const HIRES_GEN_SHEETS: [string, number, number][] = [", *[f"  ['{k}', {w}, {h}]," for k, w, h in sheets], "];", ""]
(REPO / "src/render/hiresManifest.ts").write_text("\n".join(out), encoding="utf8")
print(len(images), "images,", len(sheets), "sheets")
