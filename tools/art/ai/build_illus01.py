"""Illustrations batch 1 (Meta AI sources -> pixel art): menu, prologue panels, chapter banners, event vignettes,
QTE comic panels.

  python tools/art/ai/build_illus01.py build            # every id whose Meta source exists
  python tools/art/ai/build_illus01.py build pro_roof   # only some ids
  python tools/art/ai/build_illus01.py build2 menu logo pro_roof …   # 2 倍版（128 試做）-> public/assets/sprites/hires
  python tools/art/ai/build_illus01.py sheet <old_dir>  # docs/screenshots/art-style/21_illus_sheet.png (old vs new)

Sources: C:/AI/llo-tools/art/meta/raw/illus01/<id>.(jpg|png|webp) (picked from meta.ai, not in git).
Optional crops.json {"<id>": [x0, y0, x1, y1]} in source pixels; otherwise centre crop to the target aspect
(vertical anchor per kind). Scenes: area downscale -> night grade if too bright -> k-means palette, no dither.
Cut-outs (pop hand, logo): magenta key flooded from the border -> alpha 0/1 -> palette -> 1 px outline.
Writes public/assets/sprites/illus/<key>.png and rewrites src/art/illusAssets.ts.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFont

REPO = Path(__file__).resolve().parents[3]
RAW = Path("C:/AI/llo-tools/art/meta/raw/illus01")
OUT = REPO / "public/assets/sprites/illus"
LIST = REPO / "src/art/illusAssets.ts"
OUTLINE = (18, 17, 16)

ZONES = ["school", "downtown", "nightmarket", "homes", "market", "hospital", "police", "checkpoint", "gas", "outpost"]
EVENTS = ["stash", "locked", "floor", "ambush", "door", "sleepers", "patrol", "trapped", "quiet", "hold", "trader",
          "wounded", "trap", "cache", "shelter", "armory", "horde", "walk"]
COMICS = ["floor", "ambush", "door", "trap", "chase", "dogs"]
SLOTS = ["s1", "s2", "great", "ok", "fail"]

# id -> (key, w, h, kind, colors, vertical anchor 0 top .. 1 bottom)
SPEC: dict[str, tuple[str, int, int, str, int, float]] = {
    "menu": ("illus_menu", 320, 180, "scene", 40, 0.5),
    "logo": ("illus_logo", 144, 50, "cut", 20, 0.5),
    "pro_roof": ("cine_pro_roof", 200, 75, "dusk", 32, 0.5),
    "pro_wake": ("cine_pro_wake", 100, 90, "dusk", 32, 0.5),
    "pro_yard": ("cine_pro_yard", 140, 85, "dusk", 32, 0.5),
    "pro_grab": ("cine_pro_grab", 75, 66, "dusk", 28, 0.5),
    "pro_door": ("cine_pro_door", 157, 100, "dusk", 32, 0.5),
    "pro_hand": ("cine_pro_hand", 46, 28, "cut", 12, 0.5),
    "missing": ("cine_missing", 80, 45, "scene", 20, 0.5),
}
SPEC.update({z: (f"illus_{z}", 400, 120, "scene", 36, 0.6) for z in ZONES})
SPEC.update({f"ev_{e}": (f"evart_{e}", 284, 86, "scene", 32, 0.6) for e in EVENTS})
SPEC.update({f"qte_{c}_{s}": (f"comic_{c}_{s}", 128, 78, "scene", 28, 0.5) for c in COMICS for s in SLOTS})

MAX_MED = 92  # night scenes: median luminance above this gets darkened (Meta tends to paint too bright)


# QTE 漫畫格、事件 walk、燃燒瓶版 trap（ai-art/qte01）放在另一個資料夾；同名時以這裡的為準
RAW_QTE = Path("C:/AI/llo-tools/art/meta/raw/qte01")


def src_of(i: str) -> Path | None:
    for d in (RAW_QTE, RAW):
        for ext in ("png", "jpg", "jpeg", "webp"):
            p = d / f"{i}.{ext}"
            if p.exists():
                return p
    return None


def crops() -> dict:
    p = RAW / "crops.json"
    return json.loads(p.read_text(encoding="utf8")) if p.exists() else {}


def crop_aspect(im: Image.Image, w: int, h: int, anchor: float) -> Image.Image:
    W, H = im.size
    if W / H > w / h:
        nw = round(H * w / h)
        x0 = (W - nw) // 2
        return im.crop((x0, 0, x0 + nw, H))
    nh = round(W * h / w)
    y0 = round((H - nh) * anchor)
    return im.crop((0, y0, W, y0 + nh))


def lum(a: np.ndarray) -> np.ndarray:
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def quantize(im: Image.Image, n: int) -> Image.Image:
    q = im.convert("RGB").quantize(colors=n, method=Image.Quantize.MEDIANCUT, kmeans=n, dither=Image.Dither.NONE)
    return q.convert("RGB")


def despeckle(a: np.ndarray) -> np.ndarray:
    """Isolated single pixels (all 4 neighbours share one other colour) take that colour."""
    out = a.copy()
    H, W, _ = a.shape
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            n = [tuple(a[y - 1, x]), tuple(a[y + 1, x]), tuple(a[y, x - 1]), tuple(a[y, x + 1])]
            if n[0] == n[1] == n[2] == n[3] and n[0] != tuple(a[y, x]):
                out[y, x] = n[0]
    return out


def scene(im: Image.Image, w: int, h: int, n: int, night: bool) -> Image.Image:
    small = im.convert("RGB").resize((w, h), Image.Resampling.BOX)
    a = np.asarray(small).astype(np.float32)
    if night:
        med = float(np.median(lum(a)))
        if med > MAX_MED:
            a *= MAX_MED / med
        a = np.clip(a, 0, 255)
    small = Image.fromarray(a.astype(np.uint8))
    small = ImageEnhance.Contrast(small).enhance(1.08)
    small = ImageEnhance.Sharpness(small).enhance(1.6)
    q = np.asarray(quantize(small, n))
    return Image.fromarray(despeckle(q))


def magenta_mask(a: np.ndarray) -> np.ndarray:
    """True where background: colour near the border's magenta-ish median, flooded from the border."""
    H, W, _ = a.shape
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]).astype(np.float32)
    pink = border[(border[:, 0] > 120) & (border[:, 2] > 90) & (border[:, 1] < 110)]
    ref = np.median(pink, axis=0) if len(pink) else np.array([255, 0, 255], np.float32)
    close = np.linalg.norm(a.astype(np.float32) - ref, axis=2) < 80
    bg = np.zeros((H, W), bool)
    stack = [(y, x) for x in range(W) for y in (0, H - 1)] + [(y, x) for y in range(H) for x in (0, W - 1)]
    while stack:
        y, x = stack.pop()
        if 0 <= y < H and 0 <= x < W and close[y, x] and not bg[y, x]:
            bg[y, x] = True
            stack += [(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)]
    pure = (a[..., 0] > 190) & (a[..., 2] > 170) & (a[..., 1] < 80)
    return bg | pure


