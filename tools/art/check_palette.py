#!/usr/bin/env python3
"""美術色數／尺寸自動檢查（docs/ART_STYLE_SPEC.md §2.2 分級目標）。

量測主要影格表每一格的不透明色數與尺寸，輸出報告；超標、影格表寬
超過 WebGL 上限 8192、尺寸不是影格整數倍時警告。

用法：
    python3 tools/art/check_palette.py            # 報告（超標只警告，exit 0）
    python3 tools/art/check_palette.py --strict   # 有超標就 exit 1（CI／驗收用）
    python3 tools/art/check_palette.py --json     # 機器可讀輸出

色數定義：alpha > 10 的像素的相異 RGB 數（透明像素不算）。
分級目標依 2026-12-16 實測訂定（見 ART_STYLE_SPEC §2.2），改目標先改文件再改這裡。
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SPRITES = ROOT / "public" / "assets" / "sprites"
MAX_TEXTURE = 8192

# (相對路徑, 影格寬, 影格高, 每格色數上限, 類別)
# hires 是 128 版（影格 128×128，顯示縮回 64）；64 版是 ?hires=0 的退回版。
SHEETS: list[tuple[str, int, int, int, str]] = [
    # 霧屍：一般／巨屍程式換色底圖 ≤16；跑屍 2026-12-16 量化到全表 16 色
    ("zombie_basic.png", 64, 64, 16, "霧屍"),
    ("hires/zombie_basic.png", 128, 128, 16, "霧屍"),
    ("zombie_brute.png", 72, 72, 16, "霧屍"),
    ("hires/zombie_brute.png", 144, 144, 16, "霧屍"),
    ("zombie_runner.png", 64, 64, 16, "霧屍"),
    ("hires/zombie_runner.png", 128, 128, 16, "霧屍"),
    # 隊員底圖：64 版 ≤16（實測 14）；hires 18 人共用一表，量化後全表 ≤28、每格 ≤24
    ("crew_bases.png", 64, 64, 16, "隊員底圖"),
    ("hires/crew_bases.png", 128, 128, 24, "隊員底圖"),
    # 主角 AI 影格（hires）：阿凱 ≤32、好運姐 ≤48（實測訂定，見規格 §2.2）
    ("hires/akai_walk.png", 128, 128, 32, "主角"),
    ("hires/akai_run.png", 128, 128, 32, "主角"),
    ("hires/akai_hit.png", 128, 128, 32, "主角"),
    ("hires/akai_death.png", 128, 128, 32, "主角"),
    ("hires/akai_ready_idle.png", 128, 128, 32, "主角"),
    ("hires/akai_ready_walk.png", 128, 128, 32, "主角"),
    ("hires/akai_grip_swing.png", 128, 128, 32, "主角"),
    ("hires/akai_grip_stab.png", 128, 128, 32, "主角"),
    ("hires/akai_grip_chop.png", 128, 128, 32, "主角"),
    ("hires/lucky_idle.png", 128, 128, 48, "主角"),
    ("hires/lucky_walk.png", 128, 128, 48, "主角"),
    ("hires/lucky_crouch_walk.png", 128, 128, 48, "主角"),
    ("hires/lucky_hit.png", 128, 128, 48, "主角"),
    ("hires/lucky_death.png", 128, 128, 48, "主角"),
    ("hires/lucky_hide.png", 128, 128, 48, "主角"),
    ("hires/lucky_stab.png", 128, 128, 48, "主角"),
    ("hires/lucky_gun.png", 128, 128, 48, "主角"),
    ("hires/lucky_gun_walk.png", 128, 128, 48, "主角"),
]


def measure(path: Path, fw: int, fh: int) -> dict:
    im = Image.open(path).convert("RGBA")
    cols = im.width // fw
    rows = im.height // fh
    counts: list[int] = []
    heights: list[int] = []
    for r in range(rows):
        for c in range(cols):
            fr = im.crop((c * fw, r * fh, (c + 1) * fw, (r + 1) * fh))
            data = list(fr.getdata())
            counts.append(len({px[:3] for px in data if px[3] > 10}))
            ys = [i // fw for i, px in enumerate(data) if px[3] > 10]
            heights.append(max(ys) - min(ys) + 1 if ys else 0)
    opaque = {px[:3] for px in im.getdata() if px[3] > 10}
    return {
        "size": [im.width, im.height],
        "frames": cols * rows,
        "frame": [fw, fh],
        "colors_min": min(counts) if counts else 0,
        "colors_max": max(counts) if counts else 0,
        "colors_avg": round(sum(counts) / len(counts), 1) if counts else 0,
        "colors_total": len(opaque),
        "content_h_max": max(heights) if heights else 0,
        "ragged": im.width % fw != 0 or im.height % fh != 0,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--strict", action="store_true", help="有超標／警告時 exit 1")
    ap.add_argument("--json", action="store_true", help="輸出 JSON")
    args = ap.parse_args()

    rows = []
    problems = 0
    for rel, fw, fh, limit, cat in SHEETS:
        path = SPRITES / rel
        if not path.exists():
            rows.append({"file": rel, "category": cat, "missing": True})
            problems += 1
            continue
        m = measure(path, fw, fh)
        warns = []
        if m["colors_max"] > limit:
            warns.append(f"每格色數 {m['colors_max']} > 上限 {limit}")
        if m["size"][0] > MAX_TEXTURE or m["size"][1] > MAX_TEXTURE:
            # 已知且執行期已折列打包（HiResAssets.wrapOversizedSheet），只提示不算超標
            warns.append(f"影格表 {m['size'][0]}×{m['size'][1]} 超過 {MAX_TEXTURE}（執行期折列，見 HiResAssets）")
            problems -= 1
        if m["ragged"]:
            warns.append("尺寸不是影格整數倍")
        problems += len(warns)
        rows.append({"file": rel, "category": cat, "limit": limit, "warns": warns, **m})

    if args.json:
        print(json.dumps(rows, ensure_ascii=False, indent=1))
    else:
        print(f"{'檔案':38} {'類別':8} {'尺寸':12} {'格數':>4} {'每格色數 min/avg/max':>22} {'全表':>5} {'上限':>4}  結果")
        for r in rows:
            if r.get("missing"):
                print(f"{r['file']:38} {r['category']:8} 檔案不存在 ⚠")
                continue
            size = f"{r['size'][0]}×{r['size'][1]}"
            per = f"{r['colors_min']}/{r['colors_avg']}/{r['colors_max']}"
            result = "⚠ " + "；".join(r["warns"]) if r["warns"] else "✓"
            print(f"{r['file']:38} {r['category']:8} {size:12} {r['frames']:>4} {per:>22} {r['colors_total']:>5} {r['limit']:>4}  {result}")
        print(f"\n共 {len(rows)} 張影格表，{problems} 個超標（⚠ 折列提示不計）。")
    return 1 if (args.strict and problems) else 0


if __name__ == "__main__":
    sys.exit(main())
