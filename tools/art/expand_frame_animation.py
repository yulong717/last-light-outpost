#!/usr/bin/env python3
"""Append optical-flow in-between frames to character sprite sheets.

Original frame indices are preserved: every generated frame is appended after
the original sheet.  Runtime animation definitions in src/art/frameAnim.ts
interleave originals and appended frames.  Re-running is idempotent because
each spec records the original frame count and the sheet is truncated back to
that count before regeneration.

The in-betweens are baked pixel frames (not runtime cross-fades): block-match
optical flow warps both neighbouring poses toward the intermediate pose,
alpha is thresholded to keep hard pixel edges, and colour is taken from the
dominant source frame so no new palette colours are introduced.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[2]
SPRITES = ROOT / "public" / "assets" / "sprites"


@dataclass(frozen=True)
class Group:
    """One set of appended in-betweens: pairs of original frames + inserts each."""

    pairs: tuple[tuple[int, int], ...]
    inserts: int


def loop(start: int, count: int, inserts: int) -> Group:
    return Group(tuple((start + i, start + (i + 1) % count) for i in range(count)), inserts)


def linear(start: int, count: int, inserts: int) -> Group:
    return Group(tuple((start + i, start + i + 1) for i in range(count - 1)), inserts)


def pairs(*ps: tuple[int, int], inserts: int) -> Group:
    return Group(tuple(ps), inserts)


@dataclass(frozen=True)
class Sheet:
    rel: str
    frame_w: int
    frame_h: int
    original: int
    groups: tuple[Group, ...]
    grip_json: bool = False


def hero_sheets(prefix: str, scale: int) -> list[Sheet]:
    """Akai + Lucky sheets that exist at both 64 and 128 resolutions."""
    s = scale
    out: list[Sheet] = []
    if prefix == "":
        out += [
            Sheet("akai/akai_ready_idle.png", 64 * s, 64 * s, 4, (loop(0, 4, 1),), grip_json=True),
            Sheet("akai/akai_ready_walk.png", 64 * s, 64 * s, 8, (loop(0, 8, 1),), grip_json=True),
            Sheet("akai/akai_walk.png", 64 * s, 64 * s, 8, (loop(0, 8, 1),)),
            Sheet("akai/akai_run.png", 64 * s, 64 * s, 8, (loop(0, 8, 1),)),
            Sheet("akai/akai_hit.png", 64 * s, 64 * s, 3, (linear(0, 3, 2),)),
            Sheet("akai/akai_death.png", 64 * s, 64 * s, 6, (linear(0, 6, 1),)),
            Sheet("akai_ai_idle.png", 64 * s, 64 * s, 4, (loop(0, 4, 1),)),
            Sheet("akai_ai_walk.png", 64 * s, 64 * s, 8, (loop(0, 8, 1),)),
        ]
        for name in ("swing", "stab", "chop"):
            out.append(Sheet(f"grip/akai_grip_{name}.png", 64 * s, 64 * s, 6, (linear(0, 6, 1),), grip_json=True))
        for name, groups in {
            "lucky_idle": (loop(0, 4, 1),),
            "lucky_walk": (loop(0, 4, 2),),
            "lucky_crouch_walk": (loop(0, 4, 2),),
            "lucky_hit": (linear(0, 3, 2),),
            "lucky_death": (linear(0, 4, 2),),
            "lucky_hide": (linear(0, 4, 1),),
            "lucky_stab": (linear(0, 4, 2),),
            # gun frames: 0 aim, 1 recoil, 2/3 reload. Append aim<->recoil and reload in-betweens.
            "lucky_gun": (pairs((0, 1), (1, 0), (2, 3), (3, 2), inserts=1),),
            "lucky_gun_walk": (loop(0, 4, 2),),
        }.items():
            out.append(Sheet(f"lucky/{name}.png", 64 * s, 64 * s, 4 if name != "lucky_hit" else 3, groups))
    else:
        # hires/ is flat and only carries a subset (see src/render/HiResAssets.ts)
        for name, orig, groups, grip in [
            ("akai_ready_idle", 4, (loop(0, 4, 1),), True),
            ("akai_ready_walk", 8, (loop(0, 8, 1),), True),
            ("akai_walk", 8, (loop(0, 8, 1),), False),
            ("akai_run", 8, (loop(0, 8, 1),), False),
            ("akai_hit", 3, (linear(0, 3, 2),), False),
            ("akai_death", 6, (linear(0, 6, 1),), False),
            ("akai_ai_idle", 4, (loop(0, 4, 1),), False),
            ("akai_ai_walk", 8, (loop(0, 8, 1),), False),
            ("akai_grip_swing", 6, (linear(0, 6, 1),), True),
            ("akai_grip_stab", 6, (linear(0, 6, 1),), True),
            ("akai_grip_chop", 6, (linear(0, 6, 1),), True),
            ("lucky_idle", 4, (loop(0, 4, 1),), False),
            ("lucky_walk", 4, (loop(0, 4, 2),), False),
            ("lucky_crouch_walk", 4, (loop(0, 4, 2),), False),
            ("lucky_hit", 3, (linear(0, 3, 2),), False),
            ("lucky_death", 4, (linear(0, 4, 2),), False),
            ("lucky_hide", 4, (linear(0, 4, 1),), False),
            ("lucky_stab", 4, (linear(0, 4, 2),), False),
            ("lucky_gun", 4, (pairs((0, 1), (1, 0), (2, 3), (3, 2), inserts=1),), False),
            ("lucky_gun_walk", 4, (loop(0, 4, 2),), False),
        ]:
            out.append(Sheet(f"hires/{name}.png", 64 * s, 64 * s, orig, groups, grip_json=grip))
    return out


def zombie_groups(original: int) -> tuple[Group, ...]:
    groups = [loop(0, 4, 2), pairs((4, 5), (5, 0), inserts=2), linear(6, 9, 1)]
    if original >= 26:
        groups += [linear(15, 3, 1), linear(22, 4, 1)]
    if original >= 36:
        groups += [pairs((26, 27), (27, 28), inserts=1), loop(29, 4, 1), linear(33, 3, 1)]
    return tuple(groups)


def all_sheets() -> list[Sheet]:
    sheets = hero_sheets("", 1) + hero_sheets("hires", 2)
    # Old Akai weapon sheets (64 only): hold idle/walk + 6-frame melee steps.
    for hold in ("bat", "knife", "machete"):
        sheets.append(Sheet(f"akai_ai_idle_{hold}.png", 64, 72, 4, (loop(0, 4, 1),)))
        sheets.append(Sheet(f"akai_ai_walk_{hold}.png", 64, 72, 8, (loop(0, 8, 1),)))
    for name, h in [
        ("akai_ai_melee", 72), ("akai_ai_melee2", 72), ("akai_ai_melee3", 72),
        ("akai_ai_melee_knife_1", 72), ("akai_ai_melee_knife_2", 72),
        ("akai_ai_melee_knife_3", 72), ("akai_ai_melee_knife_4", 72),
        ("akai_ai_melee_knife_dash", 72), ("akai_ai_melee_machete_1", 72),
        ("akai_ai_melee_machete_2", 72), ("akai_ai_melee_machete_3", 80),
        ("akai_ai_melee_machete_dash", 72),
    ]:
        sheets.append(Sheet(f"{name}.png", 64, h, 6, (linear(0, 6, 1),)))
    # Shared gun body (Mark / fallback): shoot 0 aim, 1 flash, 2 recoil; reload 9.
    sheets.append(Sheet("player_shoot.png", 64, 64, 3, (pairs((1, 2), (2, 0), inserts=1),)))
    sheets.append(Sheet("player_reload.png", 64, 64, 9, (linear(0, 9, 1),)))
    # Zombies (64 + hires). Profession variants are composed from these sheets
    # at runtime, so appended frames inherit every profession automatically.
    for rel, size, orig in [
        ("zombie_basic.png", 64, 36), ("zombie_brute.png", 72, 26), ("zombie_runner.png", 64, 15),
        ("hires/zombie_basic.png", 128, 36), ("hires/zombie_brute.png", 144, 26), ("hires/zombie_runner.png", 128, 15),
    ]:
        sheets.append(Sheet(rel, size, size, orig, zombie_groups(orig)))
    # Animals (hires only; procedural fallback generates its own frames).
    for v in range(4):
        sheets.append(Sheet(f"hires/animal_dog_{v}.png", 96, 64, 9,
                            (loop(0, 4, 2), pairs((4, 5), (5, 0), inserts=1), linear(6, 3, 2))))
    for v in range(2):
        sheets.append(Sheet(f"hires/animal_crow_{v}.png", 64, 48, 7,
                            (loop(0, 4, 2), pairs((3, 4), (4, 0), inserts=1), linear(5, 2, 2))))
        sheets.append(Sheet(f"hires/animal_bear_{v}.png", 160, 112, 9,
                            (loop(0, 4, 2), pairs((4, 5), (5, 0), inserts=1), linear(6, 3, 2))))
    return sheets


# ───────────────────────── optical flow in-between ─────────────────────────

def _feature(a: np.ndarray) -> np.ndarray:
    alpha = (a[:, :, 3] > 20).astype(float)
    grey = a[:, :, :3].mean(2) / 255.0
    return grey * alpha + alpha * 0.6


def _flow(a: np.ndarray, b: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Block-match flow from a to b, estimated at half resolution for speed."""
    h, w = a.shape[:2]
    step = 2 if max(h, w) > 80 else 1
    fa = _feature(a)[::step, ::step]
    fb = _feature(b)[::step, ::step]
    fh, fw = fa.shape
    block = 4
    search = 7 if step == 2 else 6
    # Pad so dimensions divide by block.
    ph, pw = (-fh) % block, (-fw) % block
    fa_p = np.pad(fa, ((0, ph), (0, pw)))
    fb_p = np.pad(fb, ((search, search + ph), (search, search + pw)))
    bh, bw = fa_p.shape[0] // block, fa_p.shape[1] // block
    best = np.full((bh, bw), 1e18)
    best_dx = np.zeros((bh, bw))
    best_dy = np.zeros((bh, bw))
    for dy in range(-search, search + 1):
        for dx in range(-search, search + 1):
            cand = fb_p[search + dy:search + dy + fa_p.shape[0], search + dx:search + dx + fa_p.shape[1]]
            diff = (fa_p - cand) ** 2
            cost = diff.reshape(bh, block, bw, block).mean(axis=(1, 3)) + 0.004 * (dx * dx + dy * dy)
            better = cost < best
            best = np.where(better, cost, best)
            best_dx = np.where(better, dx, best_dx)
            best_dy = np.where(better, dy, best_dy)
    fx = np.kron(best_dx, np.ones((block, block)))[:fh, :fw] * step
    fy = np.kron(best_dy, np.ones((block, block)))[:fh, :fw] * step
    if step == 2:
        fx = np.kron(fx, np.ones((2, 2)))[:h, :w]
        fy = np.kron(fy, np.ones((2, 2)))[:h, :w]
    sigma = 2.0 if step == 2 else 1.4
    return gaussian_filter(fx, sigma), gaussian_filter(fy, sigma)


