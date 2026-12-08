"""Lucky Sister chapter 2 (underground casino, Meta AI, matrix B strict side view): seven room backgrounds.

  python tools/art/ai/build_casino.py [RAW_DIR]

Sources (not in git; project files game/lucky-casino/raw/, chat links in meta_chats.md there):
  <room>_lit.jpg / <room>_dark.jpg  -- 2048x1152; dark = same chat "Edit this image ... the power is out"
                                       (screen-captured from the viewer and stitched, so slightly soft)

Outputs (same names room.ts drawRoomBg looks for, like build_interior02.py):
  public/assets/sprites/scenery/lt_<room>_<lit|dark>.png  (1x, worldW x BG_H)
  public/assets/sprites/hires/scenery_lt_<room>_<lit|dark>.png  (2x)

Like build_market.py the picture is scaled to the room width (no mirrored bands); the wall base line lands on wallY and the extra height is cut off the top (sky and signboards).
"""
import sys
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parents[3]
RAW = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/mnt/project-files/game/lucky-casino/raw")
OUT1 = REPO / "public/assets/sprites/scenery"
OUT2 = REPO / "public/assets/sprites/hires"

# room.ts: wall bottom (wallY) = 253, the picture keeps FLOOR px of floor under it -> 1x height
WALL_Y, FLOOR = 253, 14
BG_H = WALL_Y + FLOOR
# room id -> (worldW in src/data/interiorCasino.ts, wall base in the 2048x1152 source = where the furniture stands)
ROOMS = {
    "kiosk": (482, 1075),
    "cage": (493, 1050),
    "slots": (489, 1060),
    "hall": (479, 1082),
    "office": (482, 1075),
    "cctv": (473, 1095),
    "kitchen": (489, 1060),
}
COLORS2, COLORS1 = 64, 48


def quant(im: Image.Image, n: int) -> Image.Image:
    return im.convert("RGB").quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")


def room_width(curb: int) -> int:
    """worldW that puts the source wall base exactly on wallY with nothing cut off the top"""
    return round(2048 * WALL_Y / curb)


def build_room(rid: str, world_w: int, curb: int) -> None:
    # scale so the wall (ceiling edge to base) is WALL_Y tall: furniture then sits at a sane size next to the
    # 56 px heroine (scaling to a fixed room width made the slot machines 3x her height); worldW follows the picture
    W2, H2 = world_w * 2, BG_H * 2
    s = W2 / 2048
    assert abs(world_w - room_width(curb)) <= 1, f"{rid}: worldW should be {room_width(curb)}"
    wall2 = WALL_Y * 2
    top = max(0.0, curb * s - wall2)  # 2x px cut off the top (rounding can make it a hair negative)
    assert top >= 0, f"{rid}: picture too short for the room width"
    for st in ("lit", "dark"):
        im = Image.open(RAW / f"{rid}_{st}.jpg").convert("RGB")
        if im.size != (2048, 1152):
            im = im.resize((2048, 1152), Image.LANCZOS)
        im = im.resize((W2, int(round(1152 * s))), Image.LANCZOS)
        out = im.crop((0, int(round(top)), W2, int(round(top)) + H2))
        quant(out, COLORS2).save(OUT2 / f"scenery_lt_{rid}_{st}.png")
        quant(out.resize((world_w, BG_H), Image.BOX), COLORS1).save(OUT1 / f"lt_{rid}_{st}.png")
    print(rid, "scale", round(s, 3), "cut top", round(top / s), "src px")


if __name__ == "__main__":
    for rid, (w, curb) in ROOMS.items():
        build_room(rid, w, curb)
