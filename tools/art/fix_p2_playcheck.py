#!/usr/bin/env python3
"""遊玩檢查 P2-10~13 美術修正（一次性，跑過會寫 fix_p2_playcheck.done.json 防重跑）。

P2-10 阿凱：char168 影格表是「連續順序」但播放序列（frameAnim.ts）假設
  「原幀+尾端補幀」佈局，交錯播放把 walk/grip 相位打亂（滑行、收招跳回）。
  本腳本把 char168 的 walk/grip 表重排回舊佈局（以影格相似度自動偵測，
  已是舊佈局就跳過），並放大 walk 下半身腿距相位、修 grip 武器角度
  （swing 6/7 格角度指向頭後、武器被身體遮住；chop 高舉格武器橫過頭）、
  chop 收招三格換成跟隨→備戰→待機、reload 逐格對齊 shoot 的身高/腳底。
P2-11 主選單：illus_menu 阿凱白襯衫改紅上衣、長褲改卡其短褲+膚色小腿。
P2-12 隊員：teen/tinyold 拉高、fatman/muscle 收窄，往成人 168px 標準靠
  （底圖+regions 三種解析度同步 warp，錨點在 crewBaseAnchors.ts 手動同步）。
P2-13 冷氣機：fac_roof_ac 三台同圖做差異（中台翻面+暖色+鏽痕、
  右台冷色壓暗+缺格柵+黃貼紙），153 與 hires 306 同步。
"""
import glob
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SPR = ROOT / "public/assets/sprites"
DONE = Path(__file__).with_name("fix_p2_playcheck.done.json")

# 近戰 11 格播放序列（frameAnim AKAI_MELEE_SEQ）：佈局索引依播放順序
MELEE_SEQ = [0, 6, 1, 7, 2, 8, 3, 9, 4, 10, 5]
WALK_SEQ = [i for pair in zip(range(8), range(8, 16)) for i in pair]


def load(p: Path) -> np.ndarray:
    return np.array(Image.open(p).convert("RGBA"))


def save(p: Path, a: np.ndarray) -> None:
    im = Image.fromarray(a.astype(np.uint8), "RGBA")
    if p.suffix == ".webp" and "regions" not in p.name:
        im.save(p, quality=82, method=6)  # 與 char168 原素材相同壓縮等級
    elif p.suffix == ".webp":
        im.save(p, lossless=True)  # regions 遮罩色需精確
    else:
        im.save(p, optimize=True)


