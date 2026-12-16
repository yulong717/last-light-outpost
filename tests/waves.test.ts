import { describe, expect, it } from 'vitest';
import {
  NIGHT_BUDGET,
  NIGHT_ONE,
  buildNight,
  expectedMutationThreat,
  nightBudget,
  outpostThreatMul,
  squadScale,
  type WaveDef,
} from '../src/data/waves';
import { PROFESSIONS } from '../src/data/zombies';

/** 難度預算曲線：日增幅 15–25%、第一夜手調、實際生成貼近預算。試算見 tools/balance/night-curve.mjs */

/** 固定種子亂數（mulberry32），讓生成可重現 */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nightThreat(waves: WaveDef[], day: number): number {
  const mut = expectedMutationThreat(day);
  return waves.flatMap((w) => w.groups).reduce((a, g) => a + g.count * (PROFESSIONS[g.enemy].threat + mut), 0);
}

describe('整夜預算曲線', () => {
  it('成長率在 15–25% 之間', () => {
    expect(NIGHT_BUDGET.growth).toBeGreaterThanOrEqual(1.15);
    expect(NIGHT_BUDGET.growth).toBeLessThanOrEqual(1.25);
  });

  it('第 2–10 天每日增幅 15–25%（同隊伍、同據點）', () => {
    for (let day = 3; day <= 10; day++) {
      const ratio = nightBudget(day, 3, 1) / nightBudget(day - 1, 3, 1);
      expect(ratio, `day ${day}`).toBeGreaterThanOrEqual(1.15);
      expect(ratio, `day ${day}`).toBeLessThanOrEqual(1.25);
    }
  });

  it('隊伍倍率：單人溫和、三人以上全額、單調遞增', () => {
    expect(squadScale(0)).toBeCloseTo(0.6);
    expect(squadScale(1)).toBeGreaterThan(squadScale(0));
    expect(squadScale(2)).toBeGreaterThan(squadScale(1));
    expect(squadScale(3)).toBe(1);
    expect(squadScale(6)).toBe(1);
    expect(nightBudget(5, 0, 1)).toBeLessThan(nightBudget(5, 3, 1));
  });

  it('據點倍率只以平方根計入有效威脅', () => {
    expect(outpostThreatMul(1)).toBe(1);
    expect(outpostThreatMul(1.45)).toBeCloseTo(Math.sqrt(1.45));
    expect(outpostThreatMul(1.45)).toBeLessThan(1.45);
    expect(outpostThreatMul(0.5)).toBe(1); // 低於 1 不反向放大
  });

  it('變異期望威脅非負且隨天數上升', () => {
    expect(expectedMutationThreat(1)).toBeGreaterThanOrEqual(0);
    expect(expectedMutationThreat(8)).toBeGreaterThan(expectedMutationThreat(2));
  });
});

describe('第一夜手調波次', () => {
  it('firstNight 或 day<=1 一律用 NIGHT_ONE', () => {
    expect(buildNight(2, rng(1), 0, true)).toBe(NIGHT_ONE);
    expect(buildNight(1, rng(1), 3, false)).toBe(NIGHT_ONE);
  });

  it('威脅溫和、沒有重型霧屍、最後一波是屍潮', () => {
    const threat = NIGHT_ONE.flatMap((w) => w.groups).reduce((a, g) => a + g.count * PROFESSIONS[g.enemy].threat, 0);
    expect(threat).toBeGreaterThanOrEqual(40);
    expect(threat).toBeLessThanOrEqual(65);
    for (const g of NIGHT_ONE.flatMap((w) => w.groups)) {
      expect(PROFESSIONS[g.enemy], g.enemy).toBeDefined();
      expect(PROFESSIONS[g.enemy].threat).toBeLessThan(5);
      expect(g.count).toBeGreaterThan(0);
    }
    expect(NIGHT_ONE[NIGHT_ONE.length - 1].horde).toBe(true);
  });

  it('第一夜之後不跳升：第 3 天一人隊預算在第一夜威脅的 1–2 倍', () => {
    const threat = NIGHT_ONE.flatMap((w) => w.groups).reduce((a, g) => a + g.count * PROFESSIONS[g.enemy].threat, 0);
    const ratio = nightBudget(3, 1, 1) / threat;
    expect(ratio).toBeGreaterThan(1);
    expect(ratio).toBeLessThan(2);
  });
});

describe('buildNight 生成', () => {
  it('同種子可重現', () => {
    expect(buildNight(5, rng(42), 3)).toEqual(buildNight(5, rng(42), 3));
  });

  it('實際威脅（含變異期望）貼近預算（平均誤差 <15%）', () => {
    for (const day of [2, 4, 6, 8]) {
      let sum = 0;
      const runs = 60;
      for (let i = 0; i < runs; i++) sum += nightThreat(buildNight(day, rng(day * 1000 + i), 3, false, 1), day) / runs;
      const budget = nightBudget(day, 3, 1);
      expect(Math.abs(sum / budget - 1), `day ${day}: 實際 ${sum.toFixed(0)} vs 預算 ${budget.toFixed(0)}`).toBeLessThan(0.15);
    }
  });

  it('結構：最後一波屍潮、每組敵人合法、最後一波有菁英', () => {
    for (const day of [3, 5, 7]) {
      const night = buildNight(day, rng(day * 7), 3, false, 1);
      expect(night.length).toBeGreaterThanOrEqual(3);
      expect(night[night.length - 1].horde).toBe(true);
      for (const w of night) {
        expect(w.groups.length).toBeGreaterThan(0);
        for (const g of w.groups) {
          expect(PROFESSIONS[g.enemy], g.enemy).toBeDefined();
          expect(g.count).toBeGreaterThan(0);
          expect(g.interval).toBeGreaterThan(0);
        }
      }
      const last = night[night.length - 1];
      expect(last.groups.some((g) => PROFESSIONS[g.enemy].threat >= 5)).toBe(true);
      expect(last.groups.some((g) => g.enemy === 'sprinter')).toBe(true);
    }
  });

  it('高倍率據點：預算先除掉數量倍率（淨威脅只剩平方根）', () => {
    // buildNight 的總量 = nightBudget / waveMul；DefenseScene 之後把隻數乘回 waveMul
    const day = 5;
    let sum = 0;
    const runs = 60;
    for (let i = 0; i < runs; i++) sum += nightThreat(buildNight(day, rng(9000 + i), 3, false, 1.45), day) / runs;
    const expected = nightBudget(day, 3, 1.45) / 1.45;
    expect(Math.abs(sum / expected - 1)).toBeLessThan(0.15);
  });
});
