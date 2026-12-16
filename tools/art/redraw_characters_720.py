#!/usr/bin/env python3
"""《殘光據點》1280x720 升級：角色重繪（同一人台 3.5 頭身）。

標準（使用者確認，對照圖 character-lineup.png）：
  成人 56 邏輯px（馬克 60／跑屍 54／巨屍 62 寬 1.4x）、頭 16px、3.5 頭身、
  每角色 <=16 色取自 48+8 主調色盤、1px selout、左上 45 度光。
  阿凱紅上衣卡其短褲、馬克迷彩戰術、好運姐紅髮豹紋、隊員/霧屍個性保留。

作法（程式化重繪，非最近鄰放大）：
  1) 比例重映射：逐格以腳底列為錨，垂直分段 warp（頭部區段拉長到全高
     2/7、軀幹腿部壓縮），水平依高度帶加寬頭部（距離衰減，不拉長
     伸出的手臂/武器），整體縮到目標身高。影格數、編號、腳底錨不變。
  2) 角色改色：阿凱白襯衫->紅上衣、藍長褲->卡其短褲+膚色小腿；
     好運姐豹紋斑點/紅髮挑染；馬克迷彩斑塊；霧屍傷口/污漬。
  3) 細節合成：臉部（眼/眉/嘴）、髮絲、衣褶、口袋/褲腳/襪口、
     裝備點綴、動物毛流與傷口，皆以確定性雜湊落在對應色區。
  4) 左上光：上/左邊緣提亮一階；selout：外框改為依內側色相的深色
     （霧屍維持 v<0.11，ZombieComposer 分區不變）。
  5) 量化：吸附 48+8 調色盤，逐表/逐人合併到 <=16 色。
  crew_bases_regions 與 player_shoot_regions 用同一 warp 同步變形；
  握把 json 手部錨點以同一 warp 換算；64 版由 hires 降採同步，
  64-only 的阿凱武器表/player 表以 1x 參數直接重繪。

冪等：輸出雜湊記錄在 redraw_characters_720.manifest.json，
已重繪的檔案重跑時跳過。--force 忽略雜湊（會在現圖上再疊一次，
僅供從 git 還原原圖後重跑）。
"""
from __future__ import annotations
import argparse, colorsys, hashlib, json, math
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SPR = ROOT / "public/assets/sprites"
HIRES = SPR / "hires"
MANIFEST = Path(__file__).with_name("redraw_characters_720.manifest.json")

PAL = json.loads((Path(__file__).parent / "palette.json").read_text())
def hx(h): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5))
PALETTE = [hx(c["hex"]) for c in PAL["main"] + PAL["reserved"]]
PNAME = {c["name"]: hx(c["hex"]) for c in PAL["main"] + PAL["reserved"]}
PAL_ARR = np.array(PALETTE, float)

def snap(rgb):
    d = ((PAL_ARR - np.array(rgb, float)) ** 2 * [0.30, 0.59, 0.11]).sum(1)
    return PALETTE[int(d.argmin())]

def lum(c): return 0.299*c[0] + 0.587*c[1] + 0.114*c[2]
def hsv(c): return colorsys.rgb_to_hsv(c[0]/255, c[1]/255, c[2]/255)
def hash2(x, y, s=0):
    h = (x*374761393 + y*668265263 + s*2246822519) & 0xFFFFFFFF
    h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0

# 明暗階：同色相方向在調色盤裡找亮/暗一階
from functools import lru_cache
@lru_cache(maxsize=None)
def shade_step(c, dl):
    h, s, v = hsv(c); best, bd = c, 1e9
    for p in PALETTE:
        ph, ps, pv = hsv(p)
        dh = min(abs(ph-h), 1-abs(ph-h))
        if s > 0.12 and ps < 0.05: continue
        d = dh*260 + abs(ps-s)*60 + abs((lum(p)-lum(c)) - dl)*1.6
        if d < bd: bd, best = d, p
    return best

