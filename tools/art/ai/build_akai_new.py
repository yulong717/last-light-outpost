"""Akai full new-style set (batch 1), 64x64, facing right, foot row 62, 1 px near-black outline.

  python tools/art/ai/build_akai_new.py stills NAME [--seeds ..]     # H3 Image key poses (see STILLS)
  python tools/art/ai/build_akai_new.py stills-post NAME
  python tools/art/ai/build_akai_new.py video NAME KEY_NAME KEY_SEED [--seeds ..]   # H3 video loop first=last=key
  python tools/art/ai/build_akai_new.py video-post NAME
  python tools/art/ai/build_akai_new.py out NAME SEED                # -> art/ai/out/akai_new/<name>.png/.json/.gif/_check_x3.png

Output frames reuse build_pilot's pipeline (magenta key, dark-preserving downscale for stills, k-centroid for video
frames, Akai's 16-colour palette, outline = every opaque pixel touching transparency).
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
import akai_readable as ar  # noqa: E402
import build_pilot as bp  # noqa: E402
import build_zombie10 as z10  # noqa: E402
import build_zombie9 as z9  # noqa: E402

ROOT = bp.ROOT
RAW = bp.RAW
OUT = ROOT / "art/ai/out/akai_new"
S, FOOT = bp.S, bp.FOOT
NOARMS = ("WITHOUT ARMS: both arms are completely removed at the shoulders, the short shirt sleeves end in clean "
          "closed rounded stumps at the shoulders, nothing hangs at the sides of the body, like a game sprite base "
          "body whose arms are drawn separately. ")
STILLS = {
    "idle_noarms": ("akai", "stand", "Redraw " + bp.AKAI + " standing still in the same relaxed idle pose, " + NOARMS),
    "walk_noarms": ("akai", "walk", "Redraw " + bp.AKAI + " walking to the right at a normal pace, captured at the "
                    "moment the legs are widest apart, upright posture, " + NOARMS),
    "ready": ("akai", "stand", "Redraw " + bp.AKAI + " in a ready stance for a two-handed swing: both empty clenched "
              "fists held together in front of his body, a little to the right of the chest at chest height, as if "
              "holding the handle of an invisible baseball bat pointing up and back over his right shoulder, knees "
              "slightly bent, feet apart, facing right. Both hands are EMPTY clenched fists, holding nothing, no "
              "weapon, no bat, no stick. "),
}
VIDEOS = {
    "walk": ("He walks to the right in place on a treadmill at a normal relaxed pace: upright posture, legs clearly "
             "alternating with equal steps, arms swinging gently with empty hands, feet on the ground line. Two full "
             "steps at a constant pace. Seamless loop.", 8),
    "walk_noarms": ("He walks to the right in place on a treadmill at a normal relaxed pace: upright posture, legs "
                    "clearly alternating with equal steps, feet on the ground line. He has NO ARMS: the shirt "
                    "sleeves end in closed stumps at the shoulders, no arms appear at any time. Two full steps at a "
                    "constant pace. Seamless loop.", 8),
    "idle_noarms": ("He stands still and breathes slowly: the chest and shoulders rise and fall a little, the head "
                    "stays still, the feet do not move. He has NO ARMS: the shirt sleeves end in closed stumps at the "
                    "shoulders, no arms appear at any time. Seamless loop.", 4),
    "ready_idle": ("He holds a ready stance for a two-handed swing and breathes: both empty clenched fists stay "
                   "together in front of his chest, a little to the right, the body bobs slightly, the feet do not "
                   "move. His hands are EMPTY fists, no weapon, no bat. Seamless loop.", 4),
    "ready_walk": ("He walks forward to the right in place on a treadmill in a ready stance: both empty clenched "
                   "fists held together in front of his chest a little to the right as if holding a bat upright, "
                   "the legs clearly alternating with equal steps, feet on the ground line. His hands are EMPTY "
                   "fists, no weapon, no bat. Two full steps. Seamless loop.", 8),
}
VPROMPT = ("Pixel art game sprite animation of the young man from <Picture 1>: messy black hair, white shirt with rolled "
           "sleeves and dirt stains, dark jeans, grey sneakers; keep his colours, proportions and near-black outlines "
           "exactly. Three-quarter view facing right, fixed camera, no zoom, no pan, full body visible at all times. The "
           "background stays plain solid magenta in every frame. Nothing else appears, no effects. ")


def stills(name: str, seeds):
    bp.STILLS[f"an_{name}"] = STILLS[name]
    bp.still_gen(f"an_{name}", seeds)


def stills_post(name: str):
    bp.STILLS[f"an_{name}"] = STILLS[name]
    bp.still_post(f"an_{name}")


def key_png(key_name: str, key_seed: int) -> Path:
    if key_name == "walk_pose":
        return RAW / "still_akai_walk_s3" / "pose.png"
    return RAW / f"still_an_{key_name}_s{key_seed}" / "pose.png"


def video(name: str, key_name: str, key_seed: int, seeds):
    k = Image.open(key_png(key_name, key_seed)).convert("RGBA")
    k.save(RAW / f"an_{name}_key.png")
    bg = Image.new("RGBA", (S, S), (255, 0, 255, 255))
    bg.alpha_composite(k)
    p = RAW / f"an_{name}_key_512.png"
    bg.convert("RGB").resize((512, 512), Image.NEAREST).save(p)
    (RAW / f"an_{name}_key.json").write_text(json.dumps({"key": key_name, "seed": key_seed}), encoding="utf-8")
    for s in seeds:
        d = RAW / f"an_{name}_s{s}"
        if list(d.glob("pilot_*.png")):
            continue
        print(name, s, z9.run([bp.PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_video_i2v.json",
                               "--image", f"first={p}", "--image", f"last={p}", "--set", "cond.length=56",
                               "--set", f"noise.noise_seed={s}", "--set", f"cond.prompt={VPROMPT + VIDEOS[name][0]}",
                               "--set", f"save.filename_prefix=ai_art/pilot_an_{name}_s{s}",
                               "--out", d, "--tag", f"akai_new {name} seed {s}"])[:60], flush=True)


def loop_pick(frames, n):
    if n == 8:
        info = z10.gait_pick(frames)
        return [i % len(frames) for i in info["picked"]], info
    info = json.loads(subprocess.run([str(bp.PY), "-I", str(ROOT / "tools/art/ai/pick_frames.py"), "loop",
                                      *map(str, frames), "-n", str(n), "--min-period", "16", "--max-period", "48",
                                      "--out", str(frames[0].parent / "pick_loop")], capture_output=True, text=True,
                                     cwd=ROOT, encoding="utf-8").stdout.strip().splitlines()[-1])
    return info["picked"], info


def video_post(name: str):
    pal = np.load(RAW / "akai_palette.npy")
    key = Image.open(RAW / f"an_{name}_key.png")
    ys = np.where(np.array(key)[..., 3] > 0)[0]
    key_h = int(ys.max() - ys.min() + 1)
    n = VIDEOS[name][1]
    rows = []
    for d in sorted(RAW.glob(f"an_{name}_s*")):
        frames = sorted(d.glob("pilot_*.png"))
        if not frames:
            continue
        idx, info = loop_pick(frames, n)
        small = bp.downscale([frames[i] for i in idx], key_h, frames[0])
        fin = [bp.remove_islands(bp.quantize(f, pal), 1)[0] for f in small]
        fd = d / "final"
        if fd.exists():
            shutil.rmtree(fd)
        fd.mkdir()
        for i, f in enumerate(fin):
            f.save(fd / f"{i:02d}.png")
        sp = [z10.leg_spread_small(f) for f in fin]
        rows.append((d.name, fin, idx, sp))
        print(d.name, idx, "spread", sp)
    sc, cw = 3, S * 3
    sheet = Image.new("RGB", (n * cw, len(rows) * (cw + 18)), (20, 20, 20))
    dd = ImageDraw.Draw(sheet)
    for r, (tag, fin, idx, sp) in enumerate(rows):
        y = r * (cw + 18)
        dd.text((3, y + 3), f"{tag} {idx} spread {sp}", fill=(255, 255, 255))
        for i, f in enumerate(fin):
            sheet.paste(bp.tile(f, sc), (i * cw, y + 18))
    OUT.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT / f"{name}_seeds_x3.png")


# ---------------------------------------------------------------- shoulder / grip annotations

def shoulder_of(img: Image.Image) -> list[int]:
    """Shoulder (where the game draws the arm from): the near-side top corner of the shirt below the face.
    Shirt = light pixels; take the shirt rows just below the face; x = the shirt's right edge minus 2 (the near
    shoulder faces the camera on the right), y = 2 rows below the shirt's top."""
    a = np.array(img.convert("RGBA")).astype(int)
    op = a[..., 3] > 0
    shirt = op & (a[..., :3].min(-1) > 150) & ((a[..., :3].max(-1) - a[..., :3].min(-1)) < 30)
    sy, sx = np.where(shirt)
    if not len(sy):
        return [None, None]
    top = sy.min()
    band = shirt[top:top + 4]
    bx = np.where(band.any(0))[0]
    return [int(bx.max() - 2), int(top + 2)]


