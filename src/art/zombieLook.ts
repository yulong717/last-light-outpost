import type { HsvShift, PantsPattern, ShirtPattern } from '../data/zombies';
import { zombieSeqs } from './frameAnim';

/**
 * 霧屍外觀的純邏輯（不碰 Phaser，方便守門測試）：外觀描述、貼圖 key、動畫規格。
 * 合成實作在 ZombieComposer.ts。
 */

export type HairStyle = 'long' | 'ponytail' | 'bob';

export interface BodyLook {
  skin: HsvShift;
  shirt: number;
  pants: number;
  shirtPattern: ShirtPattern;
  pantsPattern: PantsPattern;
  /** 背包顏色；null 沒有背包 */
  backpack: number | null;
  /** 血跡塊數 */
  blood: number;
  widen: number;
  /** 血跡位置等細節的亂數種子 */
  seed: number;
  /** 底圖；不填用一般霧屍 */
  base?: 'basic' | 'brute';
  /** 頭髮（女性霧屍）；null 用原圖的短髮 */
  hair?: { style: HairStyle; color: number } | null;
  /** 裙子顏色：褲子上半段畫成裙子、膝蓋以下露出腿；null 一般褲子 */
  skirt?: number | null;
}

export function lookKey(l: BodyLook): string {
  return `zb_${[
    l.skin.join(','),
    l.shirt.toString(16),
    l.pants.toString(16),
    l.shirtPattern,
    l.pantsPattern,
    l.backpack === null ? '-' : l.backpack.toString(16),
    l.blood,
    l.widen.toFixed(2),
    l.seed,
    l.hair ? `${l.hair.style}${l.hair.color.toString(16)}` : '-',
    l.skirt == null ? '-' : l.skirt.toString(16),
    ...(l.base && l.base !== 'basic' ? [l.base] : []),
  ].join('_')}`;
}

/** 一張霧屍貼圖該有的動畫規格（守門測試涵蓋所有換色變體 × 底圖格數） */
export interface ZombieAnimSpec {
  suffix: '_walk' | '_attack' | '_death' | '_death_fwd';
  frames: number[];
  frameRate: number;
  repeat: number;
}

export function zombieAnimSpecs(frameCount: number): ZombieAnimSpec[] {
  const original = frameCount >= 69 ? 36 : frameCount >= 51 ? 26 : 15;
  const seqs = zombieSeqs(original);
  const ok = (list: number[]) => list.filter((f) => f < frameCount);
  const specs: ZombieAnimSpec[] = [
    { suffix: '_walk', frames: ok(seqs.walk), frameRate: 18, repeat: -1 },
    { suffix: '_attack', frames: ok(seqs.attack), frameRate: 25, repeat: 0 },
    { suffix: '_death', frames: ok(seqs.death), frameRate: 30, repeat: 0 },
  ];
  // 趴姿起身最後一格是第 35 格：有趴姿格的底圖才有往前撲倒死亡
  if (frameCount > 35) specs.push({ suffix: '_death_fwd', frames: ok(seqs.proneDeath), frameRate: 16, repeat: 0 });
  return specs.filter((s) => s.frames.length > 0);
}