def _warp(a: np.ndarray, fx: np.ndarray, fy: np.ndarray) -> np.ndarray:
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    out = np.zeros_like(a)
    for c in range(4):
        out[:, :, c] = map_coordinates(a[:, :, c], [yy - fy, xx - fx], order=0, mode="constant")
    return out


def inbetween(a: np.ndarray, b: np.ndarray, t: float) -> np.ndarray:
    fx, fy = _flow(a, b)
    wa = _warp(a, t * fx, t * fy)
    wb = _warp(b, -(1 - t) * fx, -(1 - t) * fy)
    aa = wa[:, :, 3] / 255.0
    ab = wb[:, :, 3] / 255.0
    mask = (1 - t) * aa + t * ab > 0.58
    pick_b = t * ab > (1 - t) * aa
    col = np.where(pick_b[:, :, None], wb[:, :, :3], wa[:, :, :3])
    out = np.zeros_like(a)
    out[mask, :3] = col[mask]
    out[mask, 3] = 255
    # Remove isolated specks (detached flow artefacts) smaller than 3 px.
    from scipy.ndimage import label

    lab, n = label(mask, structure=np.ones((3, 3)))
    if n:
        sizes = np.bincount(lab.ravel())
        keep = sizes >= 3
        keep[0] = False
        out[~keep[lab]] = 0
        mask = keep[lab]
    # Re-darken the outermost edge where it was already dark (selout outline),
    # without painting a black halo over skin or light clothing.
    pal = np.unique(np.concatenate([a[a[:, :, 3] > 20, :3], b[b[:, :, 3] > 20, :3]]), axis=0)
    dark = pal[np.argmin(pal.sum(1))]
    edge = mask.copy()
    edge[1:-1, 1:-1] = mask[1:-1, 1:-1] & (~mask[:-2, 1:-1] | ~mask[2:, 1:-1] | ~mask[1:-1, :-2] | ~mask[1:-1, 2:])
    lum = out[:, :, :3].sum(2)
    out[edge & (lum < 300), :3] = dark
    return out


