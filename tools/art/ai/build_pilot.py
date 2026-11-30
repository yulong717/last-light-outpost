"""New-style pilot (Meta AI references, realistic proportions) at the game size: 64x64, figure ~60 px, foot row 62.

  python tools/art/ai/build_pilot.py keys                     # cut the 2x2 sheets, pixelize every key pose to 64 px
  python tools/art/ai/build_pilot.py gen ACTION [--seeds ..]  # H3 video, 512x512 (= 64 x 8)
  python tools/art/ai/build_pilot.py post ACTION
  python tools/art/ai/build_pilot.py pick ACTION SEED

Characters: akai (002321 stand + 002321-edited 2x2: run / hit / down / pole), zombie (002722 stand + 002809 2x2:
walk / hit / down / pole). Actions: akai_run, akai_idle, akai_hit, akai_death, akai_swing, zombie_walk, zombie_hit.

Pixelize (Meta image -> 64 px): key magenta (JPEG-tolerant), largest blob, box downscale to the target height,
16-colour palette per character (k-means in OKLab on the stand pose), then the outline is restored: every opaque
pixel touching transparency becomes the darkest palette colour (the thick black outlines of the source shrink to
nothing at 1/26 scale). Video frames: /8 k-centroid, same palette, same outline rule.
Zombie region mask (instead of colour-guessing in ZombieComposer): every palette colour is assigned a region once
(outline / skin / shirt / pants / other) and each frame gets a mask PNG with flat region colours.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_zombie9 as z9  # noqa: E402
import build_zombie10 as z10  # noqa: E402
import build_zombie12 as z12  # noqa: E402
from pixelize import N4, despill, remove_islands, shifted, srgb_to_oklab  # noqa: E402
from sprite_utils import k_centroid  # noqa: E402

ROOT = z9.ROOT
SRC = ROOT / "art/meta/raw"
RAW = ROOT / "art/ai/raw/pilot"
OUT = ROOT / "art/ai/out/pilot"
PY = z9.PY
S, FOOT, BODY_H = 64, 62, 60

CHARS = {
    "akai": {"stand": "image_20261130_002321.jpg", "sheet": "image_20261130_002321-edited.jpg",
             "cells": ["run", "hit", "down", "pole"], "dark": (70, 0.28)},
    "zombie": {"stand": "image_20261130_002722.jpg", "sheet": "image_20261130_002809.jpg",
               "cells": ["walk", "hit", "down", "pole"], "dark": (60, 0.40)},
    # round "pilot fix": Meta AI redesign with three separated colour areas (pale grey-green skin, off-white shirt,
    # blue jeans, brown shoes, dark hair); stand only, poses come from H3
    "zombie2": {"stand": "batch3/zombie_main_v2.jpg", "sheet": None, "cells": [], "dark": (60, 0.40)},
    # batch 2 (zombie_new): the brute on a 72x72 canvas, foot row 69 (set_canvas(72, 69, 66))
    "brute2": {"stand": "batch4/C3_brute.jpg", "sheet": None, "cells": [], "dark": (60, 0.40)},
}


def set_canvas(s: int = 64, foot: int = 62, body_h: int = 60):
    """Frame size for everything in this module (and run_action): 64/62/60 (default) or 72/69/66 (brute).
    H3 Image works at s*16, H3 video at s*8."""
    global S, FOOT, BODY_H
    S, FOOT, BODY_H = s, foot, body_h


def keys_one(name: str):
    """Stand layout + 16-colour palette for one character (keys() rebuilds all of them)."""
    global DARK
    c = CHARS[name]
    DARK = c["dark"]
    stand = crop(key(Image.open(SRC / c["stand"])))
    q = to_canvas(stand, BODY_H)
    pal = palette_from(q)
    np.save(RAW / f"{name}_palette.npy", pal)
    q, _ = remove_islands(quantize(q, pal), 1)
    q.save(RAW / f"{name}_stand.png")
    return q
REGION_COLOUR = {"skin": (70, 190, 80), "shirt": (240, 240, 240), "pants": (60, 110, 220), "outline": (0, 0, 0),
                 "other": (150, 150, 150)}

A_COMMON = ("Pixel art game sprite animation of the young man from <Picture 1>: messy black hair, white shirt with rolled "
            "sleeves and dirt stains, dark jeans, grey sneakers; keep his colours, proportions and near-black outlines "
            "exactly. Three-quarter view facing right, fixed camera, no zoom, no pan, full body visible at all times. "
            "The background stays plain solid magenta in every frame. Only this one person, nothing else appears: no "
            "other people, no objects, no effects, no blood. Flat colors. ")
Z_COMMON = ("Pixel art game sprite animation of the zombie from <Picture 1>: grey-green rotting skin, torn dirty grey "
            "shirt, ripped blue jeans, brown shoes; keep its colours, proportions and near-black outlines exactly. "
            "Three-quarter view facing right, fixed camera, no zoom, no pan, full body visible at all times. The "
            "background stays plain solid magenta in every frame. Only this one zombie, nothing else appears: no "
            "people, no objects, no weapon, no effects, no blood. Flat colors. ")
ACTIONS = {
    "akai_run": {"char": "akai", "first": "run", "last": "run", "n": 8, "kind": "loop", "fps": 12, "loop": True,
                 "prompt": A_COMMON + "He runs fast in place on a treadmill toward the right: arms pumping, legs clearly "
                 "alternating with long equal strides, body leaning slightly forward, feet touching the ground line. "
                 "Two full strides at a constant pace. Seamless loop."},
    "akai_idle": {"char": "akai", "first": "stand", "last": "stand", "n": 4, "kind": "loop", "fps": 6, "loop": True,
                  "prompt": A_COMMON + "He stands still and breathes slowly: the chest and shoulders rise and fall a "
                  "little, the head stays still, the arms hang relaxed, the feet do not move. Calm idle. Seamless loop."},
    "akai_hit": {"char": "akai", "first": "hit", "last": "stand", "n": 3, "kind": "hit", "fps": 12, "loop": False,
                 "prompt": A_COMMON + "He has just been knocked back: starting bent backward with the head thrown back "
                 "and the arms flung out, he quickly regains his balance and returns to standing upright. The feet stay "
                 "on the ground line."},
    "akai_death": {"char": "akai", "first": "stand", "last": "down", "n": 8, "trim_to": 6, "kind": "death", "fps": 10, "loop": False,
                   "prompt": A_COMMON + "He collapses: his knees give way, he staggers backward to the left and falls "
                   "onto his back, landing flat on the ground line with the head on the left and the feet on the "
                   "right, then lies still."},
    "akai_swing": {"char": "akai", "first": "pole", "last": "pole", "n": 6, "kind": "attack", "fps": 12, "loop": False,
                   "prompt": A_COMMON.replace("no objects, ", "") + "He holds a long grey metal pole with both hands. He "
                   "lifts it high over his right shoulder, then swings it hard down and forward in a big two-handed "
                   "strike to the right, then pulls it back to the starting pose. The pole stays in his hands."},
    "zombie_walk": {"char": "zombie", "first": "walk", "last": "walk", "n": 8, "kind": "loop", "fps": 8, "loop": True,
                    "prompt": Z_COMMON + "It shambles forward in place on a treadmill with a slow limping zombie walk: "
                    "hunched, head forward, both arms reaching forward and swaying, legs clearly alternating with equal "
                    "dragging steps, feet on the ground line. Two full steps at a constant pace. Seamless loop."},
    "zombie2_walk": {"char": "zombie2", "first": "walkkey", "last": "walkkey", "n": 8, "kind": "loop", "fps": 8,
                     "loop": True, "prompt": Z_COMMON.replace("grey-green rotting skin, torn dirty grey shirt, ripped blue "
                     "jeans, brown shoes", "pale grey-green skin, dark messy hair, off-white torn t-shirt, blue denim "
                     "jeans, dark brown shoes") + "It shambles forward in place on a treadmill with a slow limping zombie "
                     "walk: hunched, head forward, both arms reaching forward and swaying, legs clearly alternating with "
                     "equal dragging steps, feet on the ground line. Two full steps at a constant pace. Seamless loop."},
    "zombie_hit": {"char": "zombie", "first": "hit", "last": "walk", "n": 3, "kind": "hit", "fps": 12, "loop": False,
                   "prompt": Z_COMMON + "It has just been knocked back: starting bent backward with the head thrown back "
                   "and the arms flung out, it lurches forward again into its hunched walking stance with both arms "
                   "reaching forward. The feet stay on the ground line."},
}


# ---------------------------------------------------------------- keying / pixelize

def key(img: Image.Image) -> Image.Image:
    """Magenta key tolerant to JPEG noise, flood-filled from the border so dark-pink interior pixels survive."""
    from scipy import ndimage
    a = np.array(img.convert("RGBA")).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = (r > 140) & (b > 140) & (g < 120) & (np.abs(r - b) < 90) & (r - g > 80)
    lab, n = ndimage.label(mag)
    border = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    bg = np.isin(lab, list(border))
    # enclosed magenta (the gap between an arm and the body) is not connected to the border; strong pure magenta
    # anywhere is background too (the first pilot palette picked it up as a colour: ee07e7 next to the hands)
    strong = (r > 190) & (b > 170) & (g < 80) & (np.abs(r - b) < 70)
    a[..., 3] = np.where(bg | strong, 0, 255)
    out = despill(Image.fromarray(a.astype(np.uint8), "RGBA"))
    return z9.largest_blob(out)


def crop(img: Image.Image) -> Image.Image:
    ys, xs = np.where(np.array(img)[..., 3] > 0)
    return img.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def cut_sheet(path: Path) -> list[Image.Image]:
    """2x2 sheet -> 4 figures (quadrants, keyed, largest blob each; the black panel frames are thin and separate)."""
    im = Image.open(path).convert("RGB")
    a = np.array(im).astype(int)
    # find the frame lines: rows / columns that are mostly dark
    dark = a.sum(-1) < 120
    rows = np.where(dark.mean(1) > 0.5)[0]
    cols = np.where(dark.mean(0) > 0.5)[0]
    W, H = im.size
    mid_x = int(np.median(cols[(cols > W * 0.3) & (cols < W * 0.7)])) if len(cols[(cols > W * 0.3) & (cols < W * 0.7)]) else W // 2
    mid_y = int(np.median(rows[(rows > H * 0.3) & (rows < H * 0.7)])) if len(rows[(rows > H * 0.3) & (rows < H * 0.7)]) else H // 2
    boxes = [(0, 0, mid_x, mid_y), (mid_x, 0, W, mid_y), (0, mid_y, mid_x, H), (mid_x, mid_y, W, H)]
    out = []
    for bx in boxes:
        q = im.crop(bx)
        # blank the frame: any pixel in the outer 2% and in the 3 px around the split lines
        qa = np.array(q)
        m = max(3, int(min(q.size) * 0.02))
        qa[:m], qa[-m:], qa[:, :m], qa[:, -m:] = (255, 0, 255), (255, 0, 255), (255, 0, 255), (255, 0, 255)
        out.append(crop(key(Image.fromarray(qa))))
    return out


def palette_from(img_small: Image.Image, k: int = 16) -> np.ndarray:
    from sklearn.cluster import KMeans
    a = np.array(img_small)
    px = a[a[..., 3] > 0][:, :3].astype(np.float64)
    lab = srgb_to_oklab(px.astype(np.uint8))
    km = KMeans(n_clusters=k - 1, n_init=6, random_state=0).fit(lab)
    cols = []
    for c in range(k - 1):
        m = km.labels_ == c
        cols.append(np.median(px[m], axis=0))
    cols = np.array(cols).round().astype(np.uint8)
    cols = np.array([c for c in cols if not (int(c[0]) > int(c[1]) + 60 and int(c[2]) > int(c[1]) + 60)] or cols, np.uint8)
    outline = np.array([[18, 17, 16]], np.uint8)
    return np.concatenate([outline, cols])


def quantize(img: Image.Image, pal: np.ndarray) -> Image.Image:
    a = np.array(img.convert("RGBA"))
    op = a[..., 3] > 0
    lab = srgb_to_oklab(a[..., :3].reshape(-1, 3)).reshape(a.shape[0], a.shape[1], 3)
    pl = srgb_to_oklab(pal)
    d = ((lab[op][:, None, :] - pl[None]) ** 2).sum(-1)
    out = a.copy()
    out[op, :3] = pal[d.argmin(1)]
    # restore the 1 px outline: every opaque pixel touching transparency -> outline colour (palette[0])
    edge = op & (sum(shifted(~op, dy, dx, True) for dy, dx in N4) > 0)
    out[edge, :3] = pal[0]
    out[..., 3] = np.where(op, 255, 0)
    return Image.fromarray(out, "RGBA")


def dark_preserving_resize(fig: Image.Image, size: tuple[int, int], dark_v: int = 60, frac: float = 0.40) -> Image.Image:
    """Box downscale that keeps thin dark details (eyes, mouth, outlines, folds). A plain box average melts a 1-2 px
    eye of the 1600 px source into the skin at 1/26 scale (the first pilot keys had blank faces). Here a target
    pixel whose source block is >= `frac` dark (max channel < dark_v) takes the mean of the dark pixels only;
    otherwise the mean of the non-dark pixels."""
    a = np.array(fig.convert("RGBA")).astype(np.float64)
    op = a[..., 3] > 127
    dark = op & (a[..., :3].max(-1) < dark_v)
    light = op & ~dark

    def box(arr):
        im = Image.fromarray(arr.astype(np.float32), "F")
        return np.array(im.resize(size, Image.BOX)).astype(np.float64)
    fo, fd, fl = box(op * 1.0), box(dark * 1.0), box(light * 1.0)
    col_d = np.stack([box(a[..., i] * dark) for i in range(3)], -1) / np.maximum(fd, 1e-6)[..., None]
    col_l = np.stack([box(a[..., i] * light) for i in range(3)], -1) / np.maximum(fl, 1e-6)[..., None]
    use_d = (fd >= frac * np.maximum(fo, 1e-6)) | (fl < 1e-6)
    rgb = np.where(use_d[..., None], col_d, col_l)
    alpha = np.where(fo >= 0.5, 255, 0)
    out = np.dstack([np.clip(rgb, 0, 255), alpha]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


DARK = (70, 0.28)   # per character, set in keys(): (dark_v, frac) for dark_preserving_resize


def to_canvas(fig: Image.Image, h: int, foot: int | None = None, cx: float | None = None) -> Image.Image:
    """Box-downscale a cropped figure so its height is h, place it with the bottom on `foot`, centred."""
    foot = FOOT if foot is None else foot
    s = h / fig.height
    w = max(1, round(fig.width * s))
    small = dark_preserving_resize(fig, (w, h), *DARK)
    c = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    x = int(round((cx if cx is not None else S / 2) - w / 2))
    c.alpha_composite(small, (max(-w + 1, min(S - 1, x)), foot + 1 - h))
    return c


def keys():
    RAW.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    meta = {}
    global DARK
    for name, c in CHARS.items():
        DARK = c["dark"]   # Akai keeps 1 px eyes with 0.28; the zombie turned almost black at 0.28 -> 0.40
        stand = crop(key(Image.open(SRC / c["stand"])))
        cells = cut_sheet(SRC / c["sheet"]) if c["sheet"] else []
        # sheet scale: the first cell (run / walk) is ~0.95 x the standing height. (The first try used the lying
        # figure's length = 0.97 x standing height; that made Akai's run 63 px, taller than his 60 px stand.)
        sheet_px_per_body = cells[0].height / 0.95 if cells else 1
        figs = {"stand": (stand, BODY_H)}
        for nm, f in zip(c["cells"], cells):
            figs[nm] = (f, max(8, round(BODY_H * f.height / sheet_px_per_body)))
        # lying: the body length is ~0.95 x the standing height whatever the sheet scale says
        if "down" in c["cells"]:
            dn = cells[c["cells"].index("down")]
            figs["down"] = (dn, max(8, round(0.95 * BODY_H * dn.height / dn.width)))
        # zombie stand / walk are hunched: their real heights stay relative to an upright 60 px body
        small_stand = to_canvas(stand, BODY_H)
        pal = palette_from(small_stand)
        np.save(RAW / f"{name}_palette.npy", pal)
        info = {}
        for nm, (f, h) in figs.items():
            q = quantize(to_canvas(f, min(h, FOOT + 1)), pal)
            q, _ = remove_islands(q, 1)
            q.save(RAW / f"{name}_{nm}.png")
            bg = Image.new("RGBA", (S, S), (255, 0, 255, 255))
            bg.alpha_composite(q)
            bg.convert("RGB").resize((512, 512), Image.NEAREST).save(RAW / f"{name}_{nm}_512.png")
            ys, xs = np.where(np.array(q)[..., 3] > 0)
            info[nm] = {"h": int(ys.max() - ys.min() + 1), "w": int(xs.max() - xs.min() + 1)}
        meta[name] = {"stand": c["stand"], "sheet": c["sheet"], "poses": info,
                      "palette": ["%02x%02x%02x" % tuple(int(v) for v in p) for p in pal]}
        # key pose contact
        names = list(figs)
        sheet = Image.new("RGB", (len(names) * 256, 270), (20, 20, 20))
        d = ImageDraw.Draw(sheet)
        for i, nm in enumerate(names):
            sheet.paste(tile(Image.open(RAW / f"{name}_{nm}.png"), 4), (i * 256, 14))
            d.text((i * 256 + 3, 1), f"{name} {nm} {info[nm]['w']}x{info[nm]['h']}", fill=(255, 255, 255))
        sheet.save(OUT / f"{name}_keys_x4.png")
    (RAW / "keys.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print(json.dumps(meta, indent=1)[:1500])


def tile(img: Image.Image, sc: int = 4) -> Image.Image:
    bg = Image.new("RGBA", img.size, (255, 0, 255, 255))
    bg.alpha_composite(img.convert("RGBA"))
    t = bg.convert("RGB").resize((img.width * sc, img.height * sc), Image.NEAREST)
    d = ImageDraw.Draw(t)
    d.line([(0, (FOOT + 1) * sc), (t.width, (FOOT + 1) * sc)], fill=(0, 255, 0))
    d.line([(0, (FOOT + 1 - BODY_H) * sc), (t.width, (FOOT + 1 - BODY_H) * sc)], fill=(255, 255, 255))
    return t


# ---------------------------------------------------------------- video

def gen(action: str, seeds):
    a = ACTIONS[action]
    c = a["char"]
    for s in seeds:
        d = RAW / f"{action}_s{s}"
        if list(d.glob("pilot_*.png")):
            continue
        print(action, s, z9.run([PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_video_i2v.json",
                                 "--image", f"first={RAW / (c + '_' + a['first'] + '_512.png')}",
                                 "--image", f"last={RAW / (c + '_' + a['last'] + '_512.png')}",
                                 "--set", "cond.length=56", "--set", f"noise.noise_seed={s}",
                                 "--set", f"cond.prompt={a['prompt']}",
                                 "--set", f"save.filename_prefix=ai_art/pilot_{action}_s{s}",
                                 "--out", d, "--tag", f"pilot {action} seed {s}"])[:90], flush=True)


def pick(action: str, frames: list[Path]) -> tuple[list[int], dict]:
    a = ACTIONS[action]
    if a["kind"] == "loop" and a["n"] == 8:
        info = z10.gait_pick(frames)
        return [i % len(frames) for i in info["picked"]], info
    if a["kind"] == "loop":
        info = json.loads(subprocess.run([str(PY), "-I", str(ROOT / "tools/art/ai/pick_frames.py"), "loop",
                                          *map(str, frames), "-n", str(a["n"]), "--min-period", "16",
                                          "--max-period", "48", "--out", str(frames[0].parent / "pick_loop")],
                                         capture_output=True, text=True, cwd=ROOT, encoding="utf-8").stdout.strip().splitlines()[-1])
        return info["picked"], info
    if a["kind"] == "hit":
        # first frame is the recoil key; then halfway back; then nearly standing
        from pick_frames import dist_matrix, features
        D = dist_matrix(np.stack([features(p, 1.0) for p in frames]))
        dl = D[:, -1]
        prog = 1 - dl / max(dl[0], 1e-6)
        i1 = int(np.argmin(np.abs(prog - 0.3)))
        i2 = int(np.argmin(np.abs(prog - 0.65)))
        return [0, max(1, i1), max(i1 + 1, i2)], {"progress": [round(float(x), 3) for x in prog]}
    act = {"death": "death", "attack": "attack"}[a["kind"]]
    # the stray-object detector (saturated brown above the knees) was tuned on the round-12 zombie; Akai's
    # dark jeans and skin score 150-400 on every frame, so frames are relative to the first frame here
    base = z12.stray_object(frames[0])
    orig = z12.stray_object
    z12.stray_object = lambda p: max(0, orig(p) - base)
    n_old = z12.ACTIONS[act]["n"]
    z12.ACTIONS[act]["n"] = a["n"]
    idx, info = z12.pick_indices(act, frames)
    z12.stray_object = orig
    z12.ACTIONS[act]["n"] = n_old
    info.pop("d_start", None)
    return idx, info


def downscale(frames: list[Path], ref_h: int, scale_ref: Path) -> list[Image.Image]:
    keyed = [key(Image.open(f)) for f in frames]
    k0 = key(Image.open(scale_ref))
    ys = np.where(np.array(k0)[..., 3] > 0)[0]
    scale = ref_h * 8 / (ys.max() - ys.min() + 1)
    cxs = []
    for k in keyed:
        a = np.array(k)[..., 3] > 0
        yy, xx = np.where(a)
        band = a[yy.min() + int((yy.max() - yy.min()) * 0.35): yy.min() + int((yy.max() - yy.min()) * 0.6)]
        bx = np.where(band)[1]
        cxs.append(float(np.median(bx)) if len(bx) else S * 4)
    cx = float(np.median(cxs))
    out = []
    for k in keyed:
        a = np.array(k)[..., 3] > 0
        foot = int(np.where(a.any(1))[0].max()) + 1
        sc = k.resize((round(k.width * scale), round(k.height * scale)), Image.NEAREST)
        big = Image.new("RGBA", (S * 8, S * 8), (0, 0, 0, 0))
        big.paste(sc, (round(S * 4 - cx * scale), round((FOOT + 1) * 8 - foot * scale)), sc)
        out.append(z9.largest_blob(k_centroid(big)))
    return out


def classify2(r: int, g: int, b: int) -> str:
    """ZombieComposer HSV rule tuned for the new-style zombie (Meta AI redesign, batch3/zombie_main_v2).
    Old rule: shirt s<0.07 & v>0.58 | skin hue 70-165 & s>=0.07. The new off-white shirt is warm grey with s 0.07-0.09
    and its shadow is v~0.55, so the old rule sent it to 'other' / 'skin'. New skin is clearly more saturated
    (s 0.18-0.21), so the split moves to s=0.12:
      outline v<0.11 | shirt s<0.12 & v>0.45 | pants hue 165-230 & s>0.15 | skin hue 70-165 & s>=0.12 | other."""
    import colorsys
    h, s_, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    hd = h * 360
    if v < 0.11:
        return "outline"
    if s_ < 0.12 and v > 0.45:
        return "shirt"
    if 165 <= hd <= 230 and s_ > 0.15:
        return "pants"
    if 70 <= hd <= 165 and s_ >= 0.12:
        return "skin"
    return "other"


def quantize_regions2(img: Image.Image, pal: np.ndarray) -> Image.Image:
    """Region-locked quantize (round 9 idea): each pixel's region from its own colour (classify2), then the nearest
    palette colour of the same region, so regions never leak into each other; edge pixels = outline colour."""
    a = np.array(img.convert("RGBA"))
    op = a[..., 3] > 0
    preg = {}
    for c in pal:
        preg.setdefault(classify2(*map(int, c)), []).append(c)
    preg = {k: np.array(v, np.uint8) for k, v in preg.items()}
    lab = srgb_to_oklab(a[..., :3].reshape(-1, 3)).reshape(a.shape[0], a.shape[1], 3)
    out = a.copy()
    regs = np.full(op.shape, "", dtype=object)
    for y, x in zip(*np.where(op)):
        regs[y, x] = classify2(*map(int, a[y, x, :3]))
    for name in set(regs[op]):
        pl = preg.get(name)
        if pl is None:
            pl = pal
        m = op & (regs == name)
        d = ((lab[m][:, None, :] - srgb_to_oklab(pl)[None]) ** 2).sum(-1)
        out[m, :3] = pl[d.argmin(1)]
    edge = op & (sum(shifted(~op, dy, dx, True) for dy, dx in N4) > 0)
    out[edge, :3] = pal[0]
    out[..., 3] = np.where(op, 255, 0)
    return Image.fromarray(out, "RGBA")


def regions_of_palette(pal: np.ndarray) -> dict:
    """Region per palette colour for the zombie mask (decided once per character, not per pixel)."""
    import colorsys
    out = {}
    for i, c in enumerate(pal):
        h, s, v = colorsys.rgb_to_hsv(*(c / 255))
        hd = h * 360
        if i == 0 or v < 0.16:
            r = "outline"
        elif 170 < hd <= 250 and s > 0.12:
            r = "pants"
        elif s < 0.10 and v > 0.40:
            r = "shirt"
        elif 60 <= hd <= 170 and s >= 0.06:
            r = "skin"
        else:
            r = "other"
        out["%02x%02x%02x" % tuple(int(v) for v in c)] = r
    return out


def mask_of(img: Image.Image, reg: dict | None) -> Image.Image:
    """reg = palette-colour -> region dict, or None = per-pixel classify2 (the tuned ZombieComposer rule)."""
    a = np.array(img.convert("RGBA"))
    m = np.zeros_like(a)
    for y, x in zip(*np.where(a[..., 3] > 0)):
        col = "%02x%02x%02x" % tuple(int(v) for v in a[y, x, :3])
        r = classify2(*map(int, a[y, x, :3])) if reg is None else reg.get(col, "other")
        m[y, x, :3] = REGION_COLOUR[r]
        m[y, x, 3] = 255
    return Image.fromarray(m, "RGBA")


def strip(frames):
    s = Image.new("RGBA", (S * len(frames), S), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        s.paste(f, (S * i, 0))
    return s


def post(action: str):
    a = ACTIONS[action]
    c = a["char"]
    pal = np.load(RAW / f"{c}_palette.npy")
    reg = regions_of_palette(pal)
    stand_h = BODY_H
    rows, summary = [], {}
    for d in sorted(RAW.glob(f"{action}_s*")):
        frames = sorted(d.glob("pilot_*.png"))
        if not frames:
            continue
        idx, info = pick(action, frames)
        # scale reference: a video whose first frame is the 60 px stand / pose of known height
        first_key = Image.open(RAW / f"{c}_{a['first']}.png")
        ys = np.where(np.array(first_key)[..., 3] > 0)[0]
        small = downscale([frames[i] for i in idx], int(ys.max() - ys.min() + 1), frames[0])
        qf = quantize_regions2 if c == "zombie2" else quantize
        fin = [remove_islands(qf(f, pal), 1)[0] for f in small]
        if a.get("trim_to"):
            # death: drop the leading frames that barely move (same height and silhouette as the next one)
            def hgt(f):
                return int(np.ptp(np.where(np.array(f)[..., 3] > 0)[0]) + 1)
            keep = list(range(len(fin)))
            while len(keep) > a["trim_to"] and abs(hgt(fin[keep[0]]) - hgt(fin[keep[1]])) <= 1:
                keep.pop(0)
            keep = keep[-a["trim_to"]:]
            fin = [fin[i] for i in keep]
            idx = [idx[i] for i in keep]
            info["trimmed_to"] = keep
        fd = d / "final"
        if fd.exists():
            shutil.rmtree(fd)
        fd.mkdir()
        for i, f in enumerate(fin):
            f.save(fd / f"{i:02d}.png")
        heights = [int(np.ptp(np.where(np.array(f)[..., 3] > 0)[0]) + 1) for f in fin]
        feet = [int(np.where(np.array(f)[..., 3] > 0)[0].max()) for f in fin]
        info.update(picked=[int(i) for i in idx], heights=heights, feet=feet,
                    stray=[z12.stray_object(frames[i]) for i in idx])
        info.update({k: v for k, v in json.loads((d / "meta.json").read_text(encoding="utf-8"))[-1].items()
                     if k in ("seconds", "vram_peak_mib")})
        if a["kind"] == "loop" and a["n"] == 8:
            info["out_spread"] = [z10.leg_spread_small(f) for f in fin]
        summary[d.name] = info
        rows.append((d.name, fin, info))
        print(d.name, "picked", info["picked"], "h", heights, "feet", feet, "spread", info.get("out_spread"),
              "stray", info["stray"], flush=True)
    n = max(len(r[1]) for r in rows)
    sc, cw = 3, S * 3
    with_mask = c.startswith("zombie")
    if c == "zombie2":
        reg = None
    rh = cw * (2 if with_mask else 1) + 18
    sheet = Image.new("RGB", (n * cw, len(rows) * rh), (20, 20, 20))
    dd = ImageDraw.Draw(sheet)
    for r, (tag, fin, info) in enumerate(rows):
        y = r * rh
        dd.text((3, y + 3), f"{tag} frames {info['picked']} h {min(info['heights'])}-{max(info['heights'])} "
                            f"spread {info.get('out_spread', '')}", fill=(255, 255, 255))
        for i, f in enumerate(fin):
            sheet.paste(tile(f, sc), (i * cw, y + 18))
            if with_mask:
                sheet.paste(tile(mask_of(f, reg), sc), (i * cw, y + 18 + cw))
    sheet.save(OUT / f"{action}_seeds_x3.png")
    (RAW / f"{action}_summary.json").write_text(json.dumps(summary, indent=1, default=str), encoding="utf-8")


def pick_seed(action: str, seed: int):
    a = ACTIONS[action]
    c = a["char"]
    fd = RAW / f"{action}_s{seed}" / "final"
    frames = [Image.open(p).convert("RGBA") for p in sorted(fd.glob("[0-9][0-9].png"))]
    tmp = RAW / f"{action}_pick"
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir()
    for i, f in enumerate(frames):
        f.save(tmp / f"{i:02d}.png")
    subprocess.run([str(PY), "-I", str(ROOT / "tools/art/ai/build_sheet.py"), str(tmp), "--name", action, "--fps",
                    str(a["fps"]), *(["--loop"] if a["loop"] else []), "--foot-row", str(FOOT), "--out", str(OUT)],
                   check=True, cwd=ROOT)
    if c.startswith("zombie"):
        pal = np.load(RAW / f"{c}_palette.npy")
        reg = None if c == "zombie2" else regions_of_palette(pal)
        strip([mask_of(f, reg) for f in frames]).save(OUT / f"{action}_mask.png")
        (OUT / "zombie_regions.json").write_text(json.dumps(reg, indent=1), encoding="utf-8")
    summ = json.loads((RAW / f"{action}_summary.json").read_text(encoding="utf-8"))
    p = OUT / "meta.json"
    m = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    m[action] = {"seed": seed, "prompt": a["prompt"], "first": a["first"], "last": a["last"],
                 "workflow": "art/ai/workflows/h3_video_i2v.json 512x512, 56 frames, 8-step LoRA, 8 steps",
                 "pick": summ[f"{action}_s{seed}"], "seeds": summ}
    m["canvas"] = {"w": S, "h": S, "foot_row": FOOT, "body_h": BODY_H}
    p.write_text(json.dumps(m, indent=1, ensure_ascii=False, default=str), encoding="utf-8")
    print(action, "picked", seed)


# ---------------------------------------------------------------- H3 Image key poses (instead of Meta AI)

STILL_STYLE = ("Draw it as a clean pixel art game sprite in exactly the same pixel art style, colours and level of "
               "detail as the reference: chunky square pixels, thick near-black outline, light from the upper left, "
               "desaturated cold grey and olive tones, realistic adult proportions about 6.5 heads tall, three-quarter "
               "view facing right, the whole figure fully visible, keep the same size and the feet on the same ground "
               "line as <Picture 1>. Only this one figure. Plain solid magenta background, no ground, no floor line, "
               "no cast shadow, no text.")
AKAI = "the young man from <Picture 2> (messy black hair, white shirt with rolled sleeves and dirt stains, black belt, dark jeans, grey sneakers)"
ZOMB = "the zombie from <Picture 2> (grey-green rotting skin, torn dirty grey shirt, ripped blue jeans, brown shoes)"
STILLS = {
    # name: (character, layout key, prompt)
    "akai_walk": ("akai", "stand", "Redraw " + AKAI + " walking to the right at a normal walking pace, not running: "
                  "upright posture, captured at the moment the legs are widest apart, the front heel touching the "
                  "ground, the back foot's toes still on the ground, arms swinging gently opposite to the legs, hands empty. "),
    "akai_stick_raise": ("akai", "pole", "Redraw " + AKAI + " winding up a big two-handed strike: holding a long plain "
                         "wooden stick with both hands, the stick raised high over his right shoulder behind his head, "
                         "the body twisted back, weight on the back foot, facing right. The whole stick is visible. "),
    "akai_stick_end": ("akai", "pole", "Redraw " + AKAI + " at the end of a big two-handed downward strike to the right: "
                       "holding a long plain wooden stick with both hands, the stick swung down and forward in front of "
                       "his body pointing to the lower right, the body leaning forward, weight on the front foot. "),
    "akai_chop_raise": ("akai", "stand", "Redraw " + AKAI + " winding up a one-handed overhead chop: a rusty machete in "
                        "his right hand raised high above and behind his head, the left arm forward for balance, the body "
                        "twisted back, weight on the back foot, facing right. "),
    "akai_chop_end": ("akai", "stand", "Redraw " + AKAI + " at the end of a one-handed downward chop to the right: the "
                      "right arm swung down and forward, the rusty machete low in front of his hips pointing forward and "
                      "down, the body leaning forward, weight on the front foot, the left arm pulled back. "),
    "akai_hitA": ("akai", "stand", "Redraw " + AKAI + " at exactly the same position: his head has just snapped "
                  "backward from a blow to the face, the chin up and the face turned up toward the upper right, the "
                  "shoulders pushed back a little, both arms jerked slightly forward, the legs and feet stay exactly where "
                  "they are. Only him, no attacker, no weapon, no effects. "),
    "akai_hitB": ("akai", "stand", "Redraw " + AKAI + " at exactly the same position: he recoils from a heavy blow to the "
                  "face, the whole upper body bent backward to the left with the chest pushed out, the head thrown back, "
                  "both arms flung forward and up, the knees slightly bent, the feet stay exactly where they are. Only "
                  "him, no attacker, no weapon, no effects. "),
    "zombie2_walkkey": ("zombie2", "walk", "Redraw the zombie from <Picture 2> (pale grey-green skin, dark messy hair, "
                        "off-white torn t-shirt, blue denim jeans, dark brown shoes) in exactly the pose, position and size of "
                        "<Picture 1>: shambling to the right at the moment of the longest stride, hunched, head forward, both "
                        "arms reaching forward, front heel on the ground, back foot's toes on the ground. Keep the three "
                        "clearly separated colour areas and the light, readable face of <Picture 2>. "),
    "zombie_lunge": ("zombie", "stand", "Redraw " + ZOMB + " lunging to the right to grab and bite: both arms stretched "
                     "far forward, clawed hands open, mouth wide open, head thrust forward, the body leaning forward, the "
                     "feet planted. Nothing else in the picture, no victim. "),
    "zombie_walkkey": ("zombie", "walk", "Redraw " + ZOMB + " shambling to the right, captured at the moment of the "
                       "longest stride: hunched, head forward, both arms reaching forward, front heel on the ground, back "
                       "foot's toes on the ground. "),
}


def still_gen(name: str, seeds):
    c, lay, prompt = STILLS[name]
    k = Image.open(RAW / f"{c}_{lay}.png")
    bg = Image.new("RGBA", (S, S), (255, 0, 255, 255))
    bg.alpha_composite(k)
    G = S * 16
    p1 = RAW / f"{c}_{lay}_{G}.png"
    bg.convert("RGB").resize((G, G), Image.NEAREST).save(p1)
    src = Image.open(SRC / CHARS[c]["stand"]).convert("RGB")
    p2 = RAW / f"{c}_meta_{G}.png"
    sq = Image.new("RGB", (max(src.size),) * 2, (255, 0, 255))
    sq.paste(src, ((sq.width - src.width) // 2, (sq.height - src.height) // 2))
    sq.resize((G, G), Image.LANCZOS).save(p2)
    for s in seeds:
        d = RAW / f"still_{name}_s{s}"
        if list(d.glob("pilot_*.png")):
            continue
        print(name, s, z9.run([PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_image_edit.json",
                               "--image", f"load1={p1}", "--image", f"load2={p2}",
                               "--set", f"scale1.width={G}", "--set", f"scale1.height={G}",
                               "--set", f"scale2.width={G}", "--set", f"scale2.height={G}",
                               "--set", f"cond.width={G}", "--set", f"cond.height={G}",
                               "--set", f"sampler.seed={s}", "--set", f"cond.prompt={prompt + STILL_STYLE}",
                               "--set", f"save.filename_prefix=ai_art/pilot_still_{name}_s{s}",
                               "--out", d, "--tag", f"pilot still {name} seed {s}"])[:80], flush=True)


def still_post(name: str):
    global DARK
    c = STILLS[name][0]
    DARK = CHARS[c]["dark"]
    pal = np.load(RAW / f"{c}_palette.npy")
    reg = regions_of_palette(pal)
    rows = []
    for d in sorted(RAW.glob(f"still_{name}_s*")):
        raws = sorted(d.glob("pilot_*.png"))
        if not raws:
            continue
        fig = crop(key(Image.open(raws[-1])))
        # H3 keeps the reference's position and scale (1024 = 64 x 16): measure the height in 64-px units
        h = max(8, min(FOOT + 1, round(fig.height / 16)))
        q = quantize(to_canvas(fig, h), pal)
        q, _ = remove_islands(q, 1)
        q.save(d / "pose.png")
        rows.append((d.name, q))
    sc, cw = 4, S * 4
    with_mask = c == "zombie"
    sheet = Image.new("RGB", (len(rows) * cw, (2 if with_mask else 1) * cw + 14), (20, 20, 20))
    dd = ImageDraw.Draw(sheet)
    for i, (tag, q) in enumerate(rows):
        dd.text((i * cw + 3, 1), tag, fill=(255, 255, 255))
        sheet.paste(tile(q, sc), (i * cw, 14))
        if with_mask:
            sheet.paste(tile(mask_of(q, reg), sc), (i * cw, 14 + cw))
    sheet.save(OUT / f"{name}_seeds_x4.png")
    print(name, len(rows))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("args", nargs="*")
    ap.add_argument("--seeds", nargs="*", type=int, default=[1, 2, 3, 4])
    a = ap.parse_args()
    if a.cmd == "keys":
        keys()
    elif a.cmd == "gen":
        gen(a.args[0], a.seeds)
    elif a.cmd == "post":
        post(a.args[0])
    elif a.cmd == "still-gen":
        still_gen(a.args[0], a.seeds)
    elif a.cmd == "still-post":
        still_post(a.args[0])
    elif a.cmd == "grips":
        grip_points(a.args[0] if a.args else "akai_swing")
    elif a.cmd == "pick":
        pick_seed(a.args[0], int(a.args[1]))



# ---------------------------------------------------------------- grip points (defined after main is parsed) (weapon overlay)

def grip_points(action: str = "akai_swing"):
    """Per frame: hand position (x, y) and stick angle, for drawing the weapon in the game instead of in the sprite.
    Hands = skin-coloured pixels below the head (the face is the topmost skin blob). Stick = the most elongated
    8-connected piece of mid-grey / light-grey pixels (PCA: length >= 10 px, length / width >= 4); angle in degrees,
    0 = pointing right, positive = clockwise (screen y down). Frames with no elongated piece get angle null."""
    import colorsys
    from scipy import ndimage
    pal = np.load(RAW / "akai_palette.npy")
    lum = lambda c: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]  # noqa: E731
    skin = {tuple(int(v) for v in c) for c in pal
            if 10 <= colorsys.rgb_to_hsv(*(c / 255))[0] * 360 <= 35 and colorsys.rgb_to_hsv(*(c / 255))[1] > 0.25}
    greys = {tuple(int(v) for v in c) for c in pal if colorsys.rgb_to_hsv(*(c / 255))[1] < 0.12 and 110 < lum(c) < 200}
    st = Image.open(OUT / f"{action}.png").convert("RGBA")
    n = st.width // S
    res, over = [], []
    for i in range(n):
        f = st.crop((S * i, 0, S * i + S, S))
        a = np.array(f)
        op = a[..., 3] > 0
        cols = [[tuple(int(v) for v in a[y, x, :3]) for x in range(S)] for y in range(S)]
        sk = np.array([[op[y, x] and cols[y][x] in skin for x in range(S)] for y in range(S)])
        gr = np.array([[op[y, x] and cols[y][x] in greys for x in range(S)] for y in range(S)])
        # face = skin blob containing the topmost skin pixel; hands = the remaining skin
        lab, nl = ndimage.label(sk, structure=np.ones((3, 3)))
        hands = sk.copy()
        if nl:
            top = np.argwhere(sk)[0]
            hands &= lab != lab[top[0], top[1]]
        hy, hx = np.where(hands)
        hand = [int(round(hx.mean())), int(round(hy.mean()))] if len(hx) else None
        # stick: thin protrusions (pixels removed by a 2-step 3x3 opening of the silhouette; the stick is 1-3 px wide
        # and often drawn in outline colour) plus grey pixels. Angle = the ray from the hand that passes over the
        # most candidate pixels (within 1 px, 3-34 px from the hand), tested every 5 degrees in both directions.
        thin = op & ~ndimage.binary_opening(op, structure=np.ones((3, 3)), iterations=2)
        cand = np.argwhere(thin)[:, ::-1].astype(float)   # grey alone also hit shirt folds (frames 1-2 pointed down)
        best = None
        if hand is not None and len(cand):
            v = cand - np.array(hand, float)
            for ang in range(0, 360, 5):
                d = np.array([np.cos(np.radians(ang)), np.sin(np.radians(ang))])
                along = v @ d
                perp = np.abs(v @ np.array([-d[1], d[0]]))
                on = (perp <= 1.0) & (along >= 3) & (along <= 34)
                cnt = int(on.sum())
                if cnt >= 6 and (best is None or cnt > best[0]):
                    best = (cnt, float(ang), float(along[on].max()))
        if best:
            best = (best[2], best[1], np.array(hand, float) + best[2] / 2 * np.array([np.cos(np.radians(best[1])), np.sin(np.radians(best[1]))]))
        res.append({"frame": i, "hand": hand, "stick_angle_deg": round(best[1], 1) if best else None,
                    "stick_length_px": round(best[0], 1) if best else None})
        # overlay for checking
        t = tile(f, 6).convert("RGB")
        dd = ImageDraw.Draw(t)
        if hand:
            dd.ellipse([hand[0] * 6 - 6, hand[1] * 6 - 6, hand[0] * 6 + 12, hand[1] * 6 + 12], outline=(0, 255, 255), width=2)
        if best:
            cx, cy = best[2]
            rad = np.radians(best[1])
            dx, dy = np.cos(rad) * best[0] / 2, np.sin(rad) * best[0] / 2
            dd.line([((cx - dx) * 6 + 3, (cy - dy) * 6 + 3), ((cx + dx) * 6 + 3, (cy + dy) * 6 + 3)], fill=(255, 255, 0), width=2)
        over.append(t)
    js = OUT / f"{action}.json"
    meta = json.loads(js.read_text(encoding="utf-8"))
    meta["grips"] = res
    meta["grips_note"] = ("hand = centre of the skin pixels that are not the face; stick_angle_deg: 0 = right, "
                          "clockwise positive (screen y down); null = no stick found in that frame")
    js.write_text(json.dumps(meta, indent=1), encoding="utf-8")
    sheet = Image.new("RGB", (S * 6 * n, S * 6), (0, 0, 0))
    for i, t in enumerate(over):
        sheet.paste(t, (i * S * 6, 0))
    sheet.save(OUT / f"{action}_grips_x6.png")
    print(json.dumps(res))


if __name__ == "__main__":
    main()
