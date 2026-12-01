"""隊員新底圖：挑好的 seed → public/assets/sprites/crew_bases.png、crew_bases_regions.png、src/data/crewBaseAnchors.ts。

部位編碼同 src/art/crewPaint.ts 的 Part（遮罩 R = 部位 × 16）。由 build_crew.py sheet [id=seed ...] 呼叫。
"""
from __future__ import annotations

import colorsys
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parents[3]
LT = Path("C:/AI/llo-tools")
RAW = LT / "art/ai/raw/crew"
OUT = LT / "art/ai/out/crew_new"
S, FOOT = 64, 62

NONE, OUTLINE, HAIR, SKIN, BAND, JACKET, PANTS, BOOTS, KNEE, GUN, FLASH, DETAIL, GEAR = range(13)
ORDER = ["trench", "hoodie", "bruiser", "teen", "doctor", "police", "worker", "granny", "punk", "soldier", "office",
         "track", "overalls", "oldcoat", "fatman", "tinyold", "tall", "muscle"]
HAT = {"police", "worker", "soldier"}
# 長大衣、大肚子蓋過腰：上衣褲子要依顏色分，其他人依位置（腰線）分
LONG_COAT = {"trench", "doctor", "fatman"}
# 招牌髮色（keepHair）：暗→亮四階
HAIR_TINT = {"punk": [(92, 18, 58), (168, 36, 112), (232, 72, 160), (255, 150, 206)]}


def tint_hair(im: Image.Image, part: np.ndarray, ramp) -> Image.Image:
    a = np.array(im.convert("RGBA"))
    m = part == HAIR
    if not m.any():
        return im
    l = (0.3 * a[..., 0] + 0.55 * a[..., 1] + 0.15 * a[..., 2])
    lo, hi = np.percentile(l[m], 5), np.percentile(l[m], 95)
    t = np.clip((l - lo) / max(1, hi - lo), 0, 0.999)
    idx = (t * len(ramp)).astype(int)
    pal = np.array(ramp, np.uint8)
    a[m, :3] = pal[idx[m]]
    return Image.fromarray(a, "RGBA")
PREVIEW = [(0, 0, 0), (25, 25, 25), (255, 0, 255), (255, 200, 150), (0, 255, 255), (255, 120, 0),
           (0, 80, 255), (120, 60, 0), (180, 180, 180), (0, 255, 0), (255, 255, 0), (255, 0, 0), (140, 255, 140)]


def warm_skin(c) -> bool:
    r, g, b = (v / 255 for v in c)
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    return (h <= 42 / 360 or h >= 350 / 360) and 0.12 <= s <= 0.75 and v >= 0.28 and r >= g >= b * 0.85


