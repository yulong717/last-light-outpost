#!/usr/bin/env python3
"""素材後處理批次統一：主調色盤對色＋selout 描邊＋每格色數分級量化。

規格 docs/ART_STYLE_SPEC.md §2（48+8 色票、1px selout、左上光不動造型）。
造型、影格編號、錨點、尺寸、alpha 全部不動——只改不透明像素的 RGB。

流程（每張圖）：
  a. 對色：最近色（Lab 距離）映射到 48 色主色票；插圖類可用 48+8 保留色。
     霧屍底圖加換色分區保護：候選色只限 ZombieComposer.classify 同分區，
     上衣／褲子／皮膚／外框不跨區合併，執行期換色不失效。
  b. selout 描邊（前景類別 character/zombie/animal/prop/weapon）：
     外框像素（不透明且有透明鄰居）改鄰近內部色色偏的 ink 最暗階，
     右／下側（背光）用最深 ink；缺外框處把最外圈填色改成外框（同剪影，
     不擴張 alpha，避免影格錨點／遮罩對位跑掉）。1px 細結構（旗桿、絆線）
     不整條塗黑。遠景／天空／地面／滿版場景／插圖不描邊。
     hires 是 2 倍素材，外框同樣只動最外 1 素材像素，不變粗黑邊。
  c. 色數分級：超過 art_common.color_limit 上限的圖，用全圖共用子集
     （加權 k-means 中心吸附回色票色）量化到上限；描邊 ink 色強制保留。
     影格表以每格色數判斷（隊員 18 人共表全表色多但每格達標就不動）。

冪等：已在色票內、已是 ink 外框、色數達標的圖重跑無變更。

用法：
    python3 tools/art/unify_art.py --dry-run          # 只統計不寫檔
    python3 tools/art/unify_art.py                    # 全量套用
    python3 tools/art/unify_art.py --only 'prop_car*' # 只處理符合 glob 的檔名
    python3 tools/art/unify_art.py --contact-sheet docs/screenshots/art-style/unify_contact.png
"""
from __future__ import annotations

import argparse
import colorsys
import fnmatch
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
from art_common import (  # noqa: E402
    SELOUT_GROUPS,
    SPRITES,
    color_limit,
    group_of,
    hex_to_rgb,
    load_palette,
    palette_arrays,
    rgb_to_lab,
    unique_colors,
    zombie_region,
)

INK_NAMES = ["ink_warm", "ink", "ink_blue", "ink_green"]


class Palette:
    def __init__(self) -> None:
        pal = load_palette()
        self.main_rgb, self.main_names = palette_arrays(pal, include_reserved=False)
        self.all_rgb, self.all_names = palette_arrays(pal, include_reserved=True)
        self.main_lab = rgb_to_lab(self.main_rgb)
        self.all_lab = rgb_to_lab(self.all_rgb)
        self.ink_rgb = {n: np.array(hex_to_rgb(next(e["hex"] for e in pal["main"] if e["name"] == n)), dtype=np.uint8) for n in INK_NAMES}
        self.ink_set = {tuple(map(int, v)) for v in self.ink_rgb.values()}
        # 霧屍分區 -> 主色票候選索引
        self.region_idx: dict[str, list[int]] = defaultdict(list)
        for i, (r, g, b) in enumerate(self.main_rgb):
            self.region_idx[zombie_region(int(r), int(g), int(b))].append(i)

    def map_colors(self, uniq: np.ndarray, group: str) -> np.ndarray:
        """uniq (N,3) uint8 -> 對色後 (N,3) uint8。"""
        lab = rgb_to_lab(uniq)
        if group == "illus":
            # 插圖只開放血／火／霧保留色；UI 色（hint/hp/ui_cyan）不進素材，
            # 否則夜景青光會吸到 ui_cyan 變螢光（contact sheet 實測）
            cand_rgb, cand_lab = self.all_rgb[:53], self.all_lab[:53]
            nearest = ((lab[:, None, :] - cand_lab[None]) ** 2).sum(2).argmin(1)
            return cand_rgb[nearest]
        if group == "zombie":
            out = np.zeros_like(uniq)
            regions = [zombie_region(int(r), int(g), int(b)) for r, g, b in uniq]
            for region, idxs in self.region_idx.items():
                sel = np.array([r == region for r in regions])
                if not sel.any():
                    continue
                cand_lab = self.main_lab[idxs]
                nearest = ((lab[sel][:, None, :] - cand_lab[None]) ** 2).sum(2).argmin(1)
                out[sel] = self.main_rgb[np.array(idxs)[nearest]]
            return out
        nearest = ((lab[:, None, :] - self.main_lab[None]) ** 2).sum(2).argmin(1)
        return self.main_rgb[nearest]


