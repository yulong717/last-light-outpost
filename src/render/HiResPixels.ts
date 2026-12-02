import Phaser from 'phaser';
import { HIRES_K, isHiRes, shrinkTexture } from './HiResAssets';

/**
 * 給「直接讀貼圖像素、用 64 座標合成」的程式（ZombieComposer、ZombieGore、CrewArt、MeleeGrip、WeaponArt）用的倍率工具。
 *
 * 做法：合成邏輯照舊在 64 座標（邏輯像素）上跑，輸入改成 2 倍貼圖「縮回邏輯尺寸」的複本（每 K×K 取眾數色，
 * 顏色仍是原圖的顏色，部位分類規則照樣成立）；合成完再「升回 K 倍」，原圖沒變的像素直接用 2 倍原圖的像素，
 * 被換色的像素保留 2 倍原圖的明暗細節，新畫上去的東西（背包、血跡、斷口）放大成 K×K。
 *
 * 倍率 1（64 素材）時呼叫端完全走原本的程式，這裡的函式都不會被用到，畫面與行為不變。
 */

export interface Px {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** 這張貼圖的實際像素對邏輯像素的倍率（1 或 HIRES_K） */
export function texK(scene: Phaser.Scene, key: string): number {
  return isHiRes(scene, key) ? HIRES_K : 1;
}

/** 讀出貼圖原始像素（不縮） */
export function nativePixels(scene: Phaser.Scene, key: string): ImageData {
  const src = scene.textures.get(key).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const cv = document.createElement('canvas');
  cv.width = src.width;
  cv.height = src.height;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(src, 0, 0);
  return cx.getImageData(0, 0, cv.width, cv.height);
}

/** K×K 取眾數色縮成邏輯尺寸（不透明像素過半才算不透明，顏色取不透明像素裡最常見的） */
export function downK(p: Px, K: number): ImageData {
  const w = Math.floor(p.width / K);
  const h = Math.floor(p.height / K);
  const out = new ImageData(w, h);
  const cols: number[] = [];
  const cnt: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      cols.length = 0;
      cnt.length = 0;
      let op = 0;
      for (let v = 0; v < K; v++) {
        for (let u = 0; u < K; u++) {
          const i = ((y * K + v) * p.width + x * K + u) * 4;
          if (p.data[i + 3] === 0) continue;
          op++;
          const c = (p.data[i] << 16) | (p.data[i + 1] << 8) | p.data[i + 2];
          const j = cols.indexOf(c);
          if (j < 0) {
            cols.push(c);
            cnt.push(1);
          } else cnt[j]++;
        }
      }
      if (op * 2 < K * K) continue;
      let best = 0;
      for (let j = 1; j < cols.length; j++) if (cnt[j] > cnt[best]) best = j;
      const o = (y * w + x) * 4;
      out.data[o] = (cols[best] >> 16) & 255;
      out.data[o + 1] = (cols[best] >> 8) & 255;
      out.data[o + 2] = cols[best] & 255;
      out.data[o + 3] = 255;
    }
  }
  return out;
}

/** 貼圖縮成邏輯尺寸的畫布（快取）；K = 1 時直接回傳原圖 */
const logicalCache = new WeakMap<object, HTMLCanvasElement>();
export function logicalSource(scene: Phaser.Scene, key: string): HTMLImageElement | HTMLCanvasElement {
  const src = scene.textures.get(key).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const K = texK(scene, key);
  if (K === 1) return src;
  const hit = logicalCache.get(src);
  if (hit) return hit;
  const lo = downK(nativePixels(scene, key), K);
  const cv = document.createElement('canvas');
  cv.width = lo.width;
  cv.height = lo.height;
  cv.getContext('2d')!.putImageData(lo, 0, 0);
  logicalCache.set(src, cv);
  return cv;
}

/** 輸出（邏輯座標）的某點對回來源（邏輯座標）的哪一點；mirror：水平翻轉過 */
export type LiftMap = (x: number, y: number) => { x: number; y: number; mirror?: boolean } | null;

const lum = (d: Uint8ClampedArray, i: number) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;

/**
 * 邏輯尺寸的合成結果 out 升回 K 倍：
 * - out 透明 → 透明
 * - 對不到來源、或來源那點原本透明（新畫的） → out 的顏色放大成 K×K
 * - 2 倍原圖那個子像素透明 → 透明（保留 2 倍的輪廓）
 * - 顏色沒變 → 用 2 倍原圖的像素
 * - 換過色 → out 的顏色 × 子像素相對整格的明暗
 */