def classify(im: Image.Image, hat: bool, long_coat: bool = False) -> tuple[np.ndarray, dict]:
    """頭部用位置分（膚色＝皮膚、臉上深色點＝眼嘴、其餘＝頭髮或帽子），身體用顏色出現在哪一段分（同 make_crew_bases）。"""
    a = np.array(im.convert("RGBA"))
    op = a[..., 3] > 0
    ys, xs = np.where(op)
    top, foot = int(ys.min()), int(ys.max())
    H = foot - top + 1
    part = np.zeros((S, S), np.uint8)
    col = lambda y, x: tuple(int(v) for v in a[y, x, :3])
    lum = lambda c: 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]
    for y, x in zip(ys, xs):
        if lum(col(y, x)) < 24:
            part[y, x] = OUTLINE
    # 頭：頂端往下約 1/6.5 身高；下巴＝這段裡最低的膚色列
    head_end = top + round(H / 6.5) + 2
    # 膚色：暖色裡「臉那一塊（頭的下半、前半）」比「頭頂、後腦」常見的（棕髮也是暖色，要排除）
    hxs = [x for y in range(top, head_end + 1) for x in np.where(op[y] & (part[y] == NONE))[0]]
    mid = (min(hxs) + max(hxs)) / 2
    face_n, hair_n = Counter(), Counter()
    for y in range(top, head_end + 1):
        for x in np.where(op[y])[0]:
            c = col(y, x)
            if part[y, x] != NONE or not warm_skin(c):
                continue
            if y >= top + (head_end - top) * 0.4 and x >= mid:
                face_n[c] += 1
            elif y <= top + (head_end - top) * 0.3 or x < mid - 2:
                hair_n[c] += 1
    skin_cols = {c for c, n in face_n.items() if n >= 2 * hair_n[c] and n >= 2}
    if not skin_cols:   # 禿頭：頭頂也是皮膚，改取臉上最常見的兩個暖色
        skin_cols = {c for c, _ in face_n.most_common(2)}
    skin_rows = [y for y in range(top, head_end + 1) if any(col(y, x) in skin_cols for x in np.where(op[y])[0])]
    chin = max(skin_rows) if skin_rows else head_end - 2
    for y in range(top, chin + 1):
        for x in np.where(op[y])[0]:
            if part[y, x] != NONE:
                continue
            part[y, x] = SKIN if col(y, x) in skin_cols else (GEAR if hat else HAIR)
    # 眼睛、嘴：臉上深色點（左右兩格內都有皮膚）
    eyes = []
    for y in range(top, chin + 1):
        for x in range(2, S - 2):
            if part[y, x] not in (HAIR, GEAR) or lum(col(y, x)) > 110:
                continue
            if any(part[y, x - k] == SKIN for k in (1, 2)) and any(part[y, x + k] == SKIN for k in (1, 2)):
                part[y, x] = DETAIL
                eyes.append((y, x))
    # 身體：脖子以下。上衣區＝肩到腰、褲子區＝腰到腳踝；每個顏色看在哪區比較常見（依區大小正規化）
    neck = chin + 2
    waist = neck + round(H * 0.28)
    tz = Counter(col(y, x) for y in range(neck, waist) for x in np.where(op[y])[0] if part[y, x] == NONE)
    bz = Counter(col(y, x) for y in range(waist, foot - 3) for x in np.where(op[y])[0] if part[y, x] == NONE)
    tt, tb = sum(tz.values()) or 1, sum(bz.values()) or 1
    for y in range(chin + 1, foot + 1):
        for x in np.where(op[y])[0]:
            if part[y, x] != NONE:
                continue
            c = col(y, x)
            if c in skin_cols:
                part[y, x] = SKIN
            elif y >= foot - 2:
                part[y, x] = BOOTS
            else:
                ft, fb = tz[c] / tt, bz[c] / tb
                if not long_coat:   # 迷彩、破洞褲上下同色：直接依位置分
                    part[y, x] = JACKET if y < waist else PANTS
                else:
                    part[y, x] = JACKET if (ft >= fb if ft or fb else y < waist) else PANTS
    if not eyes:
        eye_y = top + round((chin - top) * 0.6)
    else:
        eye_y = Counter(y for y, _ in eyes).most_common(1)[0][0]
    eye_y = max(top + round((chin - top) * 0.45), min(top + round((chin - top) * 0.75), eye_y))
    # 錨點
    inner = op & (part != OUTLINE)
    hx = [x for y in range(top, chin + 1) for x in np.where(inner[y])[0]]
    face = [x for y in range(eye_y, chin + 1) for x in np.where(part[y] == SKIN)[0]]
    neckY = next((y for y in range(chin + 1, foot) if (part[y] == JACKET).sum() >= 4), neck)
    trows = [x for y in range(neckY, waist) for x in np.where(inner[y])[0]]
    tx = [x for y in range(neckY + 3, neckY + 7) for x in np.where(inner[y])[0]]
    anc = {"top": top, "headX0": int(min(hx)), "headX1": int(max(hx)), "eyeY": int(eye_y),
           "faceX": int(max(face)) if face else int(max(hx)), "chinY": int(chin), "neckY": int(neckY),
           "waistY": int(waist), "cx": int(round(float(np.mean(trows)))), "torsoX0": int(min(tx)), "torsoX1": int(max(tx))}
    return part, anc