def frame_size(rel: str, group: str, w: int, h: int) -> tuple[int, int] | None:
    """影格表回傳格尺寸（每格色數判斷用）；單張圖回 None。"""
    name = Path(rel).name
    hires = rel.startswith("hires/")
    if group in ("zombie", "character"):
        if "brute" in name:
            return (144, 144) if hires else (72, 72)
        # 單列影格表：格寬 64（hires 128），格高＝圖高（近戰 72／80）
        return (128 if hires else 64, h)
    if group == "animal":
        # hires 動物：犬 96x64／鴉 64x48／熊 160x112（2 倍）
        if "dog" in name:
            return (96, 64)
        if "crow" in name:
            return (64, 48)
        if "bear" in name:
            return (160, 112)
    return None


def per_frame_max_colors(im: np.ndarray, fw: int, fh: int) -> int:
    best = 0
    for y in range(0, im.shape[0] - fh + 1, fh):
        for x in range(0, im.shape[1] - fw + 1, fw):
            fr = im[y : y + fh, x : x + fw]
            px = fr[fr[:, :, 3] > 10][:, :3]
            if len(px):
                best = max(best, len(unique_colors(px)[0]))
    return best


def ink_for_neighbor(rgb: np.ndarray, pal: Palette) -> np.ndarray:
    """依鄰近內部色色偏選 ink：藍->ink_blue、綠->ink_green、暖->ink_warm、其他->ink。"""
    r, g, b = (int(rgb[0]), int(rgb[1]), int(rgb[2]))
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    hd = h * 360
    if s >= 0.12 and 165 <= hd <= 270:
        return pal.ink_rgb["ink_blue"]
    if s >= 0.12 and 60 <= hd < 165:
        return pal.ink_rgb["ink_green"]
    if s >= 0.12 and (hd < 60 or hd >= 300):
        return pal.ink_rgb["ink_warm"]
    return pal.ink_rgb["ink"]


