#!/usr/bin/env python3
"""物件類 168 密度重繪（批次3）：圖像生成拼版切版＋狀態幀衍生＋武器部件材質置換。

母版 art/source/prop168/gen_<sheet>.webp（以舊圖拼版 ref_<sheet>.png 為佈局參照重繪，
洋紅底、每件位置/大小與參照一致）。切版後逐件去背、對齊舊圖 alpha bbox（錨點不變），
輸出 public/assets/sprites/char168/<key>.webp（3 倍邏輯尺寸，影格表橫排同舊幀數），
由 char168Manifest 登記；?hires=0 退回舊 2 倍圖／PropArt 程式繪製。

狀態幀：開/關、破損、路障三段等有獨立繪製的幀直接切版；燒毀/熄燈等由新完好幀
程序衍生（炭化壓暗／燈頭熄滅），不使用舊圖像素。
武器：母版為 15 把展示圖；_big 直接切版、_disp 由母版縮、_body/_action/_mag/_hinge
以母版材質填入原部件 alpha 形狀（握把/部件對位與動畫盒不變，像素全為新圖）。

用法：python3 tools/art/make_prop168.py refs   # 產生參照拼版
      python3 tools/art/make_prop168.py        # 切版輸出 char168
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "art/source/prop168"
HIRES = ROOT / "public/assets/sprites/hires"
OUT = ROOT / "public/assets/sprites/char168"
MAGENTA = (255, 0, 255)
SHEET_W = 2560
PAD = 16

# (key, 幀) 清單；scale = 拼版格子相對最終 3 倍尺寸的倍率
SHEETS: dict[str, tuple[float, list[tuple[str, int]]]] = {
    "defense": (0.95, [
        ("prop_car_blue", 0), ("prop_car_red", 0), ("prop_car_green", 0),
        ("prop_car_white", 0), ("prop_car_taxi", 0), ("prop_policecar", 0),
        ("prop_ambulance", 0), ("prop_bus", 0), ("prop_truck", 0),
        ("prop_scooter", 0), ("prop_forklift", 0),
    ] + [(k, f, 1.9) for k in ["barricade", "barricade_bins", "barricade_crates", "barricade_desks",
                         "barricade_furniture", "barricade_scaffold", "barricade_shelves",
                         "barricade_tires"] for f in (0, 1, 2)]
      + [("bld_lamp", 0, 2.2), ("bld_turret", 0, 2.2), ("bld_sandbag", 0, 2.2),
         ("bld_sandbag", 1, 2.2), ("bld_spikes", 0, 2.2), ("bld_spikes", 1, 2.2)]),
    "furniture": (0.95, [
        ("prop_barricadedoor", 0), ("prop_bed", 0), ("prop_bench", 0), ("prop_billboard", 0),
        ("prop_cellbars", 0), ("prop_counter", 0), ("prop_desk", 0),
        ("prop_door", 0), ("prop_door", 1), ("prop_door", 2), ("prop_dumpster", 0),
        ("prop_filecab", 0), ("prop_flagpole", 0), ("prop_fridge", 0),
        ("prop_gunlocker", 0), ("prop_gunlocker", 1), ("prop_hoop", 0), ("prop_ivstand", 0),
        ("prop_lamppost", 0), ("prop_locker", 0), ("prop_locker", 1), ("prop_lt_counter", 0),
        ("prop_lt_wardrobe", 0), ("prop_lt_wardrobe", 1), ("prop_noticeboard", 0),
        ("prop_pallet", 0), ("prop_shelf", 0), ("prop_shelf_low", 0), ("prop_shrine", 0),
        ("prop_shutter", 0), ("prop_sofa", 0), ("prop_tent", 0),
        ("prop_wardrobe", 0), ("prop_wardrobe", 1), ("prop_watchtower", 0),
        ("prop_wheelchair", 0), ("prop_cart", 0),
    ]),
    "small": (2.7, [
        ("prop_ammobox", 0), ("prop_ammobox", 1), ("prop_barrel", 0), ("prop_barrel", 1),
        ("prop_boxes", 0), ("prop_campfire", 0), ("prop_cone", 0), ("prop_corpse", 0),
        ("prop_crate", 0), ("prop_crate", 1), ("prop_debris", 0),
        ("prop_fusebox", 0), ("prop_fusebox", 1), ("prop_gascan", 0),
        ("prop_glasswin", 0), ("prop_glasswin", 1), ("prop_hole", 0), ("prop_hydrant", 0),
        ("prop_jersey", 0), ("prop_lt_calendar", 0),
        ("prop_lt_fusebox", 0), ("prop_lt_fusebox", 1), ("prop_lt_radio", 0),
        ("prop_lt_safe", 0), ("prop_lt_safe", 1), ("prop_lt_switch", 0), ("prop_plant", 0),
        ("prop_pump", 0), ("prop_radio", 0), ("prop_redcross", 0), ("prop_sandbags", 0),
        ("prop_tarp", 0), ("prop_tires", 0), ("prop_trashbags", 0), ("prop_tripwire", 0),
        ("prop_tubelight", 0), ("prop_tv", 0),
    ]),
    "weapons": (1.7, [
        (f"wpn_{i}_big", 0) for i in
        ["ak47", "barrett", "coach", "crossbow", "m1014", "m1911", "m249", "m4a1", "mp5",
         "python", "axe", "bat", "katana", "knife", "machete"]
    ]),
}
# 牆面/懸掛物：對齊 bbox 中心而非底部
CENTER = {"prop_glasswin", "prop_tubelight", "prop_lt_calendar", "prop_lt_switch",
          "prop_redcross", "prop_noticeboard", "prop_fusebox", "prop_lt_fusebox"}
# 由新完好幀衍生的狀態幀：key -> (來源幀, 衍生方式)
DERIVED = {
    "prop_car_blue": (0, "burnt"), "prop_car_red": (0, "burnt"), "prop_car_green": (0, "burnt"),
    "prop_car_white": (0, "burnt"), "prop_car_taxi": (0, "burnt"), "prop_policecar": (0, "burnt"),
    "prop_ambulance": (0, "burnt"), "prop_bus": (0, "burnt"), "prop_truck": (0, "burnt"),
    "prop_scooter": (0, "burnt"), "prop_pump": (0, "burnt"),
    "prop_lamppost": (0, "unlit"), "prop_tubelight": (0, "unlit"),
}


def logical_size(key: str) -> tuple[int, int, int]:
    """(邏輯格寬, 邏輯格高, 幀數)：由舊 2 倍圖與 hiresManifest 推得（武器單圖幀數 1）。"""
    import re
    man = (ROOT / "src/render/hiresManifest.ts").read_text()
    m = re.search(rf"\['{key}', (\d+), (\d+)\]", man)
    with Image.open(HIRES / f"{key}.png") as im:
        W, H = im.size
    if m:
        w, h = int(m.group(1)), int(m.group(2))
        return w, h, round(W / (w * 2))
    return W // 2, H // 2, 1  # 武器展示圖：舊圖即顯示 2 倍


def old_frame(key: str, f: int) -> Image.Image:
    w, h, _ = logical_size(key)
    im = Image.open(HIRES / f"{key}.png").convert("RGBA")
    return im.crop((f * w * 2, 0, (f + 1) * w * 2, h * 2))


def layout(sheet: str) -> tuple[list[tuple[str, int, tuple[int, int, int, int]]], int]:
    """列打包：回傳每件格子矩形與拼版總高。"""
    scale, items = SHEETS[sheet]
    cells = []
    x = y = rowh = 0
    for item in items:
        key, f = item[0], item[1]
        sc = item[2] if len(item) > 2 else scale
        w, h, _ = logical_size(key)
        cw = max(150, round(w * 3 * sc)) + PAD * 2
        ch = max(120, round(h * 3 * sc)) + PAD * 2
        if x + cw > SHEET_W and x > 0:
            x, y, rowh = 0, y + rowh, 0
        cells.append((key, f, (x, y, x + cw, y + ch)))
        x += cw
        rowh = max(rowh, ch)
    return cells, y + rowh


def make_refs() -> None:
    SRC.mkdir(parents=True, exist_ok=True)
    for sheet in SHEETS:
        cells, H = layout(sheet)
        im = Image.new("RGB", (SHEET_W, H), MAGENTA)
        for key, f, (x0, y0, x1, y1) in cells:
            art = old_frame(key, f)
            art = art.crop(art.getbbox())
            s = min((x1 - x0 - PAD * 2) / art.width, (y1 - y0 - PAD * 2) / art.height)
            art = art.resize((max(1, round(art.width * s)), max(1, round(art.height * s))),
                             Image.LANCZOS)
            im.paste(art, (x0 + (x1 - x0 - art.width) // 2, y1 - PAD - art.height), art)
        im.save(SRC / f"ref_{sheet}.png")
        print(sheet, im.size, len(cells), "cells")


def magenta_key(im: Image.Image) -> Image.Image:
    rgb = np.array(im.convert("RGB")).astype(np.int32)
    dist = np.sqrt((rgb[:, :, 0] - 255) ** 2 + rgb[:, :, 1] ** 2 + (rgb[:, :, 2] - 255) ** 2)
    alpha = np.clip((dist - 90) / 80, 0, 1) * 255
    # 去洋紅溢色：紅/藍不得同時高於綠太多
    spill = np.minimum(rgb[:, :, 0], rgb[:, :, 2]) - rgb[:, :, 1]
    over = spill > 24
    rgb[:, :, 0] = np.where(over, rgb[:, :, 0] - (spill - 24), rgb[:, :, 0])
    rgb[:, :, 2] = np.where(over, rgb[:, :, 2] - (spill - 24), rgb[:, :, 2])
    out = np.dstack([np.clip(rgb, 0, 255), alpha]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def grade(im: Image.Image) -> Image.Image:
    """統一灰綠末日色調（同批次2）：略降飽和、壓藍提綠。"""
    rgb = np.array(im.convert("RGB")).astype(np.float32)
    gray = rgb.mean(axis=2, keepdims=True)
    rgb = gray + (rgb - gray) * 0.94
    rgb[:, :, 0] *= 0.995
    rgb[:, :, 1] *= 1.015
    rgb[:, :, 2] *= 0.97
    out = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).convert("RGBA")
    out.putalpha(im.getchannel("A"))
    return out


def fit_to_bbox(art: Image.Image, key: str, f: int) -> Image.Image:
    """把新圖放進舊幀 alpha bbox（×1.5 到 3 倍格），錨點/顯示大小不變。"""
    w, h, _ = logical_size(key)
    frame = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    bb = old_frame(key, f).getbbox()
    if bb is None:
        bb = (0, 0, w * 2, h * 2)
    tx0, ty0, tx1, ty1 = [round(v * 1.5) for v in bb]
    art = art.crop(art.getbbox())
    s = min((tx1 - tx0) / art.width, (ty1 - ty0) / art.height)
    art = art.resize((max(1, round(art.width * s)), max(1, round(art.height * s))), Image.LANCZOS)
    if key in CENTER:
        px, py = (tx0 + tx1 - art.width) // 2, (ty0 + ty1 - art.height) // 2
    else:
        px, py = (tx0 + tx1 - art.width) // 2, ty1 - art.height
    frame.alpha_composite(art, (px, py))
    return grade(frame)


def burnt(im: Image.Image) -> Image.Image:
    """燒毀衍生：炭化壓暗、去飽和、鏽褐斑駁（由新完好幀衍生）。"""
    rgb = np.array(im.convert("RGB")).astype(np.float32)
    gray = rgb.mean(axis=2, keepdims=True)
    rgb = gray + (rgb - gray) * 0.25
    rgb *= np.array([0.34, 0.29, 0.26], dtype=np.float32)
    rng = np.random.default_rng(7)
    noise = rng.random(rgb.shape[:2])[..., None]
    noise = np.array(Image.fromarray((noise[:, :, 0] * 255).astype(np.uint8))
                     .filter(ImageFilter.GaussianBlur(2))).astype(np.float32)[..., None] / 255
    rgb *= 0.75 + 0.55 * noise
    rgb[:, :, 0] += 14 * noise[:, :, 0]  # 鏽褐
    out = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).convert("RGBA")
    out.putalpha(im.getchannel("A"))
    return out


def unlit(im: Image.Image) -> Image.Image:
    """熄燈衍生：整體壓暗冷卻（燈頭不再發亮）。"""
    rgb = np.array(im.convert("RGB")).astype(np.float32)
    gray = rgb.mean(axis=2, keepdims=True)
    rgb = gray + (rgb - gray) * 0.55
    rgb *= np.array([0.55, 0.60, 0.70], dtype=np.float32)
    out = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).convert("RGBA")
    out.putalpha(im.getchannel("A"))
    return out


def cut_sheets() -> dict[str, dict[int, Image.Image]]:
    """切 5 張拼版，回傳 key -> {幀: 3倍格圖}（武器 big 另存母版供衍生）。"""
    got: dict[str, dict[int, Image.Image]] = {}
    for sheet in SHEETS:
        gen = SRC / f"gen_{sheet}.webp"
        if not gen.exists():
            print("缺母版", gen)
            continue
        im = Image.open(gen).convert("RGB")
        cells, H = layout(sheet)
        if im.size != (SHEET_W, H):
            print(sheet, "母版尺寸", im.size, "縮放對齊佈局", (SHEET_W, H))
            im = im.resize((SHEET_W, H), Image.LANCZOS)
        for key, f, (x0, y0, x1, y1) in cells:
            inset = 6
            cell = magenta_key(im.crop((x0 + inset, y0 + inset, x1 - inset, y1 - inset)))
            # 去除殘留小碎點：只留最大連通域附近的主體（以 alpha bbox 內密度粗篩）
            if cell.getbbox() is None:
                print("空格", sheet, key, f)
                continue
            got.setdefault(key, {})[f] = fit_to_bbox(cell, key, f)
    return got


def save_sheet(key: str, frames: dict[int, Image.Image]) -> None:
    w, h, n = logical_size(key)
    sheet = Image.new("RGBA", (w * 3 * n, h * 3), (0, 0, 0, 0))
    for f in range(n):
        if f in frames:
            sheet.alpha_composite(frames[f], (f * w * 3, 0))
        else:
            print("缺幀", key, f)
    OUT.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT / f"{key}.webp", quality=86, method=6)
    print(key, sheet.size, f"{(OUT / f'{key}.webp').stat().st_size // 1024}KB")


def weapon_variants(masters: dict[str, Image.Image]) -> None:
    """由武器母版（_big 3倍圖）衍生 _disp 與部件（原 alpha 形狀＋新材質）。"""
    wdir = ROOT / "public/assets/sprites/weapons"
    for big_key, master in masters.items():
        wid = big_key[4:-4]
        art = master.crop(master.getbbox())
        # _disp：母版縮到舊 disp 尺寸 ×1.5，對齊舊 bbox
        disp_key = f"wpn_{wid}_disp"
        save_sheet(disp_key, {0: fit_to_bbox(art, disp_key, 0)})
        # 部件：原部件 alpha（2倍）放大到 3 倍作形狀，母版依 bbox 分數對位填材質
        parts = ["body", "action", "mag", "hinge"]
        for part in parts:
            pk = f"wpn_{wid}_{part}"
            if not (HIRES / f"{pk}.png").exists():
                continue
            old = Image.open(HIRES / f"{pk}.png").convert("RGBA")
            W, H = old.size[0] * 3 // 2, old.size[1] * 3 // 2
            alpha = old.getchannel("A").resize((W, H), Image.LANCZOS)
            bb = old.getbbox() or (0, 0, old.width, old.height)
            # 母版對位：部件 bbox 在整槍中的分數位置（以 body 部件 bbox 為整槍參照）
            body_old = Image.open(HIRES / f"wpn_{wid}_body.png").convert("RGBA")
            bb_body = body_old.getbbox() or (0, 0, body_old.width, body_old.height)
            # 整槍參照框：body 與其他部件 bbox 聯集
            ux0, uy0, ux1, uy1 = bb_body
            for p2 in parts:
                f2 = HIRES / f"wpn_{wid}_{p2}.png"
                if f2.exists():
                    b2 = Image.open(f2).convert("RGBA").getbbox()
                    if b2:
                        ux0, uy0 = min(ux0, b2[0]), min(uy0, b2[1])
                        ux1, uy1 = max(ux1, b2[2]), max(uy1, b2[3])
            fx0 = (bb[0] - ux0) / max(1, ux1 - ux0)
            fx1 = (bb[2] - ux0) / max(1, ux1 - ux0)
            fy0 = (bb[1] - uy0) / max(1, uy1 - uy0)
            fy1 = (bb[3] - uy0) / max(1, uy1 - uy0)
            crop = art.crop((round(fx0 * art.width), round(fy0 * art.height),
                             max(round(fx0 * art.width) + 1, round(fx1 * art.width)),
                             max(round(fy0 * art.height) + 1, round(fy1 * art.height))))
            tx0, ty0 = round(bb[0] * 1.5), round(bb[1] * 1.5)
            tx1, ty1 = round(bb[2] * 1.5), round(bb[3] * 1.5)
            tex = crop.resize((max(1, tx1 - tx0), max(1, ty1 - ty0)), Image.LANCZOS)
            canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            canvas.alpha_composite(tex, (tx0, ty0))
            canvas.putalpha(alpha)
            OUT.mkdir(parents=True, exist_ok=True)
            canvas.save(OUT / f"{pk}.webp", quality=88, method=6)
            print(pk, canvas.size, f"{(OUT / f'{pk}.webp').stat().st_size // 1024}KB")


def paint_shelf_low() -> Image.Image:
    """低貨架程序精繪（生成拼版此件翻倒，改繪）：鐵架兩層＋罐頭瓶罐，左上光。"""
    from PIL import ImageDraw
    w, h, _ = logical_size("prop_shelf_low")
    im = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = 14, 4, w * 3 - 14, h * 3 - 2
    metal, metal_l, metal_d = (92, 100, 104), (140, 148, 150), (52, 58, 62)
    # 直柱與層板
    for x in (x0, x1 - 7):
        d.rectangle([x, y0, x + 7, y1], fill=metal + (255,), outline=metal_d + (255,))
        d.line([x + 1, y0, x + 1, y1], fill=metal_l + (255,), width=2)
    for sy in (y0 + 26, y1 - 8):
        d.rectangle([x0, sy, x1, sy + 7], fill=metal + (255,), outline=metal_d + (255,))
        d.line([x0, sy + 1, x1, sy + 1], fill=metal_l + (255,), width=2)
    # 罐頭/瓶/盒：兩層陳列，色票與新貨架一致
    goods = [(168, 84, 52), (120, 128, 84), (84, 104, 116), (176, 148, 84), (140, 72, 60),
             (96, 120, 96), (188, 172, 140), (104, 88, 72)]
    rng = __import__("random").Random(5)
    for row, base in enumerate((y0 + 26, y1 - 8)):
        x = x0 + 12
        while x < x1 - 22:
            gw, gh = rng.choice([(13, 18), (11, 22), (17, 15), (12, 20)])
            c = goods[rng.randrange(len(goods))]
            d.rounded_rectangle([x, base - gh, x + gw, base], 3, fill=c + (255,),
                                outline=(40, 36, 30, 255))
            d.line([x + 2, base - gh + 2, x + 2, base - 3],
                   fill=tuple(min(255, v + 55) for v in c) + (255,), width=2)
            d.rectangle([x + 2, base - gh // 2 - 3, x + gw - 2, base - gh // 2 + 3],
                        fill=(216, 208, 188, 255))
            x += gw + rng.choice([3, 5, 8])
    return grade(im)


def main() -> None:
    if len(sys.argv) > 1 and sys.argv[1] == "refs":
        make_refs()
        return
    got = cut_sheets()
    masters = {}
    for key, frames in sorted(got.items()):
        if key.startswith("wpn_"):
            masters[key] = frames[0]
            save_sheet(key, frames)
            continue
        _, _, n = logical_size(key)
        if n > 1 and key in DERIVED and 1 not in frames and 0 in frames:
            src_f, how = DERIVED[key]
            frames[1] = burnt(frames[src_f]) if how == "burnt" else unlit(frames[src_f])
        save_sheet(key, frames)
    save_sheet("prop_shelf_low", {0: paint_shelf_low()})
    weapon_variants(masters)


if __name__ == "__main__":
    main()