def anchors_ts(anchors: dict) -> str:
    head = (HERE / "src/data/crewBaseAnchors.ts").read_text(encoding="utf-8").split("export const CREW_BASE_ANCHORS")[0]
    rows = "\n".join(f"  {k}: {{ " + ", ".join(f"{kk}: {vv}" for kk, vv in v.items()) + " }," for k, v in anchors.items())
    return head + "export const CREW_BASE_ANCHORS: Record<string, BaseAnchors> = {\n" + rows + "\n};\n"


def build(args: list[str]):
    rep = json.loads((OUT / "crew_report.json").read_text())
    picks = {bid: rep[bid]["picked"] for bid in ORDER if bid in rep}
    for a in args:
        if "=" in a:
            k, v = a.split("=")
            picks[k] = v
    n = len(ORDER)
    sheet = Image.new("RGBA", (S * n, S), (0, 0, 0, 0))
    mask = Image.new("RGBA", (S * n, S), (0, 0, 0, 0))
    prev = Image.new("RGBA", (S * n, S * 2), (60, 64, 72, 255))
    anchors = {}
    for i, bid in enumerate(ORDER):
        p = RAW / f"{bid}_s{picks[bid]}" / "pose.png"
        fix = RAW / f"{bid}_fix.png"          # 手修版（有就用）
        im = Image.open(fix if fix.exists() else p).convert("RGBA")
        part, anc = classify(im, bid in HAT, bid in LONG_COAT)
        if bid in HAIR_TINT:   # H3 一直畫成棕髮：招牌髮色用程式染（依明暗套色帶）
            # 棕髮跟膚色太像：頭頂 4 列出現過的顏色，在頭部範圍內一律算頭髮
            a0 = np.array(im)
            topc = {tuple(c) for c in a0[anc["top"]:anc["top"] + 4][a0[anc["top"]:anc["top"] + 4, :, 3] > 0][:, :3]
                    if sum(c) > 80}
            for y in range(anc["top"], anc["chinY"] + 1):
                for x in range(S):
                    if a0[y, x, 3] and tuple(a0[y, x, :3]) in topc and (y < anc["eyeY"] or x < anc["faceX"] - 5):
                        part[y, x] = HAIR
            im = tint_hair(im, part, HAIR_TINT[bid])
        anchors[bid] = anc
        sheet.alpha_composite(im, (i * S, 0))
        a = np.array(im)
        m = np.zeros((S, S, 4), np.uint8)
        pv = np.zeros((S, S, 4), np.uint8)
        op = a[..., 3] > 0
        m[op, 0] = part[op] * 16
        m[op, 3] = 255
        for k in range(13):
            pv[op & (part == k)] = (*PREVIEW[k], 255)
        mask.alpha_composite(Image.fromarray(m, "RGBA"), (i * S, 0))
        prev.alpha_composite(im, (i * S, 0))
        pim = Image.fromarray(pv, "RGBA")
        d = ImageDraw.Draw(pim)
        d.point([(anc["faceX"], anc["eyeY"]), (anc["cx"], anc["neckY"]), (anc["cx"], anc["waistY"])], fill=(255, 255, 255, 255))
        prev.alpha_composite(pim, (i * S, S))
    sheet.save(HERE / "public/assets/sprites/crew_bases.png")
    mask.save(HERE / "public/assets/sprites/crew_bases_regions.png")
    prev.resize((prev.width * 2, prev.height * 2), Image.NEAREST).save(OUT / "crew_bases_regions_x2.png")
    (HERE / "src/data/crewBaseAnchors.ts").write_text(anchors_ts(anchors), encoding="utf-8")
    (OUT / "crew_picks.json").write_text(json.dumps(picks, indent=1), encoding="utf-8")
    print("picks", picks)


if __name__ == "__main__":
    build(sys.argv[1:])
