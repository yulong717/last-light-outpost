import Phaser from 'phaser';
import type { HatId } from '../data/zombies';
import { lookKey, zombieAnimSpecs, type BodyLook, type HairStyle } from './zombieLook';

export { lookKey, zombieAnimSpecs, type BodyLook, type HairStyle, type ZombieAnimSpec } from './zombieLook';
import { registerHeadFrames } from './ProceduralArt';
import { addHiResCanvas, canvasOf, liftK, logicalSource, nativePixels, texK } from '../render/HiResPixels';
import { HIRES, HIRES_K } from '../render/HiResAssets';
import { ZOMBIE_NECK_ROW } from './sprites';
import { zombieAppendedSource, zombieSeqs } from './frameAnim';
import { PALETTE } from './palette';

/**
 * 霧屍外觀的「執行期合成」：以 zombie_basic 或 zombie_brute（H3 生成的 26 格，3.5 頭身）為底，
 * 依原圖的區域（皮膚／上衣／褲子）重新上色、畫上制服圖樣（警用背心、反光條、迷彩…）、
 * 背包與血跡。頭飾不烤進圖裡，而是另一張小圖疊在頭上
 * （見 ZOMBIE_BASES 的 anchors），這樣頭盔能被打飛、而且頭飾種類不會讓貼圖數量翻倍。
 *
 * 完全不需要外部工具；同一組外觀只會合成一次（以 key 快取）。
 */

/**
 * 0–3 走路、4–5 撲咬、6–14 倒地；15–25 受擊、擊飛、落地、爬起（見 REACT_FRAMES）；
 * 26–35 往前撲倒、趴地、趴姿爬行、趴姿起身（見 PRONE_FRAMES，只有一般霧屍有，巨屍仍是 26 格）。
 */
const MIN_FRAMES = 26;
const MAX_FRAMES = 80; // 原 36 格 + 尾端逐格補幀（frameAnim.zombieSeqs）
const OUTLINE = PALETTE.ink_warm; // 與主調色盤同步（src/art/palette.ts）


type Pt = { x: number; y: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };

/**
 * 霧屍底圖的規格。兩張底圖的影格順序相同（0–3 走路、4–5 撲咬、6–14 倒地、15–25 受擊到爬起），
 * 只有影格大小、腳底列、脖子列、頭頂位置不同。
 *
 * anchors：每一格「頭頂中心」在影格中的位置（朝右的原圖座標）。
 * 6–10 中槍後退到膝蓋一軟；11 起往後倒、12–14 已經倒地，頭飾在那之前就掉了。
 * 15–17 受擊、18–19 擊飛、20–21 落地、22–25 爬起；飛在空中、躺著、坐著的格子不畫頭飾（null）。
 * 錨點 = 頭殼皮膚最上列的中心往左上 1px。換了底圖要重量一次。
 */
export interface ZombieBaseSpec {
  /** 貼圖 key（public/assets/sprites/<key>.png） */
  key: string;
  /** 正方形影格邊長 */
  size: number;
  /** 腳底列，Zombie 的 origin 用這個 */
  foot: number;
  /** 脖子列，爆頭時從這裡切開 */
  neck: number;
  /** 判定框（寬、高，未乘縮放） */
  hit: { w: number; h: number };
  anchors: (Pt | null)[];
  /** 倒地格（12–14）的頭部範圍，畫長髮用（頭往後仰躺在左邊） */
  lyingHeads: Record<number, Box>;
  /**
   * 趴姿格（26–35）的頭部範圍：頭在右邊（前面）、臉朝下，後腦朝上，長髮只染上半部。
   * 斷腳爬行、趴著時的頭飾位置、趴著被打死時切頭都用它。沒有趴姿格的底圖不填。
   */
  proneHeads?: Record<number, Box>;
}

const N = null;
const pts = (list: ([number, number] | null)[]): (Pt | null)[] => list.map((p) => (p ? { x: p[0], y: p[1] } : null));

export const ZOMBIE_BASES = {
  /** 一般霧屍：新風格（art/ai/out/zombie_new，ai-art/test-01 e97b2c0），64×64、腳底第 62 列 */
  basic: {
    key: 'zombie_basic',
    size: 64,
    foot: 62,
    // 新底圖的頭比較高：下巴約在第 19 列
    neck: ZOMBIE_NECK_ROW,
    hit: { w: 30, h: 56 },
    // 168 版頭頂中心約 x33（4.5 頭身、頭較小），依新圖量測
    anchors: pts([
      [33, 6], [33, 6], [33, 6], [33, 6], [31, 13], [34, 11], [25, 0], [28, 0], [29, 0], [31, 3], [28, 7],
      N, N, N, N, [33, 8], [33, 8], [33, 8], N, N, N, N, N, N, [33, 6], [33, 6],
    ]),
    lyingHeads: {
      12: { x0: 7, y0: 39, x1: 23, y1: 53 },
      13: { x0: 9, y0: 39, x1: 25, y1: 55 },
      14: { x0: 8, y0: 40, x1: 24, y1: 54 },
    },
    // 趴姿格（art/ai/out/prone01）：頭在右邊貼地
    proneHeads: {
      28: { x0: 48, y0: 49, x1: 58, y1: 61 },
      29: { x0: 44, y0: 40, x1: 56, y1: 54 },
      30: { x0: 45, y0: 40, x1: 56, y1: 54 },
      31: { x0: 44, y0: 39, x1: 56, y1: 52 },
      32: { x0: 46, y0: 40, x1: 56, y1: 54 },
      33: { x0: 48, y0: 39, x1: 61, y1: 54 },
    },
  },
  /** 巨屍：新風格（art/ai/out/zombie_new），72×72、腳底第 69 列 */
  brute: {
    key: 'zombie_brute',
    size: 72,
    foot: 69,
    // 駝背、頭往前伸，頭和上背重疊；切在下巴附近（約第 16 列）
    neck: 17,
    hit: { w: 40, h: 63 }, // 寬約一般霧屍 1.33 倍、高 = 原生高 63（縮放後 62）
    anchors: pts([
      [37, 8], [37, 8], [37, 8], [36, 9], [35, 24], [45, 20], [32, 3], [33, 4], [18, 15], [20, 16], [14, 22],
      N, N, N, N, [37, 8], [14, 2], [37, 8], N, N, N, N, N, N, [34, 6], [35, 4],
    ]),
    lyingHeads: {
      12: { x0: 5, y0: 43, x1: 21, y1: 61 },
      13: { x0: 5, y0: 43, x1: 21, y1: 60 },
      14: { x0: 5, y0: 43, x1: 21, y1: 59 },
    },
  },
} satisfies Record<string, ZombieBaseSpec>;

