import Phaser from 'phaser';
import { HIRES, HIRES_K, shrinkTexture } from '../render/HiResAssets';
import { PALETTE } from './palette';

/**
 * 程式繪製貼圖的密度倍率：1280x720（HIRES）時 canvasTexture/frameSheet 以 2 倍像素繪製、
 * 再把顯示尺寸縮回邏輯尺寸（同 hires PNG 的做法），呼叫端座標/尺寸完全不變。
 * Painter 的基本圖形在 k=2 時會補子像素細節（半像素斜線、內倒角、板縫、鉚釘、顆粒），
 * 不是把 1 倍圖最近鄰放大。?hires=0 時 k=1，行為與舊版相同。
 */
export const PAINT_K = HIRES ? HIRES_K : 1;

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
  /** 補 1px（邏輯像素）selout 外框，並把既有近黑外框換成 selout（右下更深） */
  outline?: boolean;
  /** 飽和度倍率（<1 往灰綠收） */
  sat?: number;
  /** 材質細節 pass：平坦色塊內加顆粒/木紋短紋/裂紋（2 倍密度時才有意義，預設關） */
  detail?: boolean;
}

/**
 * 後處理一塊已畫好的區域：統一外框與飽和度。
 * 半透明像素（影子、光暈）不算實體，不描邊也不改色。
 */