def apply_selout(im: np.ndarray, pal: Palette) -> int:
    """就地改外框像素，回傳改動像素數。alpha 不動、不擴張剪影。"""
    op = im[:, :, 3] > 10
    if not op.any() or op.all():
        return 0
    pad = np.pad(op, 1)
    n_up, n_dn = pad[:-2, 1:-1], pad[2:, 1:-1]
    n_lf, n_rt = pad[1:-1, :-2], pad[1:-1, 2:]
    edge = op & (~n_up | ~n_dn | ~n_lf | ~n_rt)
    # 1px 細結構保護：某軸兩側都透明（旗桿、絆線、槍管）不塗黑
    thin = ((~n_lf & ~n_rt) | (~n_up & ~n_dn)) & (n_up.astype(int) + n_dn + n_lf + n_rt <= 2)
    lum = im[:, :, :3].astype(float) @ np.array([0.299, 0.587, 0.114])
    # 已是 ink 的外框不動（冪等關鍵，也保留原描邊）；細結構只在已暗時才統一色偏
    is_ink = np.zeros(op.shape, dtype=bool)
    for ink in pal.ink_set:
        is_ink |= (im[:, :, 0] == ink[0]) & (im[:, :, 1] == ink[1]) & (im[:, :, 2] == ink[2])
    target = edge & ~is_ink & (~thin | (lum < 64))
    ys, xs = np.nonzero(target)
    if not len(ys):
        return 0
    # 鄰近內部色：取不透明鄰居中非外框者優先，其次任一不透明鄰居（向量化）
    interior = op & ~edge
    rgb = im[:, :, :3]
    pad_rgb = np.pad(rgb, ((1, 1), (1, 1), (0, 0)))
    neigh_rgb = np.zeros((len(ys), 3), dtype=np.uint8)
    found = np.zeros(len(ys), dtype=bool)
    for want_interior in (True, False):
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = ys + dy, xs + dx
            inb = (ny >= 0) & (ny < op.shape[0]) & (nx >= 0) & (nx < op.shape[1])
            ok = np.zeros(len(ys), dtype=bool)
            ok[inb] = interior[ny[inb], nx[inb]] if want_interior else op[ny[inb], nx[inb]]
            take = ok & ~found
            neigh_rgb[take] = pad_rgb[ys[take] + dy + 1, xs[take] + dx + 1]
            found |= take
    # 孤立像素（無不透明鄰居）不動
    ys, xs, neigh_rgb = ys[found], xs[found], neigh_rgb[found]
    if not len(ys):
        return 0
    # 鄰近色 -> ink 色偏（unique 色少，逐色算）
    uniq_n, _c, inv_n = unique_colors(neigh_rgb)
    ink_of = np.array([ink_for_neighbor(c, pal) for c in uniq_n], dtype=np.uint8)
    new = ink_of[inv_n].copy()
    # 背光側（右／下有透明）更深：原本是填色缺外框處用最深 ink_warm，已暗處用 ink
    backlit = ~n_rt[ys, xs] | ~n_dn[ys, xs]
    bright = lum[ys, xs] >= 64
    new[backlit & bright] = pal.ink_rgb["ink_warm"]
    new[backlit & ~bright] = pal.ink_rgb["ink"]
    old = rgb[ys, xs]
    changed = int((np.any(old != new, axis=1)).sum())
    rgb[ys, xs] = new
    return changed


def subset_quantize(im: np.ndarray, limit: int, group: str, pal: Palette) -> int:
    """色數超標時量化到 limit 色子集（色票色、描邊 ink 強制保留）。回傳量化後色數。"""
    op = im[:, :, 3] > 10
    px = im[op][:, :3]
    uniq, cnt, _inv0 = unique_colors(px)
    if len(uniq) <= limit:
        return len(uniq)
    forced = [c for c in map(tuple, uniq.tolist()) if c in pal.ink_set]
    k = max(1, limit - len(forced))
    lab = rgb_to_lab(uniq)
    w = cnt.astype(float)
    # 加權 k-means++（固定種子，可重現）
    rng = np.random.default_rng(7)
    centers = [lab[int(np.argmax(w))]]
    d2 = ((lab - centers[0]) ** 2).sum(1)
    for _ in range(k - 1):
        p = d2 * w
        if p.sum() == 0:
            break
        p /= p.sum()
        i = int(rng.choice(len(uniq), p=p))
        centers.append(lab[i])
        d2 = np.minimum(d2, ((lab - lab[i]) ** 2).sum(1))
    C = np.array(centers)
    for _ in range(60):
        labels = ((lab[:, None, :] - C[None]) ** 2).sum(2).argmin(1)
        new = C.copy()
        for j in range(len(C)):
            sel = labels == j
            if sel.any():
                new[j] = (lab[sel] * w[sel, None]).sum(0) / w[sel].sum()
        if np.allclose(new, C):
            break
        C = new
    # 中心吸附回最近色票色（插圖可含保留色）；霧屍不走這裡（本來就達標）
    cand_rgb = pal.all_rgb[:53] if group == "illus" else pal.main_rgb
    cand_lab = pal.all_lab[:53] if group == "illus" else pal.main_lab
    snapped = cand_rgb[((C[:, None, :] - cand_lab[None]) ** 2).sum(2).argmin(1)]
    subset = [tuple(map(int, c)) for c in snapped]
    for c in forced:
        if c not in subset:
            subset.append(c)
    subset_rgb = np.array(subset, dtype=np.uint8)
    subset_lab = rgb_to_lab(subset_rgb)
    nearest = ((lab[:, None, :] - subset_lab[None]) ** 2).sum(2).argmin(1)
    mapped = subset_rgb[nearest]
    # 套回全圖（用 unique 反查）
    im[:, :, :3][op] = mapped[_inv0]
    return len(subset)