export type ZombieBaseId = keyof typeof ZOMBIE_BASES;

/** 合成貼圖 key → 用的底圖；斷肢貼圖（key~arm、key~crawl…）跟著原貼圖 */
const baseByKey = new Map<string, ZombieBaseSpec>([
  ['zombie_basic', ZOMBIE_BASES.basic],
  ['zombie_brute', ZOMBIE_BASES.brute],
]);

export function zombieBaseOf(key: string): ZombieBaseSpec {
  return baseByKey.get(key.split('~')[0]) ?? ZOMBIE_BASES.basic;
}

/** 底圖原始影格數（補幀追加在這之後） */
export const zombieOriginalFrames = (spec: ZombieBaseSpec): number => (spec.key === 'zombie_brute' ? 26 : 36);

/** 某格的頭頂錨點；補幀用來源兩格內插，倒地補幀維持 null（頭飾已掉） */
export function zombieAnchor(spec: ZombieBaseSpec, frame: number): Pt | null {
  if (frame < spec.anchors.length) return spec.anchors[frame];
  const src = zombieAppendedSource(zombieOriginalFrames(spec), frame);
  if (!src) return null;
  const a = spec.anchors[src.a];
  const b = spec.anchors[src.b];
  if (!a || !b) return null;
  return { x: a.x + (b.x - a.x) * src.t, y: a.y + (b.y - a.y) * src.t };
}

/** 一般霧屍的頭頂錨點（舊介面） */
export const HEAD_ANCHORS = ZOMBIE_BASES.basic.anchors;

/** 受擊與擊飛影格在 zombie_basic 裡的位置（舊的 15 格底圖沒有這些，要先檢查 hasReact） */
export const REACT_FRAMES = { hit: [15, 16, 17], rise: 18, fall: 19, bounce: 20, down: 21, getup: [22, 23, 24, 25] } as const;

/**
 * 趴姿影格（一般霧屍第 26–35 格，要先檢查底圖有沒有第 35 格）：
 * stumble 往前踉蹌、fall 往前倒、down 臉朝下趴地（也是往前倒的死亡最後一格）、
 * crawl 趴姿爬行 4 格（右手伸、右手拖、左手伸、左手拖）、getup 趴姿起身 3 格（撐起上身、跪起、半蹲）。
 */
export const PRONE_FRAMES = { stumble: 26, fall: 27, down: 28, crawl: [29, 30, 31, 32], getup: [33, 34, 35] } as const;


// ───────────────────────── 區域分類 ─────────────────────────

const enum Region {
  None = 0,
  Outline,
  Shirt,
  Pants,
  Skin,
  Other,
}

interface BaseData {
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
  region: Uint8Array;
  /** 每個像素的 HSV（0..1） */
  hsv: Float32Array;
  /** 各區域明度範圍，用來把原本的明暗映射到新顏色 */
  vRange: Record<number, [number, number]>;
  frames: FrameInfo[];
  /** 影格數（26，或有趴姿格的 36） */
  n: number;
  /** 影格邊長 */
  F: number;
  spec: ZombieBaseSpec;
  /** 底圖實際像素倍率（128 試做的 2 倍底圖 = 2）；hi = 2 倍原圖像素，合成完用它把細節升回去 */
  K: number;
  hi?: ImageData;
}

interface FrameInfo {
  /** 軀幹（上衣主體）左右邊界與上衣最上列；倒地格為 null */
  torso: { l: number; r: number; top: number; bottom: number } | null;
  pantsTop: number;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, mx === 0 ? 0 : d / mx, mx];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  const m = [
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ][((i % 6) + 6) % 6];
  return [Math.round(m[0] * 255), Math.round(m[1] * 255), Math.round(m[2] * 255)];
}

/** 和 tools/art/make_zombie_variants.py 的 classify() 相同規則 */
function classify(h: number, s: number, v: number): Region {
  const hd = h * 360;
  if (v < 0.11) return Region.Outline;
  if (s < 0.07 && v > 0.58) return Region.Shirt;
  if (hd >= 165 && hd <= 230 && s > 0.15) return Region.Pants;
  if (hd >= 70 && hd <= 165 && s >= 0.07) return Region.Skin;
  return Region.Other;
}

const baseCache = new WeakMap<Phaser.Textures.TextureManager, Map<string, BaseData | null>>();