# ───────────────────────── sheet expansion ─────────────────────────

def expand(sheet: Sheet) -> tuple[int, int]:
    path = SPRITES / sheet.rel
    im = Image.open(path).convert("RGBA")
    fw, fh = sheet.frame_w, sheet.frame_h
    if im.height != fh or im.width < fw * sheet.original:
        raise ValueError(f"{sheet.rel}: unexpected size {im.size}, expected frame {fw}x{fh} x{sheet.original}")
    frames = [np.array(im.crop((i * fw, 0, (i + 1) * fw, fh))).astype(float) for i in range(sheet.original)]
    appended: list[np.ndarray] = []
    for group in sheet.groups:
        for i, j in group.pairs:
            for k in range(1, group.inserts + 1):
                appended.append(inbetween(frames[i], frames[j], k / (group.inserts + 1)))
    total = sheet.original + len(appended)
    out = Image.new("RGBA", (fw * total, fh))
    for idx, fr in enumerate(frames + appended):
        out.paste(Image.fromarray(fr.astype(np.uint8)), (idx * fw, 0))
    out.save(path, optimize=True)
    if sheet.grip_json:
        expand_grip_json(path.with_suffix(".json"), sheet)
    return sheet.original, total


def expand_grip_json(path: Path, sheet: Sheet) -> None:
    """Append interpolated hand anchors so grip data index == frame index."""
    data = json.loads(path.read_text())
    orig = data["frames"][: sheet.original]
    if len(orig) < sheet.original:
        raise ValueError(f"{path}: grip frames {len(orig)} < {sheet.original}")
    appended = []
    for group in sheet.groups:
        for i, j in group.pairs:
            for k in range(1, group.inserts + 1):
                t = k / (group.inserts + 1)
                a, b = orig[i], orig[j]
                entry = dict(a)
                if a.get("hand") and b.get("hand"):
                    entry["hand"] = [a["hand"][0] + (b["hand"][0] - a["hand"][0]) * t,
                                      a["hand"][1] + (b["hand"][1] - a["hand"][1]) * t]
                if a.get("angle") is not None and b.get("angle") is not None:
                    # Shortest-path angle interpolation (degrees).
                    d = (b["angle"] - a["angle"] + 180) % 360 - 180
                    entry["angle"] = a["angle"] + d * t
                appended.append(entry)
    data["frames"] = orig + appended
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")


def main() -> None:
    total_old = total_new = 0
    for sheet in all_sheets():
        old, new = expand(sheet)
        total_old += old
        total_new += new
        print(f"{sheet.rel}: {old} -> {new} frames")
    print(f"TOTAL: {total_old} -> {total_new} frames")


if __name__ == "__main__":
    main()
