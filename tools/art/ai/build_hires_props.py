"""128 stage 5a: props at 2x from the same H3 / Meta canvases as build_props.py (every cell size x2).

  python tools/art/ai/build_hires_props.py      # -> art/ai/out/hires/prop_*.png, barricade.png
"""
from __future__ import annotations

import copy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_props as pr  # noqa: E402

K = 2
OUT = pr.ROOT / "art/ai/out/hires"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    pk = pr.picks()
    P0 = copy.deepcopy(pr.P)
    for pid, it in P0.items():
        w, h = it["size"]
        pr.P[pid]["size"] = (w * K, h * K)
        k = min(32, pr.k_of((w, h)) * 2)
        fr = pr.finish(pr.item_frames(pid, pk), k, keep_warm=pid == "lamppost")
        s = pr.strip_of(fr)
        name = it.get("out", f"prop_{pid}")
        s.save(OUT / f"{name}.png")
        print(name, s.size, len(fr))
    pr.P.update(P0)


if __name__ == "__main__":
    main()