function loadBase(scene: Phaser.Scene, spec: ZombieBaseSpec = ZOMBIE_BASES.basic): BaseData | null {
  const tm = scene.textures;
  let cache = baseCache.get(tm);
  if (!cache) baseCache.set(tm, (cache = new Map()));
  if (cache.has(spec.key)) return cache.get(spec.key)!;
  const F = spec.size;
  // 底圖是 char168（3 倍）：在縮回 64 的複本上分類、合成（src/render/HiResPixels.ts）。
  // 合成輸出上限 2 倍：霧屍顯示高 56 邏輯 px、畫布 2 倍渲染下 128 影格已足夠，
  // 3 倍輸出每組外觀約 10MiB，貼圖預算只容得下約 6 組，會不斷淘汰重合成（連動畫一起回收）。
  const srcK = texK(scene, spec.key);
  const K = Math.min(srcK, 2);
  // 超寬影格表被折列打包時，nativePixels／logicalSource 會還原成單列再給這裡讀
  const img = srcK === 1 ? canvasOf(nativePixels(scene, spec.key)) : logicalSource(scene, spec.key);
  if (!img || img.width < F * MIN_FRAMES || img.height < F) {
    cache.set(spec.key, null);
    return null;
  }
  const FRAMES = Math.min(MAX_FRAMES, Math.floor(img.width / F));
  const cv = document.createElement('canvas');
  cv.width = F * FRAMES;
  cv.height = F;
  const cx = cv.getContext('2d')!;
  cx.drawImage(img, 0, 0);
  const rgba = cx.getImageData(0, 0, cv.width, cv.height).data;
  const n = cv.width * cv.height;
  const region = new Uint8Array(n);
  const hsv = new Float32Array(n * 3);
  const vRange: Record<number, [number, number]> = {};
  for (let i = 0; i < n; i++) {
    if (rgba[i * 4 + 3] === 0) continue;
    const [h, s, v] = rgbToHsv(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    hsv[i * 3] = h;
    hsv[i * 3 + 1] = s;
    hsv[i * 3 + 2] = v;
    const r = classify(h, s, v);
    region[i] = r;
    const vr = (vRange[r] ??= [1, 0]);
    vr[0] = Math.min(vr[0], v);
    vr[1] = Math.max(vr[1], v);
  }
  keepEyes(region, cv.width, cv.height, F);
  const frames: FrameInfo[] = [];
  for (let f = 0; f < FRAMES; f++) frames.push(frameInfo(region, cv.width, f, spec));
  // hi：合成升回 K 倍用的原圖像素；來源比 K 高（char168 3 倍 → 輸出 2 倍）時先平滑縮到 K 倍
  let hi: ImageData | undefined;
  if (K > 1) {
    const native = nativePixels(scene, spec.key);
    if (srcK === K) hi = native;
    else {
      const hc = document.createElement('canvas');
      hc.width = Math.round((native.width * K) / srcK);
      hc.height = Math.round((native.height * K) / srcK);
      const hx = hc.getContext('2d', { willReadFrequently: true })!;
      hx.imageSmoothingEnabled = true;
      hx.imageSmoothingQuality = 'high';
      hx.drawImage(canvasOf(native), 0, 0, hc.width, hc.height);
      hi = hx.getImageData(0, 0, hc.width, hc.height);
    }
  }
  const data: BaseData = { w: cv.width, h: cv.height, rgba, region, hsv, vRange, frames, n: FRAMES, F, spec, K, hi };
  cache.set(spec.key, data);
  return data;
}

/**
 * 眼睛是白色的，顏色規則會把它當成上衣。上衣是一大片，眼睛只是被皮膚包住的幾個像素：
 * 連通塊很小、而且碰到皮膚的白色像素改標成 Other，保留原色。
 */
function keepEyes(region: Uint8Array, W: number, H: number, F: number): void {
  const seen = new Uint8Array(region.length);
  const stack: number[] = [];
  for (let i = 0; i < region.length; i++) {
    if (region[i] !== Region.Shirt || seen[i]) continue;
    const comp: number[] = [];
    let touchesSkin = false;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      comp.push(j);
      const x = j % W;
      const y = (j / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        // 不跨影格
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || ((nx / F) | 0) !== ((x / F) | 0)) continue;
        const k = ny * W + nx;
        if (region[k] === Region.Skin) touchesSkin = true;
        if (region[k] === Region.Shirt && !seen[k]) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    if (comp.length <= 6 && touchesSkin) for (const j of comp) region[j] = Region.Other;
  }
}

/** 找出軀幹：上衣像素多的連續欄位（袖子、伸出去的手臂只有幾列，會被排除） */
function frameInfo(region: Uint8Array, W: number, f: number, spec: ZombieBaseSpec): FrameInfo {
  const F = spec.size;
  if (!zombieAnchor(spec, f)) return { torso: null, pantsTop: 0 };
  const cols: number[] = [];
  let pantsTop = F;
  for (let x = 0; x < F; x++) {
    let c = 0;
    for (let y = 0; y < F; y++) {
      const r = region[y * W + f * F + x];
      if (r === Region.Shirt) c++;
      if (r === Region.Pants) pantsTop = Math.min(pantsTop, y);
    }
    cols.push(c);
  }
  let best: [number, number] = [0, -1];
  let start = -1;
  for (let x = 0; x <= F; x++) {
    const on = x < F && cols[x] >= 6;
    if (on && start < 0) start = x;
    if (!on && start >= 0) {
      if (x - start > best[1] - best[0] + 1) best = [start, x - 1];
      start = -1;
    }
  }
  if (best[1] < best[0]) return { torso: null, pantsTop };
  let top = F;
  let bottom = 0;
  for (let x = best[0]; x <= best[1]; x++) {
    for (let y = 0; y < F; y++) {
      if (region[y * W + f * F + x] === Region.Shirt) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  return { torso: { l: best[0], r: best[1], top, bottom }, pantsTop };
}

// ───────────────────────── 上色 ─────────────────────────

const rgbOf = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/** 把原本 0..1 的明暗映射成目標色的深淺：暗部壓低、亮部稍微提亮 */
function ramp(c: number, t: number): [number, number, number] {
  const [r, g, b] = rgbOf(c);
  const k = 0.42 + 0.72 * t;
  return [Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k)].map(Math.round) as [number, number, number];
}

/** 簡單的格狀雜訊：迷彩塊 */
function camo(x: number, y: number, seed: number): number {
  const gx = Math.floor((x + seed) / 3);
  const gy = Math.floor(y / 2);
  const h = Math.sin(gx * 12.9898 + gy * 78.233 + seed) * 43758.5453;
  return h - Math.floor(h);
}

class Rng {
  constructor(private s: number) {}
  next(): number {
    this.s = (this.s * 1664525 + 1013904223) >>> 0;
    return this.s / 4294967296;
  }
  int(a: number, b: number): number {
    return a + Math.floor(this.next() * (b - a + 1));
  }
}

/**
 * 合成（或從快取取出）一組外觀，回傳貼圖 key。
 * 會一併建立 `${key}_walk` / `_attack` / `_death` 動畫與爆頭用的 head_N 影格。
 * 底圖沒載到（色塊佔位）時回傳底圖的 key。
 */
export function composeZombie(scene: Phaser.Scene, look: BodyLook): string {
  const spec = ZOMBIE_BASES[look.base ?? 'basic'];
  const key = lookKey(look);
  if (scene.textures.exists(key)) {
    // 貼圖還在、動畫卻被淘汰／移除過（貼圖預算淘汰、場景清理）時補註冊，
    // 否則之後 play(`${key}_walk`) 會跳 Missing animation 且霧屍定格
    ensureZombieAnims(scene, key);
    return key;
  }
  const base = loadBase(scene, spec);
  if (!base) return spec.key;
  const F = base.F;

  const W = base.w;
  const raw = document.createElement('canvas');
  raw.width = W;
  raw.height = F;
  const rc = raw.getContext('2d')!;
  const img = rc.createImageData(W, F);
  const out = img.data;
  out.set(base.rgba);

  const skinRamp = (i: number): [number, number, number] | null => {
    const [hue, sMul, vMul] = look.skin;
    if (hue < 0) return null;
    const s = Math.min(1, Math.max(base.hsv[i * 3 + 1], 0.05) * sMul);
    const v = Math.min(1, base.hsv[i * 3 + 2] * vMul);
    return hsvToRgb(hue / 360, s, v);
  };
  const norm = (i: number, r: Region): number => {
    const [lo, hi] = base.vRange[r] ?? [0, 1];
    return Phaser.Math.Clamp((base.hsv[i * 3 + 2] - lo) / Math.max(0.01, hi - lo), 0, 1);
  };
  const put = (i: number, c: [number, number, number]): void => {
    out[i * 4] = c[0];
    out[i * 4 + 1] = c[1];
    out[i * 4 + 2] = c[2];
  };

  for (let f = 0; f < base.n; f++) {
    const info = base.frames[f];
    const torso = info.torso;
    for (let y = 0; y < F; y++) {
      for (let x = 0; x < F; x++) {
        const gx = f * F + x;
        const i = y * W + gx;
        const r = base.region[i];
        if (r === Region.None || r === Region.Outline || r === Region.Other) continue;
        if (r === Region.Skin) {
          const c = skinRamp(i);
          if (c) put(i, c);
          continue;
        }
        const t = norm(i, r);
        if (r === Region.Pants) {
          if (look.skirt != null) {
            // 裙子：站姿時膝蓋（褲子頂端往下 10 列）以下露出腿；倒地格整片當長裙
            if (torso && y > info.pantsTop + 10) {
              put(i, skinRamp(i) ?? skinFromBase(base, i));
            } else {
              put(i, ramp(look.skirt, t));
            }
            continue;
          }
          let col = look.pants;
          if (look.pantsPattern === 'camo') {
            const n = camo(x, y, look.seed);
            col = n < 0.3 ? darken(look.pants, 0.6) : n > 0.78 ? 0x6a5030 : look.pants;
          } else if (look.pantsPattern === 'fire' && torso && y === info.pantsTop + 12) {
            col = 0xe8d850;
          }
          put(i, ramp(col, t));
          continue;
        }
        // 上衣
        const inTorso = !!torso && x >= torso.l && x <= torso.r;
        const ty = torso ? y - torso.top : -99;
        let col = look.shirt;
        let tt = t;
        switch (look.shirtPattern) {
          case 'police':
            if (inTorso && ty >= 1 && ty <= 13) {
              col = 0x2a2c34;
              tt = t * 0.7;
              if (ty === 3 && x === torso!.r - 3) col = 0xe8c040; // 警徽
            }
            break;
          case 'hivis':
            if (inTorso && (ty === 4 || ty === 5 || ty === 10 || ty === 11)) {
              col = 0xf0f0d0;
              tt = 1;
            }
            break;
          case 'fire':
            if (ty === 8 || (!inTorso && torso && Math.abs(y - (torso.top + 6)) <= 0)) {
              col = 0xe8d850;
              tt = 1;
            } else if (ty === 9) {
              col = 0xc8c8c8;
              tt = 1;
            }
            break;
          case 'camo': {
            const n = camo(x, y, look.seed);
            col = n < 0.3 ? darken(look.shirt, 0.6) : n > 0.78 ? 0x6a5030 : look.shirt;
            // 防彈背心：軀幹中段深一號
            if (inTorso && ty >= 1 && ty <= 12) {
              col = darken(col, 0.75);
              tt = t * 0.85;
            }
            break;
          }
          case 'tank':
            // 背心：袖子露出皮膚
            if (torso && !inTorso) {
              const c = skinRamp(i) ?? skinFromBase(base, i);
              put(i, c);
              continue;
            }
            break;
          case 'scrubs':
            if (inTorso && ty >= 1 && ty <= 3 && x >= torso!.r - 4 && x <= torso!.r - 2) {
              // V 領露出一點皮膚
              const c = skinRamp(i) ?? skinFromBase(base, i);
              put(i, c);
              continue;
            }
            break;
          default:
            break;
        }
        put(i, ramp(col, tt));
      }
    }
    if (torso) decorate(out, W, F, f, torso, look);
    if (look.hair) drawHair(out, base, W, f, look.hair);
  }
  rc.putImageData(img, 0, 0);

  // 2 倍底圖：64 座標的合成結果升回 2 倍，沒換色的地方用 2 倍原圖的像素（K = 1 時就是 raw）
  const K = base.K;
  const FK = F * K;
  const rawK = K === 1 ? raw : canvasOf(liftK(img, { width: W, height: F, data: base.rgba }, base.hi!, K));

  // 加寬已停用：水平拉伸是非等比變形（頭會跟著變寬），一律原圖寬度；
  // look.widen 欄位保留給呼叫端相容，但不作用。胖瘦改靠底圖（巨屍 XL）與變異等比放大。
  const widen = 1;
  const cv = document.createElement('canvas');
  cv.width = W * K;
  cv.height = FK;
  const cc = cv.getContext('2d')!;
  cc.imageSmoothingEnabled = false;
  for (let f = 0; f < base.n; f++) {
    if (Math.abs(widen - 1) < 0.01) {
      cc.drawImage(rawK, f * FK, 0, FK, FK, f * FK, 0, FK, FK);
      continue;
    }
    const cxm = frameCenter(base, f);
    const w = Math.round(F * widen) * K;
    const dx = Math.round(cxm - cxm * widen) * K;
    cc.save();
    cc.beginPath();
    cc.rect(f * FK, 0, FK, FK);
    cc.clip();
    cc.drawImage(rawK, f * FK, 0, FK, FK, f * FK + dx, 0, w, FK);
    cc.restore();
  }

  let tex: Phaser.Textures.CanvasTexture;
  if (K === 1) {
    tex = scene.textures.addCanvas(key, cv)!;
    for (let f = 0; f < base.n; f++) tex.add(f, 0, f * F, 0, F, F);
  } else {
    tex = addHiResCanvas(scene, key, cv, K, Array.from({ length: base.n }, (_, f) => [f, f * F, 0, F, F] as [number, number, number, number, number]));
  }
  registerAnims(scene, key, base.n);
  registerHeadFrames(scene, key, spec.neck, F);
  widenByKey.set(key, widen);
  baseByKey.set(key, spec);
  return key;
}

// ───────────────────────── 斷肢用的底圖資訊 ─────────────────────────

const widenByKey = new Map<string, number>();

/** 斷肢（ZombieGore）要知道的底圖資訊：每格的區域分類、軀幹位置、加寬前的中心 */
export interface GoreBase {
  /** 影格邊長、腳底列、脖子列 */
  size: number;
  foot: number;
  neck: number;
  /** 某格頭頂錨點的 x（加寬前座標）；倒地格為 null */
  headX: (f: number) => number | null;
  /** 底圖某格某點（加寬前座標）的區域：0 透明、2 上衣、3 褲子，其他是皮膚、外框等 */
  region: (f: number, x: number, y: number) => number;
  torsoRight: (f: number) => number | null;
  /** 某格褲子開始的列（至少 4 個褲子像素的第一列） */
  pantsTop: (f: number) => number;
  center: (f: number) => number;
  /** 底圖影格數（有趴姿格的是 36） */
  frames: number;
  /** 趴姿格的頭部範圍（加寬前座標） */
  proneHead: (f: number) => Box | null;
}

export const GORE_REGION = { none: Region.None, outline: Region.Outline, shirt: Region.Shirt, pants: Region.Pants } as const;

const goreBaseCache = new WeakMap<BaseData, GoreBase>();

/** key：合成好的霧屍貼圖（決定用哪張底圖） */
export function goreBase(scene: Phaser.Scene, key: string): GoreBase | null {
  const base = loadBase(scene, zombieBaseOf(key));
  if (!base) return null;
  const hit = goreBaseCache.get(base);
  if (hit) return hit;
  const F = base.F;
  const at = (f: number, x: number, y: number) => (x < 0 || x >= F || y < 0 || y >= F ? Region.None : base.region[y * base.w + f * F + x]);
  // center／pantsTop 要掃整格，而斷肢每個像素都會問一次：每格只算一次、記起來（以前每次都重掃，切一張要上百毫秒）
  const centers = new Map<number, number>();
  const pantsTops = new Map<number, number>();
  const pantsTop = (f: number) => {
    const c = pantsTops.get(f);
    if (c !== undefined) return c;
    let top = F;
    for (let y = 0; y < F && top === F; y++) {
      let n = 0;
      for (let x = 0; x < F; x++) if (at(f, x, y) === Region.Pants) n++;
      if (n >= 4) top = y;
    }
    pantsTops.set(f, top);
    return top;
  };
  const gb: GoreBase = {
    size: F,
    foot: base.spec.foot,
    neck: base.spec.neck,
    headX: (f) => zombieAnchor(base.spec, f)?.x ?? null,
    region: at,
    torsoRight: (f) => base.frames[f]?.torso?.r ?? null,
    pantsTop,
    center: (f) => {
      let c = centers.get(f);
      if (c === undefined) centers.set(f, (c = frameCenter(base, f)));
      return c;
    },
    frames: base.n,
    proneHead: (f) => {
      const direct = base.spec.proneHeads?.[f];
      if (direct) return direct;
      const src = zombieAppendedSource(zombieOriginalFrames(base.spec), f);
      const a = src ? base.spec.proneHeads?.[src.a] : undefined;
      const b = src ? base.spec.proneHeads?.[src.b] : undefined;
      if (!src || !a || !b) return null;
      const mix = (u: number, v: number) => u + (v - u) * src.t;
      return { x0: mix(a.x0, b.x0), y0: mix(a.y0, b.y0), x1: mix(a.x1, b.x1), y1: mix(a.y1, b.y1) };
    },
  };
  goreBaseCache.set(base, gb);
  return gb;
}

/** 這張貼圖是用哪個加寬倍率合成的；不是合成出來的（zombie_basic 原圖）回傳 1，其他貼圖回傳 null */
export function widenOf(key: string): number | null {
  if (key === ZOMBIE_BASES.basic.key || key === ZOMBIE_BASES.brute.key) return 1;
  return widenByKey.get(key) ?? null;
}

function darken(c: number, k: number): number {
  const [r, g, b] = rgbOf(c);
  return (Math.round(r * k) << 16) | (Math.round(g * k) << 8) | Math.round(b * k);
}

/** 原圖的皮膚色（沒有換膚色時，背心袖子用原本的灰綠） */
function skinFromBase(base: BaseData, i: number): [number, number, number] {
  return hsvToRgb(0.3, Math.min(1, base.hsv[i * 3 + 1] * 0.6 + 0.12), base.hsv[i * 3 + 2] * 0.85);
}

function frameCenter(base: BaseData, f: number): number {
  const F = base.F;
  let l = F;
  let r = 0;
  for (let y = 0; y < F; y++) {
    for (let x = 0; x < F; x++) {
      if (base.region[y * base.w + f * F + x] !== Region.None) {
        l = Math.min(l, x);
        r = Math.max(r, x);
      }
    }
  }
  return (l + r + 1) / 2;
}

/** 背包與血跡：位置相對於軀幹，所以每一格都在同一個地方 */
function decorate(
  out: Uint8ClampedArray,
  W: number,
  F: number,
  f: number,
  torso: { l: number; r: number; top: number; bottom: number },
  look: BodyLook,
): void {
  const set = (x: number, y: number, c: number, onlyOpaque = false): void => {
    if (x < 0 || x >= F || y < 0 || y >= F) return;
    const i = (y * W + f * F + x) * 4;
    if (onlyOpaque && out[i + 3] === 0) return;
    out[i] = (c >> 16) & 255;
    out[i + 1] = (c >> 8) & 255;
    out[i + 2] = c & 255;
    out[i + 3] = 255;
  };
  const rng = new Rng(look.seed);
  // 血跡：軀幹上的深紅色小塊
  for (let k = 0; k < look.blood; k++) {
    const bx = torso.l + 1 + Math.floor(rng.next() * Math.max(1, torso.r - torso.l - 2));
    const by = torso.top + 2 + Math.floor(rng.next() * Math.max(1, torso.bottom - torso.top - 3));
    const size = 1 + Math.floor(rng.next() * 3);
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size + 1; dx++) {
        if (rng.next() < 0.75) set(bx + dx, by + dy, rng.next() < 0.5 ? 0x6e1010 : 0x8a1a1a, true);
      }
    }
    // 往下滴
    if (rng.next() < 0.6) set(bx, by + size, 0x5a0c0c, true);
  }
  if (look.backpack !== null) {
    // 背包在背後（原圖朝右，所以是左邊），肩帶跨過軀幹
    const c = look.backpack;
    const x0 = torso.l - 4;
    const y0 = torso.top + 1;
    const h = Math.min(10, torso.bottom - torso.top);
    for (let y = y0; y <= y0 + h; y++) {
      for (let x = x0; x <= torso.l; x++) {
        const edge = x === x0 || y === y0 || y === y0 + h;
        set(x, y, edge ? OUTLINE : y === y0 + 1 ? lighten(c) : x === x0 + 1 ? darken(c, 0.75) : c);
      }
    }
    for (let y = y0; y <= y0 + 5; y++) set(torso.l + 2, y, darken(c, 0.6), true);
  }
}