# ── 比例 warp ────────────────────────────────────────────────
HEAD_SRC = 0.19      # 原圖頭部佔全高（約 6.5 頭身的頭+頸）
HEAD_TGT = 2/7       # 3.5 頭身

class Warp:
    """foot: 腳底列；src_h: 原站姿高；tgt_h: 目標高（同單位）；cx: 中線 x"""
    def __init__(self, foot, src_h, tgt_h, cx, head_w=1.42, body_w=0.99):
        self.foot, self.src_h, self.tgt_h, self.cx = foot, src_h, tgt_h, cx
        self.head_w, self.body_w = head_w, body_w
    def out_to_src_y(self, y):
        t = (self.foot - y) / self.tgt_h          # 0=腳底 1=頭頂
        if t <= 0: return self.foot + (y - self.foot) * (self.src_h/self.tgt_h)
        u = 1 - t                                  # 0=頭頂
        if u < HEAD_TGT: su = u * HEAD_SRC/HEAD_TGT
        else: su = HEAD_SRC + (u-HEAD_TGT) * (1-HEAD_SRC)/(1-HEAD_TGT)
        return self.foot - (1-su) * self.src_h
    def src_to_out_y(self, y):
        su = 1 - (self.foot - y) / self.src_h
        if su < HEAD_SRC: u = su * HEAD_TGT/HEAD_SRC
        else: u = HEAD_TGT + (su-HEAD_SRC) * (1-HEAD_TGT)/(1-HEAD_SRC)
        return self.foot - (1-u) * self.tgt_h
    def width_at(self, y):
        u = 1 - (self.foot - y) / self.tgt_h       # 0=頭頂
        if u < HEAD_TGT: return self.head_w + (self.body_w-self.head_w) * (u/HEAD_TGT)**2
        return self.body_w
    def map_point(self, x, y):
        oy = self.src_to_out_y(y)
        w = self.width_at(oy)
        f = 1 + (w-1) * math.exp(-((x-self.cx)/30.0)**2)
        return self.cx + (x-self.cx)*f, oy
    def apply(self, fr: np.ndarray) -> np.ndarray:
        H, W = fr.shape[:2]
        out = np.zeros_like(fr)
        ys = np.array([self.out_to_src_y(y) for y in range(H)])
        sy = np.clip(np.round(ys).astype(int), 0, H-1)
        for y in range(H):
            if ys[y] < -0.5 or ys[y] > H-0.5: continue
            w = self.width_at(y)
            xs = np.arange(W, dtype=float)
            f = 1 + (w-1) * np.exp(-((xs-self.cx)/30.0)**2)
            sx = np.clip(np.round(self.cx + (xs-self.cx)/f).astype(int), 0, W-1)
            out[y] = fr[sy[y], sx]
        return out

def frame_bbox(fr):
    op = fr[:, :, 3] > 10
    ys, xs = np.nonzero(op.any(1))[0], np.nonzero(op.any(0))[0]
    if not len(ys): return None
    return xs.min(), ys.min(), xs.max(), ys.max()

