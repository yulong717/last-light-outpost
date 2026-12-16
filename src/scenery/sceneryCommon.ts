// SceneryBuilder 各分檔共用：圖層繪製工具、招牌資料型別與建築尺度常數。
import Phaser from 'phaser';
import { hiResTile, isHiRes } from '../render/HiResAssets';
import { GROUND_Y } from '../config';
import { Painter, canvasTexture, selout, tone, type PostOpts } from '../art/Painter';
import { sandbag } from '../art/PropArt';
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

export function layer(scene: Phaser.Scene, key: string, w: number, h: number, y: number, sf: number, depth: number, draw: (p: Painter) => void, post: PostOpts = {}): void {
  canvasTexture(scene, key, w, h, draw, key, { detail: true, ...post });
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
  // 程式繪製的 2 倍貼圖沒有 __full 副本（載入的 scenery 圖由 applyHiResAssets 補）：平鋪前補上，
  // 否則 TileSprite 只會複製縮過影格的左上 1/4
  if (isHiRes(scene, key) && !scene.textures.exists(`${key}__full`))
    scene.textures.addImage(`${key}__full`, scene.textures.get(key).getSourceImage() as HTMLImageElement);
  const t = hiResTile(scene, key);
  scene.add.tileSprite(0, y, w, h, t.key).setOrigin(0).setScrollFactor(sf, 1).setDepth(depth).setTileScale(t.scale, t.scale);
}

export const B = GROUND_Y;

/** 比例尺：1 公尺 = 32px（成人 56px ≈ 175cm，ART_STYLE_SPEC §2）。一層樓約 3.2m ≈ 102px，畫面裡只看得到一樓和二樓的下半 */
export const M = 32;

export const FLOOR_H = Math.round(3.2 * M);

/** 鐵捲門：x,y 是左上，openTo 是捲到哪（0 = 全關，1 = 全開） */
export function shutter(p: Painter, x: number, y: number, w: number, h: number, openTo: number): void {
  p.box(x - 2, y - 8, w + 4, 8, 0x3a3f46);
  p.rect(x, y, w, h, 0x07080a);
  const bottom = y + Math.round(h * (1 - openTo));
  for (let yy = y; yy < bottom; yy += 4) {
    const c = yy % 8 === y % 8 ? 0x7a8088 : 0x6a7078;
    p.rect(x, yy, w, 3, c);
    p.rect(x, yy, 2, 3, tone(c, 0.2)); // 左亮
    p.rect(x + w - 2, yy, 2, 3, tone(c, -0.28)); // 右暗
  }
  if (bottom < y + h) p.rect(x, bottom, w, 2, 0x4a5058);
  p.rect(x - 3, y, 3, h, 0x363c44);
  p.rect(x - 3, y, 1, h, 0x4a5058);
  p.rect(x + w, y, 3, h, 0x22262c);
}

/** 冷氣室外機（80×55cm → 26×18） */
export function acUnit(p: Painter, x: number, y: number): void {
  p.box(x, y, 26, 18, 0xb0b4b8);
  p.circle(x + 9, y + 9, 6, 0x6a7076);
  p.circle(x + 9, y + 9, 4, 0x565c62);
  for (let i = 0; i < 3; i++) p.rect(x + 18, y + 4 + i * 4, 6, 1, 0x7a8086);
  p.rect(x + 2, y + 18, 2, 3, 0x5a5e64);
  p.rect(x + 22, y + 18, 2, 3, 0x4a4e54);
}

export interface SignLights {
  glows: NightLight[];
  neon: Phaser.GameObjects.Image[];
}

/** 場景沙包：和建造沙包、PropArt 沙包牆同一種畫法（PropArt.sandbag） */
export function sandbagAt(p: Painter, x: number, y: number): void {
  sandbag(p, x, y, 22, 8);
}

/** 建築底下的人行道邊緣與路緣 */
export function sidewalkTrim(p: Painter, W: number, c = 0x4a4c50): void {
  p.rect(0, B, W, 1, tone(c, 0.18));
  p.rect(0, B + 1, W, 1, selout(c, true));
}
