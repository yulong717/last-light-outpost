"""128 stage 3: fog zombie sheets at 2x (zombie_basic 26 x 128, zombie_brute 26 x 144, zombie_runner 15 x 128).

Every frame of the current sheet is redrawn by H3 Image at 1024 (layout = that frame x16 on magenta, Picture 2 = the
Meta design), then scaled to exactly 2x the old frame's bounding box (same position, foot row, size), so all
hand-set anchors, neck rows and lying-head boxes in ZombieComposer stay valid. Colours are snapped to the old
sheet's palette, which already satisfies the game's skin / shirt / pants classification rules.

  python tools/art/ai/build_hires_zombie.py gen [basic brute runner] [--seed N] [--frames 3 7]
  python tools/art/ai/build_hires_zombie.py post [basic brute runner]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_pilot as bp  # noqa: E402
import build_zombie9 as z9  # noqa: E402

ROOT = bp.ROOT
GAME = Path("C:/AI/llo-hires/public/assets/sprites")
HR = ROOT / "art/ai/raw/hires_zombie"
OUT = ROOT / "art/ai/out/hires"
META = ROOT / "art/meta/raw"
K = 2
TRACE_MODE = True   # Picture 1 only, traced (the identity-reference prompt drifted away from the layout's pose)

LOOK = ("pale grey-green skin clearly lighter and greener than the clothes, an off-white torn t-shirt, blue denim jeans, "
        "brown shoes, dark messy hair")
KINDS = {
    "basic": {"size": 64, "ref": META / "batch3/zombie_main_v2.jpg",
              "who": "the fog zombie of <Picture 2> (" + LOOK + ")"},
    "brute": {"size": 72, "ref": META / "batch4/C3_brute.jpg",
              "who": "the huge brute zombie of <Picture 2>, far bulkier than a normal man, broad shoulders and a big "
                     "belly, small head (" + LOOK + ")"},
    "crew": {"size": 64, "ref": None, "file": "crew_bases", "look": "keep each person's own clothes, skin, hair and colours",
             "who": ""},
    "runner": {"size": 64, "ref": META / "batch3/zombie_main_v2.jpg",
               "look": "keep exactly the colours of <Picture 1>: grey-green skin, dirty dark red shirt, dark grey trousers",
               "who": "a lean, wiry fast runner version of the fog zombie of <Picture 2> (" + LOOK + ")"},
}
TRACE = ("Redraw <Picture 1> as a high-detail pixel art game sprite at four times the resolution: keep EXACTLY the "
         "same pose, silhouette, outline shape, limb positions, position and size, and the same colours ({look}); only "
         "add finer detail: cloth folds and tears in the shirt, denim seams, facial features, hair strands, shading "
         "from the upper left, near-black outlines. Plain solid magenta background, nothing else. ")
PROMPT = ("Redraw {who} in exactly the same pose, position, size and three-quarter view as the figure in <Picture 1>, "
          "as a clean detailed pixel art game sprite: crisp hand-placed pixels, near-black outlines, three clear colour "
          "areas (skin, shirt, jeans), shading from the upper left. Keep every limb where <Picture 1> has it. Plain "
          "solid magenta background, nothing else, no shadow, no blood splatter effects. ")


def fname(kind: str) -> str:
    return KINDS[kind].get("file", f"zombie_{kind}")


def old_frames(kind: str) -> list[Image.Image]:
    s = KINDS[kind]["size"]
    st = Image.open(GAME / f"{fname(kind)}.png").convert("RGBA")
    return [st.crop((i * s, 0, i * s + s, s)) for i in range(st.width // s)]


def gen(kinds, seed: int, only=None):
    HR.mkdir(parents=True, exist_ok=True)
    for kind in kinds:
        cfg = KINDS[kind]
        s = cfg["size"]
        G = s * 16
        for i, f in enumerate(old_frames(kind)):
            if only and i not in only:
                continue
            d = HR / f"{kind}_{i:02d}_s{seed}"
            if list(d.glob("*.png")):
                continue
            bg = Image.new("RGBA", (s, s), (255, 0, 255, 255))
            bg.alpha_composite(f)
            p1 = HR / f"layout_{kind}_{i:02d}.png"
            bg.convert("RGB").resize((G, G), Image.NEAREST).save(p1)
            print(kind, i, z9.run([bp.PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_image_edit.json",
                                   "--image", f"load1={p1}", "--image", f"load2={p1 if TRACE_MODE else cfg['ref']}",
                                   "--set", f"scale1.width={G}", "--set", f"scale1.height={G}",
                                   "--set", f"scale2.width={G}", "--set", f"scale2.height={G}",
                                   "--set", f"cond.width={G}", "--set", f"cond.height={G}",
                                   "--set", f"sampler.seed={seed}", "--set", f"cond.prompt={TRACE.format(look=cfg.get("look", LOOK)) if TRACE_MODE else PROMPT.format(who=cfg['who'])}",
                                   "--set", f"save.filename_prefix=ai_art/hires_z_{kind}_{i:02d}_s{seed}",
                                   "--out", d, "--tag", f"hires zombie {kind} {i} seed {seed}"])[:60], flush=True)


def palette_of(kind: str) -> np.ndarray:
    st = np.array(Image.open(GAME / f"{fname(kind)}.png").convert("RGBA"))
    return np.unique(st[st[..., 3] > 0][:, :3], axis=0).astype(np.uint8)


def outline_col(pal: np.ndarray) -> np.ndarray:
    return pal[pal.astype(int).sum(1).argmin()]


def post_frame(kind: str, i: int, old: Image.Image, pal, seed: int) -> Image.Image:
    s = KINDS[kind]["size"]
    S = s * K
    d = HR / f"{kind}_{i:02d}_s{seed}"
    src = sorted(d.glob("*.png"))
    if not src:
        return old.resize((S, S), Image.NEAREST)
    k = bp.key(Image.open(src[-1]))
    a = np.array(k)[..., 3] > 0
    ys, xs = np.where(a)
    k = k.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    o = np.array(old)[..., 3] > 0
    oy, ox = np.where(o)
    w, h = (ox.max() - ox.min() + 1) * K, (oy.max() - oy.min() + 1) * K
    small = bp.dark_preserving_resize(k, (w, h), 60, 0.40)
    can = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    can.alpha_composite(small, (ox.min() * K, oy.min() * K))
    q = bp.quantize(can, pal)
    q = bp.remove_islands(q, 2)[0]
    qa = np.array(q.convert("RGBA"))
    op = qa[..., 3] > 0
    tr = ~op
    edge = np.zeros_like(op)
    edge[1:] |= tr[:-1]
    edge[:-1] |= tr[1:]
    edge[:, 1:] |= tr[:, :-1]
    edge[:, :-1] |= tr[:, 1:]
    qa[edge & op, :3] = outline_col(pal)
    return Image.fromarray(qa, "RGBA")


def post(kinds, seeds: dict):
    OUT.mkdir(parents=True, exist_ok=True)
    for kind in kinds:
        s = KINDS[kind]["size"]
        S = s * K
        pal = palette_of(kind)
        olds = old_frames(kind)
        fr = [post_frame(kind, i, f, pal, seeds.get(f"{kind}_{i}", 1)) for i, f in enumerate(olds)]
        st = Image.new("RGBA", (S * len(fr), S), (0, 0, 0, 0))
        for i, f in enumerate(fr):
            st.paste(f, (i * S, 0))
        st.save(OUT / f"{fname(kind)}.png")
        # check: old x2 on top, new below
        chk = Image.new("RGBA", (S * len(fr), S * 2 + 12), (58, 60, 72, 255))
        dr = ImageDraw.Draw(chk)
        for i, (o, n) in enumerate(zip(olds, fr)):
            chk.alpha_composite(o.resize((S, S), Image.NEAREST), (i * S, 12))
            chk.alpha_composite(n, (i * S, S + 12))
            dr.text((i * S + 2, 0), str(i), fill=(255, 255, 255))
        chk.save(OUT / f"{fname(kind)}_check.png")
        print(kind, len(fr), "colours", len(pal))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("kinds", nargs="*")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--frames", nargs="*", type=int)
    ap.add_argument("--pick", nargs="*", default=[], help="kind_frame=seed")
    a = ap.parse_args()
    kinds = a.kinds or list(KINDS)
    if a.cmd == "gen":
        gen(kinds, a.seed, a.frames)
    elif a.cmd == "post":
        post(kinds, {p.split("=")[0]: int(p.split("=")[1]) for p in a.pick})


if __name__ == "__main__":
    main()