/**
 * 長髮：把頭頂（臉以外）的像素染成髮色，再在後腦（原圖朝右，所以是左邊）往下垂一段。
 * 位置跟著底圖的頭頂錨點，所以每格都對得上；倒地格只染後腦。
 */
function drawHair(
  out: Uint8ClampedArray,
  base: BaseData,
  W: number,
  f: number,
  hair: { style: HairStyle; color: number },
): void {
  const F = base.F;
  const at = (x: number, y: number) => (y * W + f * F + x) * 4;
  const opaque = (x: number, y: number) => x >= 0 && x < F && y >= 0 && y < F && out[at(x, y) + 3] > 0;
  const set = (x: number, y: number, c: [number, number, number] | number) => {
    if (x < 0 || x >= F || y < 0 || y >= F) return;
    const i = at(x, y);
    const rgb = typeof c === 'number' ? rgbOf(c) : c;
    out[i] = rgb[0];
    out[i + 1] = rgb[1];
    out[i + 2] = rgb[2];
    out[i + 3] = 255;
  };
  const shade = (k: number) => ramp(hair.color, k);
  const a = zombieAnchor(base.spec, f);
  if (!a) {
    // 補幀的頭部範圍用來源兩格內插
    const src = zombieAppendedSource(zombieOriginalFrames(base.spec), f);
    const mixBox = (tab: Record<number, Box> | undefined): Box | undefined => {
      const direct = tab?.[f];
      if (direct || !src || !tab) return direct;
      const u = tab[src.a];
      const v = tab[src.b];
      if (!u || !v) return undefined;
      const mix = (m: number, n: number) => m + (n - m) * src.t;
      return { x0: mix(u.x0, v.x0), y0: mix(u.y0, v.y0), x1: mix(u.x1, v.x1), y1: mix(u.y1, v.y1) };
    };
    const pb = mixBox(base.spec.proneHeads);
    if (pb) {
      // 趴著：後腦朝上，染頭部上半段
      const cutY = pb.y0 + (pb.y1 - pb.y0) * 0.45;
      for (let y = pb.y0; y <= cutY; y++) {
        for (let x = pb.x0; x <= pb.x1; x++) {
          if (!opaque(x, y) || base.region[y * W + f * F + x] === Region.Outline) continue;
          set(x, y, shade(0.35 + 0.4 * (((x + y) & 3) === 0 ? 1 : 0.5)));
        }
      }
      return;
    }
    const b = mixBox(base.spec.lyingHeads);
    if (!b) return;
    const cut = b.x0 + (b.x1 - b.x0) * 0.42;
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= cut; x++) {
        if (!opaque(x, y) || base.region[y * W + f * F + x] === Region.Outline) continue;
        set(x, y, shade(0.35 + 0.4 * (((x + y) & 3) === 0 ? 1 : 0.5)));
      }
    }
    return;
  }
  // 頭頂：錨點往下 3 列內、臉（錨點右邊 5 格以外）之外的像素都染成頭髮
  for (let y = a.y - 4; y <= a.y + 3; y++) {
    for (let x = a.x - 10; x <= a.x + 5; x++) {
      if (!opaque(x, y)) continue;
      const r = base.region[y * W + f * F + x];
      if (r === Region.Outline) continue;
      set(x, y, shade(y <= a.y ? 0.95 : 0.6 + (((x * 7 + y) % 3) === 0 ? 0.25 : 0)));
    }
  }
  // 後腦垂下的頭髮
  const len = hair.style === 'long' ? 15 : hair.style === 'bob' ? 9 : 0;
  const backX = (y: number) => {
    for (let x = 0; x < F; x++) if (opaque(x, y) && Math.abs(x - a.x) < 14) return x;
    return a.x - 8;
  };
  if (len > 0) {
    for (let k = 0; k < len; k++) {
      const y = a.y + 1 + k;
      const bx = backX(Math.min(y, a.y + 6)) - (k > 4 ? 1 : 0);
      const w = hair.style === 'long' ? (k < len - 3 ? 5 : 4 - (k - (len - 3))) : 4;
      set(bx - 1, y, OUTLINE);
      for (let x = bx; x < bx + w; x++) set(x, y, shade(x === bx ? 0.45 : 0.75));
      if (k === len - 1) for (let x = bx - 1; x < bx + w; x++) set(x, y + 1, OUTLINE);
    }
  } else {
    // 馬尾：從後腦往左下甩
    const sx = backX(a.y + 2);
    const pts = [
      [0, 2],
      [-1, 3],
      [-2, 4],
      [-2, 5],
      [-3, 6],
      [-3, 7],
      [-3, 8],
      [-2, 9],
    ];
    for (const [dx, dy] of pts) {
      set(sx + dx - 1, a.y + dy, OUTLINE);
      set(sx + dx, a.y + dy, shade(0.7));
      set(sx + dx + 1, a.y + dy, shade(0.5));
    }
    set(sx - 2, a.y + 10, OUTLINE);
    set(sx - 1, a.y + 10, OUTLINE);
    // 髮圈
    set(sx, a.y + 2, 0xd04060);
  }
}

