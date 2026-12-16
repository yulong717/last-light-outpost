#!/usr/bin/env python3
"""美術驗收檢查（docs/ART_STYLE_SPEC.md §2／§2.2／§4.3）。

量測全部素材（遮罩 *_regions 與檢查圖 *_check_x4 除外）：
  - 色票歸屬率：不透明像素落在 48 色主色票（插圖類 48+8）的比例
  - 每格／每張色數分級上限（art_common.color_limit）
  - 影格表尺寸 <= 8192（hires/zombie_basic.png 8832 為已知例外，
    執行期 HiResAssets 折列打包，只提示不算超標）
  - 外框覆蓋率抽測：前景類別外框像素中 ink／深色（lum<64）比例
  - 素材尺寸清單（--sizes）

用法：
    python3 tools/art/check_palette.py            # 影格表表＋全素材摘要
    python3 tools/art/check_palette.py --strict   # 有超標就 exit 1（CI／驗收用）
    python3 tools/art/check_palette.py --json     # 機器可讀輸出（逐檔）
    python3 tools/art/check_palette.py --sizes    # 附素材尺寸清單

色數定義：alpha > 10 的像素的相異 RGB 數（透明像素不算）。
對色／描邊／量化用 tools/art/unify_art.py；色票定義 tools/art/palette.json。
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from art_common import (  # noqa: E402
    SELOUT_GROUPS,
    SPRITES,
    color_limit,
    group_of,
    load_palette,
    palette_arrays,
    unique_colors,
)
from unify_art import frame_size, per_frame_max_colors  # noqa: E402

MAX_TEXTURE = 8192
# 已知例外：執行期折列打包（HiResAssets.wrapOversizedSheet），檔案不動
KNOWN_OVERSIZED = {"hires/zombie_basic.png"}

# 主要影格表逐格表（相對路徑, 影格寬, 影格高, 每格色數上限, 類別）
SHEETS: list[tuple[str, int, int, int, str]] = [
    ("zombie_basic.png", 64, 64, 16, "霧屍"),
    ("hires/zombie_basic.png", 128, 128, 16, "霧屍"),
    ("zombie_brute.png", 72, 72, 16, "霧屍"),
    ("hires/zombie_brute.png", 144, 144, 16, "霧屍"),
    ("zombie_runner.png", 64, 64, 16, "霧屍"),
    ("hires/zombie_runner.png", 128, 128, 16, "霧屍"),
    ("crew_bases.png", 64, 64, 16, "隊員底圖"),
    ("hires/crew_bases.png", 128, 128, 24, "隊員底圖"),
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


def measure_sheet(path: Path, fw: int, fh: int) -> dict:
    im = np.array(Image.open(path).convert("RGBA"))
    cols, rows = im.shape[1] // fw, im.shape[0] // fh
    counts, heights = [], []
    for r in range(rows):
        for c in range(cols):
            fr = im[r * fh : (r + 1) * fh, c * fw : (c + 1) * fw]
            op = fr[:, :, 3] > 10
            counts.append(len(unique_colors(fr[op][:, :3])[0]) if op.any() else 0)
            ys = np.nonzero(op.any(axis=1))[0]
            heights.append(int(ys.max() - ys.min() + 1) if len(ys) else 0)
    op = im[:, :, 3] > 10
    return {
        "size": [im.shape[1], im.shape[0]],
        "frames": cols * rows,
        "frame": [fw, fh],
        "colors_min": min(counts) if counts else 0,
        "colors_max": max(counts) if counts else 0,
        "colors_avg": round(sum(counts) / len(counts), 1) if counts else 0,
        "colors_total": len(unique_colors(im[op][:, :3])[0]) if op.any() else 0,
        "content_h_max": max(heights) if heights else 0,
        "ragged": im.shape[1] % fw != 0 or im.shape[0] % fh != 0,
    }


def measure_file(path: Path, rel: str, allowed: set[tuple[int, int, int]], ink: set) -> dict:
    group = group_of(rel)
    im = np.array(Image.open(path).convert("RGBA"))
    op = im[:, :, 3] > 10
    px = im[op][:, :3]
    uniq, cnt, _ = unique_colors(px) if len(px) else (np.zeros((0, 3), np.uint8), np.zeros(0), None)
    in_pal = sum(int(n) for c, n in zip(map(tuple, uniq.tolist()), cnt) if c in allowed)
    fs = frame_size(rel, group, im.shape[1], im.shape[0])
    per_frame = per_frame_max_colors(im, *fs) if fs else len(uniq)
    limit = color_limit(rel, group)
    # 外框覆蓋率（前景類別）：外框像素中 ink 或深色比例
    edge_n = edge_dark = 0
    if group in SELOUT_GROUPS and op.any() and not op.all():
        pad = np.pad(op, 1)
        edge = op & (~pad[:-2, 1:-1] | ~pad[2:, 1:-1] | ~pad[1:-1, :-2] | ~pad[1:-1, 2:])
        lum = im[:, :, :3].astype(float) @ np.array([0.299, 0.587, 0.114])
        edge_n = int(edge.sum())
        edge_dark = int((edge & (lum < 64)).sum())
    warns = []
    if per_frame > limit:
        warns.append(f"每格色數 {per_frame} > 上限 {limit}")
    if im.shape[1] > MAX_TEXTURE or im.shape[0] > MAX_TEXTURE:
        if rel in KNOWN_OVERSIZED:
            warns.append(f"影格表 {im.shape[1]}×{im.shape[0]} > {MAX_TEXTURE}（已知例外：執行期折列，見 HiResAssets）")
        else:
            warns.append(f"尺寸 {im.shape[1]}×{im.shape[0]} 超過 {MAX_TEXTURE}")
    if fs and (im.shape[1] % fs[0] or im.shape[0] % fs[1]):
        warns.append("尺寸不是影格整數倍")
    return {
        "file": rel,
        "group": group,
        "size": [im.shape[1], im.shape[0]],
        "colors": len(uniq),
        "per_frame_max": per_frame,
        "limit": limit,
        "palette_pct": round(100 * in_pal / len(px), 2) if len(px) else 100.0,
        "opaque_px": int(len(px)),
        "in_palette_px": int(in_pal),
        "edge_px": edge_n,
        "edge_dark_px": edge_dark,
        "warns": warns,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--strict", action="store_true", help="有超標／警告時 exit 1（已知折列例外不計）")
    ap.add_argument("--json", action="store_true", help="輸出 JSON（逐檔）")
    ap.add_argument("--sizes", action="store_true", help="附素材尺寸清單")
    args = ap.parse_args()

    pal = load_palette()
    main_rgb, _ = palette_arrays(pal, include_reserved=False)
    all_rgb, _ = palette_arrays(pal, include_reserved=True)
    main_set = {tuple(map(int, c)) for c in main_rgb}
    all_set = {tuple(map(int, c)) for c in all_rgb[:53]}  # 插圖只開放血／火／霧保留色
    ink = {tuple(map(int, c)) for c, e in zip(main_rgb, pal["main"]) if e["family"] == "ink"}

    # 逐檔量測
    rows = []
    for f in sorted(SPRITES.rglob("*.png")):
        rel = str(f.relative_to(SPRITES))
        group = group_of(rel)
        if group == "exclude":
            continue
        # 48+8 標準：角色/霧屍/動物可用保留色（血、火、霧白等），插圖只開放前段保留色
        pal_set = all_set if group == "illus" else set(map(tuple, all_rgb.tolist()))
        rows.append(measure_file(f, rel, pal_set, ink))

    problems = sum(
        1 for r in rows for w in r["warns"] if "已知例外" not in w
    ) + sum(1 for r in rows if r["palette_pct"] < 100.0)

    if args.json:
        print(json.dumps(rows, ensure_ascii=False, indent=1))
        return 1 if (args.strict and problems) else 0

    # 主要影格表
    print(f"{'檔案':38} {'類別':8} {'尺寸':12} {'格數':>4} {'每格色數 min/avg/max':>22} {'全表':>5} {'上限':>4}  結果")
    for rel, fw, fh, limit, cat in SHEETS:
        path = SPRITES / rel
        if not path.exists():
            print(f"{rel:38} {cat:8} 檔案不存在 ⚠")
            continue
        m = measure_sheet(path, fw, fh)
        warns = []
        if m["colors_max"] > limit:
            warns.append(f"每格色數 {m['colors_max']} > 上限 {limit}")
        if m["size"][0] > MAX_TEXTURE or m["size"][1] > MAX_TEXTURE:
            warns.append(f"影格表 {m['size'][0]}×{m['size'][1]} 超過 {MAX_TEXTURE}（執行期折列，見 HiResAssets）")
        if m["ragged"]:
            warns.append("尺寸不是影格整數倍")
        size = f"{m['size'][0]}×{m['size'][1]}"
        per = f"{m['colors_min']}/{m['colors_avg']}/{m['colors_max']}"
        result = "⚠ " + "；".join(warns) if warns else "✓"
        print(f"{rel:38} {cat:8} {size:12} {m['frames']:>4} {per:>22} {m['colors_total']:>5} {limit:>4}  {result}")

    # 全素材摘要（依類別）
    print(f"\n{'類別':10} {'檔案':>5} {'色票歸屬率':>10} {'超標檔':>6} {'外框深色覆蓋':>12} {'最大尺寸':>14}")
    by_group: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        by_group[r["group"]].append(r)
    for group in sorted(by_group):
        rs = by_group[group]
        opaque = sum(r["opaque_px"] for r in rs)
        in_pal = sum(r["in_palette_px"] for r in rs)
        over = sum(1 for r in rs if r["per_frame_max"] > r["limit"])
        edge = sum(r["edge_px"] for r in rs)
        edge_dark = sum(r["edge_dark_px"] for r in rs)
        biggest = max(rs, key=lambda r: r["size"][0] * r["size"][1])
        cov = f"{100 * edge_dark / edge:.1f}%" if edge else "—"
        print(
            f"{group:10} {len(rs):5} {100 * in_pal / opaque:9.2f}% {over:6} {cov:>12} "
            f"{biggest['size'][0]}×{biggest['size'][1]:<6} {biggest['file']}"
        )

    bad = [r for r in rows if r["warns"] or r["palette_pct"] < 100.0]
    if bad:
        print(f"\n⚠ {len(bad)} 張有警告／未完全對色：")
        for r in bad[:40]:
            extra = f"色票歸屬 {r['palette_pct']}%" if r["palette_pct"] < 100.0 else ""
            print(f"  {r['file']}: {'；'.join(r['warns'] + ([extra] if extra else []))}")
        if len(bad) > 40:
            print(f"  …另 {len(bad) - 40} 張（--json 看全部）")
    if args.sizes:
        print("\n素材尺寸清單：")
        for r in rows:
            print(f"  {r['file']:48} {r['size'][0]:5}×{r['size'][1]:<5} {r['group']:10} 色 {r['colors']}")
    print(f"\n共 {len(rows)} 張素材，{problems} 個超標（已知折列例外不計）。")
    return 1 if (args.strict and problems) else 0


if __name__ == "__main__":
    sys.exit(main())
