"""隊員 18 人換新風格（64×64、6.5 頭身、無手臂身體，姿勢＝阿凱 ready_idle 第 0 格的站姿）。

在 llo-tools（ai-art/test-01）的環境跑，用那邊的 build_pilot／ComfyUI 工具：
  C:/AI/llo-tools/.venv-art/Scripts/python.exe tools/art/ai/build_crew.py <stage> [ids...]

stage：
  layout      阿凱 ready_idle 第 0 格 → H3 Image 畫成無手臂（4 seed），挑一張當版型
  gen [ids]   每個人：Picture 1＝版型（胖／矮的會先變形）、Picture 2＝舊底圖（擦掉手臂和槍）放大，2 seed
  post [ids]  縮成 64、每人自己的調色盤、自動評分，出 crew_seeds_x3.png
  sheet       依 picks（自動或 --pick id=seed）排成 public/assets/sprites/crew_bases.png＋部位遮罩＋錨點表
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

TOOLS = Path("C:/AI/llo-tools/tools/art/ai")
sys.path.insert(0, str(TOOLS))
sys.path.insert(0, str(TOOLS.parent))
import build_pilot as bp  # noqa: E402
import build_zombie9 as z9  # noqa: E402
from pixelize import remove_islands  # noqa: E402

HERE = Path(__file__).resolve().parents[3]          # 這個 worktree
LT = Path("C:/AI/llo-tools")
RAW = LT / "art/ai/raw/crew"
OUT = LT / "art/ai/out/crew_new"
S, FOOT, G = 64, 62, 1024
PY = LT / ".venv-art/Scripts/python.exe"
AKAI_READY = HERE / "public/assets/sprites/akai/akai_ready_idle.png"
AKAI_NOARMS = HERE / "public/assets/sprites/akai_ai_idle.png"
OLD_BASES = RAW / "old_crew_bases.png"   # 舊底圖（第一次執行時從 git 取出）

NOARMS = ("WITHOUT ARMS: both arms are completely removed at the shoulders, the sleeves (or the bare shoulders) end in "
          "clean closed rounded stumps at the sides of the torso, nothing is held, no hands, no weapon, no gun. ")
STYLE = bp.STILL_STYLE

# id: (版型變形, 描述)
CREW = {
    "trench": ("normal", "a middle-aged man with short grey-brown hair and round glasses, wearing a long brown trench coat "
               "that reaches below the knees, blue jeans and grey sneakers"),
    "hoodie": ("normal", "a young man with messy black hair, wearing a bright red hooded sweatshirt with the hood down, "
               "black trousers and white sneakers"),
    "bruiser": ("stocky", "a tough heavily built man with dark brown skin and short black curly hair, wearing a dark "
                "blue sleeveless tank top that shows broad bare tattooed shoulders, khaki cargo trousers and brown boots"),
    "teen": ("slim", "a skinny teenage boy with spiky green dyed hair, wearing a red t-shirt, knee-length khaki cargo "
             "shorts with bare shins, and red and white sneakers"),
    "doctor": ("normal", "a doctor with short dark hair and glasses, wearing a long white lab coat over a light blue "
               "shirt, dark grey trousers and black shoes"),
    "police": ("normal", "a police officer wearing a dark navy peaked police cap with a silver badge, a dark navy police "
               "uniform shirt with a black duty belt, navy trousers and black shoes"),
    "worker": ("normal", "a construction worker wearing a yellow hard hat, a bright orange high-visibility safety vest "
               "with silver reflective stripes over a blue shirt, blue work trousers and brown work boots"),
    "granny": ("hunch", "an elderly woman with grey hair tied in a bun, slightly hunched forward, wearing a knitted "
               "maroon sweater, dark green trousers and brown shoes"),
    "punk": ("slim", "a punk young woman with short spiky bright hot pink (magenta-pink) dyed hair, clearly pink, not brown, wearing a black leather jacket, ripped dark "
             "jeans and black boots"),
    "soldier": ("normal", "a soldier wearing a green camouflage combat helmet, a green camouflage military jacket, khaki "
                "camouflage trousers and black combat boots"),
    "office": ("normal", "an office worker with neat short black hair, wearing a pale green dress shirt with a red "
               "necktie, dark grey suit trousers and black leather shoes"),
    "track": ("normal", "an athletic young man with short black hair, wearing a blue and orange zip-up track jacket, "
              "dark track pants with a side stripe and white running shoes"),
    "overalls": ("stocky", "a mechanic with short black hair, wearing a grey t-shirt under blue denim bib overalls "
                 "with shoulder straps, and brown work boots"),
    "oldcoat": ("normal", "a weary middle-aged man with short black hair and a moustache, wearing a worn beige jacket, "
                "dark blue jeans and brown shoes"),
    "fatman": ("fat", "a very fat man with a big round belly and short dark hair, wearing a mustard yellow t-shirt "
               "stretched over his belly, blue jeans and brown shoes"),
    "tinyold": ("short", "a small short elderly man with thinning grey hair, wearing a tan knitted cardigan over a red "
                "shirt, dark red trousers and brown shoes"),
    "tall": ("tall", "a tall lanky young man with messy brown hair, wearing a brown leather jacket over a dark red "
             "shirt, dark jeans and brown boots"),
    "muscle": ("stocky", "a very muscular man with a short black buzz cut, wearing a green camouflage sleeveless tank "
               "top, green camouflage cargo trousers and black combat boots. His arms are cut off right at the shoulder: no biceps, no upper arms, the tank top armholes end in small rounded skin stumps flush with the torso"),
}
ORDER = list(CREW)
SHAPE_TEXT = {
    "fat": "He is very fat and much wider than a normal man, with a big round belly. ",
    "stocky": "Broad shoulders and a thick heavy build. ",
    "slim": "Slim build. ",
    "short": "He is clearly shorter and smaller than an average adult. ",
    "tall": "Tall and lanky with long legs. ",
    "hunch": "Elderly posture, the back slightly bent and the head a little forward. ",
    "normal": "",
}


def on_mag(img: Image.Image) -> Image.Image:
    bg = Image.new("RGBA", (S, S), (255, 0, 255, 255))
    bg.alpha_composite(img.convert("RGBA"))
    return bg.convert("RGB").resize((G, G), Image.NEAREST)


def frame0(path: Path, i: int = 0) -> Image.Image:
    return Image.open(path).convert("RGBA").crop((i * S, 0, i * S + S, S))


def run_h3(p1: Path, p2: Path, prompt: str, seed: int, out: Path, tag: str) -> str:
    return z9.run([PY, "-I", TOOLS / "run_comfy.py", LT / "art/ai/workflows/h3_image_edit.json",
                   "--image", f"load1={p1}", "--image", f"load2={p2}",
                   "--set", f"scale1.width={G}", "--set", f"scale1.height={G}",
                   "--set", f"scale2.width={G}", "--set", f"scale2.height={G}",
                   "--set", f"cond.width={G}", "--set", f"cond.height={G}",
                   "--set", f"sampler.seed={seed}", "--set", f"cond.prompt={prompt}",
                   "--set", f"save.filename_prefix=ai_art/crew_{tag}_s{seed}",
                   "--out", out, "--tag", f"crew {tag} seed {seed}"])[:100]


def to64(raw: Path, k: int = 14) -> Image.Image:
    fig = bp.crop(bp.key(Image.open(raw)))
    h = max(30, min(FOOT + 1, round(fig.height / 16)))
    bp.DARK = (70, 0.28)
    small = bp.to_canvas(fig, h)
    # 中心：H3 保留版型位置；用原圖的 x 位置換算
    a = np.array(bp.key(Image.open(raw)))[..., 3] > 0
    xs = np.where(a.any(0))[0]
    cx = (xs.min() + xs.max() + 1) / 2 / 16
    small = bp.to_canvas(fig, h, cx=cx)
    pal = bp.palette_from(small, k)
    q = bp.quantize(small, pal)
    q, _ = remove_islands(q, 1)
    return q


def tile(img: Image.Image, sc: int) -> Image.Image:
    bg = Image.new("RGBA", img.size, (70, 76, 86, 255))
    bg.alpha_composite(img.convert("RGBA"))
    return bg.resize((img.width * sc, img.height * sc), Image.NEAREST)


def bbox(img: Image.Image):
    a = np.array(img)[..., 3] > 0
    ys, xs = np.where(a)
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def arm_px(img: Image.Image, ref: Image.Image) -> int:
    """身體前緣以外、肩到腰之間多出來的像素（手臂、槍）"""
    a = np.array(img)[..., 3] > 0
    r = np.array(ref)[..., 3] > 0
    band = slice(16, 36)
    front = max(int(np.where(r[band].any(0))[0].max()), 0)
    back = int(np.where(r[band].any(0))[0].min())
    return int(a[band, front + 2:].sum() + a[band, :max(0, back - 2)].sum())


# ---------------------------------------------------------------- layout

def stage_layout():
    RAW.mkdir(parents=True, exist_ok=True)
    p1 = RAW / "ready0_x16.png"
    on_mag(frame0(AKAI_READY)).save(p1)
    p2 = RAW / "noarms0_x16.png"
    on_mag(frame0(AKAI_NOARMS)).save(p2)
    prompt = ("Redraw the young man from <Picture 1> in exactly the same stance, position and size: the legs and feet "
              "exactly as in <Picture 1>, the torso and head exactly as in <Picture 1>. " + NOARMS +
              "Like the armless body in <Picture 2>. " + STYLE)
    for s in (1, 2, 3, 4):
        d = RAW / f"layout_s{s}"
        if list(d.glob("*.png")):
            continue
        print("layout", s, run_h3(p1, p2, prompt, s, d, "layout"), flush=True)
    rows = []
    ref = frame0(AKAI_NOARMS)
    for s in (1, 2, 3, 4):
        raws = sorted((RAW / f"layout_s{s}").glob("crew_*.png"))
        if not raws:
            continue
        q = to64(raws[-1], 14)
        q.save(RAW / f"layout_s{s}.png")
        x0, y0, x1, y1 = bbox(q)
        rows.append((s, q, {"h": y1 - y0 + 1, "feet": y1, "arms": arm_px(q, ref)}))
    sheet = Image.new("RGBA", (len(rows) * S * 4, S * 4 + 14), (20, 20, 20, 255))
    dd = ImageDraw.Draw(sheet)
    for i, (s, q, info) in enumerate(rows):
        sheet.paste(tile(q, 4), (i * S * 4, 14))
        dd.text((i * S * 4 + 3, 1), f"s{s} {info}", fill=(255, 255, 255))
        print(s, info)
    OUT.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT / "layout_seeds_x4.png")


# ---------------------------------------------------------------- per-person layouts

def layout_png() -> Image.Image:
    return Image.open(RAW / "layout.png").convert("RGBA")


def fatten(img: Image.Image, n: int) -> Image.Image:
    """軀幹以下往兩側外擴 n px（像素欄複製）"""
    a = np.array(img)
    out = a.copy()
    x0, y0, x1, y1 = bbox(img)
    cx = (x0 + x1) // 2
    top = y0 + 12                    # 頭以下
    for y in range(top, 64):
        row = a[y]
        new = np.zeros_like(row)
        for x in range(64):
            if x < cx:
                sx = min(cx, x + n)
            elif x > cx:
                sx = max(cx, x - n)
            else:
                sx = cx
            new[x] = row[sx]
        out[y] = new
    return Image.fromarray(out, "RGBA")


def scaled(img: Image.Image, f: float) -> Image.Image:
    x0, y0, x1, y1 = bbox(img)
    fig = img.crop((x0, y0, x1 + 1, y1 + 1))
    w, h = max(1, round(fig.width * f)), max(1, round(fig.height * f))
    fig = fig.resize((w, h), Image.NEAREST)
    c = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    cx = (x0 + x1 + 1) / 2
    c.alpha_composite(fig, (int(round(cx - w / 2)), FOOT + 1 - h))
    return c


def person_layout(shape: str) -> Image.Image:
    lay = layout_png()
    if shape == "fat":
        return fatten(lay, 3)
    if shape == "stocky":
        return fatten(lay, 1)
    if shape == "short":
        return scaled(lay, 0.88)
    return lay


def old_ref(i: int) -> Image.Image:
    """舊底圖（Q 版、拿槍）擦掉手臂和槍，只當服裝配色參考"""
    im = frame0(OLD_BASES, i)
    a = np.array(im)
    for y in range(64):
        for x in range(64):
            if (25 <= y <= 37 and x >= 37) or (12 <= y <= 24 and x >= 40):
                a[y, x, 3] = 0
    return Image.fromarray(a, "RGBA")


def ensure_old():
    if OLD_BASES.exists():
        return
    import subprocess
    data = subprocess.run(["git", "-C", str(HERE), "show", "origin/main:public/assets/sprites/crew_bases.png"],
                          capture_output=True).stdout
    RAW.mkdir(parents=True, exist_ok=True)
    OLD_BASES.write_bytes(data)


def stage_gen(ids, seeds=(1, 2)):
    """seeds 3、4 是加了膚色句子後重跑的（舊的 1、2 不重生）"""
    ensure_old()
    for bid in ids:
        shape, desc = CREW[bid]
        i = ORDER.index(bid)
        p1 = RAW / f"lay_{shape}_x16.png"
        if not p1.exists():
            on_mag(person_layout(shape)).save(p1)
        p2 = RAW / f"old_{bid}_x16.png"
        on_mag(old_ref(i)).resize((G, G), Image.NEAREST).save(p2)
        prompt = ("Redraw the figure from <Picture 1> in exactly the same stance, position, size and pixel art style, "
                  f"but as a different person: {desc}. {SHAPE_TEXT[shape]}The outfit, colours and hair are taken from "
                  "the cartoon character in <Picture 2>, but drawn with the realistic adult proportions of <Picture 1> "
                  "(small head, about 6.5 heads tall), not cartoon proportions. The face and any bare skin have a "
                  "natural warm human skin tone (peach or brown), never grey, never pale blue. " + NOARMS + STYLE)
        for s in seeds:
            d = RAW / f"{bid}_s{s}"
            if list(d.glob("crew_*.png")):
                continue
            print(bid, s, run_h3(p1, p2, prompt, s, d, bid), flush=True)


# ---------------------------------------------------------------- post / score

def score(bid: str, q: Image.Image) -> dict:
    shape = CREW[bid][0]
    lay = person_layout(shape)
    x0, y0, x1, y1 = bbox(q)
    lx0, ly0, lx1, ly1 = bbox(lay)
    h, lh = y1 - y0 + 1, ly1 - ly0 + 1
    arms = arm_px(q, lay)
    a = np.array(q)
    ncol = len({tuple(c) for c in a[a[..., 3] > 0][:, :3]})
    # 臉要是暖色膚色（H3 偶爾畫成灰綠的霧屍膚色，遊戲就認不出皮膚、沒辦法換膚色）
    from crew_sheet import warm_skin
    head = a[y0:y0 + round(h * 0.2)]
    skin = sum(1 for c in head[head[..., 3] > 0][:, :3] if warm_skin(tuple(int(v) for v in c)))
    sc = abs(h - lh) + (0 if y1 == FOOT else 10) + arms * 0.5 + (0 if skin >= 12 else 20)
    return {"h": h, "want_h": lh, "feet": y1, "arms": arms, "skin": skin, "colours": ncol, "score": round(sc, 1),
            "ok": abs(h - lh) <= 4 and y1 == FOOT and arms <= 12 and skin >= 12}


def stage_post(ids):
    rows = []
    rep = json.loads((OUT / "crew_report.json").read_text()) if (OUT / "crew_report.json").exists() else {}
    for bid in ids:
        rep[bid] = {}
        for d in sorted(RAW.glob(f"{bid}_s*")):
            if not d.is_dir():
                continue
            raws = sorted(d.glob("crew_*.png"))
            if not raws:
                continue
            s = int(d.name.split("_s")[-1])
            q = to64(raws[-1])
            q.save(d / "pose.png")
            info = score(bid, q)
            rep[bid][s] = info
            rows.append((f"{bid} s{s}", q, info))
        best = min(rep[bid], key=lambda s: rep[bid][s]["score"]) if rep[bid] else None
        rep[bid]["picked"] = best
        rep[bid]["needs_review"] = not (best and rep[bid][best]["ok"])
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "crew_report.json").write_text(json.dumps(rep, indent=1), encoding="utf-8")
    per = 6
    sheet = Image.new("RGBA", (per * S * 3, ((len(rows) + per - 1) // per) * (S * 3 + 14)), (20, 20, 20, 255))
    dd = ImageDraw.Draw(sheet)
    for i, (tag, q, info) in enumerate(rows):
        x, y = (i % per) * S * 3, (i // per) * (S * 3 + 14)
        sheet.paste(tile(q, 3), (x, y + 14))
        dd.text((x + 2, y + 1), f"{tag} h{info['h']} a{info['arms']} k{info['skin']} {'ok' if info['ok'] else 'X'}", fill=(255, 255, 255))
    sheet.save(OUT / f"crew_seeds_x3_{ids[0]}.png" if len(ids) == 1 else OUT / "crew_seeds_x3.png")
    for bid in ids:
        p = rep[bid]["picked"]
        print(bid, "picked", p, rep[bid].get(p), "needs_review" if rep[bid]["needs_review"] else "")


def main():
    st = sys.argv[1]
    args = [a for a in sys.argv[2:] if not a.startswith("--")]
    ids = args or ORDER
    if st == "layout":
        stage_layout()
    elif st == "gen":
        sd = next((a[8:] for a in sys.argv if a.startswith("--seeds=")), "1,2")
        stage_gen(ids, tuple(int(x) for x in sd.split(",")))
    elif st == "post":
        stage_post(ids)
    elif st == "sheet":
        import crew_sheet
        crew_sheet.build(sys.argv[2:])
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
