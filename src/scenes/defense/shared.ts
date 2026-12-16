// DefenseScene 各分檔共用的常數、型別與波次調整函式。
import type { WaveDef } from '../../data/waves';
import { Barricade } from '../../entities/Barricade';
import type { AmmoType } from '../../data/weapons';
import type { SupplyId } from '../../data/explore';

/** 教學開打前的存檔快照：打完還原，教學不消耗子彈、用品與路障 */
export interface TutorialSnapshot {
  ammo: Record<AmmoType, number>;
  supplies: Record<SupplyId, number>;
  barricadeHp: number;
  baseHp: number;
  buildings: { slot: string; hp: number }[];
}

export const BASE_X = 44;

export const PLAYER_X = 80;

export const BARRICADE_X = 160;

/** 爬一層樓梯要幾秒 */
export const CLIMB_TIME = 0.42;

/**
 * 一道防線：霧屍從 side 那一側來（1 = 右、-1 = 左），先打路障，路障倒了打據點。
 * 多樓層據點每層一道（floor 是第幾層）；沒有路障的那層（頂樓）霧屍直接衝據點。
 */
export interface Front {
  side: 1 | -1;
  barricade?: Barricade;
  floor?: number;
  /** 路障的 x */
  barX: number;
  /** 路障倒了以後霧屍敲的據點邊緣 */
  baseX: number;
}

/**
 * 隻數乘倍率的隨機捨入：期望值等於 count×mul。
 * 直接 Math.round 會讓小組（菁英 1 隻、動物一群 3 隻）在低倍率據點系統性少怪，
 * 整夜總量跟 buildNight 的預算抵銷對不起來（見 data/waves.ts）。
 */
function scaledCount(count: number, mul: number): number {
  const exact = count * mul;
  return Math.max(1, Math.floor(exact) + (Math.random() < exact % 1 ? 1 : 0));
}

/** 雙面據點：每組霧屍數量乘上倍率（兩邊分攤，總量稍多） */
export function scaleNight(night: WaveDef[], mul: number): WaveDef[] {
  return night.map((w) => ({
    ...w,
    groups: w.groups.map((g) => ({ ...g, count: scaledCount(g.count, mul), interval: g.interval / mul })),
  }));
}

/**
 * 窄巷這種單軸據點：只有一個入口好守，所以霧屍更多、更快——
 * 每組數量乘上倍率，平民霧屍有一部分換成跑者。
 */
export function singleLaneNight(night: WaveDef[], single?: { waves: number; runners: number }): WaveDef[] {
  if (!single) return night;
  return night.map((w) => ({
    ...w,
    groups: w.groups.flatMap((g) => {
      const count = scaledCount(g.count, single.waves);
      if (g.enemy !== 'basic') return [{ ...g, count }];
      const runners = Math.round(count * single.runners);
      const out = [{ ...g, count: count - runners, interval: g.interval / single.waves }];
      if (runners > 0) out.push({ ...g, enemy: 'runner', count: runners, interval: (g.interval * 2) / single.waves, startDelay: (g.startDelay ?? 0) + 1 });
      return out;
    }),
  }));
}
