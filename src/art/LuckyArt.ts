import Phaser from 'phaser';
import type { RigColors } from '../entities/WeaponRig';
import { addHiResCanvas, texK } from '../render/HiResPixels';
import { LUCKY_SEQS } from './frameAnim';
import { cleanPortraitSpecks } from './portraitSpecks';

export { cleanPortraitSpecks } from './portraitSpecks';

/**
 * 好運姐 128 動作（2026-12-08 定案 A1，見 docs/ai-art/LUCKY128.md）。
 * 原圖在 art/lucky/，tools/art/ai/lucky/export_game.py 匯出成 hires/（128）與 lucky/（64 備用）。
 * 影格 128×128（64 邏輯格）、腳底第 125 列，和新風格阿凱同一個基準：Player 一樣用 origin 63/64。
 * 手臂、左輪、刀都畫在影格裡：站著拿槍時用 lucky_gun／lucky_gun_walk，WeaponRig 不畫手臂與槍，
 * 只借用影格量好的槍口位置（LUCKY_MUZZLE）發射子彈、放火光。
 */
export const LUCKY_SHEETS = [
  'lucky_idle',
  'lucky_walk',
  'lucky_crouch_walk',
  'lucky_hit',
  'lucky_death',
  'lucky_hide',
  'lucky_stab',
  'lucky_gun',
  'lucky_gun_walk',
] as const;
export type LuckySheet = (typeof LUCKY_SHEETS)[number];

/** 動畫：[每秒格數, repeat] */
const RATES: Record<LuckySheet, [number, number]> = {
  lucky_idle: [8, -1],
  lucky_walk: [21, -1],
  lucky_crouch_walk: [18, -1],
  lucky_hit: [24, 0],
  lucky_death: [20, 0],
  lucky_hide: [17, 0],
  lucky_stab: [24, 0],
  lucky_gun: [4, 0],
  lucky_gun_walk: [21, -1],
};

/**
 * 槍口在 128 影格裡的位置（tools/art/ai/lucky/compose_actions.py 量的，原始資料 art/lucky/lucky_gun.json）。
 * lucky_gun：瞄準、後座、換彈 ×2（換彈時不會開槍，沿用瞄準格）；lucky_gun_walk：4 格手臂都一樣高。
 */
const LUCKY_MUZZLE: Partial<Record<LuckySheet, [number, number][]>> = {
  lucky_gun: [[126, 35], [118, 11], [126, 35], [126, 35]],
  lucky_gun_walk: [[126, 39], [126, 39], [126, 39], [126, 39]],
};

/** 正在播的單次動作（躲進／出櫃子、背刺）：frames 依序播完就結束（躲著時 Player 自己停在縮起來那格） */
export interface LuckyAct {
  key: LuckySheet;
  frames: number[];
  fps: number;
  t: number;
}

/** 躲進櫃子（開門→跨進去→鑽進去→縮起來）；出來就倒著播 */
export const luckyHideAct = (out: boolean): LuckyAct => ({ key: 'lucky_hide', frames: out ? [...LUCKY_SEQS.lucky_hide].reverse() : LUCKY_SEQS.lucky_hide, fps: 17, t: 0 });
/** 背刺（暗殺）：壓低→高舉→刺下→收刀 */
export const luckyStabAct = (): LuckyAct => ({ key: 'lucky_stab', frames: [0, 4, 5, 1, 6, 7, 2, 2, 8, 9, 3], fps: 26, t: 0 });

export function luckyActFrame(a: LuckyAct): number {
  return a.frames[Math.min(a.frames.length - 1, Math.floor(a.t * a.fps))];
}

export function luckyActDone(a: LuckyAct): boolean {
  return a.t >= a.frames.length / a.fps;
}

/** 近戰（刀）用背刺那組格：ready＝收刀站著（-1＝走路中，播一般走路），起手 0→1、出手 2、收招 2→3 */
export function luckyMeleeFrame(phase: string, k: number): number {
  if (phase === 'ready') return -1;
  // 補幀序列 0,4,5,1（起手）→ 6,7,2（出手，2 是命中格）→ 8,9,3（收招）
  if (phase === 'windup') return k < 0.3 ? 0 : k < 0.55 ? 4 : k < 0.8 ? 5 : 1;
  if (phase === 'active') return k < 0.35 ? 6 : k < 0.6 ? 7 : 2;
  return k < 0.35 ? 8 : k < 0.7 ? 9 : 3;
}

