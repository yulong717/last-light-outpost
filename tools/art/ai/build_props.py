"""Batch 3: defence-screen props, barricade and melee weapon bodies (static, side view, exact pixel sizes).

  python tools/art/ai/build_props.py gen A        # H3 Image: new props + edits of Meta crops (2 seeds each)
  python tools/art/ai/build_props.py gen B        # H3 Image: edits of stage-A picks (barrel dented, barricade 1/2)
  python tools/art/ai/build_props.py cands        # candidates contact (every seed at game size x3) -> look once
  python tools/art/ai/build_props.py build        # picks -> art/ai/out/props, art/ai/out/weapons, overview_x3

Sources: Meta sheets art/meta/raw/batch4/F1-F4, E4 (keyed, cropped); missing items by H3 Image edit with F2 + F3 as
style pictures. Every frame's hi-res source is a "canvas" (object on magenta, CW x CH). Frame 0 is fitted to the cell
(w x h, bottom row = h-1); later frames of the same item marked same_scale reuse frame 0's canvas->cell scale, so a
broken / burnt variant keeps the size of the intact one. Pixelize: dark_preserving_resize, one k-means palette per
item (all frames), 1 px outline #121110 on every opaque pixel touching transparency (incl. the cell border).
Weapons: blade/handle band cropped from E4, resized to the body size (without outline), then +1 px outline outside.
Picks: art/ai/raw/props/picks.json {"<id>.<frame>": seed}, default seed 1.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_pilot as bp  # noqa: E402
import build_zombie9 as z9  # noqa: E402
from pixelize import despill  # noqa: E402

ROOT = z9.ROOT
SRC = ROOT / "art/meta/raw/batch4"
RAW = ROOT / "art/ai/raw/props"
OUT = ROOT / "art/ai/out/props"
WOUT = ROOT / "art/ai/out/weapons"
OUTLINE = (18, 17, 16)
SEEDS = [1, 2]

# Meta crops in the 1000 px-wide preview coordinates (x0, y0, x1, y1); scaled to the full image
META = {
    "barrel": ("F2_containers", (40, 15, 255, 320)),
    "crate": ("F2_containers", (300, 50, 615, 320)),
    "ammobox": ("F2_containers", (645, 80, 975, 285)),
    "car": ("F3_street", (20, 100, 650, 316)),
    "lamppost": ("F3_street", (665, 3, 795, 325)),
    "jersey_ref": ("F1_barricades", (30, 95, 355, 450)),
    "sandbag_ref": ("F1_barricades", (360, 85, 675, 450)),
}

STYLE = ("Pixel art game prop in exactly the same style as <Picture 1> and <Picture 2>: chunky hand-placed pixels, "
         "thick near-black outlines, muted gritty post-apocalyptic colours, worn, dirty and scratched, light from the "
         "upper left. ")
VIEW = ("Seen in a strict side view (orthographic, straight from the side, no perspective), centred, filling most of "
        "the picture, resting on the bottom. Only this one object, nothing else appears: no ground, no shadow, no "
        "text, no people, no other objects. Plain solid flat magenta #FF00FF background everywhere. ")
EDIT = ("Redraw the object from <Picture 1> with exactly the same size, position, outline, colours and pixel-art "
        "style, strict side view, but {}. Only this one object on the plain solid flat magenta #FF00FF background, "
        "no ground, no shadow, no text, nothing else. ")

# frame spec: ("meta", key) | ("new", prompt) | ("edit", base, prompt)  base = "meta:<key>" or "<id>.<frame>"
# extras: same_scale (use frame 0 scale), align ("center" | "left"), glow (lit lamp recolour)
P = {
    "barrel": {"size": (20, 30), "canvas": (768, 1024), "frames": [
        ("edit", "meta:barrel", "repainted as a red 200-litre steel oil drum: chipped red paint with scratches, rust "
         "spots and dirt, two raised rolling hoops, the same drum shape"),
        ("edit", "barrel.0", "dented in deeply on the right side, with a puncture hole leaking black oil that runs "
         "down the side in thick glossy streaks, no puddle")]},
    "crate": {"size": (22, 20), "canvas": (1024, 1024), "frames": [
        ("meta", "crate"),
        ("edit", "meta:crate", "smashed: the front boards broken and splintered with dark holes, the top right corner "
         "caved in, two planks hanging loose and crooked")]},
    "ammobox": {"size": (24, 14), "canvas": (1024, 640), "frames": [
        ("meta", "ammobox"),
        ("edit", "meta:ammobox", "opened: the lid is gone, the top edge is open and a row of shiny brass ammunition "
         "cartridges sticks up out of the box, the box keeps the same height and width")]},
    "gascan": {"size": (13, 13), "canvas": (1024, 1024), "frames": [
        ("new", "Draw ONLY one red steel jerry can (fuel can) with a carry handle on top and a short spout, chipped "
         "red paint, dents and rust. ")]},
    "jersey": {"size": (68, 28), "canvas": (1536, 640), "ref": "jersey_ref", "frames": [
        ("new", "Draw ONLY one grey concrete Jersey road barrier like the one in <Picture 1>, but seen from its LONG "
         "side: a long low concrete block, slightly wider at the bottom, bevelled ends, cracks, chips, dirt and moss "
         "stains. ")]},
    "sandbags": {"size": (66, 30), "canvas": (1536, 704), "ref": "sandbag_ref", "frames": [
        ("new", "Draw ONLY one long low wall of olive-green sandbags like the ones in <Picture 1>: three rows of plump "
         "sandbags stacked in a brick pattern, seen from the front. ")]},
    "tires": {"size": (24, 22), "canvas": (1024, 1024), "frames": [
        ("new", "Draw ONLY one stack of three old black car tyres lying flat on top of each other, worn treads, "
         "dusty grey highlights. ")]},
    "dumpster": {"size": (62, 44), "canvas": (1408, 1024), "frames": [
        ("new", "Draw ONLY one large dark green steel dumpster (commercial trash container) seen from its long side: "
         "closed black lid, side lifting pockets, two small wheels, rust streaks, dents and grime. ")]},
    "trashbags": {"size": (30, 20), "canvas": (1024, 704), "frames": [
        ("new", "Draw ONLY one small pile of three tied black plastic garbage bags, shiny grey highlights. ")]},
    "cone": {"size": (14, 24), "canvas": (768, 1024), "frames": [
        ("new", "Draw ONLY one orange traffic cone with two white reflective stripes and a square black base, "
         "scuffed and dirty. ")]},
    "boxes": {"size": (40, 36), "canvas": (1024, 960), "frames": [
        ("new", "Draw ONLY one pile of four brown cardboard boxes stacked on each other, packing tape, one box "
         "crushed, damp stains. ")]},
    "pallet": {"size": (42, 44), "canvas": (1024, 1024), "frames": [
        ("new", "Draw ONLY one wooden shipping pallet loaded with a tall stack of supply boxes wrapped in clear "
         "plastic film and strapped with two straps. ")]},
    "debris": {"size": (36, 12), "canvas": (1536, 576), "frames": [
        ("new", "Draw ONLY one low flat pile of broken grey concrete rubble, a few red bricks and bent rusty rebar "
         "rods. ")]},
    "hydrant": {"size": (16, 26), "canvas": (768, 1024), "frames": [
        ("new", "Draw ONLY one classic red fire hydrant, chipped red paint, rusty bolts, a side outlet cap. ")]},
    "lamppost": {"size": (52, 202), "canvas": (512, 1536), "align": "left", "extend": 0.40, "frames": [
        ("meta", "lamppost", {"glow": True}),
        ("edit", "meta:lamppost", "broken: the pole is bent and leaning, the lantern glass is smashed and dark, the "
         "lantern hangs crooked from the arm, the arm still points to the right")]},
    "car_white": {"size": (156, 50), "canvas": (1536, 576), "frames": [
        ("meta", "car"),
        ("edit", "meta:car", "completely burnt out: the body blackened and charred, paint burnt off to dark rust "
         "brown and black soot, no glass in any window, no tyres, only bare scorched steel wheel rims touching the "
         "bottom")]},
    "barricade": {"size": (28, 56), "canvas": (640, 1280), "out": "barricade", "frames": [
        ("new", "Draw ONLY one tall wooden barricade seen straight from the front: two upright square wooden posts "
         "standing on the ground, and six horizontal weathered wooden planks nailed across both posts, the planks "
         "covering the whole height with small gaps, rusty nails. "),
        ("edit", "barricade.0", "one plank in the middle has fallen off, leaving an empty gap where the posts are "
         "visible, the other planks stay exactly the same"),
        ("edit", "barricade.0", "the top half is destroyed: both posts are snapped halfway up with jagged splintered "
         "ends, only the three lowest planks remain, nothing above the middle")]},
}
STATES = {"barrel": ["intact", "dented_leaking"], "crate": ["intact", "smashed"], "ammobox": ["closed", "open"],
          "lamppost": ["lit", "broken"], "car_white": ["intact", "burnt"],
          "barricade": ["intact", "plank_missing", "half"]}
SAME_SCALE = {"barrel", "crate", "ammobox", "lamppost", "car_white", "barricade"}

# weapons: E4 preview crop (main band only, rags excluded), body size, grip fraction of the length
WEAPONS = {
    "knife": ((300, 30, 662, 72), (13, 3), 0.30),
    "bat": ((103, 118, 890, 195), (23, 4), 0.14),
    "machete": ((190, 200, 842, 280), (22, 3), 0.16),
    "axe": ((215, 290, 755, 430), (26, 6), 0.18),
    "katana": ((15, 405, 978, 495), (32, 4), 0.15),
}


def full_box(sheet: str, box):
    im = Image.open(SRC / f"{sheet}.jpg").convert("RGB")
    s = im.width / 1000
    return im, tuple(int(round(v * s)) for v in box)


def key_all(img: Image.Image, min_frac: float = 0.01) -> Image.Image:
    """Magenta key (as build_pilot.key) but keep every blob >= min_frac of the largest (debris, bags)."""
    from scipy import ndimage
    a = np.array(img.convert("RGBA")).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = (r > 140) & (b > 140) & (g < 120) & (np.abs(r - b) < 90) & (r - g > 80)
    lab, n = ndimage.label(mag)
    border = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    bg = np.isin(lab, list(border))
    strong = (r > 190) & (b > 170) & (g < 80) & (np.abs(r - b) < 70)
    a[..., 3] = np.where(bg | strong, 0, 255)
    out = np.array(despill(Image.fromarray(a.astype(np.uint8), "RGBA")))
    lab, n = ndimage.label(out[..., 3] > 0, structure=np.ones((3, 3)))
    if n > 1:
        sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        small = np.where(sizes < sizes.max() * min_frac)[0] + 1
        out[np.isin(lab, small), 3] = 0
    return Image.fromarray(out, "RGBA")


def trim_box(img: Image.Image):
    ys, xs = np.where(np.array(img)[..., 3] > 0)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def meta_obj(k: str) -> Image.Image:
    im, box = full_box(*META[k])
    o = key_all(im.crop(box), 0.05)
    return o.crop(trim_box(o))


def on_canvas(obj: Image.Image, cw: int, ch: int, fill: float = 0.82) -> Image.Image:
    s = min(cw * fill / obj.width, ch * fill / obj.height)
    o = obj.resize((max(1, round(obj.width * s)), max(1, round(obj.height * s))), Image.LANCZOS)
    c = Image.new("RGBA", (cw, ch), (255, 0, 255, 255))
    c.alpha_composite(o, ((cw - o.width) // 2, int(ch * 0.92) - o.height))
    return c.convert("RGB")


def pad_ref(sheet: str, cw: int, ch: int) -> Path:
    p = RAW / f"style_{sheet}_{cw}x{ch}.png"
    if not p.exists():
        im = Image.open(SRC / f"{sheet}.jpg").convert("RGB")
        s = min(cw / im.width, ch / im.height)
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        c = Image.new("RGB", (cw, ch), (255, 0, 255))
        c.paste(im, ((cw - im.width) // 2, (ch - im.height) // 2))
        c.save(p)
    return p


def picks() -> dict:
    p = RAW / "picks.json"
    return json.loads(p.read_text()) if p.exists() else {}


def frame_dir(fid: str, seed: int) -> Path:
    return RAW / f"{fid}_s{seed}"


def frame_canvas(fid: str, seed: int | None = None) -> Path:
    """The hi-res canvas png of frame '<id>.<n>' (meta: built once; H3: the picked seed's output)."""
    pid, n = fid.rsplit(".", 1)
    it = P[pid]
    spec = it["frames"][int(n)]
    if spec[0] == "meta":
        p = RAW / f"{fid}_meta.png"
        if not p.exists():
            on_canvas(meta_obj(spec[1]), *it["canvas"]).save(p)
        return p
    s = seed if seed is not None else picks().get(fid, 1)
    return sorted(frame_dir(fid, s).glob("*.png"))[0]


def base_canvas(base: str, cw: int, ch: int) -> Path:
    if base.startswith("meta:"):
        p = RAW / f"{base[5:]}_meta_{cw}x{ch}.png"
        if not p.exists():
            on_canvas(meta_obj(base[5:]), cw, ch).save(p)
        return p
    return frame_canvas(base)


def h3(fid: str, prompt: str, p1: Path, p2: Path, cw: int, ch: int):
    for s in SEEDS:
        d = frame_dir(fid, s)
        if list(d.glob("*.png")):
            continue
        print(fid, s, z9.run([z9.PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_image_edit.json",
                              "--image", f"load1={p1}", "--image", f"load2={p2}",
                              "--set", f"scale1.width={cw}", "--set", f"scale1.height={ch}",
                              "--set", f"scale2.width={cw}", "--set", f"scale2.height={ch}",
                              "--set", f"cond.width={cw}", "--set", f"cond.height={ch}",
                              "--set", f"sampler.seed={s}", "--set", f"cond.prompt={prompt}",
                              "--set", f"save.filename_prefix=ai_art/props_{fid.replace('.', '_')}_s{s}",
                              "--out", d, "--tag", f"props {fid} seed {s}"])[:80], flush=True)


def gen(stage: str):
    RAW.mkdir(parents=True, exist_ok=True)
    for pid, it in P.items():
        cw, ch = it["canvas"]
        f2, f3 = pad_ref("F2_containers", cw, ch), pad_ref("F3_street", cw, ch)
        for n, spec in enumerate(it["frames"]):
            fid = f"{pid}.{n}"
            if spec[0] == "new" and stage == "A":
                p1 = f2
                if it.get("ref"):
                    p1 = RAW / f"ref_{pid}.png"
                    on_canvas(meta_obj(it["ref"]), cw, ch).save(p1)
                    h3(fid, spec[1] + STYLE.replace("<Picture 1> and <Picture 2>", "<Picture 1> and <Picture 2>")
                       + VIEW, p1, f2, cw, ch)
                else:
                    h3(fid, STYLE + spec[1] + VIEW, f2, f3, cw, ch)
            elif spec[0] == "edit":
                from_meta = spec[1].startswith("meta:")
                if (stage == "A") != from_meta:
                    continue
                h3(fid, EDIT.format(spec[2]), base_canvas(spec[1], cw, ch), f2, cw, ch)


# ---------------------------------------------------------------- pixelize

def item_frames(pid: str, pk: dict, seeds: dict | None = None) -> list[Image.Image]:
    it = P[pid]
    w, h = it["size"]
    align = it.get("align", "center")
    out, s0 = [], None
    for n, spec in enumerate(it["frames"]):
        fid = f"{pid}.{n}"
        seed = (seeds or {}).get(fid, pk.get(fid, 1))
        obj = key_all(Image.open(frame_canvas(fid, seed)).convert("RGB"), 0.03)
        box = trim_box(obj)
        bw, bh = box[2] - box[0], box[3] - box[1]
        if n == 0 or pid not in SAME_SCALE:
            sx, sy = w / bw, h / bh
            s = min(sx, sy)
            # small aspect mismatch: stretch to fill the cell exactly
            sxy = (sx, sy) if max(sx, sy) / s < 1.18 else (s, s)
            if n == 0:
                s0 = sxy
        else:
            sxy = s0
        o = obj.crop(box)
        tw, th = min(w, max(1, round(bw * sxy[0]))), min(h, max(1, round(bh * sxy[1])))
        small = bp.dark_preserving_resize(o, (tw, th), 60, 0.45)
        if it.get("extend"):   # tall pole: fit the width, then repeat one plain pole row to reach the cell height
            if n == 0:
                add = h - th
            small = extend_rows(small, int(th * it["extend"]), add)
            th = small.height
        c = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        x = 0 if align == "left" else (w - tw) // 2
        c.alpha_composite(small, (x, h - th))
        if len(spec) > 2 and isinstance(spec[-1], dict) and spec[-1].get("glow"):
            c = glow(c)
        out.append(c)
    return out


def extend_rows(img: Image.Image, r: int, add: int) -> Image.Image:
    if add <= 0:
        return img
    a = np.array(img)
    return Image.fromarray(np.concatenate([a[:r], np.repeat(a[r:r + 1], add, 0), a[r:]]), "RGBA")


def finish(frames: list[Image.Image], k: int, keep_warm: bool = False) -> list[Image.Image]:
    strip = Image.new("RGBA", (sum(f.width for f in frames), frames[0].height))
    x = 0
    for f in frames:
        strip.alpha_composite(f, (x, 0))
        x += f.width
    pal = bp.palette_from(strip, k)
    if keep_warm:   # keep the lamp glow colours out of k-means averaging
        pal = np.concatenate([pal, np.array([[255, 236, 160], [244, 190, 84]], np.uint8)])
    return [bp.quantize(f, pal) for f in frames]


def glow(c: Image.Image) -> Image.Image:
    """Lit lamp: light pixels of the lantern (upper-right part) become a warm-yellow ramp."""
    a = np.array(c)
    h, w = a.shape[:2]
    rgb = a[..., :3].astype(int)
    v = rgb.max(-1)
    ys, xs = np.mgrid[:h, :w]
    lant = (a[..., 3] > 0) & (xs > w * 0.55) & (ys < h * 0.25) & (ys > h * 0.06)
    glass = lant & (v > 70)
    a[glass & (v > 110), :3] = (255, 236, 160)
    a[glass & (v <= 110), :3] = (244, 190, 84)
    return Image.fromarray(a, "RGBA")


def k_of(size) -> int:
    return int(np.clip(size[0] * size[1] // 70, 7, 16))


def x4(img: Image.Image, sc: int = 4, bg=(70, 72, 78)) -> Image.Image:
    big = img.resize((img.width * sc, img.height * sc), Image.NEAREST)
    c = Image.new("RGBA", big.size, bg + (255,))
    c.alpha_composite(big)
    return c.convert("RGB")


def strip_of(frames):
    s = Image.new("RGBA", (sum(f.width for f in frames), frames[0].height))
    for i, f in enumerate(frames):
        s.alpha_composite(f, (i * f.width, 0))
    return s


def cands():
    """Every frame x every seed at game size x3, one sheet."""
    rows = []
    for pid, it in P.items():
        for n, spec in enumerate(it["frames"]):
            fid = f"{pid}.{n}"
            seeds = [None] if spec[0] == "meta" else SEEDS
            ims = []
            for s in seeds:
                if s is not None and not list(frame_dir(fid, s).glob("*.png")):
                    continue
                pk = {fid: s} if s else {}
                if n > 0 and pid in SAME_SCALE:
                    fr = item_frames(pid, picks(), pk)[n]
                else:
                    fr = item_frames_single(pid, n, s)
                ims.append(finish([fr], k_of(it["size"]))[0])
            if ims:
                rows.append((fid, ims))
    sc = 3
    W = 40 + max(sum(i.width * sc + 10 for i in ims) for _, ims in rows)
    # pack rows two columns wide where small
    H = sum(max(i.height for i in ims) * sc + 8 for _, ims in rows)
    sheet = Image.new("RGB", (W, H + 10), (70, 72, 78))
    d = ImageDraw.Draw(sheet)
    y = 5
    for fid, ims in rows:
        d.text((2, y), fid, fill=(255, 255, 255))
        x = 90
        for i in ims:
            sheet.paste(x4(i, sc), (x, y))
            x += i.width * sc + 10
        y += max(i.height for i in ims) * sc + 8
    sheet.save(OUT / "_candidates_x3.png")
    print(OUT / "_candidates_x3.png", sheet.size)


def item_frames_single(pid: str, n: int, seed):
    it = P[pid]
    w, h = it["size"]
    fid = f"{pid}.{n}"
    obj = key_all(Image.open(frame_canvas(fid, seed)).convert("RGB"), 0.03)
    box = trim_box(obj)
    bw, bh = box[2] - box[0], box[3] - box[1]
    sx, sy = w / bw, h / bh
    s = min(sx, sy)
    sxy = (sx, sy) if max(sx, sy) / s < 1.18 else (s, s)
    tw, th = min(w, max(1, round(bw * sxy[0]))), min(h, max(1, round(bh * sxy[1])))
    small = bp.dark_preserving_resize(obj.crop(box), (tw, th), 60, 0.45)
    c = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    c.alpha_composite(small, (0 if it.get("align") == "left" else (w - tw) // 2, h - th))
    spec = it["frames"][n]
    if isinstance(spec[-1], dict) and spec[-1].get("glow"):
        c = glow(c)
    return c


def weapon(wid: str):
    box, (w, h), gf = WEAPONS[wid]
    im, fb = full_box("E4_melee", box)
    o = bp.crop(bp.key(im.crop(fb)))
    # interior colours only (the thick source outline is re-added outside at game size); shape = coverage >= 0.4
    small = np.array(bp.dark_preserving_resize(o, (w, h), 60, 1.01))
    cov = np.array(Image.fromarray((np.array(o)[..., 3] > 0).astype(np.float32), "F").resize((w, h), Image.BOX))
    op = cov >= 0.4
    pal = bp.palette_from(Image.fromarray(np.dstack([small[..., :3], op * 255]).astype(np.uint8), "RGBA"), 7)[1:]
    lab = bp.srgb_to_oklab(small[..., :3].reshape(-1, 3))
    q = pal[((lab[:, None] - bp.srgb_to_oklab(pal)[None]) ** 2).sum(-1).argmin(1)].reshape(h, w, 3)
    c = np.zeros((h + 2, w + 2, 4), np.uint8)
    m = np.zeros((h + 2, w + 2), bool)
    m[1:-1, 1:-1] = op
    ring = (np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)) & ~m
    c[1:-1, 1:-1, :3] = q
    c[m, 3] = 255
    c[ring, :3] = OUTLINE
    c[ring, 3] = 255
    img = Image.fromarray(c, "RGBA")
    WOUT.mkdir(parents=True, exist_ok=True)
    img.save(WOUT / f"wpn_{wid}_body.png")
    grip = [1 + int(round(w * gf)), 1 + h // 2]
    (WOUT / f"wpn_{wid}_body.json").write_text(json.dumps(
        {"id": wid, "width": w + 2, "height": h + 2, "grip": grip, "outline": 1, "facing": "right",
         "source": "art/meta/raw/batch4/E4_melee.jpg"}, indent=1))
    ck = x4(img, 4)   # grip pixel marked with a green box
    ImageDraw.Draw(ck).rectangle([grip[0] * 4, grip[1] * 4, grip[0] * 4 + 3, grip[1] * 4 + 3], outline=(0, 255, 0))
    ck.save(WOUT / f"wpn_{wid}_body_check_x4.png")
    return img, grip


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    pk = picks()
    done = {}
    for pid, it in P.items():
        fr = finish(item_frames(pid, pk), k_of(it["size"]), keep_warm=pid == "lamppost")
        if pid == "lamppost":   # keep the glow on frame 0 only
            pass
        s = strip_of(fr)
        name = it.get("out", f"prop_{pid}")
        s.save(OUT / f"{name}.png")
        x4(s).save(OUT / f"{name}_check_x4.png")
        done[pid] = (name, s, it["size"], len(fr))
    (OUT / "props.json").write_text(json.dumps(
        {name: {"frameWidth": sz[0], "frameHeight": sz[1], "frames": n, "bottomRow": sz[1] - 1,
                "states": STATES.get(pid, ["intact"])}
         for pid, (name, _, sz, n) in done.items()}, indent=1))
    wp = {w: weapon(w) for w in WEAPONS}
    overview(done, wp)


def overview(done, wp, sc: int = 3):
    items = [(name, s) for name, s, _, _ in done.values()] + [(f"wpn_{k}", v[0]) for k, v in wp.items()]
    tall = [x for x in items if x[0] == "prop_lamppost"]
    rest = [x for x in items if x[0] != "prop_lamppost"]
    W = 900
    rows, row, rw = [], [], 0
    for nm, s in rest:
        if rw + s.width + 6 > W // sc and row:
            rows.append(row)
            row, rw = [], 0
        row.append((nm, s))
        rw += s.width + 6
    rows.append(row)
    lamp = tall[0][1]
    H = max(sum(max(s.height for _, s in r) * sc + 18 for r in rows), lamp.height * sc + 18) + 10
    sheet = Image.new("RGB", (W + lamp.width * sc + 20, H), (70, 72, 78))
    d = ImageDraw.Draw(sheet)
    y = 5
    for r in rows:
        x = 5
        rh = max(s.height for _, s in r) * sc
        for nm, s in r:
            sheet.paste(x4(s, sc), (x, y + 12 + rh - s.height * sc))
            d.text((x, y), nm.replace("prop_", ""), fill=(255, 255, 255))
            x += s.width * sc + 6 * sc
        y += rh + 18
    sheet.paste(x4(lamp, sc), (W + 10, 17))
    d.text((W + 10, 3), "lamppost", fill=(255, 255, 255))
    sheet.save(OUT / "overview_x3.png")
    print(OUT / "overview_x3.png", sheet.size)


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "gen":
        gen(sys.argv[2])
    elif cmd == "cands":
        OUT.mkdir(parents=True, exist_ok=True)
        cands()
    elif cmd == "build":
        build()