function lighten(c: number): number {
  const [r, g, b] = rgbOf(c);
  return (Math.min(255, r + 40) << 16) | (Math.min(255, g + 40) << 8) | Math.min(255, b + 40);
}

function registerAnims(scene: Phaser.Scene, key: string, n: number): void {
  for (const s of zombieAnimSpecs(n)) {
    if (scene.anims.exists(`${key}${s.suffix}`)) continue; // 重複 create 會跳 console 警告
    scene.anims.create({ key: `${key}${s.suffix}`, frames: s.frames.map((frame) => ({ key, frame })), frameRate: s.frameRate, repeat: s.repeat });
  }
}

/**
 * 補註冊一張既有霧屍貼圖的動畫（貼圖在、動畫不在時）。
 * 回傳 walk 動畫是否存在；貼圖不存在回傳 false，呼叫端自行 fallback（不播動畫）。
 */
export function ensureZombieAnims(scene: Phaser.Scene, key: string): boolean {
  if (!scene.textures.exists(key)) return false;
  if (scene.anims.exists(`${key}_walk`) && scene.anims.exists(`${key}_attack`) && scene.anims.exists(`${key}_death`)) return true;
  const n = scene.textures.get(key).getFrameNames().filter((f) => /^\d+$/.test(f)).length;
  if (n < 4) return false;
  registerAnims(scene, key, n);
  return scene.anims.exists(`${key}_walk`);
}