/** 目前這張持槍影格的槍口世界座標（不是持槍格就回 null） */
export function luckyMuzzle(s: Phaser.GameObjects.Sprite, facing: number): { x: number; y: number } | null {
  const tab = LUCKY_MUZZLE[s.texture.key as LuckySheet];
  if (!tab) return null;
  const idx = Number(s.frame.name);
  const m = tab[Number.isFinite(idx) ? Math.min(tab.length - 1, Math.max(0, idx)) : 0];
  const fx = facing < 0 ? 127 - m[0] : m[0];
  return {
    x: s.x + ((fx + 0.5) / 128 - s.originX) * s.displayWidth,
    y: s.y + ((m[1] + 0.5) / 128 - s.originY) * s.displayHeight,
  };
}

/** BootScene.preload()：64 備用版（HIRES 開著時同 key 的 128 版已先排進去，這裡會被略過） */
export function loadLuckySheets(load: Phaser.Loader.LoaderPlugin): void {
  for (const k of LUCKY_SHEETS) load.spritesheet(k, `assets/sprites/lucky/${k}.png`, { frameWidth: 64, frameHeight: 64 });
}

/** BootScene.create()：建好動畫 */
export function createLuckyAnims(scene: Phaser.Scene): void {
  for (const k of LUCKY_SHEETS) {
    if (!scene.textures.exists(k) || scene.anims.exists(k)) continue;
    const [frameRate, repeat] = RATES[k];
    const total = scene.textures.get(k).frameTotal - 1;
    const seq = (LUCKY_SEQS[k] ?? [0, 1, 2, 3]).filter((f) => f < total);
    scene.anims.create({ key: k, frames: seq.map((frame) => ({ key: k, frame })), frameRate, repeat });
  }
}

/** 好運姐的 128 動作都載到了嗎 */
export function hasLuckyArt(scene: Phaser.Scene): boolean {
  return LUCKY_SHEETS.every((k) => scene.anims.exists(k));
}

/** 拿槍時 WeaponRig 畫的袖子（豹紋夾克的暗棕）與膚色，取自 lucky_idle 的調色盤 */
export const LUCKY_RIG_COLORS: RigColors = { sleeve: 0x6a4e3c, sleeveHi: 0x976b4d, skin: 0xdaa37e };

/**
 * 好運姐的立繪：待機第 1 格（char168 影格表）裁成單張貼圖（選角卡、劇情登場格用，它們不指定影格）。
 * 和阿凱的立繪一樣保留 64 邏輯格的底邊，上緣與左右裁到內容。
 */
export function ensureLuckyPortrait(scene: Phaser.Scene): string | null {
  const key = 'hero_lucky_new';
  if (scene.textures.exists(key)) return key;
  const base = 'lucky_idle';
  if (!scene.textures.exists(base) || scene.textures.get(base).frameTotal < 3) return null;
  const K = texK(scene, base);
  const f0 = scene.textures.get(base).get(0);
  const S = 64 * K;
  const tmp = document.createElement('canvas');
  tmp.width = S;
  tmp.height = S;
  const ctx = tmp.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scene.textures.get(base).getSourceImage() as CanvasImageSource, f0.cutX, f0.cutY, S, S, 0, 0, S, S);
  const img = ctx.getImageData(0, 0, S, S);
  cleanPortraitSpecks(img.data, S, S);
  ctx.putImageData(img, 0, 0);
  const px = img.data;
  let top = S;
  let ext = 0;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      if (px[(y * S + x) * 4 + 3] === 0) continue;
      if (y < top) top = y;
      ext = Math.max(ext, Math.abs(x + 0.5 - S / 2));
    }
  if (top >= S) return null;
  const half = Math.min(32, Math.ceil(ext / K) + 1);
  const ty = Math.max(0, Math.floor(top / K) - 1);
  const w = half * 2;
  const h = 64 - ty;
  const cv = document.createElement('canvas');
  cv.width = w * K;
  cv.height = h * K;
  const out = cv.getContext('2d')!;
  out.imageSmoothingEnabled = false;
  out.drawImage(tmp, S / 2 - half * K, ty * K, w * K, h * K, 0, 0, w * K, h * K);
  addHiResCanvas(scene, key, cv, K, [[0, 0, 0, w, h]]);
  return key;
}
