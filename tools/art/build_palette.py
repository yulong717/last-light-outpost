#!/usr/bin/env python3
"""建立全遊戲主調色盤：48 色灰綠末日主色票＋8 色 UI／特效保留色。

方法（2026-12-16 實測）：統計 public/assets/sprites/ 全部素材的主導色
（依類別正規化權重、Lab 空間加權 k-means 48 群），再以既有風格收斂成
色族色票——不是直接拿群中心，因為夜晚素材的近黑噪色（#000001 之類）
會吃掉一半色票。霧屍換色分區的原色（上衣 #e0dfd7／褲子 #4d7186／
皮膚 #a9ba98 等，ZombieComposer.classify 依 HSV 分區）exact 保留，
確保執行期換色不跨區；四個 ink 是 selout 描邊色（v<0.11，霧屍分區
仍判 outline）。

產出：tools/art/palette.json（後處理腳本讀）＋ src/art/palette.ts
（程式常數；只建檔，程式端要不要改用由程式路決定）。

用法：python3 tools/art/build_palette.py [--no-stats]
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from art_common import ROOT, SPRITES, group_of, hex_to_rgb, rgb_to_lab  # noqa: E402

# (名稱, hex, 色族, 來源說明)
MAIN: list[tuple[str, str, str, str]] = [
    # ink：selout 描邊（鄰近色最暗階的四種色偏，全部 v<0.11）
    ("ink_warm", "#120d0a", "ink", "動物／程式 OUTLINE 常數原色"),
    ("ink", "#121110", "ink", "霧屍／隊員／物件最主導色（全素材第一名）"),
    ("ink_blue", "#0d1219", "ink", "夜色群中心 #0c111b 收斂"),
    ("ink_green", "#0e130e", "ink", "灰綠陰影收斂"),
    # 中性／混凝土
    ("charcoal", "#2a2929", "concrete", "群中心"),
    ("slate_dark", "#1b2028", "concrete", "場景主導色（藍灰陰影）"),
    ("concrete_dark", "#433c34", "concrete", "群中心（暖暗）"),
    ("concrete", "#52524f", "concrete", "群中心"),
    ("concrete_light", "#66665c", "concrete", "群中心"),
    ("stone", "#7e7e75", "concrete", "群中心"),
    # 淺灰／上衣（霧屍上衣分區 s<0.07、v>0.58，三階 exact 保留）
    ("shirt_shadow", "#9c9b94", "shirt", "霧屍上衣暗階原色"),
    ("shirt_mid", "#bfbeb6", "shirt", "霧屍上衣中階原色"),
    ("shirt_light", "#e0dfd7", "shirt", "霧屍上衣亮階原色"),
    # 夜藍／丹寧（褲子分區 hue 165–230、s>0.15，三階 exact 保留）
    ("night_deep", "#0f1c2e", "night", "群中心（夜空深）"),
    ("night", "#162d48", "night", "群中心（夜空）"),
    ("slate_mid", "#46566f", "metal", "場景最主導藍灰（天空雲層／立面陰影，避免吸進丹寧藍）"),
    ("denim_dark", "#233c4d", "denim", "霧屍褲子暗階原色"),
    ("denim", "#375463", "denim", "霧屍褲子中階原色"),
    ("denim_light", "#4d7186", "denim", "霧屍褲子亮階原色"),
    ("steel", "#5c6975", "metal", "群中心（金屬／藍灰）"),
    ("sky_pale", "#7c9aab", "night", "群中心（霧藍高光）"),
    # 灰綠／霧屍皮膚（皮膚分區 hue 70–165、s>=0.07，三階 exact 保留）＋植被
    ("olive_deep", "#262d21", "vegetation", "群中心"),
    ("olive_dark", "#3a5039", "vegetation", "群中心"),
    ("zombie_skin_dark", "#56694e", "zombie_skin", "霧屍皮膚暗階原色"),
    ("zombie_skin", "#7f9370", "zombie_skin", "巨屍皮膚中階原色"),
    ("zombie_skin_light", "#a9ba98", "zombie_skin", "霧屍皮膚亮階原色"),
    ("vegetation", "#436a42", "vegetation", "群中心"),
    ("vegetation_light", "#74a772", "vegetation", "群中心"),
    ("prop_green", "#40883c", "vegetation", "物件主導綠（綠車／植栽，可互動物件飽和）"),
    ("khaki_olive", "#818c60", "vegetation", "群中心（卡其橄欖）"),
    # 皮膚／木頭／沙（暖色階梯，左上光的亮暗靠這組）
    ("wood_dark", "#342720", "wood", "群中心"),
    ("skin_shadow", "#503728", "skin", "群中心"),
    ("wood_mid", "#664f40", "wood", "群中心"),
    ("wood", "#774f35", "wood", "群中心"),
    ("skin_mid", "#aa7051", "skin", "群中心（隊員膚色 #b47959 收斂）"),
    ("skin_light", "#dea880", "skin", "群中心（隊員膚色 #ecb78f 收斂）"),
    ("wood_light", "#9d773d", "wood", "群中心（舊木／黃銅）"),
    ("sand", "#a59e85", "sand", "群中心"),
    ("sand_light", "#d2bb8f", "sand", "群中心"),
    # 酒紅／鏽（好運姐髮色、磚、紅車壓暗後）
    ("wine_dark", "#341a1f", "rust", "群中心（酒紅暗）"),
    ("rust_dark", "#4f2022", "rust", "群中心"),
    ("rust", "#6e2a27", "rust", "群中心"),
    ("brick_red", "#7e3530", "rust", "群中心（主色票最紅，危險物）"),
    ("mauve", "#946f70", "rust", "場景主導灰粉（招牌／牆面）"),
    # 暖光
    ("amber", "#daa339", "warm_light", "群中心（燈箱／路燈）"),
    ("warm_light", "#efcd7e", "warm_light", "群中心（暖光高光）"),
    # 黃昏紫／玻璃青（色相覆蓋，避免紫色被吸進藍或紅）
    ("dusk_purple", "#602e78", "dusk", "場景主導紫（招牌）"),
    ("glass_teal", "#3f6f5e", "glass", "場景青綠收斂（hue 162，不跨霧屍褲子分區）"),
]

RESERVED: list[tuple[str, str, str, str]] = [
    ("blood_dark", "#7a1016", "fx", "插圖血色暗階收斂"),
    ("blood", "#c1272d", "fx", "血紅（插圖 #fe3534 壓到規格飽和內）"),
    ("flame_orange", "#f47a10", "fx", "火光橘（crewLooks 反光橘同值）"),
    ("flame_yellow", "#ffd24a", "fx", "火光黃"),
    ("fog_white", "#f4f6f6", "fx", "霧白"),
    ("hint_yellow", "#e8d850", "ui", "提示黃（ZombieComposer 反光條同值）"),
    ("hp_green", "#58c472", "ui", "UI 血量綠"),
    ("ui_cyan", "#57c8dc", "ui", "UI 提示青"),
]


def pixel_shares() -> dict[str, float]:
    """每個主色票色吸收的不透明像素占比（全部納入素材、最近色 Lab）。"""
    pal_rgb = np.array([hex_to_rgb(h) for _, h, _, _ in MAIN], dtype=np.uint8)
    pal_lab = rgb_to_lab(pal_rgb)
    counts: Counter = Counter()
    total = 0
    for f in sorted(SPRITES.rglob("*.png")):
        rel = str(f.relative_to(SPRITES))
        if group_of(rel) == "exclude":
            continue
        im = np.array(Image.open(f).convert("RGBA"))
        px = im[im[:, :, 3] > 10][:, :3]
        if not len(px):
            continue
        uniq, cnt = np.unique(px, axis=0, return_counts=True)
        lab = rgb_to_lab(uniq)
        nearest = ((lab[:, None, :] - pal_lab[None, :, :]) ** 2).sum(2).argmin(1)
        for idx, n in zip(nearest, cnt):
            counts[int(idx)] += int(n)
        total += len(px)
    return {MAIN[i][0]: round(100 * counts[i] / total, 2) for i in range(len(MAIN))}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--no-stats", action="store_true", help="不重算像素占比（沿用既有 palette.json）")
    args = ap.parse_args()
    assert len(MAIN) == 48 and len(RESERVED) == 8
    shares: dict[str, float] = {}
    out_json = Path(__file__).with_name("palette.json")
    if args.no_stats and out_json.exists():
        old = json.loads(out_json.read_text(encoding="utf-8"))
        shares = {e["name"]: e.get("pixel_share_pct", 0) for e in old["main"]}
    else:
        shares = pixel_shares()

    def entries(rows, with_share):
        out = []
        for name, hexv, family, source in rows:
            e = {"name": name, "hex": hexv, "family": family, "source": source}
            if with_share:
                e["pixel_share_pct"] = shares.get(name, 0)
            out.append(e)
        return out

    pal = {
        "version": 1,
        "note": "48 色主調色盤＋8 色保留色；tools/art/build_palette.py 產生，勿手改",
        "main": entries(MAIN, True),
        "reserved": entries(RESERVED, False),
    }
    out_json.write_text(json.dumps(pal, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    def ts_rows(rows):
        return "\n".join(
            f"  {name}: 0x{hexv[1:]}, // {family}｜{source}" for name, hexv, family, source in rows
        )

    ts = f"""/**
 * 全遊戲主調色盤：48 色灰綠末日主色票＋8 色 UI／特效保留色。
 * 由 tools/art/build_palette.py 產生（統計現有素材主導色收斂），勿手改；
 * 素材對色用 tools/art/unify_art.py，驗收用 tools/art/check_palette.py。
 * 規格見 docs/ART_STYLE_SPEC.md §2。程式繪圖（Painter／theme／Fx 等）
 * 改用這組常數時，ink 四色是 selout 描邊色（鄰近色最暗階、不用純黑）。
 */
export const PALETTE = {{
{ts_rows(MAIN)}
}} as const;

export type PaletteName = keyof typeof PALETTE;

/** 保留色：只給 UI／特效與插圖的血、火、霧、提示，不進一般素材對色。 */
export const PALETTE_RESERVED = {{
{ts_rows(RESERVED)}
}} as const;

export type PaletteReservedName = keyof typeof PALETTE_RESERVED;

/** 主色票 48 色（數字陣列，給需要遍歷的程式用）。 */
export const PALETTE_MAIN: readonly number[] = Object.values(PALETTE);
"""
    ts_path = ROOT / "src" / "art" / "palette.ts"
    ts_path.write_text(ts, encoding="utf-8")
    print(f"寫入 {out_json}（48+8）與 {ts_path}")
    for name, hexv, family, _ in MAIN:
        print(f"  {name:18} {hexv} {family:12} 像素占比 {shares.get(name, 0):5.2f}%")
    return 0


if __name__ == "__main__":
    sys.exit(main())