def cut(im: Image.Image, w: int, h: int, n: int) -> Image.Image:
    a = np.asarray(im.convert("RGB"))
    bg = magenta_mask(a)
    ys, xs = np.where(~bg)
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    bg = bg[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    # fit inside (w-2, h-2) keeping aspect, leave room for the outline
    sh, sw = bg.shape
    s = min((w - 2) / sw, (h - 2) / sh)
    tw, th = max(1, round(sw * s)), max(1, round(sh * s))
    rgb = Image.fromarray(np.where(bg[..., None], 0, a).astype(np.uint8)).resize((tw, th), Image.Resampling.BOX)
    al = Image.fromarray((~bg * 255).astype(np.uint8)).resize((tw, th), Image.Resampling.BOX)
    alf = np.asarray(al).astype(np.float32) / 255
    col = np.asarray(rgb).astype(np.float32) / np.maximum(alf[..., None], 1e-3)  # un-premultiply
    col = np.clip(col, 0, 255).astype(np.uint8)
    q = np.asarray(quantize(Image.fromarray(col), n))
    on = alf >= 0.5
    canvas = np.zeros((h, w, 4), np.uint8)
    ox, oy = (w - tw) // 2, (h - th) // 2
    canvas[oy:oy + th, ox:ox + tw, :3] = q
    canvas[oy:oy + th, ox:ox + tw, 3] = on * 255
    op = canvas[..., 3] > 0
    ring = np.zeros_like(op)
    ring[1:] |= op[:-1]
    ring[:-1] |= op[1:]
    ring[:, 1:] |= op[:, :-1]
    ring[:, :-1] |= op[:, 1:]
    ring &= ~op
    canvas[ring] = (*OUTLINE, 255)
    return Image.fromarray(canvas, "RGBA")


def build(only: list[str], k: int = 1) -> None:
    """k=2: 128 解析度試做，輸出 2 倍尺寸到 public/assets/sprites/hires/（不改 illusAssets 清單）。"""
    out_dir = OUT if k == 1 else REPO / "public/assets/sprites/hires"
    out_dir.mkdir(parents=True, exist_ok=True)
    cr = crops()
    done = []
    for i, (key, w, h, kind, n, anchor) in SPEC.items():
        if only and i not in only:
            continue
        src = src_of(i)
        if not src:
            continue
        im = Image.open(src)
        if i in cr:
            im = im.crop(tuple(cr[i]))
        n2 = n if k == 1 else n + 16
        if kind == "cut":
            out = cut(im, w * k, h * k, n2)
        else:
            out = scene(crop_aspect(im, w, h, anchor), w * k, h * k, n2, night=kind != "dusk")
        out.save(out_dir / f"{key}.png")
        done.append(key)
    if k != 1:
        print(f"built x{k} {len(done)}: {' '.join(done)}")
        return
    keys = sorted(p.stem for p in OUT.glob("*.png"))
    head = LIST.read_text(encoding="utf8").split("export const ILLUS_ASSETS")[0]
    body = "export const ILLUS_ASSETS: string[] = [\n" + "".join(f"  '{k}',\n" for k in keys) + "];\n"
    LIST.write_text(head + body, encoding="utf8")
    print(f"built {len(done)}: {' '.join(done)}\nmanifest: {len(keys)} keys")


def sheet(old_dir: Path) -> None:
    """Old (program-drawn, dumped from the game) vs new, x2, grouped."""
    font = ImageFont.load_default()
    rows = []
    for i, (key, w, h, kind, n, a) in SPEC.items():
        new = OUT / f"{key}.png"
        if not new.exists():
            continue
        old = old_dir / f"{key}.png"
        if not old.exists():
            old = old_dir / f"{key}_school.png"
        rows.append((key, Image.open(old).convert("RGBA") if old.exists() else None, Image.open(new).convert("RGBA")))
    S = 2
    colw = max(r[2].width for r in rows) * S
    pad = 6
    tiles = []
    for key, o, nw in rows:
        th = nw.height * S + 14
        t = Image.new("RGBA", (colw * 2 + pad * 3, th + pad), (32, 32, 38, 255))
        d = ImageDraw.Draw(t)
        d.text((pad, 2), f"{key} {nw.width}x{nw.height}  old | new", fill=(220, 220, 220), font=font)
        if o is not None:
            t.alpha_composite(o.resize((o.width * S, o.height * S), Image.Resampling.NEAREST), (pad, 14))
        t.alpha_composite(nw.resize((nw.width * S, nw.height * S), Image.Resampling.NEAREST), (colw + pad * 2, 14))
        tiles.append(t)
    # two columns of tiles when many
    ncol = 1 if len(tiles) < 8 else 2
    per = -(-len(tiles) // ncol)
    cols = [tiles[k * per:(k + 1) * per] for k in range(ncol)]
    W = sum(max(t.width for t in c) for c in cols)
    H = max(sum(t.height for t in c) for c in cols)
    img = Image.new("RGBA", (W, H), (20, 20, 24, 255))
    x = 0
    for c in cols:
        y = 0
        for t in c:
            img.alpha_composite(t, (x, y))
            y += t.height
        x += max(t.width for t in c)
    dst = REPO / "docs/screenshots/art-style/21_illus_sheet.png"
    dst.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(dst)
    print(dst, img.size)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "build"
    if cmd == "build":
        build(sys.argv[2:])
    elif cmd == "build2":
        build(sys.argv[2:], 2)
    elif cmd == "sheet":
        sheet(Path(sys.argv[2]))