export function liftK(out: Px, srcLo: Px, srcHi: Px, K: number, map: LiftMap = (x, y) => ({ x, y })): ImageData {
  const W = out.width * K;
  const H = out.height * K;
  const res = new ImageData(W, H);
  const o = out.data;
  const r = res.data;
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const oi = (y * out.width + x) * 4;
      if (o[oi + 3] === 0) continue;
      const m = map(x, y);
      const bi = m && m.x >= 0 && m.y >= 0 && m.x < srcLo.width && m.y < srcLo.height ? (m.y * srcLo.width + m.x) * 4 : -1;
      const added = bi < 0 || srcLo.data[bi + 3] === 0;
      const same = !added && o[oi] === srcLo.data[bi] && o[oi + 1] === srcLo.data[bi + 1] && o[oi + 2] === srcLo.data[bi + 2];
      const bl = added ? 0 : lum(srcLo.data, bi);
      for (let v = 0; v < K; v++) {
        for (let u = 0; u < K; u++) {
          const ri = ((y * K + v) * W + x * K + u) * 4;
          if (added) {
            r[ri] = o[oi];
            r[ri + 1] = o[oi + 1];
            r[ri + 2] = o[oi + 2];
            r[ri + 3] = o[oi + 3];
            continue;
          }
          const hx = m!.x * K + (m!.mirror ? K - 1 - u : u);
          const hi = ((m!.y * K + v) * srcHi.width + hx) * 4;
          if (srcHi.data[hi + 3] === 0) continue;
          if (same) {
            r[ri] = srcHi.data[hi];
            r[ri + 1] = srcHi.data[hi + 1];
            r[ri + 2] = srcHi.data[hi + 2];
            r[ri + 3] = srcHi.data[hi + 3];
            continue;
          }
          const k = bl < 8 ? 1 : Math.min(1.6, Math.max(0.55, lum(srcHi.data, hi) / bl));
          r[ri] = Math.min(255, o[oi] * k);
          r[ri + 1] = Math.min(255, o[oi + 1] * k);
          r[ri + 2] = Math.min(255, o[oi + 2] * k);
          r[ri + 3] = o[oi + 3];
        }
      }
    }
  }
  return res;
}

/** 最近鄰放大 K 倍（對不到來源的輸出用） */
export function upK(p: Px, K: number): ImageData {
  const res = new ImageData(p.width * K, p.height * K);
  for (let y = 0; y < res.height; y++) {
    for (let x = 0; x < res.width; x++) {
      const s = (((y / K) | 0) * p.width + ((x / K) | 0)) * 4;
      const d = (y * res.width + x) * 4;
      for (let c = 0; c < 4; c++) res.data[d + c] = p.data[s + c];
    }
  }
  return res;
}

export function canvasOf(img: ImageData): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = img.width;
  cv.height = img.height;
  cv.getContext('2d')!.putImageData(img, 0, 0);
  return cv;
}

export function imageDataOf(cv: HTMLCanvasElement): ImageData {
  return cv.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, cv.width, cv.height);
}

/**
 * K 倍畫布加成貼圖：frames 以邏輯座標給（[名稱, x, y, w, h]），這裡乘 K 再把顯示尺寸縮回邏輯尺寸。
 */
export function addHiResCanvas(
  scene: Phaser.Scene,
  key: string,
  cv: HTMLCanvasElement,
  K: number,
  frames: [string | number, number, number, number, number][],
): Phaser.Textures.CanvasTexture {
  const tex = scene.textures.addCanvas(key, cv)!;
  for (const [n, x, y, w, h] of frames) tex.add(n, 0, x * K, y * K, w * K, h * K);
  shrinkTexture(tex, K);
  return tex;
}

/** 已經縮過的貼圖再加影格（例如爆頭用的 head_N）：給邏輯座標，乘 K 後縮回 */
export function addLogicalFrame(tex: Phaser.Textures.Texture, name: string, sourceIndex: number, x: number, y: number, w: number, h: number, K: number): void {
  const fr = tex.add(name, sourceIndex, x * K, y * K, w * K, h * K);
  if (fr) shrinkTexture(tex, K, [fr]);
}
