"""128 stage 5b: vehicles at 2x (scooter, ambulance, truck, bus from their H3 canvases; car colours and police /
taxi roof lights re-done on the 2x white car), mirrors build_batch04.build_vehicles / recolour_cars with every size x2.

  python tools/art/ai/build_hires_world.py vehicles
"""
from __future__ import annotations

import colorsys
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_batch04 as b4  # noqa: E402
import build_props as pr  # noqa: E402

K = 2
OUT = b4.ROOT / "art/ai/out/hires"


def vehicles():
    for vid, v in b4.VEH.items():
        w, h = v["size"][0] * K, v["size"][1] * K
        f0, sc = b4.veh_fit(b4.canvas_of(f"{vid}.0", b4.auto_pick(f"{vid}.0")), w, h)
        f1, _ = b4.veh_fit(b4.canvas_of(f"{vid}.1", b4.auto_pick(f"{vid}.1")), w, h, sc)
        fr = pr.finish([f0, f1], min(32, pr.k_of(v["size"]) * 2))
        pr.strip_of(fr).save(OUT / f"prop_{vid}.png")
        print(vid, w, h)
    src = np.array(Image.open(OUT / "prop_car_white.png").convert("RGBA"))
    W = 156 * K
    targets = {"car_red": (2, 0.62, 1.05), "car_blue": (214, 0.55, 0.95), "car_green": (118, 0.38, 0.95),
               "car_taxi": (44, 0.78, 1.38), "policecar": (224, 0.55, 0.72)}
    for cid, (hd, sat, gain) in targets.items():
        a = src.copy()
        rgb = a[..., :3].astype(np.float64) / 255
        mx, mn = rgb.max(-1), rgb.min(-1)
        s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
        body = (a[..., 3] > 0) & (s < 0.16) & (mx >= 0.30)
        body[:, W:] = False
        ys, xs = np.mgrid[:a.shape[0], :a.shape[1]]
        for wx in (38, 125):
            body &= ~(((xs - (wx * K + 0.5)) ** 2 + (ys - (37 * K + 0.5)) ** 2 <= (13 * K) ** 2) & (ys >= 25 * K))
        for y, x in zip(*np.where(body)):
            v = mx[y, x]
            if cid == "policecar" and y < 22 * K:
                r, g, b = colorsys.hsv_to_rgb(hd / 360, 0.05, min(1, v * 1.45))
            else:
                r, g, b = colorsys.hsv_to_rgb(hd / 360, sat, min(1, v * gain))
            a[y, x, :3] = (round(r * 255), round(g * 255), round(b * 255))
        if cid in ("car_taxi", "policecar"):
            a = roof_light(a, cid, W)
        Image.fromarray(a, "RGBA").save(OUT / f"prop_{cid}.png")
        print(cid)


def roof_light(a: np.ndarray, cid: str, W: int) -> np.ndarray:
    drop = [y for r in (28, 30, 32) for y in (r * K, r * K + 1)]
    keep = [y for y in range(a.shape[0]) if y not in drop]
    b = np.zeros_like(a)
    b[3 * K:] = a[keep]
    O = b4.OUTLINE
    for f in (0, 1):
        x0 = f * W
        col = b[:, x0:x0 + W]
        roof = [x for x in range(W) if col[3 * K, x, 3] > 0]
        cx = (min(roof) + max(roof)) // 2 if roof else 66 * K
        burnt = f == 1
        if cid == "car_taxi":
            lw = 14 * K
            c0, c1 = ((230, 196, 70), (190, 150, 40)) if not burnt else ((40, 34, 30), (26, 22, 20))
            lx = cx - lw // 2
            col[0:4 * K, lx:lx + lw, :3] = O
            col[0:4 * K, lx:lx + lw, 3] = 255
            col[1:4 * K - 1, lx + 1:lx + lw - 1, :3] = c0
            col[2 * K:4 * K - 1, lx + 1:lx + lw - 1, :3] = c1
        else:
            lw = 20 * K
            lx = cx - lw // 2
            col[0:4 * K, lx:lx + lw, :3] = O
            col[0:4 * K, lx:lx + lw, 3] = 255
            if not burnt:
                col[1:4 * K - 1, lx + 1:lx + lw // 2, :3] = (214, 48, 40)
                col[1:4 * K - 1, lx + lw // 2:lx + lw - 1, :3] = (48, 84, 220)
                col[1:3, lx + 3:lx + 10, :3] = (255, 150, 140)
                col[1:3, lx + lw // 2 + 2:lx + lw // 2 + 9, :3] = (150, 180, 255)
            else:
                col[1:4 * K - 1, lx + 1:lx + lw - 1, :3] = (34, 30, 28)
        b[:, x0:x0 + W] = col
    return b


if __name__ == "__main__":
    vehicles()
