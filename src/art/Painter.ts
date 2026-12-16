import Phaser from 'phaser';
import { PALETTE } from './palette';

/**
 * 像素畫筆：場景背景與道具都用它在 Canvas 上畫整數像素。
 * 統一規格見 docs/ART_STYLE_SPEC.md §2：
 * - 光源左上 45°：亮面在左上、暗面在右下，每個體積 3–4 階
 * - 1px selout 外框：取鄰近色的最暗階（不用純黑），右下（背光側）更深
 * - 比例尺 32px = 1m；程式物件可用 Painter 的 sx/sy 把舊座標系縮到新規格
 */

export const OUTLINE = PALETTE.ink_warm; // selout 描邊色，對齊主調色盤 ink 系

export function hex(c: number): string {
  return `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** 把顏色調亮（amt > 0）或調暗（amt < 0），amt 是 -1..1 */
export function tone(c: number, amt: number): number {
  const r = (c >> 16) & 0xff;
  const g = (c >> 8) & 0xff;
  const b = c & 0xff;
  const f = (v: number) => Math.round(Phaser.Math.Clamp(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt), 0, 255));
  return (f(r) << 16) | (f(g) << 8) | f(b);
}

/** 兩色混合 t = 0..1 */
export function mix(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 0xff) * (1 - t) + ((b >> s) & 0xff) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * selout 外框色：鄰近色的最暗階，再往灰綠暗色收一點（全遊戲外框同一個色溫）。
 * deep = 右下背光側，比亮側再深一階。
 */
export function selout(c: number, deep = false): number {
  return mix(tone(c, deep ? -0.8 : -0.66), PALETTE.ink_green, 0.35);
}

/** 往灰綠色票降飽和（amt 0..1）：環境、遠景、非互動物件用；保留明度 */
export function desat(c: number, amt: number): number {
  const r = (c >> 16) & 0xff;
  const g = (c >> 8) & 0xff;
  const b = c & 0xff;
  const lum = Math.round(0.3 * r + 0.55 * g + 0.15 * b);
  // 灰綠基準：同明度、綠略高於紅藍
  const grey = (Math.round(lum * 0.92) << 16) | (lum << 8) | Math.round(lum * 0.88);
  return mix(c, grey, amt);
}

export interface PostOpts {
  /** 補 1px selout 外框，並把既有近黑外框換成 selout（右下更深） */
  outline?: boolean;
  /** 飽和度倍率（<1 往灰綠收） */
  sat?: number;
}

/**
 * 後處理一塊已畫好的區域：統一外框與飽和度。
 * 半透明像素（影子、光暈）不算實體，不描邊也不改色。
 */
export function postProcess(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, o: PostOpts): void {
  if (!o.outline && (o.sat === undefined || o.sat === 1)) return;
  const img = ctx.getImageData(x0, y0, w, h);
  const d = img.data;
  const at = (x: number, y: number) => (y * w + x) * 4;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[at(x, y) + 3] >= 200;
  const colAt = (x: number, y: number) => (d[at(x, y)] << 16) | (d[at(x, y) + 1] << 8) | d[at(x, y) + 2];
  const isInk = (c: number) => ((c >> 16) & 0xff) <= 0x1c && ((c >> 8) & 0xff) <= 0x1c && (c & 0xff) <= 0x1c;
  const out = new Uint8ClampedArray(d);
  const put = (x: number, y: number, c: number) => {
    const i = at(x, y);
    out[i] = (c >> 16) & 0xff;
    out[i + 1] = (c >> 8) & 0xff;
    out[i + 2] = c & 0xff;
    out[i + 3] = 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = at(x, y);
      if (o.sat !== undefined && o.sat !== 1 && d[i + 3] >= 200) {
        const c = desat(colAt(x, y), 1 - o.sat);
        out[i] = (c >> 16) & 0xff;
        out[i + 1] = (c >> 8) & 0xff;
        out[i + 2] = c & 0xff;
      }
      if (!o.outline) continue;
      // 鄰居：左/上是實體 → 這格在右下背光側，外框更深
      const nb: [number, number, boolean][] = [
        [x - 1, y, true],
        [x, y - 1, true],
        [x + 1, y, false],
        [x, y + 1, false],
      ];
      if (!solid(x, y)) {
        // 透明格：鄰近實體就補 selout（取第一個非墨色鄰居的顏色）
        if (d[i + 3] > 0) continue; // 半透明（影子/光暈）不描
        for (const [nx, ny, deep] of nb) {
          if (solid(nx, ny) && !isInk(colAt(nx, ny))) {
            put(x, y, selout(colAt(nx, ny), deep));
            break;
          }
        }
      } else if (isInk(colAt(x, y))) {
        // 既有近黑外框：靠透明處的換成 selout，內部墨線（門縫、裂痕）不動
        const edge = nb.some(([nx, ny]) => !solid(nx, ny));
        if (!edge) continue;
        const deep = !solid(x + 1, y) || !solid(x, y + 1);
        for (const [nx, ny] of nb) {
          if (solid(nx, ny) && !isInk(colAt(nx, ny))) {
            put(x, y, selout(colAt(nx, ny), deep));
            break;
          }
        }
      }
    }
  }
  img.data.set(out);
  ctx.putImageData(img, x0, y0);
}

export interface IconCell {
  c: number;
  /** 外框格（字元圖裡的 k/#）：渲染時換成 selout */
  outline?: boolean;
}

/**
 * 統一圖示渲染（ART_STYLE_SPEC §2：12×12、同外框、同色票、左上光）：
 * UI（theme）、掉落（ZombieDrops）、事件卡（EventArt）共用。
 * grid 是已置中在 12×12 的格子；透明格鄰近填色時補 selout 外框，
 * 填色上/左緣提亮、右/下緣壓暗。
 */
export function renderIcon(ctx: CanvasRenderingContext2D, grid: (IconCell | null)[][], ox = 0, oy = 0): void {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const cell = (x: number, y: number): IconCell | null => (x < 0 || y < 0 || x >= w || y >= h ? null : grid[y][x]);
  const fillAt = (x: number, y: number): number | null => {
    const c = cell(x, y);
    return c && !c.outline ? c.c : null;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cur = cell(x, y);
      let col: number | null = null;
      if (!cur) {
        // 補外框：鄰近填色就描 selout（在右下側更深）
        const nb: [number, number, boolean][] = [
          [x - 1, y, true],
          [x, y - 1, true],
          [x + 1, y, false],
          [x, y + 1, false],
        ];
        for (const [nx, ny, deep] of nb) {
          const f = fillAt(nx, ny);
          if (f !== null) {
            col = selout(f, deep);
            break;
          }
        }
      } else if (cur.outline) {
        const deep = !cell(x + 1, y) || !cell(x, y + 1);
        let f: number | null = null;
        for (const [nx, ny] of [[x - 1, y], [x, y - 1], [x + 1, y], [x, y + 1]] as const) {
          f = fillAt(nx, ny);
          if (f !== null) break;
        }
        col = f !== null ? selout(f, deep) : cur.c;
      } else {
        col = cur.c;
        const edgeUp = !fillAt(x, y - 1);
        const edgeLeft = !fillAt(x - 1, y);
        const edgeDown = !fillAt(x, y + 1);
        const edgeRight = !fillAt(x + 1, y);
        if (edgeUp) col = tone(col, 0.2);
        else if (edgeLeft) col = tone(col, 0.12);
        else if (edgeDown) col = tone(col, -0.24);
        else if (edgeRight) col = tone(col, -0.16);
      }
      if (col === null) continue;
      ctx.fillStyle = hex(col);
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

/** 把字元圖置中放進 12×12 格子（圖示統一規格） */
export function iconGrid(rows: string[], colors: Record<string, number>, outlineChars = 'k#'): (IconCell | null)[][] {
  const gw = Math.max(...rows.map((r) => r.length));
  const gh = rows.length;
  const ox = Math.floor((12 - gw) / 2);
  const oy = Math.floor((12 - gh) / 2);
  const grid: (IconCell | null)[][] = Array.from({ length: 12 }, () => Array<IconCell | null>(12).fill(null));
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const c = colors[ch];
      if (c === undefined) return;
      grid[oy + y][ox + x] = { c, outline: outlineChars.includes(ch) };
    });
  });
  return grid;
}

export class Painter {
  /** 座標縮放（比例尺換算用）：繪圖座標乘上 sx/sy 後取整，1px 線保持 1px */
  sx = 1;
  sy = 1;

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    public ox = 0,
    public oy = 0,
    readonly rnd: Phaser.Math.RandomDataGenerator = new Phaser.Math.RandomDataGenerator(['painter']),
  ) {}

  rect(x: number, y: number, w: number, h: number, c: number, a = 1): void {
    if (w <= 0 || h <= 0) return;
    const x0 = Math.round(x * this.sx);
    const y0 = Math.round(y * this.sy);
    const x1 = Math.max(x0 + 1, Math.round((x + w) * this.sx));
    const y1 = Math.max(y0 + 1, Math.round((y + h) * this.sy));
    this.ctx.globalAlpha = a;
    this.ctx.fillStyle = hex(c);
    this.ctx.fillRect(this.ox + x0, this.oy + y0, x1 - x0, y1 - y0);
    this.ctx.globalAlpha = 1;
  }

  px(x: number, y: number, c: number, a = 1): void {
    this.rect(x, y, 1, 1, c, a);
  }

  /**
   * 實心方塊：selout 外框（右下更深）＋左上 45° 光。
   * 階層：頂邊/左邊亮、面中間、右邊暗一欄、底邊更暗（共 4 階）。
   */
  box(x: number, y: number, w: number, h: number, c: number, o: { outline?: number | null; light?: number; dark?: number } = {}): void {
    if (o.outline !== null) {
      const ol = o.outline;
      this.rect(x, y, w, h, ol ?? selout(c));
      // 右下兩邊的外框再深一階
      this.rect(x + w - 1, y, 1, h, ol ?? selout(c, true));
      this.rect(x, y + h - 1, w, 1, ol ?? selout(c, true));
      x += 1;
      y += 1;
      w -= 2;
      h -= 2;
      if (w <= 0 || h <= 0) return;
    }
    const li = o.light ?? 0.25;
    const dk = o.dark ?? 0.3;
    this.rect(x, y, w, h, c);
    this.rect(x, y, w, 1, tone(c, li)); // 頂亮
    this.rect(x, y, 1, h, tone(c, li * 0.75)); // 左亮
    if (w > 2) this.rect(x + w - 1, y, 1, h, tone(c, -dk)); // 右暗一欄
    if (h > 2) this.rect(x, y + h - 1, w, 1, tone(c, -dk * 1.35)); // 底更暗
    this.px(x, y, tone(c, li * 1.5)); // 左上高光角
    if (w > 2 && h > 2) this.px(x + w - 1, y + h - 1, tone(c, -dk * 1.7)); // 右下最暗角
  }

  /** 棋盤格抖色：density 0..1（只給天空、遠景霧用） */
  dither(x: number, y: number, w: number, h: number, c: number, density = 0.5, a = 1): void {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const checker = (i + j) % 2 === 0;
        const keep = density >= 0.5 ? checker || this.rnd.frac() < (density - 0.5) * 2 : checker && this.rnd.frac() < density * 2;
        if (keep) this.px(x + i, y + j, c, a);
      }
    }
  }

  /** 垂直漸層：分成 steps 階，接縫用抖色 */
  gradient(x: number, y: number, w: number, h: number, top: number, bottom: number, steps = 6): void {
    const sh = h / steps;
    for (let i = 0; i < steps; i++) {
      const c = mix(top, bottom, i / (steps - 1));
      this.rect(x, y + Math.floor(i * sh), w, Math.ceil(sh) + 1, c);
      if (i > 0) {
        const prev = mix(top, bottom, (i - 1) / (steps - 1));
        for (let k = 0; k < w; k += 2) this.px(x + k + (i % 2), y + Math.floor(i * sh), prev);
      }
    }
  }

  circle(cx: number, cy: number, r: number, c: number, a = 1): void {
    for (let j = -r; j <= r; j++) {
      const hw = Math.floor(Math.sqrt(r * r - j * j));
      this.rect(cx - hw, cy + j, hw * 2 + 1, 1, c, a);
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: number, a = 1): void {
    for (let j = -ry; j <= ry; j++) {
      const hw = Math.floor(rx * Math.sqrt(1 - (j * j) / (ry * ry || 1)));
      this.rect(cx - hw, cy + j, hw * 2 + 1, 1, c, a);
    }
  }

  /**
   * 有體積的橢圓（左上光 4 階＋selout 外框）：輪胎、垃圾袋、石頭這類圓體用，
   * 不要用平塗 ellipse 當前景物件。
   */
  blob(cx: number, cy: number, rx: number, ry: number, c: number): void {
    const steps = [tone(c, 0.32), tone(c, 0.1), c, tone(c, -0.3)];
    for (let j = -ry; j <= ry; j++) {
      const hw = Math.floor(rx * Math.sqrt(1 - (j * j) / (ry * ry || 1)));
      for (let i = -hw; i <= hw; i++) {
        const v = -(i / (rx || 1) + j / (ry || 1)) / 2; // 左上 +、右下 -
        const edge = Math.abs(i) === hw || Math.abs(j) === ry;
        if (edge) this.px(cx + i, cy + j, selout(c, v < 0));
        else this.px(cx + i, cy + j, steps[v > 0.45 ? 0 : v > 0.12 ? 1 : v > -0.3 ? 2 : 3]);
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, c: number, a = 1): void {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.px(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c, a);
  }

  /** 下垂的電線：兩點之間的拋物線 */
  wire(x0: number, y0: number, x1: number, y1: number, sag: number, c: number, a = 1): void {
    const n = Math.max(2, Math.abs(x1 - x0));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.px(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag), c, a);
    }
  }

  /** 一扇窗：selout 外框、玻璃（左上反光、右下壓暗）、十字窗櫺；lit 代表裡面有燈 */
  window(x: number, y: number, w: number, h: number, o: { frame?: number; glass?: number; lit?: boolean; broken?: boolean; bars?: boolean; blinds?: boolean } = {}): void {
    const frame = o.frame ?? 0x2a2a2e;
    this.rect(x, y, w, h, selout(frame));
    this.rect(x + w - 1, y, 1, h, selout(frame, true));
    this.rect(x, y + h - 1, w, 1, selout(frame, true));
    const g = o.lit ? 0xd8b060 : o.glass ?? 0x1c2630;
    this.rect(x + 1, y + 1, w - 2, h - 2, g);
    if (o.lit) {
      this.rect(x + 1, y + 1, w - 2, 2, tone(g, 0.25));
      this.rect(x + 1, y + h - 4, w - 2, 3, tone(g, -0.25));
      this.rect(x + w - 2, y + 1, 1, h - 2, tone(g, -0.3));
    } else {
      this.line(x + 2, y + h - 3, x + Math.min(w, h) - 3, y + 2, tone(g, 0.2), 0.6);
      this.rect(x + w - 2, y + 1, 1, h - 2, tone(g, -0.3));
      this.rect(x + 1, y + h - 2, w - 2, 1, tone(g, -0.35));
    }
    if (o.blinds) for (let j = y + 2; j < y + h - 1; j += 2) this.rect(x + 1, j, w - 2, 1, tone(g, o.lit ? -0.3 : 0.15));
    if (o.broken) {
      this.rect(x + 1, y + 1, w - 2, h - 2, 0x0a0c0e);
      this.line(x + 1, y + 1, x + w / 2, y + h / 2, tone(g, 0.3));
      this.line(x + w - 2, y + 2, x + w / 2 + 1, y + h / 2 - 1, tone(g, 0.3));
    }
    this.rect(x + Math.floor(w / 2), y + 1, 1, h - 2, frame);
    if (h > 14) this.rect(x + 1, y + Math.floor(h / 2), w - 2, 1, frame);
    if (o.bars) for (let i = x + 2; i < x + w - 1; i += 3) this.rect(i, y, 1, h, 0x1a1a1a);
    this.rect(x - 1, y + h, w + 2, 1, tone(frame, 0.2));
  }
}

export interface CanvasOpts extends PostOpts {
  /** 繪圖座標縮放（比例尺換算）：[sx, sy]，預設 [1, 1] */
  scale?: [number, number];
}

/** 建一張 Canvas 貼圖並用畫筆畫好；原點設定交給使用者 */
export function canvasTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (p: Painter) => void,
  seed = key,
  o: CanvasOpts = {},
): Phaser.Textures.CanvasTexture {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const t = scene.textures.createCanvas(key, Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)))!;
  const p = new Painter(t.getContext(), 0, 0, new Phaser.Math.RandomDataGenerator([seed]));
  if (o.scale) [p.sx, p.sy] = o.scale;
  draw(p);
  postProcess(t.getContext(), 0, 0, Math.ceil(w), Math.ceil(h), o);
  t.refresh();
  return t;
}

/** 多影格的橫排貼圖（影格 0、1、2…），每格同尺寸 */
export function frameSheet(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  frames: number,
  draw: (p: Painter, frame: number) => void,
  o: CanvasOpts = {},
): void {
  if (scene.textures.exists(key)) return;
  const t = scene.textures.createCanvas(key, w * frames, h)!;
  const ctx = t.getContext();
  for (let f = 0; f < frames; f++) {
    const p = new Painter(ctx, f * w, 0, new Phaser.Math.RandomDataGenerator([key]));
    if (o.scale) [p.sx, p.sy] = o.scale;
    draw(p, f);
    postProcess(ctx, f * w, 0, w, h, o);
    t.add(f, 0, f * w, 0, w, h);
  }
  t.refresh();
}
