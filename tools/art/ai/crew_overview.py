"""18 人新底圖總覽：第 1 列原圖、後 3 列遊戲換色版（crew_overview.ts 用 crewPaint 畫）。
輸出 docs/screenshots/art-style/18_crew_sheet.png。在 llo-crew 根目錄跑：
  C:/AI/llo-tools/.venv-art/Scripts/python.exe tools/art/ai/crew_overview.py
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parents[3]
TMP = HERE / "node_modules/.cache/crew_overview"
N = 3


def main():
    TMP.mkdir(parents=True, exist_ok=True)
    b = Image.open(HERE / "public/assets/sprites/crew_bases.png").convert("RGBA")
    m = Image.open(HERE / "public/assets/sprites/crew_bases_regions.png").convert("RGBA")
    (TMP / "bases.bin").write_bytes(np.array(b).tobytes())
    (TMP / "mask.bin").write_bytes(np.array(m).tobytes())
    esb = HERE / "node_modules/esbuild/bin/esbuild"
    subprocess.run(["node", str(esb), str(HERE / "tools/art/ai/crew_overview.ts"), "--bundle", "--platform=node",
                    f"--outfile={TMP / 'ov.js'}", "--log-level=warning"], check=True)
    subprocess.run(["node", str(TMP / "ov.js"), str(TMP), str(b.width), str(b.height), str(N)], check=True)
    p = np.frombuffer((TMP / "painted.bin").read_bytes(), np.uint8).reshape(N * b.height, b.width, 4)
    rows = [b] + [Image.fromarray(p[k * 64:(k + 1) * 64].copy(), "RGBA") for k in range(N)]
    sc, lab = 3, 12
    n = b.width // 64
    out = Image.new("RGBA", (b.width * sc, len(rows) * 64 * sc + lab), (54, 58, 66, 255))
    d = ImageDraw.Draw(out)
    import re
    ids = re.findall(r"id: '(\w+)'", (HERE / "src/data/crewBases.ts").read_text(encoding="utf-8"))
    for i in range(n):
        d.text((i * 64 * sc + 4, 1), ids[i] if i < len(ids) else str(i), fill=(255, 255, 255))
    for j, r in enumerate(rows):
        out.alpha_composite(r.resize((r.width * sc, 64 * sc), Image.NEAREST), (0, lab + j * 64 * sc))
    dst = HERE / "docs/screenshots/art-style/18_crew_sheet.png"
    dst.parent.mkdir(parents=True, exist_ok=True)
    out.save(dst)
    print(dst, (TMP / "painted.txt").read_text())


if __name__ == "__main__":
    sys.exit(main())