export function postProcess(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, o: PostOpts, k = 1): void {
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
      // 鄰居（k 倍像素時外框厚 k px，顯示仍是 1 邏輯像素）：左/上是實體 → 右下背光側更深
      const nb: [number, number, boolean][] = [];
      for (let d = 1; d <= k; d++) nb.push([x - d, y, true], [x, y - d, true], [x + d, y, false], [x, y + d, false]);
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
        const deep = !solid(x + k, y) || !solid(x, y + k);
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

/** 確定性雜湊亂數 0..1（細節位置不依賴繪圖順序、每次產生一致） */
export function hash2(x: number, y: number, seed = 0): number {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

/**
 * 材質細節 pass（在 k 倍像素上跑）：只動平坦色塊內部、不改輪廓與半透明，
 * 加混凝土/金屬顆粒、棕色系木紋短紋、深色裂紋。顏色用 tone 階層，
 * 之後 postProcess 的降飽和會一起收進灰綠色票。
 */
export function detailPass(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, seedText: string): void {
  if (w * h < 900) return;
  let seed = 0;
  for (const ch of seedText) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const img = ctx.getImageData(x0, y0, w, h);
  const d = img.data;
  const at = (x: number, y: number) => (y * w + x) * 4;
  const colAt = (x: number, y: number) => (d[at(x, y)] << 16) | (d[at(x, y) + 1] << 8) | d[at(x, y) + 2];
  const lum = (c: number) => 0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255);
  const flat = (x: number, y: number, c: number) =>
    x > 0 && y > 0 && x < w - 1 && y < h - 1 && d[at(x, y) + 3] >= 250 &&
    colAt(x - 1, y) === c && colAt(x + 1, y) === c && colAt(x, y - 1) === c && colAt(x, y + 1) === c;
  const put = (x: number, y: number, c: number) => {
    const i = at(x, y);
    d[i] = (c >> 16) & 255;
    d[i + 1] = (c >> 8) & 255;
    d[i + 2] = c & 255;
  };
  // 顆粒：成簇（3px 區塊雜湊）明暗斑點
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const c = colAt(x, y);
      if (lum(c) <= 24 || !flat(x, y, c)) continue;
      const block = hash2(Math.floor(x / 3), Math.floor(y / 3), seed);
      const r = hash2(x, y, seed ^ 0x9e37);
      if (block > 0.93 && r < 0.35) put(x, y, tone(c, -0.13));
      else if (block < 0.07 && r < 0.3) put(x, y, tone(c, 0.13));
      else if (r > 0.994) put(x, y, tone(c, -0.22));
      else if (r < 0.004) put(x, y, tone(c, 0.2));
    }
  }
  const rnd = new Phaser.Math.RandomDataGenerator([seedText]);
  // 木紋/布紋短紋：棕色系（紅>綠>藍）水平紋
  const streaks = Math.floor((w * h) / 2600);
  for (let n = 0; n < streaks; n++) {
    const y = rnd.between(1, h - 2);
    const x = rnd.between(1, w - 2);
    const c = colAt(x, y);
    const r8 = (c >> 16) & 255, g8 = (c >> 8) & 255, b8 = c & 255;
    if (!(r8 > g8 && g8 >= b8 && lum(c) > 30) || !flat(x, y, c)) continue;
    const len = rnd.between(4, 16);
    const t = rnd.frac() < 0.65 ? -0.16 : 0.14;
    for (let i = 0; i < len && x + i < w - 1; i++)
      if (colAt(x + i, y) === c && flat(x + i, y, c)) put(x + i, y, tone(c, t));
  }
  // 裂紋：隨機漫步細線（往下偏）
  const cracks = Math.floor((w * h) / 90000);
  for (let n = 0; n < cracks; n++) {
    let x = rnd.between(2, w - 3);
    let y = rnd.between(2, h - 3);
    const steps = rnd.between(6, 22);
    for (let i = 0; i < steps; i++) {
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) break;
      const c = colAt(x, y);
      if (lum(c) > 40 && flat(x, y, c)) put(x, y, tone(c, -0.38));
      y += rnd.frac() < 0.7 ? rnd.between(0, 1) : -1;
      x += rnd.between(-1, 1);
    }
  }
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
export function renderIcon(ctx: CanvasRenderingContext2D, grid: (IconCell | null)[][], ox = 0, oy = 0, scale = 1): void {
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
      if (scale <= 1) {
        ctx.fillStyle = hex(col);
        ctx.fillRect(ox + x, oy + y, 1, 1);
      } else {
        // 高密度（168 標準 scale=3）：每格子像素材質——左上受光→右下背光漸層、
        // 上/左緣高光帶、右/下緣暗帶、左上角鏡面亮點；外框格只做微漸層保輪廓
        const isOutline = !cur || cur.outline;
        const px = ox + x * scale;
        const py = oy + y * scale;
        const eUp = !cur || cur.outline || !fillAt(x, y - 1);
        const eLeft = !cur || cur.outline || !fillAt(x - 1, y);
        const eDown = !cur || cur.outline || !fillAt(x, y + 1);
        const eRight = !cur || cur.outline || !fillAt(x + 1, y);
        for (let v = 0; v < scale; v++)
          for (let u = 0; u < scale; u++) {
            let amt = isOutline
              ? 0.05 - 0.05 * (u + v) / Math.max(1, scale - 1)
              : 0.13 - 0.13 * (u + v) / Math.max(1, scale - 1);
            if (!isOutline) {
              if (v === 0 && eUp) amt += 0.16;
              if (u === 0 && eLeft) amt += 0.1;
              if (v === scale - 1 && eDown) amt -= 0.18;
              if (u === scale - 1 && eRight) amt -= 0.12;
              if (u === 0 && v === 0 && eUp && eLeft) amt += 0.22; // 鏡面亮點
            }
            ctx.fillStyle = hex(amt === 0 ? col : tone(col, amt));
            ctx.fillRect(px + u, py + v, 1, 1);
          }
      }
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
  /** 密度倍率（PAINT_K）：2 時基本圖形補半像素細節，顯示尺寸不變 */
  k = 1;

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

  /** 子像素點（k=2 時半邏輯像素）：斜線、反光、鉚釘等細節用 */
  spx(x: number, y: number, c: number, a = 1): void {
    const u = 1 / this.k;
    this.rect(x, y, u, u, c, a);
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
    if (this.k > 1 && w > 4 && h > 4) {
      // 2 倍細節：內倒角（上/左半像素亮線、下/右半像素暗線）
      this.rect(x + 1, y + 1, w - 2, 0.5, tone(c, li * 0.55), 0.8);
      this.rect(x + 1, y + 1, 0.5, h - 2, tone(c, li * 0.45), 0.8);
      this.rect(x + 1, y + h - 1.5, w - 2, 0.5, tone(c, -dk * 0.7), 0.8);
      this.rect(x + w - 1.5, y + 1, 0.5, h - 2, tone(c, -dk * 0.55), 0.8);
      // 板縫：大面每 16px 一條半像素接縫
      if (w >= 28) for (let sx2 = x + 16; sx2 < x + w - 4; sx2 += 16) this.rect(sx2, y + 1, 0.5, h - 2, tone(c, -0.2), 0.45);
      if (h >= 28) for (let sy2 = y + 16; sy2 < y + h - 4; sy2 += 16) this.rect(x + 1, sy2, w - 2, 0.5, tone(c, -0.2), 0.45);
      // 鉚釘/螺絲：四角半像素亮點＋右下暗點
      if (w >= 10 && h >= 10) {
        for (const [rx, ry] of [[x + 1.5, y + 1.5], [x + w - 2.5, y + 1.5], [x + 1.5, y + h - 2.5], [x + w - 2.5, y + h - 2.5]] as const) {
          this.spx(rx, ry, tone(c, 0.38));
          this.spx(rx + 0.5, ry + 0.5, tone(c, -0.35));
        }
      }
      // 材質顆粒：確定性散佈的半像素明暗點
      const dots = Math.min(48, Math.floor((w * h) / 110));
      for (let i = 0; i < dots; i++) {
        const gx = x + 1 + hash2(x * 7 + i, y, 11) * (w - 2.5);
        const gy = y + 1 + hash2(x, y * 7 + i, 23) * (h - 2.5);
        this.spx(gx, gy, tone(c, hash2(i, x + y, 37) < 0.5 ? -0.14 : 0.12), 0.55);
      }
    }
  }

  /** 棋盤格抖色：density 0..1（只給天空、遠景霧用） */
  dither(x: number, y: number, w: number, h: number, c: number, density = 0.5, a = 1): void {
    const u = 1 / this.k; // k=2 時半像素棋盤，霧/雲緣更細
    for (let j = 0; j < h * this.k; j++) {
      for (let i = 0; i < w * this.k; i++) {
        const checker = (i + j) % 2 === 0;
        const keep = density >= 0.5 ? checker || this.rnd.frac() < (density - 0.5) * 2 : checker && this.rnd.frac() < density * 2;
        if (keep) this.rect(x + i * u, y + j * u, u, u, c, a);
      }
    }
  }

  /** 垂直漸層：分成 steps 階，接縫用抖色 */
  gradient(x: number, y: number, w: number, h: number, top: number, bottom: number, steps = 6): void {
    steps *= this.k; // 2 倍密度：色階加倍，接縫抖色半像素
    const sh = h / steps;
    for (let i = 0; i < steps; i++) {
      const c = mix(top, bottom, i / (steps - 1));
      this.rect(x, y + Math.floor(i * sh), w, Math.ceil(sh) + 1, c);
      if (i > 0) {
        const prev = mix(top, bottom, (i - 1) / (steps - 1));
        for (let k = 0; k < w * this.k; k += 2) this.spx(x + (k + (i % 2)) / this.k, y + i * sh, prev);
      }
    }
  }

  circle(cx: number, cy: number, r: number, c: number, a = 1): void {
    const u = 1 / this.k;
    for (let j = -r; j <= r; j += u) {
      const hw = Math.sqrt(Math.max(0, r * r - j * j));
      this.rect(cx - hw, cy + j, hw * 2, u, c, a);
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: number, a = 1): void {
    const u = 1 / this.k;
    for (let j = -ry; j <= ry; j += u) {
      const hw = rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry || 1)));
      this.rect(cx - hw, cy + j, hw * 2, u, c, a);
    }
  }

  /**
   * 有體積的橢圓（左上光 4 階＋selout 外框）：輪胎、垃圾袋、石頭這類圓體用，
   * 不要用平塗 ellipse 當前景物件。
   */
  blob(cx: number, cy: number, rx: number, ry: number, c: number): void {
    const steps = [tone(c, 0.32), tone(c, 0.1), c, tone(c, -0.3)];
    const u = 1 / this.k;
    for (let j = -ry; j <= ry; j += u) {
      const hw = rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry || 1)));
      for (let i = -hw; i <= hw; i += u) {
        const v = -(i / (rx || 1) + j / (ry || 1)) / 2; // 左上 +、右下 -
        const edge = Math.abs(i) > hw - u || Math.abs(j) > ry - u;
        if (edge) this.spx(cx + i, cy + j, selout(c, v < 0));
        else this.spx(cx + i, cy + j, steps[v > 0.45 ? 0 : v > 0.12 ? 1 : v > -0.3 ? 2 : 3]);
      }
    }
    if (this.k > 1 && rx > 3 && ry > 2) {
      // 左上高光點＋表面顆粒（輪胎/垃圾袋的材質感）
      this.spx(cx - rx * 0.45, cy - ry * 0.5, tone(c, 0.45), 0.9);
      this.spx(cx - rx * 0.45 + 0.5, cy - ry * 0.5, tone(c, 0.35), 0.7);
      for (let i = 0; i < Math.min(20, rx * ry / 6); i++) {
        const gx = cx + (hash2(cx + i, cy, 41) * 2 - 1) * rx * 0.75;
        const gy = cy + (hash2(cx, cy + i, 43) * 2 - 1) * ry * 0.7;
        this.spx(gx, gy, tone(c, hash2(i, cx, 47) < 0.5 ? -0.18 : 0.14), 0.5);
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, c: number, a = 1): void {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * this.k;
    const u = 1 / this.k;
    for (let i = 0; i <= n; i++)
      this.rect(Math.round((x0 + ((x1 - x0) * i) / n) / u) * u, Math.round((y0 + ((y1 - y0) * i) / n) / u) * u, u, u, c, a);
  }

  /** 下垂的電線：兩點之間的拋物線 */
  wire(x0: number, y0: number, x1: number, y1: number, sag: number, c: number, a = 1): void {
    const n = Math.max(2, Math.abs(x1 - x0)) * this.k;
    const u = 1 / this.k;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.rect(Math.round((x0 + (x1 - x0) * t) / u) * u, Math.round((y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag) / u) * u, u, u, c, a);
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
    if (this.k > 1 && w > 6 && h > 6) {
      // 2 倍細節：框內倒角、第二道玻璃反光、窗台下陰影
      this.rect(x + 0.5, y + 0.5, w - 1, 0.5, tone(frame, 0.35), 0.8);
      this.rect(x + 0.5, y + 0.5, 0.5, h - 1, tone(frame, 0.28), 0.8);
      if (!o.lit && !o.broken) this.line(x + 3.5, y + h - 3, x + Math.min(w, h) - 2.5, y + 2.5, tone(g, 0.32), 0.45);
      if (o.lit) this.rect(x + 1.5, y + 1.5, Math.max(1, w / 3), 0.5, tone(g, 0.45), 0.8);
      this.rect(x - 0.5, y + h + 1, w + 1, 0.5, selout(frame, true), 0.7);
    }
  }
}