def sheet_frames(im, fw, fh):
    return [im[:, i*fw:(i+1)*fw] for i in range(im.shape[1]//fw)]

def standing_ref(frames):
    hs, bots, cxs = [], [], []
    for fr in frames:
        b = frame_bbox(fr)
        if b and b[3]-b[1]+1 > fr.shape[0]*0.62:
            hs.append(b[3]-b[1]+1); bots.append(b[3])
            op = fr[:, :, 3] > 10
            cxs.append(np.nonzero(op)[1].mean())
    if not hs: return None
    return float(np.median(hs)), float(np.median(bots)), float(np.median(cxs))

# ── 改色與細節 ───────────────────────────────────────────────
RED_RAMP = [PNAME[n] for n in ("wine_dark", "rust_dark", "brick_red", "blood")]
KHAKI_RAMP = [PNAME[n] for n in ("wood_dark", "wood_light", "sand", "sand_light")]
SKIN_RAMP = [PNAME[n] for n in ("skin_shadow", "skin_mid", "skin_light", "sand_light")]
def ramp_pick(ramp, v, lo=0.0, hi=1.0):
    t = min(0.999, max(0.0, (v-lo)/max(1e-6, hi-lo)))
    return ramp[int(t*len(ramp))]

def recolor_akai(fr, foot, k):
    """白襯衫->紅上衣；藍長褲->卡其短褲+膚色小腿（k=每邏輯px的素材px）"""
    out = fr.copy(); H, W = fr.shape[:2]
    waist, knee = foot-30*k, foot-19*k
    b = frame_bbox(fr); lying = b and (b[3]-b[1]+1) < 42*k
    for y in range(H):
        for x in range(W):
            if fr[y, x, 3] <= 10: continue
            c = tuple(fr[y, x, :3]); h, s, v = hsv(c)
            if y < foot-38*k and v < 0.3 and (s < 0.35 or 0.2 < h < 0.5):
                out[y, x, :3] = PNAME["wood_dark"] if v > 0.14 else PNAME["ink_warm"]
            elif v > 0.42 and s < 0.28 and (y < waist+4*k or lying):
                out[y, x, :3] = ramp_pick(RED_RAMP, v, 0.4, 1.0)      # 紅上衣
            elif 0.5 < h < 0.68 and s > 0.18 and v > 0.08:             # 藍褲
                if lying or y < knee:
                    out[y, x, :3] = ramp_pick(KHAKI_RAMP, v+0.25, 0.05, 0.85)
                elif y < foot-4*k:
                    out[y, x, :3] = PNAME["skin_light"] if v > 0.22 else PNAME["skin_mid"]  # 小腿
                else:
                    out[y, x, :3] = PNAME["shirt_light"]               # 襪口
    return out

def detail_pass(fr, kind, foot, k, seed=0):
    """臉/髮絲/衣褶/裝備/傷口/毛流：落在對應色區的確定性細節。"""
    out = fr.copy(); H, W = fr.shape[:2]
    op = fr[:, :, 3] > 10
    b = frame_bbox(fr)
    if not b: return out
    standing = (b[3]-b[1]+1) > 44*k
    for y in range(H):
        for x in range(W):
            if not op[y, x]: continue
            c = tuple(fr[y, x, :3]); h, s, v = hsv(c); L = lum(c)
            r = hash2(x//max(1,k), y//max(1,k), seed)
            top_zone = y < foot-38*k
            # 髮絲：頭部深色區斜向挑亮
            if kind in ("akai", "lucky", "crew") and top_zone and v < 0.34 and s < 0.75:
                if (x + 2*y) % (5*k) < k and r < 0.55:
                    out[y, x, :3] = shade_step(c, 26)
            # 好運姐紅髮挑染 + 豹紋
            if kind == "lucky":
                if top_zone and 0.9 < h or (top_zone and h < 0.06 and s > 0.3):
                    if (x - y) % (9*k) < k and r < 0.45: out[y, x, :3] = PNAME["brick_red"]
                if foot-38*k < y < foot-20*k and 0.05 < h < 0.14 and s > 0.25 and v > 0.3:
                    cx, cy = x//(4*k), y//(4*k)
                    if hash2(cx, cy, 7) > 0.25 and (x//k) % 4 < 2 and (y//k) % 4 < 2:
                        out[y, x, :3] = PNAME["wood_dark"] if r < 0.5 else PNAME["skin_shadow"]
            # 衣褶：軀幹/腿部中明度布料加暗褶線與亮邊
            if kind in ("akai", "lucky", "crew", "zombie") and not top_zone and 0.12 < v < 0.92 and s < 0.85 and not (0.02 < h < 0.13 and s > 0.18 and v > 0.35):
                if (x + (y//(3*k))) % (7*k) < k and r < 0.4:
                    out[y, x, :3] = shade_step(c, -22)
                elif (x + 3) % (11*k) < k and y < foot-18*k and r < 0.3:
                    out[y, x, :3] = shade_step(c, 18)
            # 霧屍傷口/污漬：皮膚與上衣的血漬斑
            if kind == "zombie":
                skin = 0.19 < h < 0.46 and s > 0.07 and v > 0.15
                shirt = s < 0.1 and v > 0.5
                cx, cy = x//(5*k), y//(5*k)
                if (skin or shirt) and hash2(cx, cy, 11+seed) > 0.94 and r < 0.7:
                    out[y, x, :3] = PNAME["blood_dark"] if r < 0.35 else PNAME["rust_dark"]
                if skin and (x+y) % (6*k) < k and r < 0.35:   # 筋絡/裂口
                    out[y, x, :3] = shade_step(c, -30)
            # 動物毛流 + 傷口
            if kind == "animal" and v > 0.1:
                if (x + 2*y) % (4*k) < k and r < 0.45: out[y, x, :3] = shade_step(c, -20)
                elif (x - y) % (9*k) < k and r < 0.3: out[y, x, :3] = shade_step(c, 20)
                cx, cy = x//(6*k), y//(6*k)
                if hash2(cx, cy, 13+seed) > 0.96 and r < 0.6 and s > 0.1:
                    out[y, x, :3] = PNAME["blood_dark"]
    # 臉部：站姿時在膚色區前緣畫眼/眉/嘴
    if standing and kind in ("akai", "lucky", "crew"):
        skin = np.zeros((H, W), bool)
        for y in range(max(0, int(foot-56*k)), int(foot-36*k)):
            for x in range(W):
                if op[y, x]:
                    c = tuple(fr[y, x, :3]); h, s, v = hsv(c)
                    if 0.02 < h < 0.13 and 0.15 < s < 0.75 and v > 0.35: skin[y, x] = True
        ys, xs = np.nonzero(skin)
        if len(ys) > 30*k:
            fx, ty = int(xs.max()), int(ys.min())
            eye_y = ty + int((ys.max()-ty)*0.55)
            for dy in range(0, 2*k):
                for dx in range(0, max(1, k)):
                    if 0 <= eye_y+dy < H and 0 <= fx-3*k+dx < W and skin[eye_y+dy, fx-3*k+dx]:
                        out[eye_y+dy, fx-3*k+dx, :3] = PNAME["ink"]
            brow_y = eye_y - 2*k
            for dx in range(0, 3*k):
                if 0 <= brow_y < H and 0 <= fx-4*k+dx < W and skin[brow_y, fx-4*k+dx]:
                    out[brow_y, fx-4*k+dx, :3] = PNAME["wood_dark"]
            mouth_y = eye_y + 5*k if kind == 'lucky' else -99
            for dx in range(0, 2*k):
                if 0 <= mouth_y < H and 0 <= fx-2*k+dx < W and skin[mouth_y, fx-2*k+dx]:
                    out[mouth_y, fx-2*k+dx, :3] = PNAME["blood_dark"]
    return out

def light_and_selout(fr, kind):
    """左上45度光提亮上/左邊緣；外框 selout（依內側色相的深色）。"""
    out = fr.copy(); H, W = fr.shape[:2]
    op = fr[:, :, 3] > 10
    pad = np.pad(op, 1)
    for y in range(H):
        for x in range(W):
            if not op[y, x]: continue
            c = tuple(fr[y, x, :3])
            up, left = pad[y, x+1], pad[y+1, x]
            down, right = pad[y+2, x+1], pad[y+1, x+2]
            edge = not (up and left and down and right)
            if not edge: continue
            if lum(c) < 42:  # 原外框 -> selout：取內側鄰居色相的深階
                inner = None
                for dy, dx in ((1,1),(0,1),(1,0),(-1,1),(1,-1),(0,-1),(-1,0),(-1,-1)):
                    yy, xx = y+dy, x+dx
                    if 0 <= yy < H and 0 <= xx < W and op[yy, xx] and lum(tuple(fr[yy, xx, :3])) >= 42:
                        inner = tuple(fr[yy, xx, :3]); break
                if inner:
                    h, s, _ = hsv(inner)
                    if kind == "zombie":  # 維持 Outline 分區 v<0.11
                        cand = [PNAME[n] for n in ("ink", "ink_blue", "ink_green", "ink_warm")]
                        out[y, x, :3] = min(cand, key=lambda p: min(abs(hsv(p)[0]-h), 1-abs(hsv(p)[0]-h)))
                    else:
                        tgt = shade_step(inner, -lum(inner)+ (30 if (not up or not left) else 16))
                        out[y, x, :3] = tgt if lum(tgt) < 60 else PNAME["ink_warm"]
            elif not up or not left:  # 受光邊緣提亮一階
                out[y, x, :3] = shade_step(c, 20)
            elif not down or not right:  # 背光邊緣壓暗
                out[y, x, :3] = shade_step(c, -16)
    return out

def quantize(frames, limit=16):
    """吸附調色盤並把整組（表/個人）色數合併到 limit 內。"""
    groups = frames if isinstance(frames, list) else [frames]
    counts = {}
    snapped = []
    for fr in groups:
        out = fr.copy(); op = fr[:, :, 3] > 10
        cols, inv = np.unique(fr[op][:, :3].reshape(-1, 3), axis=0, return_inverse=True)
        mapped = np.array([snap(tuple(c)) for c in cols], np.uint8)
        out[op, :3] = mapped[inv]
        out[~op] = 0; out[op, 3] = 255
        snapped.append(out)
        for c, n in zip(mapped.tolist(), np.bincount(inv)):
            counts[tuple(c)] = counts.get(tuple(c), 0) + int(n)
    while len(counts) > limit:
        cols = list(counts)
        # 合併「像素最少且與他色最近」的顏色
        best = None
        for c in cols:
            for d in cols:
                if c == d: continue
                hd = min(abs(hsv(c)[0]-hsv(d)[0]), 1-abs(hsv(c)[0]-hsv(d)[0]))
                dist = sum((a-b)**2 for a, b in zip(c, d)) * (1 + counts[c]/max(counts.values())) * (1 + hd*10)
                if best is None or dist < best[0]: best = (dist, c, d)
        _, src_c, dst_c = best
        for out in snapped:
            m = (out[:, :, :3] == np.array(src_c)).all(2) & (out[:, :, 3] > 10)
            out[m, :3] = dst_c
        counts[dst_c] += counts.pop(src_c)
    return snapped if isinstance(frames, list) else snapped[0]

# ── 主流程 ───────────────────────────────────────────────────
CREW_IDS = ["trench","hoodie","bruiser","teen","doctor","police","worker","granny",
            "punk","soldier","office","track","overalls","oldcoat","fatman","tinyold","tall","muscle"]
CREW_TGT = [56,56,57,54,56,57,56,53,56,60,56,56,56,55,55,52,58,57]  # 馬克60、長者矮、tall高：個性保留
CREW_W   = [1,1,1.08,0.94,1,1.02,1,0.96,0.97,1.05,1,1,1.03,1,1.12,0.95,0.96,1.08]

def load(p): return np.array(Image.open(p).convert("RGBA"))
def save(p, im): Image.fromarray(im, "RGBA").save(p)
def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()

def camo_pass(fr, foot, k):
    out = fr.copy(); H, W = fr.shape[:2]
    for y in range(H):
        for x in range(W):
            if fr[y, x, 3] <= 10: continue
            c = tuple(fr[y, x, :3]); h, s, v = hsv(c)
            if 0.15 < h < 0.45 and v > 0.08 and y > foot-42*k:  # 迷彩布料斑塊
                cx, cy = x//(5*k), y//(4*k); r = hash2(cx, cy, 21)
                if r > 0.72: out[y, x, :3] = PNAME["olive_deep"]
                elif r < 0.18: out[y, x, :3] = PNAME["khaki_olive"]
    return out

def redraw_sheet(im, fw, fh, kind, tgt_logical, k, body_w=0.99, head_w=1.42, seed=0, src_h=None):
    frames = sheet_frames(im, fw, fh)
    ref = standing_ref(frames)
    if ref is None: ref = (fh*0.9, fh-3, fw/2)
    _, foot, cx = ref
    if src_h is None: src_h = ref[0]
    warp = Warp(foot, src_h*k if k == 1 and src_h < 70 else src_h, tgt_logical*k, cx, head_w, body_w)
    out = []
    for i, fr in enumerate(frames):
        f = warp.apply(fr)
        if kind == "akai": f = recolor_akai(f, foot, k)
        f = detail_pass(f, kind, foot, k, seed+i)
        f = light_and_selout(f, kind)
        out.append(f)
    return np.concatenate(quantize(out, 16), axis=1), warp

def downscale2(im, mask=False):
    H, W = im.shape[:2]
    b = im.reshape(H//2, 2, W//2, 2, 4)
    if mask:
        return b[:, 0, :, 0].copy()
    op = b[:, :, :, :, 3] > 10
    alpha = np.where(op.sum((1, 3)) >= 2, 255, 0).astype(np.uint8)
    col = np.zeros((H//2, W//2, 3), float); cnt = np.maximum(op.sum((1, 3)), 1)
    for ch in range(3):
        col[:, :, ch] = (b[:, :, :, :, ch] * op).sum((1, 3)) / cnt
    out = np.dstack([col.astype(np.uint8), alpha])
    return quantize(out, 16)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    done = []
    def fresh(p):
        return not args.force and manifest.get(str(p.relative_to(ROOT))) == sha(p)
    def record(p):
        manifest[str(p.relative_to(ROOT))] = sha(p); done.append(str(p.relative_to(ROOT)))

    warps = {}
    # hires 人形表
    specs = []
    for p in sorted(HIRES.glob("akai_*.png")): specs.append((p, 128, "akai", 56, {"src_h": 122}))
    for p in sorted(HIRES.glob("lucky_*.png")): specs.append((p, 128, "lucky", 56, {"src_h": 116}))
    specs += [(HIRES/"zombie_basic.png", 128, "zombie", 56, {"src_h": 118}),
              (HIRES/"zombie_runner.png", 128, "zombie", 54, {"body_w": 0.95, "src_h": 115}),
              (HIRES/"zombie_brute.png", 144, "zombie", 62, {"body_w": 1.16, "head_w": 1.30, "src_h": 132})]
    for p, fw, kind, tgt, kw in specs:
        if fresh(p): continue
        out, warp = redraw_sheet(load(p), fw, fw, kind, tgt, 2, **kw)
        save(p, out); warps[p.stem] = warp; record(p)
    # 握把 json：手部錨點同一 warp 換算（footRow 不變）
    for p in sorted(HIRES.glob("akai_*.json")):
        if fresh(p) or p.stem not in warps: continue
        d = json.loads(p.read_text()); w = warps[p.stem]
        for f in d["frames"]:
            if f.get("hand"):
                x, y = w.map_point(f["hand"][0], f["hand"][1])
                f["hand"] = [round(x), round(y)]
        p.write_text(json.dumps(d, ensure_ascii=False, indent=1)); record(p)
    # 隊員 18 人 + 遮罩同步 warp
    crew_p, mask_p = HIRES/"crew_bases.png", HIRES/"crew_bases_regions.png"
    if not (fresh(crew_p) and fresh(mask_p)):
        crew, mask = load(crew_p), load(mask_p)
        out_frames, mask_frames = [], []
        for i in range(18):
            fr, mf = crew[:, i*128:(i+1)*128], mask[:, i*128:(i+1)*128]
            b = frame_bbox(fr); op = fr[:, :, 3] > 10
            warp = Warp(float(b[3]), float(b[3]-b[1]+1), CREW_TGT[i]*2,
                        float(np.nonzero(op)[1].mean()), 1.42, 0.99*CREW_W[i])
            f = warp.apply(fr)
            if CREW_IDS[i] in ("soldier", "muscle"): f = camo_pass(f, b[3], 2)
            f = detail_pass(f, "crew", b[3], 2, i)
            f = light_and_selout(f, "crew")
            out_frames.append(quantize(f, 16)); mask_frames.append(warp.apply(mf))
        save(crew_p, np.concatenate(out_frames, 1)); record(crew_p)
        save(mask_p, np.concatenate(mask_frames, 1)); record(mask_p)
    # 動物：比例保留，毛流/傷口/光影/量化
    for p in sorted(HIRES.glob("animal_*.png")):
        if fresh(p): continue
        im = load(p); fw, fh = (160,112) if "bear" in p.name else (64,48) if "crow" in p.name else (96,64)
        out = []
        for i, fr in enumerate(sheet_frames(im, fw, fh)):
            f = detail_pass(fr, "animal", fh-1, 2, i)
            out.append(light_and_selout(f, "animal"))
        save(p, np.concatenate(quantize(out, 16), 1)); record(p)
    # 64 版同步（hires 降採）
    sync = {}
    for p in sorted(HIRES.glob("*.png")):
        if not p.name.startswith(("akai", "lucky", "zombie", "crew")): continue
        for cand in (SPR/p.name, SPR/"akai"/p.name, SPR/"lucky"/p.name, SPR/"grip"/p.name):
            if cand.exists(): sync[cand] = p
    for dst, src in sorted(sync.items()):
        if fresh(dst) and fresh(src): continue
        save(dst, downscale2(load(src), mask="regions" in dst.name)); record(dst)
    for p in sorted(HIRES.glob("akai_*.json")):
        for cand in (SPR/"akai"/p.name, SPR/"grip"/p.name):
            if not cand.exists() or (fresh(cand) and fresh(p)): continue
            d = json.loads(cand.read_text()); hd = json.loads(p.read_text())
            for f, hf in zip(d["frames"], hd["frames"]):
                if hf.get("hand"): f["hand"] = [round(hf["hand"][0]/2), round(hf["hand"][1]/2)]
            cand.write_text(json.dumps(d, ensure_ascii=False, indent=1)); record(cand)
    # 64-only：阿凱武器表 + player 槍身表（1x 直接重繪）+ regions 同步
    extra = [(p, 64, 72, "akai", 57) for p in sorted(SPR.glob("akai_ai_*.png"))
             if p.name not in ("akai_ai_idle.png", "akai_ai_walk.png")]
    extra += [(SPR/"player_shoot.png", 64, 64, "crew", 56),
              (SPR/"player_reload.png", 64, 64, "crew", 56)]
    player_warp = None
    for p, fw, fh, kind, tgt in extra:
        if fresh(p): continue
        out, warp = redraw_sheet(load(p), fw, fh, kind, tgt, 1, src_h=63 if fh == 72 else 60)
        save(p, out); record(p)
        if p.name == "player_shoot.png": player_warp = warp
    rp = SPR/"player_shoot_regions.png"
    if player_warp is not None and not fresh(rp):
        im = load(rp)
        save(rp, np.concatenate([player_warp.apply(fr) for fr in sheet_frames(im, 64, 64)], 1)); record(rp)
    MANIFEST.write_text(json.dumps(manifest, indent=1, sort_keys=True))
    print(f"redrawn/synced {len(done)} files")
    for d in done: print(" ", d)

if __name__ == "__main__":
    main()
