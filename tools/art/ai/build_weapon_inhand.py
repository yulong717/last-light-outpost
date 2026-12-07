"""手上（戰鬥中）的武器改用 Meta 畫風 2 的圖（和軍械庫展示圖同一批原圖，見 build_weapon_display.py）。

  python tools/art/ai/build_weapon_inhand.py [原圖資料夾]
  -> public/assets/sprites/weapons/gun_<id>_<部件>.png + gun_<id>.json   1 倍（?hires=0）
     public/assets/sprites/hires/wpn_<id>_<部件>.png                     2 倍
     public/assets/sprites/weapons/wpn_<近戰>_body.png/.json、hires/wpn_<近戰>_body.png

槍：寬度沿用舊版（遊戲裡的大小不變），高度照新圖比例。部件從整把槍切出來：
mag（換彈時掉出去）、action（槍機／滑套／泵動護木，開火往後退）、hinge（雙管獵槍折開的槍管）；
其餘是 body。部件位置、握把、槍口等錨點用「整把槍內容框的比例座標」標在 GUNS 表裡（看 2 倍大圖量的）。
近戰：寬度沿用舊版，高度照比例但不低於舊版的 3/4（太細會看不見），握把點也用比例座標。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import build_weapon_display as wd  # noqa: E402

ROOT = wd.ROOT
OUT1 = ROOT / "public/assets/sprites/weapons"
OUT2 = ROOT / "public/assets/sprites/hires"

Box = tuple[float, float, float, float]  # x0, y0, x1, y1（比例）
# grip 握把（後手）、fore 前手、muzzle 槍口、eject 拋殼口：比例座標 (x, y)
GUNS: dict[str, dict] = {
    "ak47": dict(grip=(0.33, 0.62), fore=(0.66, 0.36), muzzle=(1.0, 0.3), eject=(0.45, 0.25),
                 mag=(0.45, 0.44, 0.58, 1.0), action=(0.52, 0.1, 0.6, 0.3, -0.12)),
    "m4a1": dict(grip=(0.27, 0.62), fore=(0.6, 0.36), muzzle=(1.0, 0.32), eject=(0.42, 0.3),
                 mag=(0.4, 0.47, 0.51, 1.0), action=(0.29, 0.08, 0.38, 0.26, -0.07)),
    "m1014": dict(grip=(0.27, 0.55), fore=(0.65, 0.56), muzzle=(1.0, 0.2), eject=(0.42, 0.3),
                  action=(0.57, 0.38, 0.74, 0.74, -0.08)),
    "m249": dict(grip=(0.28, 0.66), fore=(0.58, 0.42), muzzle=(1.0, 0.32), eject=(0.42, 0.3),
                 mag=(0.4, 0.42, 0.51, 1.0), action=(0.44, 0.06, 0.53, 0.22, -0.06)),
    "barrett": dict(grip=(0.25, 0.62), fore=(0.64, 0.52), muzzle=(1.0, 0.47), eject=(0.46, 0.45),
                    mag=(0.41, 0.56, 0.5, 0.76), action=(0.35, 0.34, 0.44, 0.5, -0.06)),
    "mp5": dict(grip=(0.38, 0.6), fore=(0.7, 0.35), muzzle=(1.0, 0.22), eject=(0.5, 0.2),
                mag=(0.55, 0.44, 0.65, 1.0), action=(0.74, 0.04, 0.86, 0.22, -0.06)),
    "coach": dict(grip=(0.38, 0.5), fore=(0.75, 0.3), muzzle=(1.0, 0.2), eject=(0.55, 0.2),
                  hinge=(0.555, 0.0, 1.0, 0.48, 0.56, 0.36, 35)),
    "crossbow": dict(grip=(0.3, 0.65), fore=(0.6, 0.6), muzzle=(1.0, 0.47), eject=(0.45, 0.45),
                     action=(0.42, 0.38, 0.86, 0.56, 0.06)),
    "m1911": dict(grip=(0.2, 0.6), muzzle=(1.0, 0.15), eject=(0.55, 0.1),
                  mag=(0.06, 0.52, 0.31, 1.0), action=(0.07, 0.0, 1.0, 0.36, -0.12)),
    "python": dict(grip=(0.15, 0.6), muzzle=(1.0, 0.18), eject=(0.4, 0.3), mag=(0.28, 0.08, 0.5, 0.5)),
}
# 近戰握把（比例座標）
MELEE_GRIP = {"knife": (0.14, 0.5), "machete": (0.1, 0.5), "bat": (0.1, 0.5), "axe": (0.08, 0.4), "katana": (0.1, 0.5)}


def cutouts() -> dict[str, np.ndarray]:
    out = {}
    for sheet, ids in wd.SHEETS.items():
        a = np.array(Image.open(wd.RAW / f"{sheet}.jpg").convert("RGB"))
        boxes, lab = wd.components(~wd.bg_mask(a))
        for wid, box in zip(ids, boxes):
            out[wid] = wd.cutout(a, box, lab)
    return out


def old_json(wid: str) -> dict:
    f = OUT1 / (f"wpn_{wid}_body.json" if wid in wd.MELEE else f"gun_{wid}.json")
    return json.loads(f.read_text(encoding="utf8"))


def size_for(pm: np.ndarray, W: int, min_h: int = 0) -> tuple[int, int]:
    """1 倍畫布大小（含外框）：寬 W，高照比例。"""
    h0, w0 = pm.shape[:2]
    ch = max(min_h, round((W - 2) * h0 / w0))
    return W, ch + 2


def px(p: tuple[float, float], W: int, H: int) -> list[int]:
    """比例座標 → 1 倍 PNG 座標（含外框）"""
    return [min(W - 1, 1 + round(p[0] * (W - 3))), min(H - 1, 1 + round(p[1] * (H - 3)))]


def box_px(b: Box, W: int, H: int) -> list[int]:
    x0, y0 = 1 + int(b[0] * (W - 2)), 1 + int(b[1] * (H - 2))
    x1, y1 = 1 + int(np.ceil(b[2] * (W - 2))), 1 + int(np.ceil(b[3] * (H - 2)))
    x0, y0 = max(0, x0 - 1), max(0, y0 - 1)  # 含外框
    x1, y1 = min(W, x1 + 1), min(H, y1 + 1)
    return [x0, y0, x1 - x0, y1 - y0]


def split(full: np.ndarray, boxes: dict[str, list[int]], K: int) -> dict[str, np.ndarray]:
    """整把槍（K 倍）依部件框切開：框內的像素歸該部件，其餘是 body。"""
    taken = np.zeros(full.shape[:2], bool)
    parts = {}
    for name, (x, y, w, h) in boxes.items():
        m = np.zeros(full.shape[:2], bool)
        m[y * K:(y + h) * K, x * K:(x + w) * K] = True
        m &= ~taken
        img = np.zeros_like(full)
        img[m] = full[m]
        parts[name] = img
        taken |= m
    body = full.copy()
    body[taken] = 0
    parts["body"] = body
    return parts


def guns(cut: dict[str, np.ndarray]) -> None:
    for gid, spec in GUNS.items():
        old = old_json(gid)
        W, H = size_for(cut[gid], old["width"])
        full = {K: wd.shrink(cut[gid], W * K - 2, H * K - 2, colors=24 if K == 1 else 32) for K in (1, 2)}
        boxes: dict[str, list[int]] = {}
        meta: dict = {
            "id": gid, "width": W, "height": H, "outline": 1, "facing": "right",
            "note": "coordinates are PNG pixels (outline included); the game subtracts 1",
            "source": "art/meta/raw/weapons01 (Meta style 2)",
            "grip": px(spec["grip"], W, H), "muzzle": px(spec["muzzle"], W, H), "eject": px(spec["eject"], W, H),
            "reach": old["reach"], "drop": old["drop"], "parts": {},
        }
        if "fore" in spec:
            meta["fore"] = px(spec["fore"], W, H)
        # 切的順序：hinge、action、mag 先拿，剩下是 body
        if "hinge" in spec:
            x0, y0, x1, y1, pvx, pvy, deg = spec["hinge"]
            boxes["hinge"] = box_px((x0, y0, x1, y1), W, H)
            meta["parts"]["hinge"] = {"box": boxes["hinge"], "pivot": px((pvx, pvy), W, H), "openDeg": deg}
        if "action" in spec:
            x0, y0, x1, y1, tr = spec["action"]
            boxes["action"] = box_px((x0, y0, x1, y1), W, H)
            meta["parts"]["action"] = {"box": boxes["action"], "travel": [round(tr * W), 0]}
        if "mag" in spec:
            boxes["mag"] = box_px(spec["mag"], W, H)
            meta["parts"]["mag"] = {"box": boxes["mag"]}
        for K, out in ((1, OUT1), (2, OUT2)):
            parts = split(full[K], boxes, K)
            for name, img in parts.items():
                fn = f"gun_{gid}_{name}.png" if K == 1 else f"wpn_{gid}_{name}.png"
                Image.fromarray(img, "RGBA").save(out / fn)
        ys, xs = np.nonzero(full[1][..., 3])
        meta["parts"]["body"] = {"box": [0, 0, W, H]}
        # 舊版有、新版沒有的部件檔要刪掉，不然 BootScene 會照 json 以外的檔案載到舊圖
        for p in ("hinge", "action", "mag"):
            if p not in meta["parts"]:
                for f in (OUT1 / f"gun_{gid}_{p}.png", OUT2 / f"wpn_{gid}_{p}.png"):
                    f.unlink(missing_ok=True)
        (OUT1 / f"gun_{gid}.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n", encoding="utf8")
        print(gid, W, H, list(meta["parts"]))


def melee(cut: dict[str, np.ndarray]) -> None:
    for wid, g in MELEE_GRIP.items():
        old = old_json(wid)
        W, H = size_for(cut[wid], old["width"], min_h=max(2, round((old["height"] - 2) * 0.75)))
        for K, out in ((1, OUT1), (2, OUT2)):
            img = wd.shrink(cut[wid], W * K - 2, H * K - 2, colors=16 if K == 1 else 24)
            Image.fromarray(img, "RGBA").save(out / f"wpn_{wid}_body.png")
        meta = {**old, "width": W, "height": H, "grip": px(g, W, H), "source": "art/meta/raw/weapons01/melee.jpg (Meta style 2)"}
        (OUT1 / f"wpn_{wid}_body.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n", encoding="utf8")
        print(wid, W, H, meta["grip"])


if __name__ == "__main__":
    c = cutouts()
    guns(c)
    melee(c)