def frames_of(a: np.ndarray, cw: int) -> list[np.ndarray]:
    return [a[:, i * cw:(i + 1) * cw].copy() for i in range(a.shape[1] // cw)]


def join(fr: list[np.ndarray]) -> np.ndarray:
    return np.concatenate(fr, axis=1)


def seq_diff(fr: list[np.ndarray], order: list[int]) -> float:
    tot = 0.0
    for i in range(len(order)):
        a = fr[order[i]].astype(int)
        b = fr[order[(i + 1) % len(order)]].astype(int)
        tot += np.abs(a - b).sum()
    return tot


def to_layout(fr: list[np.ndarray], seq: list[int]) -> list[np.ndarray]:
    """若影格是連續順序（相鄰差異比交錯播放小），重排成原幀+補幀佈局。"""
    raw = seq_diff(fr, list(range(len(fr))))
    inter = seq_diff(fr, seq)
    if raw >= inter:
        return fr
    out = [None] * len(fr)
    for pos, layout_idx in enumerate(seq):
        out[layout_idx] = fr[pos]
    return out  # type: ignore[return-value]


def leg_amplify(fr: np.ndarray, cw: int) -> np.ndarray:
    """下半身水平相位放大：髖部以下越往腳底拉得越開（腳距 x1.38），
    讓 16 格步態的開腳/併腳/交叉差異明顯。"""
    h, w = fr.shape[:2]
    k = cw / 64
    foot = h - 6 * k
    hip = foot - 68 * k
    cx = w / 2
    out = np.zeros_like(fr)
    ys, xs = np.mgrid[0:h, 0:w]
    t = np.clip((ys - hip) / max(1.0, foot - hip), 0, 1)
    factor = 1 + 0.38 * t ** 1.2
    src_x = np.round(cx + (xs - cx) / factor).astype(int)
    valid = (src_x >= 0) & (src_x < w)
    out[valid] = fr[ys[valid], src_x[valid]]
    return out


# ── P2-10 walk ──────────────────────────────────────────────────────────────
WALK_SHEETS = [
    # (路徑, 格寬) char168 連續順序需重排；hires/64 已是舊佈局（偵測會跳過）
    ("char168/akai_walk.webp", 192), ("char168/akai_ready_walk.webp", 192),
    ("char168/akai_ai_walk.webp", 192), ("char168/akai_ai_walk_bat.webp", 192),
    ("char168/akai_ai_walk_knife.webp", 192), ("char168/akai_ai_walk_machete.webp", 192),
    ("hires/akai_walk.png", 128), ("hires/akai_ready_walk.png", 128),
    ("hires/akai_ai_walk.png", 128), ("hires/akai_ai_walk_bat.png", 128),
    ("hires/akai_ai_walk_knife.png", 128), ("hires/akai_ai_walk_machete.png", 128),
    ("akai/akai_walk.png", 64), ("akai/akai_ready_walk.png", 64),
    ("akai_ai_walk.png", 64), ("akai_ai_walk_bat.png", 64),
    ("akai_ai_walk_knife.png", 64), ("akai_ai_walk_machete.png", 64),
]


def fix_walk() -> None:
    for rel, cw in WALK_SHEETS:
        p = SPR / rel
        if not p.exists():
            print("skip missing", rel)
            continue
        fr = to_layout(frames_of(load(p), cw), WALK_SEQ)
        fr = [leg_amplify(f, cw) for f in fr]
        save(p, join(fr))
        print("walk", rel)


# ── P2-10 grip ──────────────────────────────────────────────────────────────
# 依播放順序（連續姿勢）的武器角度：0=正右、90=正下、270=正上。
# swing 原 6/7 格 225/292.5 度武器指向頭後被遮、2 格 15 度橫過頭；
# chop 原 2-4 格武器從頭上橫掃過臉、6 格 235.5 度指向頭後。
GRIP_ANGLES = {
    "swing": [240, 215, 325, 10, 45, 65, 75, 80, 70, 55, 70],
    "chop": [255, 262, 285, 315, 340, 70, 82, 92, 52, 70, 300],
    "stab": [354, 342, 350, 355, 5, 20, 10, 0, 350, 16, 62],
}
GRIP_SCALES = [  # (目錄, 副檔名, 格寬, ready_idle 路徑)
    ("char168", "webp", 192, "char168/akai_ready_idle.webp"),
    ("hires", "png", 128, "hires/akai_ready_idle.png"),
    ("grip", "png", 64, "akai/akai_ready_idle.png"),
]


def fix_grip() -> None:
    for d, ext, cw, idle_rel in GRIP_SCALES:
        sheets: dict[str, list[np.ndarray]] = {}
        datas: dict[str, dict] = {}
        for arch in ("swing", "chop", "stab"):
            p = SPR / d / f"akai_grip_{arch}.{ext}"
            sheets[arch] = to_layout(frames_of(load(p), cw), MELEE_SEQ)
            jp = SPR / d / f"akai_grip_{arch}.json"
            data = json.loads(jp.read_text())
            # json 與圖同步：圖若被重排，json 也要（用同一偵測結果近似：
            # char168 兩者都是連續順序、其餘都是舊佈局）
            if d == "char168":
                frames = [None] * len(data["frames"])
                for pos, layout_idx in enumerate(MELEE_SEQ):
                    frames[layout_idx] = data["frames"][pos]
                data["frames"] = frames
            datas[arch] = data
        idle_fr = frames_of(load(SPR / idle_rel), cw)
        idle_json = SPR / idle_rel.replace(".webp", ".json").replace(".png", ".json")
        idle_hand = json.loads(idle_json.read_text())["frames"][0]["hand"]
        # chop 收招（播放順序 8/9/10 = 佈局 4/10/5）：原圖跳回高舉，
        # 換成 swing 的跟隨彎腰→備戰站姿→ready_idle 待機，手/角度一起換
        chop, swing = sheets["chop"], sheets["swing"]
        chop[MELEE_SEQ[8]] = swing[MELEE_SEQ[9]].copy()
        chop[MELEE_SEQ[9]] = swing[MELEE_SEQ[10]].copy()
        chop[MELEE_SEQ[10]] = idle_fr[0].copy()
        for pos, src_arch, src_pos in ((8, "swing", 9), (9, "swing", 10)):
            datas["chop"]["frames"][MELEE_SEQ[pos]]["hand"] = list(
                datas[src_arch]["frames"][MELEE_SEQ[src_pos]]["hand"])
        datas["chop"]["frames"][MELEE_SEQ[10]]["hand"] = list(idle_hand)
        # 角度（依播放順序寫回佈局索引）
        for arch, angles in GRIP_ANGLES.items():
            for pos, ang in enumerate(angles):
                datas[arch]["frames"][MELEE_SEQ[pos]]["angle"] = ang
        for arch in ("swing", "chop", "stab"):
            save(SPR / d / f"akai_grip_{arch}.{ext}", join(sheets[arch]))
            (SPR / d / f"akai_grip_{arch}.json").write_text(
                json.dumps(datas[arch], indent=1, ensure_ascii=False) + "\n")
            print("grip", d, arch)



def fix_akai_seq_layout() -> None:
    """char168 阿凱其餘影格表（ai_melee/idle/hit/death/run）同樣是連續順序，
    一併重排回原幀+補幀佈局（偵測已是舊佈局會跳過）。"""
    idle_seq = [0, 4, 1, 5, 2, 6, 3, 7]
    jobs = [(g, idle_seq) for g in sorted(glob.glob(str(SPR / "char168/akai_*idle*.webp")))]
    jobs += [(g, MELEE_SEQ) for g in sorted(glob.glob(str(SPR / "char168/akai_ai_melee*.webp")))]
    jobs += [(str(SPR / "char168/akai_hit.webp"), [0, 3, 1, 4, 2, 5, 6]),
             (str(SPR / "char168/akai_death.webp"), MELEE_SEQ),
             (str(SPR / "char168/akai_run.webp"), WALK_SEQ)]
    for path, seq in jobs:
        p = Path(path)
        fr = to_layout(frames_of(load(p), 192), seq)
        save(p, join(fr))
        print("seq-layout", p.name)
    jp = SPR / "char168/akai_ready_idle.json"
    data = json.loads(jp.read_text())
    frames = [None] * len(data["frames"])
    for pos, layout_idx in enumerate(idle_seq):
        frames[layout_idx] = data["frames"][pos]
    data["frames"] = frames
    jp.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")

# ── P2-10 reload 與 shoot 尺寸統一 ─────────────────────────────────────────
def bbox(fr: np.ndarray) -> tuple[int, int, int, int]:
    ys, xs = np.where(fr[:, :, 3] > 10)
    return xs.min(), ys.min(), xs.max(), ys.max()


def fix_reload() -> None:
    for rel, shoot_rel, cw in [
        ("char168/player_reload.webp", "char168/player.webp", 192),
        ("hires/player_reload.png", "hires/player.png", 128),
        ("player_reload.png", "player_shoot.png", 64),
    ]:
        shoot = frames_of(load(SPR / shoot_rel), cw)[0]
        _, s_top, _, s_bot = bbox(shoot)
        target_h = s_bot - s_top + 1
        out = []
        for fr in frames_of(load(SPR / rel), cw):
            x0, y0, x1, y1 = bbox(fr)
            h = y1 - y0 + 1
            sy = target_h / h
            # 以腳底中心為錨等比縮放，腳底列對齊 shoot
            cx = (x0 + x1) / 2
            new = np.zeros_like(fr)
            ys, xs = np.mgrid[0:fr.shape[0], 0:fr.shape[1]]
            src_y = np.round(y1 - (s_bot - ys) / sy).astype(int)
            src_x = np.round(cx + (xs - cx) / sy).astype(int)
            valid = (src_x >= 0) & (src_x < fr.shape[1]) & (src_y >= 0) & (src_y < fr.shape[0])
            new[valid] = fr[src_y[valid], src_x[valid]]
            out.append(new)
        save(SPR / rel, join(out))
        print("reload", rel, "target_h", target_h, "foot", s_bot)


# ── P2-12 隊員比例 ──────────────────────────────────────────────────────────
# id 索引 -> (水平倍率, 垂直倍率)：往成人 168px/寬約 70 靠，保留個性
CREW_WARP = {3: (0.96, 1.08), 15: (1.02, 1.118), 14: (0.85, 1.024), 17: (0.87, 0.977)}


def warp_frame(fr: np.ndarray, sx: float, sy: float) -> np.ndarray:
    h, w = fr.shape[:2]
    foot = h - h / 32
    cx = w * 93 / 192
    out = np.zeros_like(fr)
    ys, xs = np.mgrid[0:h, 0:w]
    src_x = np.round(cx + (xs - cx) / sx).astype(int)
    src_y = np.round(foot - (foot - ys) / sy).astype(int)
    valid = (src_x >= 0) & (src_x < w) & (src_y >= 0) & (src_y < h)
    out[valid] = fr[src_y[valid], src_x[valid]]
    return out


def fix_crew() -> None:
    for rel, cw in [
        ("char168/crew_bases.webp", 192), ("char168/crew_bases_regions.webp", 192),
        ("hires/crew_bases.png", 128), ("hires/crew_bases_regions.png", 128),
        ("crew_bases.png", 64), ("crew_bases_regions.png", 64),
    ]:
        fr = frames_of(load(SPR / rel), cw)
        for idx, (sx, sy) in CREW_WARP.items():
            fr[idx] = warp_frame(fr[idx], sx, sy)
        save(SPR / rel, join(fr))
        print("crew", rel)


# ── P2-11 主選單阿凱紅上衣 ──────────────────────────────────────────────────
def fix_menu() -> None:
    # 320 版與實際載入的 hires 640 版都要改；用人形輪廓逐列範圍＋藍灰條件，
    # 避免把人物周圍的淺色背景一起染紅
    def row_range(y: int) -> tuple[int, int]:
        if y < 150: return (153, 168)
        if y < 156: return (152, 169)
        if y < 163: return (153, 168)
        if y < 171: return (154, 168)
        return (155, 167)
    for rel in ("illus/illus_menu.png", "hires/illus_menu.png"):
        p = SPR / rel
        a = load(p).astype(int)
        k = a.shape[1] // 320
        for yy in range(148, 180):
            x0, x1 = row_range(yy)
            sub = a[yy * k:(yy + 1) * k, x0 * k:(x1 + 1) * k]
            lum = sub[:, :, :3].mean(axis=2)
            if yy < 163:  # 紅上衣
                m = (lum > 52) & (sub[:, :, 2] >= sub[:, :, 0] - 2)
                t = np.clip(lum / 175, 0, 1)
                col = np.stack([66 + 158 * t, 20 + 44 * t, 18 + 36 * t], axis=2)
            elif yy < 171:  # 卡其短褲
                m = lum < 95
                t = np.clip(lum / 75, 0.4, 1.2)
                col = np.stack([128 * t, 106 * t, 68 * t], axis=2)
            else:  # 膚色小腿
                m = lum < 95
                t = np.clip(lum / 75, 0.4, 1.2)
                col = np.stack([172 * t, 126 * t, 94 * t], axis=2)
            sub[m] = np.concatenate([col[m], np.full((m.sum(), 1), 255)], axis=1)
            a[yy * k:(yy + 1) * k, x0 * k:(x1 + 1) * k] = sub
        save(p, np.clip(a, 0, 255))
        print("menu", rel)


# ── P2-13 冷氣機三台差異 ────────────────────────────────────────────────────
def fix_ac() -> None:
    for rel, k in [("scenery/fac_roof_ac.png", 1), ("hires/scenery_fac_roof_ac.png", 2)]:
        p = SPR / rel
        a = load(p).astype(float)
        # 三台約 x 2-48 / 55-98 / 107-150、y 156-194（153x208 座標，hires x2）
        def box(x0, y0, x1, y1):
            return a[y0 * k:y1 * k, x0 * k:x1 * k]
        # 中台：水平翻面 + 暖色調 + 鏽痕
        mid = box(54, 154, 100, 196)
        mid[:] = mid[:, ::-1]
        mid[:, :, 0] *= 1.08
        mid[:, :, 2] *= 0.88
        for x, y, h in [(62, 172, 10), (72, 178, 8), (88, 168, 12)]:
            rust = box(x, y, x + 1, y + h)
            m = rust[:, :, 3] > 10
            rust[m] = [96, 58, 36, 255]
        # 右台：冷色壓暗 + 風扇右下缺格柵（暗洞）+ 黃貼紙加大
        right = box(106, 154, 152, 196)
        right[:, :, 0] *= 0.85
        right[:, :, 1] *= 0.94
        right[:, :, 2] *= 1.05
        hole = box(130, 174, 141, 187)
        m = hole[:, :, 3] > 10
        hole[m] = [10, 12, 16, 255]
        sticker = box(110, 182, 116, 187)
        sticker[:] = [176, 138, 44, 255]
        # 左台：只加一條垂管與小貼紙，和另外兩台區隔
        pipe = box(45, 160, 46, 194)
        pipe[:] = [52, 62, 74, 255]
        save(p, np.clip(a, 0, 255))
        print("ac", rel)


def main() -> None:
    if DONE.exists():
        print("already done, remove", DONE.name, "to rerun (transforms are not idempotent)")
        return
    fix_walk()
    fix_grip()
    fix_akai_seq_layout()
    fix_reload()
    fix_crew()
    fix_menu()
    fix_ac()
    DONE.write_text(json.dumps({"done": True}) + "\n")
    print("done")


if __name__ == "__main__":
    main()