/** 往前撲倒的死亡：踉蹌 → 往前倒 → 臉朝下趴地（Fx.fall 依倒的方向選這個或 _death） */
export function registerProneDeath(scene: Phaser.Scene, key: string): void {
  if (scene.anims.exists(`${key}_death_fwd`)) return;
  // 只數原始數字影格：frameTotal 含 registerHeadFrames 加的 head_*，重跑時會把不存在的影格算進來
  const total = scene.textures.get(key).getFrameNames().filter((n) => /^\d+$/.test(n)).length;
  const frames = zombieSeqs(36).proneDeath.filter((f) => f < total).map((frame) => ({ key, frame }));
  scene.anims.create({ key: `${key}_death_fwd`, frames, frameRate: 16 });
}

// ───────────────────────── 頭飾 ─────────────────────────

/**
 * 頭飾像素圖。'o' 外框，'a' 主色，'b' 亮部，'c' 暗部，'d'/'e' 點綴色。
 * ax/ay 是對到「頭頂中心」（HEAD_ANCHORS）的那一格；朝右繪製，帽沿在右邊。
 * tintable 的頭飾用淺灰繪製，執行時再 setTint 成隨機顏色。
 */
interface HatArt {
  rows: string[];
  ax: number;
  ay: number;
  pal: Record<string, number>;
  tintable?: boolean;
}

