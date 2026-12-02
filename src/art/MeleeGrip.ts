import Phaser from 'phaser';
import { PAD, weaponArt } from './WeaponArt';
import { addHiResCanvas, nativePixels, texK } from '../render/HiResPixels';

/**
 * 近戰「空手握姿＋武器圖疊在手上」。
 *
 * 角色只畫 3 種握法的招式（手握拳、手上沒有東西），每格記下手的位置與武器該指的角度；
 * 遊戲執行時把武器圖轉到那個角度、握把對準手，疊在角色上。新增近戰武器只要一張側面圖。
 *
 * 握姿影格表：public/assets/sprites/grip/<hero>_grip_<archetype>.png（64×64 一格，腳底第 62 列）
 * 握把資料：同名 .json，frames[i] = { hand: [x, y], angle }，angle 是面向右時從手指向武器尖端的角度
 * （度，0 = 正右、順時針為正，螢幕 y 向下）。
 *
 * 像素圖即時旋轉會糊，所以每把武器先預轉 ROT_STEPS 個固定角度，執行時挑最接近的一格。
 */

export type GripArchetype = 'stab' | 'chop' | 'swing';

/** 每把近戰武器用哪一種握法 */
export const GRIP_OF: Record<string, GripArchetype> = {
  knife: 'stab',
  machete: 'chop',
  bat: 'swing',
  axe: 'swing',
  katana: 'swing',
};

/** 有握姿影格的角色（BootScene 依這張表載入；空的就全部走舊流程） */
export const GRIP_SHEETS: { hero: string; archetypes: GripArchetype[] }[] = [{ hero: 'akai', archetypes: ['swing', 'stab', 'chop'] }];

export interface GripFrame {
  hand: [number, number];
  angle: number;
}

export interface GripSheet {
  frameWidth: number;
  frameHeight: number;
  /** 腳底在第幾列（0 起算） */
  footRow: number;
  frames: GripFrame[];
}

/** 預轉角度數：16 格 = 每 22.5 度一格 */
export const ROT_STEPS = 16;

export const gripKey = (hero: string, arch: GripArchetype): string => `${hero}_grip_${arch}`;
export const gripDataKey = (hero: string, arch: GripArchetype): string => `${gripKey(hero, arch)}_data`;

export function gripSheet(scene: Phaser.Scene, hero: string, arch: GripArchetype): GripSheet | null {
  if (!scene.textures.exists(gripKey(hero, arch))) return null;
  const d = scene.cache.json.get(gripDataKey(hero, arch)) as GripSheet | undefined;
  return d?.frames?.length ? d : null;
}

export interface RotatedWeapon {
  key: string;
  /** 每格寬高（正方形），握把在正中央 */
  size: number;
}

const rotated = new Map<string, RotatedWeapon>();

/**
 * 把 wpn_<id>_body 以握把為中心預轉 ROT_STEPS 個角度，存成 wpn_<id>_rot（橫排，每格同尺寸、握把在中心）。
 * 用最近鄰取樣，不產生新顏色。
 */