export interface CanvasOpts extends PostOpts {
  /** 繪圖座標縮放（比例尺換算）：[sx, sy]，預設 [1, 1] */
  scale?: [number, number];
  /** 密度倍率覆寫（場景批次2：地圖類升 3 倍，與 168 角色同密度；?hires=0 仍為 1） */
  density?: number;
}

/** 建一張 Canvas 貼圖並用畫筆畫好；原點設定交給使用者。HIRES 時以 PAINT_K 倍像素繪製、顯示尺寸縮回 w×h。 */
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
  const W = Math.max(1, Math.ceil(w));
  const H = Math.max(1, Math.ceil(h));
  const wantK = HIRES ? (o.density ?? PAINT_K) : 1;
  const K = W * wantK > 8192 || H * wantK > 8192 ? 1 : wantK; // WebGL 貼圖邊長上限
  const t = scene.textures.createCanvas(key, W * K, H * K)!;
  const p = new Painter(t.getContext(), 0, 0, new Phaser.Math.RandomDataGenerator([seed]));
  p.k = K;
  const [scx, scy] = o.scale ?? [1, 1];
  p.sx = scx * K;
  p.sy = scy * K;
  draw(p);
  if (o.detail && K > 1) detailPass(t.getContext(), 0, 0, W * K, H * K, seed);
  postProcess(t.getContext(), 0, 0, W * K, H * K, o, K);
  t.refresh();
  if (K > 1) shrinkTexture(t, K);
  return t;
}

/** 多影格的橫排貼圖（影格 0、1、2…），每格同尺寸。HIRES 時每格以 PAINT_K 倍像素繪製、顯示尺寸不變。 */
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
  const wantK = HIRES ? (o.density ?? PAINT_K) : 1;
  const K = w * frames * wantK > 8192 || h * wantK > 8192 ? 1 : wantK;
  const t = scene.textures.createCanvas(key, w * frames * K, h * K)!;
  const ctx = t.getContext();
  for (let f = 0; f < frames; f++) {
    const p = new Painter(ctx, f * w * K, 0, new Phaser.Math.RandomDataGenerator([key]));
    p.k = K;
    const [scx, scy] = o.scale ?? [1, 1];
    p.sx = scx * K;
    p.sy = scy * K;
    draw(p, f);
    if (o.detail && K > 1) detailPass(ctx, f * w * K, 0, w * K, h * K, `${key}:${f}`);
    postProcess(ctx, f * w * K, 0, w * K, h * K, o, K);
    t.add(f, 0, f * w * K, 0, w * K, h * K);
  }
  t.refresh();
  if (K > 1) shrinkTexture(t, K);
}