const GREY = { a: 0xd0d0d0, b: 0xffffff, c: 0x8c8c8c };

export const HAT_ART: Record<Exclude<HatId, 'none'>, HatArt> = {
  cap: {
    ax: 8,
    ay: 1,
    tintable: true,
    pal: { ...GREY, d: 0xffffff },
    rows: [
      '....oooooooo.......',
      '..ooaabbaaaaoo.....',
      '.oabaaaaaaaaaao....',
      '.oaaaaaaaaaaaaao...',
      '.occcccccccccccoooo',
      '..oooooooooooooccco',
      '...............oooo',
    ],
  },
  beanie: {
    ax: 8,
    ay: 2,
    tintable: true,
    pal: { ...GREY, d: 0xa0a0a0 },
    rows: [
      '.......ooo........',
      '.....oobaboo......',
      '...ooaabaaaaoo....',
      '..oabaaaaaaaaao...',
      '.oaaaaaaaaaaaaao..',
      '.oaaaaaaaaaaaaaao.',
      '.ocdcdcdcdcdcdcdo.',
      '.ooooooooooooooooo',
    ],
  },
  bandana: {
    ax: 9,
    ay: -1,
    tintable: true,
    pal: { ...GREY, d: 0xffffff },
    rows: [
      '...oooooooooooooo..',
      '..oaaaaadaaaadaaao.',
      'ooocccccccccccccco.',
      'oaoooooooooooooooo.',
      'oco................',
      'oo.................',
    ],
  },
  police_cap: {
    ax: 8,
    ay: 1,
    pal: { a: 0x1e2a48, b: 0x34446e, c: 0x141c30, d: 0xe8c040, e: 0x101010 },
    rows: [
      '..ooooooooooooo....',
      '.oaabbbbbbbbbaao...',
      '.oaaaaaaadaaaaao...',
      '..oaaaaaaaaaaao....',
      '..occcccccccccooooo',
      '...oooooooooooeeeeo',
      '..............ooooo',
    ],
  },
  riot_helmet: {
    ax: 8,
    ay: 2,
    pal: { a: 0x24304a, b: 0x46587a, c: 0x151c2c, d: 0x9ad0f0, e: 0x6aa0c8 },
    rows: [
      '.....ooooooo.......',
      '...ooaabbbaaoo.....',
      '..oabbaaaaaaaao....',
      '.oabaaaaaaaaaaao...',
      '.oaaaaaaaaaaaaaoo..',
      '.oaaaaaaaaaaaaodeo.',
      '.oaaaaaaaaaaaaodeo.',
      '.occcccccccccoodeo.',
      '..oooooooooooo.oeo.',
      '................o..',
    ],
  },
  hard_hat: {
    ax: 9,
    ay: 2,
    pal: { a: 0xf0c020, b: 0xfff080, c: 0xb08010, d: 0xc89818 },
    rows: [
      '.......ooooo........',
      '.....ooabbaaoo......',
      '....oabbaaaaaao.....',
      '...oabaaaadaaaao....',
      '...oaaaaaadaaaaao...',
      '...oaaaaaaaaaaaao...',
      '.ooooooooooooooooooo',
      '.oddddddddddddddddo.',
      '..oooooooooooooooo..',
    ],
  },
  fire_helmet: {
    ax: 9,
    ay: 2,
    tintable: true,
    pal: { ...GREY, d: 0xffe890, e: 0xc8a040 },
    rows: [
      '.......oooooo.......',
      '.....ooabbaaoo......',
      '....oabaaaaaaaoo....',
      '...oabaaaaaoddoao...',
      '...oaaaaaaaodeodo...',
      'oooaaaaaaaaaoddoao..',
      'occcccccccccccccccoo',
      '.ooooooooooooooooooo',
    ],
  },
  army_helmet: {
    ax: 9,
    ay: 2,
    pal: { a: 0x56643a, b: 0x74845a, c: 0x3a4426, d: 0x2a3018 },
    rows: [
      '......oooooooo......',
      '....ooaabbaaaaoo....',
      '...oaabaacaaacaao...',
      '..oaaaaaaaaaaaaaao..',
      '..oaacaaaaacaaaaaao.',
      '.oaaaaaaaaaaaaaaaao.',
      '.ocacccccccccccccco.',
      '..oooooooooooooooo..',
      '...............od...',
      '...............od...',
    ],
  },
  nurse_cap: {
    ax: 8,
    ay: 0,
    pal: { a: 0xf4f4f0, b: 0xffffff, c: 0xb8b8b0, d: 0xd02020 },
    rows: [
      '....oooooooooo...',
      '...oaaaaadaaaao..',
      '...oaaaadddaaao..',
      '...oaaaaadaaaao..',
      '...occcccccccco..',
      '....oooooooooo...',
    ],
  },
};