def process(path: Path, rel: str, pal: Palette) -> dict:
    group = group_of(rel)
    im = np.array(Image.open(path).convert("RGBA"))
    orig = im.copy()
    op = im[:, :, 3] > 10
    px = im[op][:, :3]
    uniq_before = len(unique_colors(px)[0]) if len(px) else 0
    # a. 對色
    if len(px):
        uniq, _cnt, inv = unique_colors(px)
        mapped = pal.map_colors(uniq, group)
        im[:, :, :3][op] = mapped[inv]
    # b. selout
    selout_px = apply_selout(im, pal) if group in SELOUT_GROUPS else 0
    # c. 色數分級（影格表看每格，單張看全圖）
    limit = color_limit(rel, group)
    fs = frame_size(rel, group, im.shape[1], im.shape[0])
    colors_now = len(unique_colors(im[op][:, :3])[0]) if op.any() else 0
    per_frame = per_frame_max_colors(im, *fs) if fs else colors_now
    quantized = False
    if per_frame > limit:
        # 影格表超標時以全表子集量化到 limit（每格自然 <= limit）
        subset_quantize(im, limit, group, pal)
        quantized = True
        colors_now = len(unique_colors(im[op][:, :3])[0]) if op.any() else 0
        per_frame = per_frame_max_colors(im, *fs) if fs else colors_now
    changed_px = int((np.any(im[:, :, :3] != orig[:, :, :3], axis=2) & op).sum())
    return {
        "rel": rel,
        "group": group,
        "size": [im.shape[1], im.shape[0]],
        "colors_before": uniq_before,
        "colors_after": colors_now,
        "per_frame_after": per_frame,
        "limit": limit,
        "selout_px": selout_px,
        "quantized": quantized,
        "changed_px": changed_px,
        "opaque_px": int(op.sum()),
        "image": im,
        "orig": orig,
    }


