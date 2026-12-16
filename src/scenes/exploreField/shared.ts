// ExploreFieldScene 各分檔共用的常數與型別。
import Phaser from 'phaser';
import type { CrewMember } from '../../data/companions';
import type { FirearmDef } from '../../data/weapons';
import { Zombie } from '../../entities/Zombie';

export const FIELD_W = 960;

/** 單軸模式鏡頭拉近的倍率：上下不留大片空白，人和場景放大 */
export const SINGLE_ZOOM = 1.5;

/** 單軸模式畫面中心的 y（世界座標）：上緣切在天花板下、下緣留一點地板 */
export const SINGLE_VIEW_CY = 226;

/**
 * 單軸模式的縱深壓縮：整片背景（牆、立面、天空）往下推，後牆貼近走道，
 * 前面再加一排近景剪影——像窄走廊、窄巷，和 2.5D 的寬闊場地分得出來。
 */
export const SINGLE_DEPTH_SHIFT = 46;

/** 潛入：霧屍基本視野 */
export const VISION = 120;

export const VISION_DY = 30;

/** 背後多近可以暗殺 */
export const TAKEDOWN_X = 28;

export const TAKEDOWN_Y = 12;

/** 潛入關卡裡還沒被驚動的霧屍：來回巡邏、停下、轉頭 */
export interface Sleeper {
  z: Zombie;
  minX: number;
  maxX: number;
  dir: 1 | -1;
  pause: number;
  /** 警覺 0..1，滿了就發現主角 */
  alert: number;
  icon: Phaser.GameObjects.Text;
  cone: Phaser.GameObjects.Graphics;
  /** 空手從背後撞昏：還要昏幾秒（昏著看不到人） */
  out?: number;
  /** 撞昏過一次：醒來後有防備，不能再撞 */
  dazed?: boolean;
}

/** 空手撞昏：昏幾秒、醒來時的警覺 */
export const KNOCKOUT = { secs: 7, wakeAlert: 0.35 };

export interface Follower {
  m: CrewMember;
  img: Phaser.GameObjects.Image;
  ox: number;
  oy: number;
  x: number;
  y: number;
  cd: number;
  down: boolean;
  /** 守住指令（馬克篇 G）：守在這個位置，不跟著主角 */
  holdX?: number;
  holdY?: number;
}

export function shellKey(def: FirearmDef): string {
  return def.ammo === '12ga' ? 'shell_12ga' : def.ammo === '556' || def.ammo === '762' ? 'shell_rifle' : 'shell_pistol';
}