export const GEAR_TEXTURE = 'zgear';

/** 頭飾貼圖：每種一格（frame 名稱 = HatId），另外一格 'mark' 是變異標記 */
export function createGearTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(GEAR_TEXTURE)) return;
  const entries = Object.entries(HAT_ART) as [HatId, HatArt][];
  const cellW = 24;
  const cellH = 12;
  const cv = document.createElement('canvas');
  cv.width = cellW * (entries.length + 1);
  cv.height = cellH;
  const cx = cv.getContext('2d')!;
  const px = (x: number, y: number, c: number) => {
    cx.fillStyle = `#${c.toString(16).padStart(6, '0')}`;
    cx.fillRect(x, y, 1, 1);
  };
  entries.forEach(([, art], i) => {
    art.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.') continue;
        px(i * cellW + x, y, ch === 'o' ? OUTLINE : (art.pal[ch] ?? 0xff00ff));
      }
    });
  });
  // 變異標記：5×5 菱形（白色，執行時染色）
  const mx = entries.length * cellW;
  const diamond = ['..o..', '.oao.', 'oaaao', '.oao.', '..o..'];
  diamond.forEach((row, y) => {
    for (let x = 0; x < 5; x++) if (row[x] !== '.') px(mx + x, y, row[x] === 'o' ? OUTLINE : 0xffffff);
  });
  if (HIRES) {
    // 2 倍素材模式：頭飾畫成 2 倍、外框收成 1 個 2 倍像素（和 128 霧屍的線寬一致），輪廓大小不變
    const K = texK(scene, 'zombie_basic') || HIRES_K;
    const big = thinOutline(cv, K);
    addHiResCanvas(scene, GEAR_TEXTURE, big, K, [
      ...entries.map(([id, art], i) => [id, i * cellW, 0, art.rows[0].length, art.rows.length] as [string, number, number, number, number]),
      ['mark', mx, 0, 5, 5],
    ]);
    return;
  }
  const tex = scene.textures.addCanvas(GEAR_TEXTURE, cv)!;
  entries.forEach(([id, art], i) => tex.add(id, 0, i * cellW, 0, art.rows[0].length, art.rows.length));
  tex.add('mark', 0, mx, 0, 5, 5);
}

/**
 * 像素圖放大 K 倍，外框（OUTLINE 色）只留貼著透明那一圈的 1 個像素：外框格先換成相鄰的內部顏色，
 * 再把整個輪廓最外一圈（K 倍像素）塗成外框色。內部的分色線同樣變細。
 */
function thinOutline(src: HTMLCanvasElement, K: number): HTMLCanvasElement {
  const W = src.width;
  const H = src.height;
  const s = src.getContext('2d')!.getImageData(0, 0, W, H).data;
  const [or, og, ob] = rgbOf(OUTLINE);
  const isOl = (i: number) => s[i + 3] > 0 && s[i] === or && s[i + 1] === og && s[i + 2] === ob;
  const fill = new Uint8ClampedArray(s);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (!isOl(i)) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = (ny * W + nx) * 4;
        if (s[j + 3] > 0 && !isOl(j)) {
          fill[i] = s[j];
          fill[i + 1] = s[j + 1];
          fill[i + 2] = s[j + 2];
          break;
        }
      }
    }
  }
  const out = new ImageData(W * K, H * K);
  const d = out.data;
  for (let y = 0; y < H * K; y++) {
    for (let x = 0; x < W * K; x++) {
      const i = (((y / K) | 0) * W + ((x / K) | 0)) * 4;
      const o = (y * W * K + x) * 4;
      for (let c = 0; c < 4; c++) d[o + c] = fill[i + c];
    }
  }
  // 輪廓最外一圈＝外框；原本內部的分色外框格（兩邊都不透明）留 1 個像素寬：取格子的左上那一排／那一欄
  for (let y = 0; y < H * K; y++) {
    for (let x = 0; x < W * K; x++) {
      const o = (y * W * K + x) * 4;
      if (d[o + 3] === 0) continue;
      let edge = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W * K || ny >= H * K || d[(ny * W * K + nx) * 4 + 3] === 0) edge = true;
      }
      const cx = (x / K) | 0;
      const cy = (y / K) | 0;
      const opq = (u: number, v: number) => u >= 0 && v >= 0 && u < W && v < H && s[(v * W + u) * 4 + 3] > 0;
      const inner = isOl((cy * W + cx) * 4) && opq(cx - 1, cy) && opq(cx + 1, cy) && opq(cx, cy - 1) && opq(cx, cy + 1) && (x % K === 0 || y % K === 0);
      if (edge || inner) {
        d[o] = or;
        d[o + 1] = og;
        d[o + 2] = ob;
      }
    }
  }
  const cv = document.createElement('canvas');
  cv.width = W * K;
  cv.height = H * K;
  cv.getContext('2d')!.putImageData(out, 0, 0);
  return cv;
}
