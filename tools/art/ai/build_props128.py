"""Props 128 (Meta AI prop sheets, style A1) -> 2x textures for the program-drawn props (PropArt / BuildingArt).

  python tools/art/ai/build_props128.py boxes        # list the objects found on every sheet
  python tools/art/ai/build_props128.py build        # -> public/assets/sprites/hires/prop_<id>.png, bld_<id>.png

Sources: C:/AI/llo-tools/art/meta/raw/props128/sheet*.png (not in git). Each object: magenta key -> its own box ->
fit into the 2x cell of the 64 version (stretch when the aspect differs < 18 %, else keep aspect, bottom-centred) ->
palette (k-means, <= 24) -> 1 px outline. State frames (open / broken / off) come from the edited sheets and use the
first frame's scale so the sizes match.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).parent))
sys.path.append("C:/AI/llo-tools/tools/art/ai")
sys.path.append("C:/AI/llo-tools/tools")
import build_bg02 as g  # noqa: E402

bp, b4 = g.bp, g.b4
K = 2
CLOSE = 9
RAW = Path("C:/AI/llo-tools/art/meta/raw/props128")
REPO = Path(__file__).resolve().parents[3]
OUT = REPO / "public/assets/sprites/hires"

# sheet -> object ids in reading order (rows top to bottom, left to right)
SHEETS = {
    "sheet1": ["door", "locker", "gunlocker", "wardrobe", "filecab", "fridge"],
    "sheet1_open": ["door", "locker", "gunlocker", "wardrobe", "filecab", "fridge"],
    "sheet1_board": ["door", "locker", "gunlocker", "wardrobe", "filecab", "fridge"],
    "sheet2": ["shelf", "ivstand", "pump", "plant", "trader", "fusebox"],
    "sheet2_dead": ["shelf", "ivstand", "pump", "plant", "trader", "fusebox"],
    "sheet3": ["bed", "sofa", "bench", "counter", "desk", "shelf_low"],
    "sheet4": ["cart", "wheelchair", "tv", "shrine", "radio", "tarp"],
    "sheet5": ["forklift", "tent", "cellbars", "barricadedoor", "shutter", "noticeboard"],
    "sheet6": ["_watchtower", "flagpole", "hoop", "billboard"],
    "sheet7": ["tubelight", "glasswin", "campfire", "hole", "redcross", "tripwire"],
    "sheet7_off": ["tubelight", "glasswin", "campfire", "hole", "redcross", "tripwire"],
    "sheet8": ["bld_sandbag", "bld_spikes", "bld_lamp", "bld_turret"],
    "sheet8_dmg": ["bld_sandbag", "bld_spikes", "bld_lamp", "bld_turret"],
    "sheet9": ["watchtower", "wounded", "corpse"],
}
# merged objects: split the component at these x (source pixels)
SPLIT = {"sheet1_open": [1600], "sheet2_dead": [1775]}
# id -> (64 cell w, h, [(sheet, frame index)])
PROPS = {
    "tubelight": (42, 10, ["sheet7", "sheet7_off"]),
    "fusebox": (18, 22, ["sheet2", "sheet2_dead"]),
    "door": (36, 74, ["sheet1", "sheet1_open", "sheet1_board"]),
    "glasswin": (42, 36, ["sheet7", "sheet7_off"]),
    "pump": (26, 62, ["sheet2", "sheet2_dead"]),
    "counter": (56, 40, ["sheet3"]), "desk": (50, 42, ["sheet3"]), "filecab": (18, 44, ["sheet1"]),
    "locker": (22, 62, ["sheet1", "sheet1_open"]), "gunlocker": (30, 62, ["sheet1", "sheet1_open"]),
    "shelf": (44, 64, ["sheet2"]), "shelf_low": (62, 22, ["sheet3"]), "cart": (36, 34, ["sheet4"]),
    "fridge": (30, 68, ["sheet1"]), "bed": (68, 32, ["sheet3"]), "ivstand": (16, 62, ["sheet2"]),
    "wheelchair": (30, 32, ["sheet4"]), "bench": (52, 28, ["sheet3"]), "plant": (20, 28, ["sheet2"]),
    "sofa": (68, 30, ["sheet3"]), "wardrobe": (36, 66, ["sheet1", "sheet1_open"]), "shrine": (52, 56, ["sheet4"]),
    "tv": (34, 36, ["sheet4"]), "forklift": (96, 74, ["sheet5"]), "tent": (136, 78, ["sheet5"]),
    "campfire": (22, 18, ["sheet7"]), "tarp": (54, 30, ["sheet4"]), "tripwire": (62, 10, ["sheet7"]),
    "hole": (76, 18, ["sheet7"]), "cellbars": (60, 82, ["sheet5"]), "watchtower": (56, 204, ["sheet9"]),
    "barricadedoor": (70, 80, ["sheet5"]), "shutter": (104, 88, ["sheet5"]), "billboard": (120, 170, ["sheet6"]),
    "hoop": (60, 134, ["sheet6"]), "flagpole": (40, 204, ["sheet6"]), "noticeboard": (42, 32, ["sheet5"]),
    "radio": (18, 24, ["sheet4"]), "redcross": (22, 22, ["sheet7"]), "wounded": (46, 36, ["sheet9"]),
    "trader": (34, 60, ["sheet2"]), "corpse": (60, 12, ["sheet9"]),
    "bld_sandbag": (32, 22, ["sheet8", "sheet8_dmg"]), "bld_spikes": (32, 12, ["sheet8", "sheet8_dmg"]),
    "bld_lamp": (16, 46, ["sheet8"]), "bld_turret": (30, 26, ["sheet8"]),
}


def keyed(name: str) -> Image.Image:
    src = Image.open(RAW / f"{name}.png").convert("RGB")
    im = np.array(g.bg_key(src, 0.0005))
    # magenta seen through holes (cart mesh, cell bars) is not connected to the border: drop it everywhere
    a = np.array(src).astype(int)
    r, gg, b = a[..., 0], a[..., 1], a[..., 2]
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    ref = np.median(border, 0)
    near = np.sqrt(((a - ref[None, None]) ** 2).sum(-1)) < 85
    mag = (r > 150) & (b > 130) & (gg < 110) & (r - gg > 80) & (b - gg > 60)
    im[..., 3] = np.where(near | mag, 0, im[..., 3])
    return Image.fromarray(im, "RGBA")


LAB: dict = {}


def objects(name: str) -> list[tuple[int, int, int, int]]:
    """Object boxes in reading order: components of the opaque mask (closed a little so thin parts stay attached)."""
    a = np.array(keyed(name))[..., 3] > 0
    m = ndimage.binary_closing(a, np.ones((CLOSE, CLOSE)))
    lab, n = ndimage.label(m)
    boxes = []
    for k, s in enumerate(ndimage.find_objects(lab), 1):
        y0, y1, x0, x1 = s[0].start, s[0].stop, s[1].start, s[1].stop
        if (y1 - y0) * (x1 - x0) < a.size * 0.002:
            continue
        boxes.append((x0, y0, x1, y1, k))
    a = a & (lab > 0)
    LAB[name] = lab
    for cx in SPLIT.get(name, []):
        nb = []
        for b in boxes:
            if b[0] < cx < b[2]:
                for x0, x1 in ((b[0], cx), (cx, b[2])):
                    sub = lab[b[1]:b[3], x0:x1] == b[4]
                    ys, xs = np.where(sub)
                    if len(ys):
                        nb.append((x0 + xs.min(), b[1] + ys.min(), x0 + xs.max() + 1, b[1] + ys.max() + 1, b[4]))
            else:
                nb.append(b)
        boxes = nb
    rows: list[list] = []
    for b in sorted(boxes, key=lambda b: b[3]):
        cy = b[3]
        for r in rows:
            if abs(r[0] - cy) < a.shape[0] * 0.18:
                r[1].append(b)
                break
        else:
            rows.append([cy, [b]])
    return [b for _, bs in sorted(rows) for b in sorted(bs)]


def boxes():
    for name, ids in SHEETS.items():
        ob = objects(name)
        print(name, len(ob), "expected", len(ids), [(int(o[0]), int(o[2])) for o in ob])


def fit(obj: Image.Image, w: int, h: int, s0=None):
    bw, bh = obj.size
    if s0 is None:
        sx, sy = w / bw, h / bh
        s = min(sx, sy)
        s0 = (sx, sy) if max(sx, sy) / s < 1.18 else (s, s)
    tw, th = min(w, max(1, round(bw * s0[0]))), min(h, max(1, round(bh * s0[1])))
    small = bp.dark_preserving_resize(obj, (tw, th), 60, 0.45)
    c = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    c.alpha_composite(small, ((w - tw) // 2, h - th))
    return c, s0


def build():
    cache = {n: (keyed(n), objects(n)) for n in SHEETS}
    for pid, (w, h, sheets) in PROPS.items():
        W, H = w * K, h * K
        frames, s0 = [], None
        for sh in sheets:
            im, ob = cache[sh]
            ids = SHEETS[sh]
            if len(ob) != len(ids):
                print("WARN", sh, "objects", len(ob), "!= ids", len(ids))
            box = ob[ids.index(pid)]
            x0, y0, x1, y1, k = box
            arr = np.array(im.crop((x0, y0, x1, y1)))
            arr[..., 3] = np.where(LAB[sh][y0:y1, x0:x1] == k, arr[..., 3], 0)
            obj = Image.fromarray(arr, "RGBA")
            obj = obj.crop(obj.getbbox())
            f, s = fit(obj, W, H, s0)
            s0 = s0 or s
            frames.append(f)
        strip = Image.new("RGBA", (W * len(frames), H), (0, 0, 0, 0))
        for i, f in enumerate(frames):
            strip.alpha_composite(f, (i * W, 0))
        pal = b4.pal_k(strip, 24)
        q = b4.quant(strip, pal, outline_edges=True)
        name = pid if pid.startswith("bld_") else f"prop_{pid}"
        q.save(OUT / f"{name}.png")
        print(name, q.size, len(frames))


if __name__ == "__main__":
    {"boxes": boxes, "build": build}[sys.argv[1]]()
