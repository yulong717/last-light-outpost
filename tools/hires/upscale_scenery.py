#!/usr/bin/env python3
"""場景/物件/UI/插圖 1280x720 高清化（非角色素材）。

補齊與重做 public/assets/sprites/hires/ 裡缺 2 倍版或密度不足的非角色素材：

1. stage_* / stagebn_*（18 張）：原本只有 300x200 / 208x40 檔案、顯示尺寸同檔案，
   在 1280x720 畫布上每像素被放大 2 倍。這裡產 2 倍 hires 版（600x400 / 416x80），
   由 hiresManifest + assetPacks 的 stageArt 延遲包載入、顯示尺寸不變。
2. awning_*（9 張）/ sign_icons：既有 hires 版是最近鄰假放大（2x2 全同色），重做。
3. wpn_*_disp / wpn_*_big（30 張軍械庫展示圖）：來源檔本身已是顯示尺寸的 2 倍
   （assetPacks.finalizeAssetPacks 載入後縮半），所以 hires 版維持同像素尺寸，
   只做材質細節重繪；HIRES 開啟時由 armoryDisplay 包優先載 hires 版。
4. scenery_sky_night / scenery_far_industrial / scenery_floor_checker：
   既有 hires 版 2x2 同色率 > 0.9（大面積平塗），同尺寸補材質細節（水平平鋪，細節 x 向 wrap）。

方法（不是最近鄰放大）：
- EPX/Scale2x 邊緣感知放大：依鄰居顏色關係決定每個子像素，斜邊/曲線在 2 倍像素上重繪。
- 材質細節 pass（只動平坦色塊內部、不改輪廓）：依主調色盤色系分類加
  裂紋（混凝土/金屬）、木紋（木/沙/鏽）、鏽蝕斑（金屬/混凝土）、玻璃反光斜線
  （丹寧/夜色/玻璃）、苔蘚斑點（植被）、布面折痕（遮陽棚）等。
- 左上光邊緣 pass：透明背景素材的上/左緣提亮一階、下/右緣壓暗一階。
- 所有新顏色都量化回 48+8 主調色盤（tools/art/palette.json）同色系鄰階。

用法：
  python3 tools/hires/upscale_scenery.py           # 產生/重做上述 hires 素材
  python3 tools/hires/upscale_scenery.py --check   # 只盤點密度與調色盤對齊，不寫檔
產生後跑 python3 tools/hires/gen_manifest.py 更新 src/render/hiresManifest.ts。
注意：第 4 類同尺寸補細節是就地修改 hires 檔，重跑前先 git checkout 那 3 張還原，
否則細節會疊加；其餘工作來源與輸出分離，可安全重跑。
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[2]
SPRITES = REPO / "public/assets/sprites"
HIRES = SPRITES / "hires"
PALETTE = json.loads((REPO / "tools/art/palette.json").read_text(encoding="utf8"))

# ── 調色盤 ────────────────────────────────────────────────────────────────
ENTRIES = PALETTE["main"] + PALETTE["reserved"]
PAL_RGB = np.array([tuple(int(e["hex"][i:i + 2], 16) for i in (1, 3, 5)) for e in ENTRIES], dtype=np.int32)
PAL_FAMILY = [e["family"] for e in ENTRIES]
PAL_LUM = PAL_RGB @ np.array([0.299, 0.587, 0.114])
PAL_INDEX = {tuple(c): i for i, c in enumerate(PAL_RGB.tolist())}


def nearest_pal(rgb: np.ndarray) -> np.ndarray:
    """(...,3) -> 最近調色盤索引（加權距離）。素材顏色少，先取 unique 再映射。"""
    flat = rgb.reshape(-1, 3).astype(np.int32)
    uniq, inverse = np.unique(flat, axis=0, return_inverse=True)
    w = np.array([0.30, 0.59, 0.11])
    d = ((uniq[:, None, :] - PAL_RGB[None, :, :]) ** 2 * w).sum(axis=2)
    return d.argmin(axis=1).astype(np.int32)[inverse].reshape(rgb.shape[:-1])


def step_table(delta_lum: float) -> np.ndarray:
    """每個調色盤色往亮/暗一階的索引：同色系優先，目標明度差約 delta_lum。"""
    table = np.arange(len(ENTRIES), dtype=np.int32)
    for i in range(len(ENTRIES)):
        target = PAL_LUM[i] + delta_lum
        same = [j for j in range(len(ENTRIES)) if PAL_FAMILY[j] == PAL_FAMILY[i] and j != i]
        pool = same if same else list(range(len(ENTRIES)))
        # 同色系裡找明度最接近目標、且方向正確的；沒有就退到全域最近明度
        cand = [j for j in pool if (PAL_LUM[j] - PAL_LUM[i]) * delta_lum > 2]
        if not cand:
            cand = [j for j in range(len(ENTRIES)) if (PAL_LUM[j] - PAL_LUM[i]) * delta_lum > 2]
        if cand:
            # 跨色系時懲罰色相差，避免藍灰金屬暗一階跳成磚紅（明度相同但色相全錯）
            def score(j: int) -> float:
                d = PAL_RGB[j] - PAL_RGB[i]
                return abs(PAL_LUM[j] - target) + 0.55 * float(np.sqrt((d * d).sum()))
            table[i] = min(cand, key=score)
    return table


STEP_UP = step_table(20)      # 提亮一階
STEP_DOWN = step_table(-20)   # 壓暗一階
STEP_UP2 = step_table(38)
STEP_DOWN2 = step_table(-38)
FAMILIES = sorted(set(PAL_FAMILY))
FAMILY_ID = {f: i for i, f in enumerate(FAMILIES)}
PAL_FAM_ID = np.array([FAMILY_ID[f] for f in PAL_FAMILY], dtype=np.int32)


def fam_ids(*names: str) -> set[int]:
    return {FAMILY_ID[n] for n in names if n in FAMILY_ID}


# ── EPX / Scale2x ─────────────────────────────────────────────────────────
def epx(img: np.ndarray) -> np.ndarray:
    """邊緣感知 2 倍放大。img: (h,w,4) uint8 -> (2h,2w,4)。

    經典 EPX 規則：子像素取鄰居色而非一律取中心色，斜邊與曲線因此在
    2 倍像素上重繪；平坦區維持原色（之後由材質 pass 補細節）。
    透明像素視為一種顏色參與判斷，輪廓斜邊也會被平滑。
    """
    a = img.astype(np.int32)
    key = (a[..., 0] << 24) | (a[..., 1] << 16) | (a[..., 2] << 8) | a[..., 3]
    p = np.pad(key, 1, mode="edge")
    c = p[1:-1, 1:-1]
    up, down, left, right = p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:]
    # 四個子像素（左上/右上/左下/右下）的 EPX 規則
    tl = np.where((left == up) & (left != down) & (up != right), left, c)
    tr = np.where((up == right) & (up != left) & (right != down), right, c)
    bl = np.where((down == left) & (down != right) & (left != up), left, c)
    br = np.where((right == down) & (right != up) & (down != left), right, c)
    h, w = c.shape
    out_key = np.empty((h * 2, w * 2), dtype=np.int64)
    out_key[0::2, 0::2], out_key[0::2, 1::2] = tl, tr
    out_key[1::2, 0::2], out_key[1::2, 1::2] = bl, br
    out = np.empty((h * 2, w * 2, 4), dtype=np.uint8)
    out[..., 0] = (out_key >> 24) & 255
    out[..., 1] = (out_key >> 16) & 255
    out[..., 2] = (out_key >> 8) & 255
    out[..., 3] = out_key & 255
    # 半透明像素不參與平滑：子像素 alpha 直接沿用中心，避免光暈被改形
    semi = (img[..., 3] > 0) & (img[..., 3] < 250)
    if semi.any():
        nn = np.repeat(np.repeat(img, 2, axis=0), 2, axis=1)
        m = np.repeat(np.repeat(semi, 2, axis=0), 2, axis=1)
        out[m] = nn[m]
    return out


# ── 材質細節 pass ─────────────────────────────────────────────────────────
def _rng(seed_text: str) -> np.random.Generator:
    seed = int.from_bytes(hashlib.sha256(seed_text.encode()).digest()[:8], "little")
    return np.random.default_rng(seed)


def detail_pass(img: np.ndarray, seed_text: str, *, strength: float = 1.0,
                wrap_x: bool = False, fabric: bool = False, sky: bool = False,
                windows: bool = False) -> np.ndarray:
    """在平坦色塊內部加材質細節；不改輪廓、不動半透明與近黑描邊色。

    img: (h,w,4) uint8，顏色假設已在主調色盤上（不在的先量化）。
    """
    out = img.copy()
    h, w = img.shape[:2]
    if h < 4 or w < 4:
        return out
    rng = _rng(seed_text)
    alpha = img[..., 3]
    opaque = alpha >= 250
    idx = nearest_pal(img[..., :3])
    fam = PAL_FAM_ID[idx]
    lum = PAL_LUM[idx]

    # 平坦內部：上下左右同色（細節只加在色塊裡面，不糊邊界）
    same = np.ones((h, w), dtype=bool)
    same[1:, :] &= idx[1:, :] == idx[:-1, :]
    same[:-1, :] &= idx[:-1, :] == idx[1:, :]
    same[:, 1:] &= idx[:, 1:] == idx[:, :-1]
    if wrap_x:
        same[:, 0] &= idx[:, 0] == idx[:, -1]
        same[:, -1] &= idx[:, -1] == idx[:, 0]
    else:
        same[:, :-1] &= idx[:, :-1] == idx[:, 1:]
    flat = opaque & same & (lum > 22)  # 近黑描邊/ink 不加噪

    def apply(mask: np.ndarray, table: np.ndarray) -> None:
        m = mask & flat
        if m.any():
            out[m, :3] = PAL_RGB[table[idx[m]]].astype(np.uint8)

    def noise(p: float) -> np.ndarray:
        return rng.random((h, w)) < p * strength

    # 1) 通用顆粒：混凝土/金屬/沙/襯衫等中性材質的明暗斑點（低密度、成簇）
    neutral = np.isin(fam, list(fam_ids("concrete", "metal", "sand", "shirt", "skin")))
    block = np.repeat(np.repeat(rng.random((h // 3 + 1, w // 3 + 1)), 3, axis=0), 3, axis=1)[:h, :w]
    apply(neutral & (block > 0.93) & noise(0.35), STEP_DOWN)
    apply(neutral & (block < 0.07) & noise(0.30), STEP_UP)
    apply(neutral & noise(0.006), STEP_DOWN2)
    apply(neutral & noise(0.004), STEP_UP2)

    # 2) 木紋/布紋：棕色系水平短紋（長 4–16px、1px 高），深淺交錯
    wood = np.isin(fam, list(fam_ids("wood", "sand", "rust")))
    if fabric:
        wood = wood | np.isin(fam, list(fam_ids("concrete", "shirt", "vegetation", "denim")))
    n_streak = int(w * h / 2600 * strength) + (40 if fabric else 0)
    for _ in range(n_streak):
        y = int(rng.integers(0, h))
        x = int(rng.integers(0, w))
        ln = int(rng.integers(4, 17))
        table = STEP_DOWN if rng.random() < 0.65 else STEP_UP
        for k in range(ln):
            xx = (x + k) % w if wrap_x else x + k
            if xx >= w:
                break
            if wood[y, xx] and flat[y, xx] and rng.random() < 0.85:
                out[y, xx, :3] = PAL_RGB[table[idx[y, xx]]]

    # 3) 裂紋：混凝土/金屬/丹寧平坦區的隨機漫步細線（往下偏斜）
    crack_fam = np.isin(fam, list(fam_ids("concrete", "metal", "denim", "night")))
    n_crack = int(w * h / 90000 * strength)
    for _ in range(n_crack):
        y, x = int(rng.integers(0, h)), int(rng.integers(0, w))
        for _step in range(int(rng.integers(6, 22))):
            xx = x % w if wrap_x else x
            if not (0 <= y < h and 0 <= xx < w):
                break
            if crack_fam[y, xx] and flat[y, xx]:
                out[y, xx, :3] = PAL_RGB[STEP_DOWN2[idx[y, xx]]]
            y += int(rng.integers(0, 2)) if rng.random() < 0.7 else -1
            x += int(rng.integers(-1, 2))

    # 4) 鏽蝕：金屬/混凝土上小簇鏽色（rust 系），偏下半部（水漬往下流）
    rust_idx = [i for i, f in enumerate(PAL_FAMILY) if f == "rust"]
    rusty = np.isin(fam, list(fam_ids("metal", "concrete")))
    n_rust = int(w * h / 70000 * strength)
    for _ in range(n_rust):
        cy = int(rng.integers(h // 3, h)) if h > 6 else int(rng.integers(0, h))
        cx = int(rng.integers(0, w))
        col = PAL_RGB[rng.choice(rust_idx[1:3])]  # rust_dark / rust
        for _dot in range(int(rng.integers(2, 9))):
            yy, xx = cy + int(rng.integers(-2, 3)), cx + int(rng.integers(-3, 4))
            if wrap_x:
                xx %= w
            if 0 <= yy < h and 0 <= xx < w and rusty[yy, xx] and flat[yy, xx]:
                out[yy, xx, :3] = col

    # 5) 玻璃/夜色反光：丹寧/夜色/玻璃色系的左上斜向短亮線
    glass = np.isin(fam, list(fam_ids("denim", "night", "glass")))
    n_glint = int(w * h / 60000 * strength)
    for _ in range(n_glint):
        y, x = int(rng.integers(0, h)), int(rng.integers(0, w))
        for k in range(int(rng.integers(3, 9))):
            yy, xx = y - k, x + k
            if wrap_x:
                xx %= w
            if 0 <= yy < h and 0 <= xx < w and glass[yy, xx] and flat[yy, xx]:
                out[yy, xx, :3] = PAL_RGB[STEP_UP[idx[yy, xx]]]

    # 6) 苔蘚/植被斑點
    veg = np.isin(fam, list(fam_ids("vegetation", "zombie_skin")))
    apply(veg & (block > 0.90) & noise(0.4), STEP_UP)
    apply(veg & (block < 0.10) & noise(0.4), STEP_DOWN)

    # 7) 天空：最暗夜色區補星點（霧白/暖光，1px，x 向 wrap 不斷縫）
    if sky:
        dark = opaque & (lum < 45) & np.isin(fam, list(fam_ids("night", "ink", "denim")))
        stars = dark & noise(0.0028)
        star_cols = [PAL_INDEX[(244, 246, 246)], PAL_INDEX[(239, 205, 126)], PAL_INDEX[(124, 154, 171)]]
        ys, xs = np.nonzero(stars)
        for y, x in zip(ys, xs):
            out[y, x, :3] = PAL_RGB[star_cols[int(rng.integers(0, 3))]]
            if rng.random() < 0.25 and x + 1 < w:  # 少數亮星帶十字微光
                out[y, (x + 1) % w, :3] = PAL_RGB[star_cols[2]]

        # 雲層邊緣抖色：色塊交界處散佈鄰階像素，雲緣不再是整齊的階梯
        edge = opaque & (lum > 22)
        diff = np.zeros((h, w), dtype=bool)
        diff[1:, :] |= idx[1:, :] != idx[:-1, :]
        diff[:-1, :] |= idx[:-1, :] != idx[1:, :]
        diff[:, 1:] |= idx[:, 1:] != idx[:, :-1]
        diff[:, :-1] |= idx[:, :-1] != idx[:, 1:]
        m = edge & diff & noise(0.22)
        out[m, :3] = PAL_RGB[STEP_UP[idx[m]]].astype(np.uint8)

    # 7b) 遠景剪影窗光：單色夜色剪影裡點暖光小窗（2x3px）＋頂緣輪廓光
    if windows:
        sil = opaque & np.isin(fam, list(fam_ids("night", "ink", "denim")))
        pad = np.pad(opaque, 1, constant_values=False)
        rim = sil & ~pad[:-2, 1:-1]
        out[rim, :3] = PAL_RGB[STEP_UP2[idx[rim]]].astype(np.uint8)
        win_cols = [PAL_RGB[PAL_INDEX[(239, 205, 126)]], PAL_RGB[PAL_INDEX[(218, 163, 57)]]]
        ys, xs = np.nonzero(sil & flat)
        n_win = int(w * h / 9000 * strength)
        for _ in range(n_win):
            if len(ys) == 0:
                break
            j = int(rng.integers(0, len(ys)))
            y, x = int(ys[j]), int(xs[j])
            col = win_cols[int(rng.integers(0, 2))]
            for dy in range(3):
                for dx in range(2):
                    xx = (x + dx) % w if wrap_x else x + dx
                    if 0 <= y + dy < h and xx < w and sil[y + dy, xx]:
                        out[y + dy, xx, :3] = col

    # 8) 布面折痕（遮陽棚）：垂直摺線明暗交替 + 下緣縫線
    if fabric:
        fold = (np.arange(w) % 14)
        shade = np.zeros((h, w), dtype=bool)
        shade[:, fold == 0] = True
        apply(shade & noise(0.9), STEP_DOWN)
        light = np.zeros((h, w), dtype=bool)
        light[:, fold == 2] = True
        apply(light & noise(0.9), STEP_UP)
    return out


def edge_light_pass(img: np.ndarray) -> np.ndarray:
    """透明背景素材的左上光：上/左緣（非描邊色）提亮一階，下/右緣壓暗一階。"""
    out = img.copy()
    opaque = img[..., 3] >= 250
    if opaque.all() or not opaque.any():
        return out
    idx = nearest_pal(img[..., :3])
    lum = PAL_LUM[idx]
    pad = np.pad(opaque, 1, constant_values=False)
    above, below = pad[:-2, 1:-1], pad[2:, 1:-1]
    left, right = pad[1:-1, :-2], pad[1:-1, 2:]
    body = opaque & (lum > 30)  # ink 描邊不動
    hi = body & (~above | ~left)
    lo = body & (~below | ~right) & ~hi
    out[hi, :3] = PAL_RGB[STEP_UP[idx[hi]]].astype(np.uint8)
    out[lo, :3] = PAL_RGB[STEP_DOWN[idx[lo]]].astype(np.uint8)
    return out


def quantize(img: np.ndarray) -> np.ndarray:
    out = img.copy()
    opaque = img[..., 3] >= 250
    if not opaque.any():
        return out
    uniq, inverse = np.unique(img[opaque, :3], axis=0, return_inverse=True)
    snapped = PAL_RGB[nearest_pal(uniq)].astype(np.uint8)
    out[opaque, :3] = snapped[inverse]
    return out


# ── 工作清單 ──────────────────────────────────────────────────────────────
def jobs() -> list[dict]:
    """每件工作：來源、輸出 key、模式（epx2=2倍重繪 / detail=同尺寸補細節）。"""
    js: list[dict] = []
    for p in sorted((SPRITES / "stage").glob("stage*.png")):
        js.append(dict(src=p, key=p.stem, mode="epx2", strength=1.0))
    for p in sorted((SPRITES / "scenery/signs").glob("awning_*.png")):
        js.append(dict(src=p, key=p.stem, mode="epx2", strength=0.8, fabric=True))
    js.append(dict(src=SPRITES / "scenery/signs/sign_icons.png", key="sign_icons",
                   mode="epx2", strength=0.35))
    for p in sorted((SPRITES / "weapons/display").glob("wpn_*.png")):
        # 來源已是顯示 2 倍：同尺寸重繪材質（木紋/金屬刮痕/鏽蝕），不放大
        js.append(dict(src=p, key=p.stem, mode="detail", strength=1.4))
    for key, kw in [("scenery_sky_night", dict(sky=True, strength=0.7)),
                    ("scenery_far_industrial", dict(strength=1.0, windows=True)),
                    ("scenery_floor_checker", dict(strength=1.1))]:
        js.append(dict(src=HIRES / f"{key}.png", key=key, mode="detail",
                       wrap_x=True, inplace=True, **kw))
    return js


def uniform_frac(img: np.ndarray) -> float:
    """2x2 子像素全同色的比例（1.0 = 最近鄰假放大）。"""
    h, w = img.shape[:2]
    h2, w2 = h // 2, w // 2
    if h2 == 0 or w2 == 0:
        return 1.0
    blocks = img[:h2 * 2, :w2 * 2].astype(np.int32).reshape(h2, 2, w2, 2, 4)
    uniform = (blocks.max(axis=(1, 3)) == blocks.min(axis=(1, 3))).all(axis=2)
    op = blocks[..., 3].max(axis=(1, 3)) > 0
    return float(uniform[op].mean()) if op.any() else 1.0


def palette_exact_frac(img: np.ndarray) -> float:
    opaque = img[..., 3] >= 250
    if not opaque.any():
        return 1.0
    uniq, counts = np.unique(img[opaque, :3], axis=0, return_counts=True)
    exact = np.array([tuple(c) in PAL_INDEX for c in uniq])
    return float(counts[exact].sum() / counts.sum())


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true", help="只盤點，不寫檔")
    args = ap.parse_args()

    total_before = total_after = 0
    for job in jobs():
        src: Path = job["src"]
        dst = HIRES / f"{job['key']}.png"
        if not src.exists():
            print(f"SKIP 缺來源 {src}")
            continue
        img = np.array(Image.open(src).convert("RGBA"))
        before = dst.stat().st_size if dst.exists() else 0
        if job["mode"] == "epx2":
            out = epx(img)
        else:
            out = img.copy()
        out = detail_pass(out, job["key"], strength=job.get("strength", 1.0),
                          wrap_x=job.get("wrap_x", False), fabric=job.get("fabric", False),
                          sky=job.get("sky", False), windows=job.get("windows", False))
        if job["mode"] == "epx2" or job["key"].startswith("wpn_"):
            out = edge_light_pass(out)
        out = quantize(out)
        total_before += before
        if args.check:
            cur = np.array(Image.open(dst).convert("RGBA")) if dst.exists() else None
            cur_u = f"{uniform_frac(cur):.3f}" if cur is not None else "  缺  "
            print(f"{job['key']:28s} {job['mode']:6s} 現況2x2同色率={cur_u} "
                  f"重繪後={uniform_frac(out):.3f} 調色盤={palette_exact_frac(out):.3f} "
                  f"{img.shape[1]}x{img.shape[0]}->{out.shape[1]}x{out.shape[0]}")
            continue
        Image.fromarray(out).save(dst, optimize=True)
        after = dst.stat().st_size
        total_after += after
        print(f"{job['key']:28s} {img.shape[1]}x{img.shape[0]}->{out.shape[1]}x{out.shape[0]} "
              f"2x2同色率={uniform_frac(out):.3f} {before}->{after} bytes")
    if not args.check:
        print(f"合計 {total_before} -> {total_after} bytes（{total_after / 1048576:.2f} MiB）")
        print("接著跑：python3 tools/hires/gen_manifest.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
