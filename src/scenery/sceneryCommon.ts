// SceneryBuilder 各分檔共用：圖層繪製工具、招牌資料型別與建築尺度常數。
import Phaser from 'phaser';
import { hiResTile } from '../render/HiResAssets';
import { GROUND_Y } from '../config';
import { Painter, canvasTexture } from '../art/Painter';
import type { NightLight } from '../fx/Atmosphere';

export interface Sign {
  x: number;
  y: number;
  text: string;
  color: string;
  size?: number;
  /** 歪掉的招牌，字跟著歪（度） */
  angle?: number;
}

export function layer(scene: Phaser.Scene, key: string, w: number, h: number, y: number, sf: number, depth: number, draw: (p: Painter) => void): void {
  canvasTexture(scene, key, w, h, draw);
  scene.add.image(0, y, key).setOrigin(0).setScrollFactor(sf, 1).setDepth(depth);
}

/** 新風格背景圖（BootScene 載入的 scenery_<name>）：圖存在就用圖，不存在退回程式畫 */
export function sceneryImg(scene: Phaser.Scene, use: boolean, name: string): string | null {
  const key = `scenery_${name}`;
  return use && scene.textures.exists(key) ? key : null;
}

/** 可水平平鋪的背景圖：寬 w、底部對齊 y + 圖高 */
export function tileLayer(scene: Phaser.Scene, key: string, w: number, y: number, sf: number, depth: number): void {
  const h = scene.textures.getFrame(key).height;
  const t = hiResTile(scene, key);
  scene.add.tileSprite(0, y, w, h, t.key).setOrigin(0).setScrollFactor(sf, 1).setDepth(depth).setTileScale(t.scale, t.scale);
}

export const B = GROUND_Y;

/** 比例尺：1 公尺 ≈ 34px（角色 60px = 175cm）。一層樓約 3.2m ≈ 108px，畫面裡只看得到一樓和二樓的下半 */
export const M = 34;

export const FLOOR_H = Math.round(3.2 * M);

/** 鐵捲門：x,y 是左上，openTo 是捲到哪（0 = 全關，1 = 全開） */
export function shutter(p: Painter, x: number, y: number, w: number, h: number, openTo: number): void {
  p.rect(x - 2, y - 8, w + 4, 8, 0x3a3f46);
  p.rect(x - 2, y - 8, w + 4, 1, 0x5a6068);
  p.rect(x, y, w, h, 0x07080a);
  const bottom = y + Math.round(h * (1 - openTo));
  for (let yy = y; yy < bottom; yy += 4) p.rect(x, yy, w, 3, yy % 8 === y % 8 ? 0x7a8088 : 0x6a7078);
  if (bottom < y + h) p.rect(x, bottom, w, 2, 0x4a5058);
  p.rect(x - 3, y, 3, h, 0x2a2e34);
  p.rect(x + w, y, 3, h, 0x2a2e34);
}

/** 冷氣室外機（80×55cm → 28×19） */
export function acUnit(p: Painter, x: number, y: number): void {
  p.box(x, y, 28, 19, 0xb8bcc0);
  p.circle(x + 10, y + 9, 6, 0x6a7076);
  for (let i = 0; i < 3; i++) p.rect(x + 19, y + 4 + i * 4, 6, 1, 0x7a8086);
  p.rect(x + 2, y + 19, 2, 3, 0x5a5e64);
  p.rect(x + 24, y + 19, 2, 3, 0x5a5e64);
}

export interface SignLights {
  glows: NightLight[];
  neon: Phaser.GameObjects.Image[];
}

export function sandbagAt(p: Painter, x: number, y: number): void {
  p.box(x, y, 23, 9, 0x8d7a54, { light: 0.2 });
}

/** 建築底下的人行道邊緣與路緣 */
export function sidewalkTrim(p: Painter, W: number, c = 0x4a4c50): void {
  p.rect(0, B, W, 2, c);
}