def contact_sheet(samples: list[dict], out: Path) -> None:
    """改前／改後並排（棋盤底、整數放大），給人眼驗收不變臉／不糊／不破換色。"""
    cell_w, label_h, pad = 360, 18, 8
    rows = []
    for s in samples:
        pair = []
        for key in ("orig", "image"):
            im = Image.fromarray(s[key])
            # 影格表只取前 4 格寬，避免整表太寬
            fs = frame_size(s["rel"], s["group"], im.width, im.height)
            if fs and im.width > fs[0] * 4:
                im = im.crop((0, 0, fs[0] * 4, min(im.height, fs[1])))
            scale = max(1, min(4, cell_w // max(1, im.width), 260 // max(1, im.height)))
            if im.width * scale > cell_w:
                scale = max(1, cell_w // im.width)
            pair.append(im.resize((im.width * scale, im.height * scale), Image.NEAREST))
        rows.append((s, pair))
    width = pad * 3 + cell_w * 2
    height = sum(max(p[0].height, p[1].height) + label_h + pad for _, p in rows) + pad
    sheet = Image.new("RGB", (width, height), (24, 26, 30))
    draw = ImageDraw.Draw(sheet)
    y = pad
    for s, pair in rows:
        draw.text((pad, y), f"{s['rel']}  {s['colors_before']}->{s['colors_after']} colors  selout {s['selout_px']}px", fill=(230, 230, 220))
        y += label_h
        row_h = max(p.height for p in pair)
        for i, p in enumerate(pair):
            x = pad + i * (cell_w + pad)
            # 棋盤底看透明邊
            for cy in range(y, y + p.height, 8):
                for cx in range(x, x + p.width, 8):
                    if ((cx - x) // 8 + (cy - y) // 8) % 2:
                        draw.rectangle([cx, cy, cx + 7, cy + 7], fill=(52, 56, 62))
            sheet.paste(p, (x, y), p)
        y += row_h + pad
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    print(f"contact sheet -> {out}（{width}x{height}，左改前右改後）")


SAMPLES = [
    "hires/akai_walk.png", "hires/lucky_walk.png", "lucky/lucky_walk.png",
    "hires/zombie_basic.png", "hires/zombie_runner.png", "hires/crew_bases.png",
    "hires/animal_dog_0.png", "hires/prop_car_red.png", "hires/prop_campfire.png",
    "hires/prop_flagpole.png", "hires/wpn_ak47_body.png", "hires/scenery_sky_night.png",
    "hires/scenery_lt_shop_lit.png", "hires/awning_red_204.png",
    "hires/illus_menu.png", "hires/comic_ambush_s1.png",
]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dry-run", action="store_true", help="只統計不寫檔")
    ap.add_argument("--only", default=None, help="只處理檔名符合 glob 的圖")
    ap.add_argument("--contact-sheet", type=Path, default=None, help="產出抽樣改前／改後對照圖")
    ap.add_argument("--json", type=Path, default=None, help="逐檔報告寫 JSON")
    args = ap.parse_args()

    pal = Palette()
    files = sorted(SPRITES.rglob("*.png"))
    results = []
    by_group: dict[str, Counter] = defaultdict(Counter)
    for f in files:
        rel = str(f.relative_to(SPRITES))
        group = group_of(rel)
        if group == "exclude":
            by_group[group]["files"] += 1
            continue
        if args.only and not fnmatch.fnmatch(Path(rel).name, args.only):
            continue
        r = process(f, rel, pal)
        results.append(r)
        c = by_group[group]
        c["files"] += 1
        c["changed_files"] += 1 if r["changed_px"] else 0
        c["changed_px"] += r["changed_px"]
        c["opaque_px"] += r["opaque_px"]
        c["selout_px"] += r["selout_px"]
        c["quantized_files"] += 1 if r["quantized"] else 0
        c["over_limit_after"] += 1 if r["per_frame_after"] > r["limit"] else 0
        if not args.dry_run and r["changed_px"]:
            Image.fromarray(r["image"]).save(f)

    print(f"{'類別':10} {'檔案':>5} {'有改':>5} {'量化':>5} {'改像素%':>8} {'selout px':>10} {'改後超標':>8}")
    for group in sorted(by_group):
        c = by_group[group]
        pct = 100 * c["changed_px"] / c["opaque_px"] if c["opaque_px"] else 0
        print(f"{group:10} {c['files']:5} {c['changed_files']:5} {c['quantized_files']:5} {pct:7.1f}% {c['selout_px']:10} {c['over_limit_after']:8}")
    mode = "dry-run（未寫檔）" if args.dry_run else "已套用"
    print(f"\n{mode}：共 {len(results)} 張納入，{sum(1 for r in results if r['changed_px'])} 張有變更。")

    if args.contact_sheet:
        wanted = [r for r in results if r["rel"] in SAMPLES]
        contact_sheet(wanted, args.contact_sheet)
    if args.json:
        slim = [{k: v for k, v in r.items() if k not in ("image", "orig")} for r in results]
        args.json.write_text(json.dumps(slim, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"逐檔報告 -> {args.json}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