export function rotatedWeapon(scene: Phaser.Scene, id: string): RotatedWeapon | null {
  const hit = rotated.get(id);
  if (hit && scene.textures.exists(hit.key)) return hit;
  const art = weaponArt(id);
  const srcKey = `wpn_${id}_body`;
  if (!art || !scene.textures.exists(srcKey)) return null;
  // 2 倍武器圖（128 試做）：在 2 倍像素上旋轉，影格顯示尺寸照舊
  const K = texK(scene, srcKey);
  if (K !== 1) return rotatedWeaponK(scene, id, srcKey, art.w, art.h, art.map.grip, K);
  const src = scene.textures.get(srcKey).getSourceImage() as HTMLCanvasElement | HTMLImageElement;
  const sw = art.w;
  const sh = art.h;
  const c0 = document.createElement('canvas');
  c0.width = sw;
  c0.height = sh;
  const ctx0 = c0.getContext('2d')!;
  ctx0.drawImage(src, 0, 0);
  const sp = ctx0.getImageData(0, 0, sw, sh).data;
  const gx = art.map.grip[0] + PAD;
  const gy = art.map.grip[1] + PAD;
  // 握把到最遠角落的距離 = 預轉格的半徑
  const R = Math.ceil(Math.max(Math.hypot(gx, gy), Math.hypot(sw - gx, gy), Math.hypot(gx, sh - gy), Math.hypot(sw - gx, sh - gy))) + 1;
  const size = R * 2 + 1;
  const key = `wpn_${id}_rot`;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, size * ROT_STEPS, size);
  if (!tex) return null;
  const ctx = tex.getContext();
  const out = ctx.createImageData(size * ROT_STEPS, size);
  for (let i = 0; i < ROT_STEPS; i++) {
    const a = (i / ROT_STEPS) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // 目標格中心相對握把的位移，反轉回原圖座標
        const dx = x - R;
        const dy = y - R;
        const ux = Math.round(dx * ca + dy * sa + gx);
        const uy = Math.round(-dx * sa + dy * ca + gy);
        if (ux < 0 || uy < 0 || ux >= sw || uy >= sh) continue;
        const si = (uy * sw + ux) * 4;
        if (sp[si + 3] === 0) continue;
        const di = (y * size * ROT_STEPS + i * size + x) * 4;
        out.data[di] = sp[si];
        out.data[di + 1] = sp[si + 1];
        out.data[di + 2] = sp[si + 2];
        out.data[di + 3] = sp[si + 3];
      }
    }
  }
  ctx.putImageData(out, 0, 0);
  tex.refresh();
  for (let i = 0; i < ROT_STEPS; i++) tex.add(i, 0, i * size, 0, size, size);
  const r = { key, size };
  rotated.set(id, r);
  return r;
}

function rotatedWeaponK(scene: Phaser.Scene, id: string, srcKey: string, sw: number, sh: number, grip: number[], K: number): RotatedWeapon | null {
  const hi = nativePixels(scene, srcKey);
  const sp = hi.data;
  const gx = grip[0] + PAD;
  const gy = grip[1] + PAD;
  const R = Math.ceil(Math.max(Math.hypot(gx, gy), Math.hypot(sw - gx, gy), Math.hypot(gx, sh - gy), Math.hypot(sw - gx, sh - gy))) + 1;
  const size = R * 2 + 1;
  const SK = size * K;
  const key = `wpn_${id}_rot`;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const cv = document.createElement('canvas');
  cv.width = SK * ROT_STEPS;
  cv.height = SK;
  const ctx = cv.getContext('2d')!;
  const out = ctx.createImageData(cv.width, SK);
  for (let i = 0; i < ROT_STEPS; i++) {
    const a = (i / ROT_STEPS) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let y = 0; y < SK; y++) {
      for (let x = 0; x < SK; x++) {
        // 子像素中心相對握把像素中心的位移（邏輯像素）
        const dx = (x + 0.5) / K - (R + 0.5);
        const dy = (y + 0.5) / K - (R + 0.5);
        const ux = Math.floor((dx * ca + dy * sa + gx + 0.5) * K);
        const uy = Math.floor((-dx * sa + dy * ca + gy + 0.5) * K);
        if (ux < 0 || uy < 0 || ux >= hi.width || uy >= hi.height) continue;
        const si = (uy * hi.width + ux) * 4;
        if (sp[si + 3] === 0) continue;
        const di = (y * cv.width + i * SK + x) * 4;
        for (let c = 0; c < 4; c++) out.data[di + c] = sp[si + c];
      }
    }
  }
  ctx.putImageData(out, 0, 0);
  addHiResCanvas(scene, key, cv, K, Array.from({ length: ROT_STEPS }, (_, i) => [i, i * size, 0, size, size] as [number, number, number, number, number]));
  const r = { key, size };
  rotated.set(id, r);
  return r;
}

/** 角度（度，順時針）→ 最接近的預轉格 */
export function rotFrame(angleDeg: number): number {
  const step = 360 / ROT_STEPS;
  return ((Math.round(angleDeg / step) % ROT_STEPS) + ROT_STEPS) % ROT_STEPS;
}

/** 世界座標下的握把：手的位置、武器指向（面向右的角度）、角色朝向 */
export interface GripAnchor {
  x: number;
  y: number;
  angle: number;
  facing: number;
  scale: number;
}
