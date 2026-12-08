import Phaser from 'phaser';
import type { RigColors } from '../entities/WeaponRig';
import { addHiResCanvas, texK } from '../render/HiResPixels';

/**
 * 好運姐 128 動作（2026-12-08 定案 A1，見 docs/ai-art/LUCKY128.md）。
 * 原圖在 art/lucky/，tools/art/ai/lucky/export_game.py 匯出成 hires/（128）與 lucky/（64 備用）。
 * 影格 128×128（64 邏輯格）、腳底第 125 列，和新風格阿凱同一個基準：Player 一樣用 origin 63/64。
 * 手臂畫在影格裡；拿槍時 WeaponRig 照舊另畫手臂與槍（開槍動作是下一批）。
 */
export const LUCKY_SHEETS = ['lucky_idle', 'lucky_walk', 'lucky_crouch_walk', 'lucky_hit', 'lucky_death'] as const;

/** 動畫：[每秒格數, repeat] */
const RATES: Record<(typeof LUCKY_SHEETS)[number], [number, number]> = {
  lucky_idle: [4, -1],
  lucky_walk: [7, -1],
  lucky_crouch_walk: [6, -1],
  lucky_hit: [12, 0],
  lucky_death: [8, 0],
};

/** BootScene.preload()：64 備用版（HIRES 開著時同 key 的 128 版已先排進去，這裡會被略過） */
export function loadLuckySheets(load: Phaser.Loader.LoaderPlugin): void {
  for (const k of LUCKY_SHEETS) load.spritesheet(k, `assets/sprites/lucky/${k}.png`, { frameWidth: 64, frameHeight: 64 });
}

/** BootScene.create()：建好動畫 */
export function createLuckyAnims(scene: Phaser.Scene): void {
  for (const k of LUCKY_SHEETS) {
    if (!scene.textures.exists(k) || scene.anims.exists(k)) continue;
    const [frameRate, repeat] = RATES[k];
    scene.anims.create({ key: k, frames: scene.anims.generateFrameNumbers(k, {}), frameRate, repeat });
  }
}

/** 好運姐的 128 動作都載到了嗎 */
export function hasLuckyArt(scene: Phaser.Scene): boolean {
  return LUCKY_SHEETS.every((k) => scene.anims.exists(k));
}

/** 拿槍時 WeaponRig 畫的袖子（豹紋夾克的暗棕）與膚色，取自 lucky_idle 的調色盤 */
export const LUCKY_RIG_COLORS: RigColors = { sleeve: 0x6a4e3c, sleeveHi: 0x976b4d, skin: 0xdaa37e };

/**
 * 好運姐的立繪：待機第 1 格裁成單張貼圖（選角卡、劇情登場格用，它們不指定影格）。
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
  const px = ctx.getImageData(0, 0, S, S).data;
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