def check(frames, notes, path, draw):
    sc = 3
    cw = S * sc
    out = Image.new("RGB", (cw * len(frames), cw + 16), (20, 20, 20))
    d = ImageDraw.Draw(out)
    for i, (f, nt) in enumerate(zip(frames, notes)):
        t = bp.tile(f, sc).convert("RGB")
        draw(ImageDraw.Draw(t), nt, sc)
        out.paste(t, (i * cw, 16))
        d.text((i * cw + 3, 2), f"{i} {nt}", fill=(255, 255, 255))
    out.save(path)


def gif(frames, path, ms):
    big = []
    for f in frames:
        bg = Image.new("RGBA", (S, S), (58, 62, 74, 255))
        bg.alpha_composite(f)
        big.append(bg.convert("RGB").resize((S * 4, S * 4), Image.NEAREST))
    big[0].save(path, save_all=True, append_images=big[1:], duration=ms, loop=0)


def write_strip(frames, name):
    OUT.mkdir(parents=True, exist_ok=True)
    st = Image.new("RGBA", (S * len(frames), S), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        st.paste(f, (S * i, 0))
    st.save(OUT / f"{name}.png")


def out(name: str, seed: int, fps: int = 8, kind: str = "plain"):
    fd = RAW / f"an_{name}_s{seed}" / "final"
    frames = [Image.open(p).convert("RGBA") for p in sorted(fd.glob("[0-9][0-9].png"))]
    frames, finfo = ar.readable(frames, frames[0])
    write_strip(frames, name)
    meta = {"frameWidth": S, "frameHeight": S, "footRow": FOOT, "fps": fps, "loop": True,
            "_source": {"seed": seed, "key": json.loads((RAW / f"an_{name}_key.json").read_text())},
            "_readable": {"colours": ar.n_colours(frames), "face": finfo}}
    if kind == "noarms":
        sh = [shoulder_of(f) for f in frames]
        meta["frames"] = [{"shoulder": s} for s in sh]
        meta["_notes"] = "shoulder = near-side top corner of the shirt (where the game attaches the arm)"
        check(frames, sh, OUT / f"{name}_check_x3.png",
              lambda dr, s, sc: dr.ellipse([s[0] * sc - 4, s[1] * sc - 4, s[0] * sc + 7, s[1] * sc + 7],
                                           outline=(0, 255, 255), width=2) if s[0] is not None else None)
    elif kind == "grip":
        import build_grip as bg
        infos = [bg.grip_info(f) for f in frames]
        meta["frames"] = [{"hand": i["hand"], "angle": i["angle"]} for i in infos]
        bg.check_image(frames, infos, OUT / f"{name}_check_x3.png")
    else:
        check(frames, [""] * len(frames), OUT / f"{name}_check_x3.png", lambda dr, s, sc: None)
    (OUT / f"{name}.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    gif(frames, OUT / f"{name}.gif", int(1000 / fps))
    print("out", name, seed, meta.get("frames"))


def remaster(src: Path, name: str, fps: int, loop: bool, n: int | None = None, grip_json: Path | None = None):
    """Existing strip (pilot / grip) -> readable clean-up -> art/ai/out/akai_new/<name>.*; grip hand/angle kept."""
    st = Image.open(src).convert("RGBA")
    k = st.width // S if n is None else n
    frames = [st.crop((S * i, 0, S * i + S, S)) for i in range(k)]
    frames, finfo = ar.readable(frames, frames[0])
    write_strip(frames, name)
    meta = {"frameWidth": S, "frameHeight": S, "footRow": FOOT, "fps": fps, "loop": loop,
            "_source": str(src.relative_to(ROOT)).replace("\\", "/"),
            "_readable": {"colours": ar.n_colours(frames), "face": finfo}}
    if grip_json is not None:
        g = json.loads(grip_json.read_text(encoding="utf-8"))
        meta["frames"] = g["frames"]
        meta["_notes"] = g.get("_notes")
        import build_grip as bg
        bg.check_image(frames, [{"hand": f["hand"], "angle": f["angle"]} for f in g["frames"]],
                       OUT / f"{name}_check_x3.png")
    else:
        check(frames, [""] * len(frames), OUT / f"{name}_check_x3.png", lambda dr, s_, sc: None)
    (OUT / f"{name}.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False), encoding="utf-8")
    gif(frames, OUT / f"{name}.gif", int(1000 / fps))
    print("remaster", name, ar.n_colours(frames))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("args", nargs="*")
    ap.add_argument("--seeds", nargs="*", type=int, default=[1, 2, 3, 4])
    a = ap.parse_args()
    x = a.args
    if a.cmd == "stills":
        stills(x[0], a.seeds)
    elif a.cmd == "stills-post":
        stills_post(x[0])
    elif a.cmd == "video":
        video(x[0], x[1], int(x[2]), a.seeds)
    elif a.cmd == "video-post":
        video_post(x[0])
    elif a.cmd == "remaster":
        remaster(ROOT / x[0], x[1], int(x[2]), x[3] == "loop", grip_json=(ROOT / x[4]) if len(x) > 4 else None)
    elif a.cmd == "out":
        out(x[0], int(x[1]), int(x[2]) if len(x) > 2 else 8, x[3] if len(x) > 3 else "plain")


if __name__ == "__main__":
    main()
