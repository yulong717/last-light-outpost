import { describe, expect, it } from 'vitest';
import {
  BARRICADE_HP_PER_SCRAP,
  BARRICADE_LEVELS,
  BUILDINGS,
  ECONOMY,
  LAMP,
  buildingMaxHp,
  combineSlows,
  investedCost,
  killScrapMul,
  nightBonusFor,
  refundFor,
  type BuildingKind,
} from '../src/data/buildings';
import { SUPPLY_PRICE } from '../src/data/explore';
import { AMMO, COMPANION_DPS_CAP, companionDps, companionGunFor, fullReloadTime, getFirearm } from '../src/data/weapons';
import { PROFESSIONS } from '../src/data/zombies';

/** 經濟遞減/退款公式（P1）＋無用選項 niche 回歸（P2 第 18 項，試算 tools/balance/niche-options.mjs） */

describe('擊殺廢料遞減', () => {
  it('前 30 隻全額、31–60 半額、61 後四分之一', () => {
    expect(killScrapMul(1)).toBe(1);
    expect(killScrapMul(30)).toBe(1);
    expect(killScrapMul(31)).toBe(0.5);
    expect(killScrapMul(60)).toBe(0.5);
    expect(killScrapMul(61)).toBe(0.25);
    expect(killScrapMul(10000)).toBe(0.25);
  });
  it('遞減單調不增', () => {
    let prev = Infinity;
    for (let i = 1; i <= 200; i++) {
      expect(killScrapMul(i)).toBeLessThanOrEqual(prev);
      prev = killScrapMul(i);
    }
  });
});

describe('守夜獎勵', () => {
  it('完整度 0→基礎、1→基礎＋上限、超出範圍夾住', () => {
    expect(nightBonusFor(0)).toBe(ECONOMY.nightBonusBase);
    expect(nightBonusFor(1)).toBe(ECONOMY.nightBonusBase + ECONOMY.nightBonusIntegrity);
    expect(nightBonusFor(0.5)).toBe(ECONOMY.nightBonusBase + Math.round(ECONOMY.nightBonusIntegrity / 2));
    expect(nightBonusFor(-1)).toBe(nightBonusFor(0));
    expect(nightBonusFor(2)).toBe(nightBonusFor(1));
    // 守得好有差：全滿比倒塌多至少 25
    expect(nightBonusFor(1) - nightBonusFor(0)).toBeGreaterThanOrEqual(25);
  });
});

describe('建造投入與退款', () => {
  it('investedCost：Lv1=造價、升級費 cost×(lv-1)', () => {
    for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
      const c = BUILDINGS[kind].cost;
      expect(investedCost(kind, 1)).toBe(c);
      expect(investedCost(kind, 2)).toBe(c + c);
      expect(investedCost(kind, 3)).toBe(c + c + 2 * c);
    }
  });
  it('refundFor = floor(投入 × 80%)，永遠少於投入、隨等級遞增', () => {
    for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
      let prev = -1;
      for (let lv = 1; lv <= 3; lv++) {
        expect(refundFor(kind, lv)).toBe(Math.floor(investedCost(kind, lv) * ECONOMY.refundRatio));
        expect(refundFor(kind, lv)).toBeLessThan(investedCost(kind, lv));
        expect(refundFor(kind, lv)).toBeGreaterThan(prev);
        prev = refundFor(kind, lv);
      }
    }
    expect(ECONOMY.refundRatio).toBe(0.8);
  });
  it('建築耐久每級 +50%', () => {
    expect(buildingMaxHp('sandbag', 1)).toBe(BUILDINGS.sandbag.hp);
    expect(buildingMaxHp('sandbag', 2)).toBe(Math.round(BUILDINGS.sandbag.hp * 1.5));
    expect(buildingMaxHp('sandbag', 3)).toBe(Math.round(BUILDINGS.sandbag.hp * 2));
  });
});

describe('減速疊加遞減', () => {
  it('無減速=1、單道全額', () => {
    expect(combineSlows([])).toBe(1);
    expect(combineSlows([1, 1])).toBe(1);
    expect(combineSlows([0.68])).toBeCloseTo(0.68);
  });
  it('第二道只吃一部分（比全乘溫和）但仍有邊際價值', () => {
    const two = combineSlows([LAMP.slow[2], LAMP.slow[2]]);
    expect(two).toBeGreaterThan(LAMP.slow[2] * LAMP.slow[2]);
    expect(two).toBeLessThan(LAMP.slow[2] - 0.05);
  });
  it('最強組合不低於下限 0.30', () => {
    expect(combineSlows([LAMP.slow[2], LAMP.slow[2], LAMP.slow[2], 0.45])).toBeGreaterThanOrEqual(0.3 - 1e-9);
  });
});

describe('無用選項 niche（P2 第 18 項回歸）', () => {
  const sustainedDps = (id: string) => {
    const d = getFirearm(id)!;
    return (d.damage * d.pellets * d.magazine) / ((d.magazine - 1) / d.fireRate + fullReloadTime(d, 0));
  };

  it('十字弓：身體一箭放倒囚犯、爆頭一箭放倒腫脹、DPS≥40', () => {
    const bow = getFirearm('crossbow')!;
    expect(bow.damage).toBeGreaterThanOrEqual(PROFESSIONS.prisoner.hp);
    expect(bow.damage * bow.headshotMul).toBeGreaterThanOrEqual(PROFESSIONS.brute.hp);
    expect(sustainedDps('crossbow')).toBeGreaterThanOrEqual(40);
    expect(bow.silent).toBe(true);
    expect(bow.recoverable).toBe(true);
  });

  it('MP5：4 發放倒平民、每殺彈藥最便宜、換彈比 M4 快、移速最高', () => {
    const mp5 = getFirearm('mp5')!;
    const m4 = getFirearm('m4a1')!;
    const shots = Math.ceil(PROFESSIONS.basic.hp / mp5.damage);
    expect(shots).toBeLessThanOrEqual(4);
    expect(shots * (AMMO[mp5.ammo].price / AMMO[mp5.ammo].box)).toBeLessThanOrEqual(0.85);
    expect(fullReloadTime(mp5, 0)).toBeLessThan(fullReloadTime(m4, 0));
    expect(mp5.moveMul).toBeGreaterThan(m4.moveMul);
    expect(sustainedDps('mp5')).toBeLessThan(sustainedDps('m4a1') * 0.85);
  });

  it('高台燈：Lv1 持有成本不到砲塔一半、單燈多買 ≥3 秒', () => {
    const lampHold = BUILDINGS.lamp.cost + ECONOMY.upkeep.lampPerLevel * 3;
    const turretHold = BUILDINGS.turret.cost + ECONOMY.upkeep.turretPerLevel * 3;
    expect(lampHold).toBeLessThan(turretHold / 2);
    const extraSec = ((2 * LAMP.radius[0]) / PROFESSIONS.basic.speed) * (1 / LAMP.slow[0] - 1);
    expect(extraSec).toBeGreaterThanOrEqual(3);
  });

  it('路障升級：溢價（升級費－立即耐久修理價）有界', () => {
    for (let lv = 1; lv < BARRICADE_LEVELS.length; lv++) {
      const delta = BARRICADE_LEVELS[lv].maxHp - BARRICADE_LEVELS[lv - 1].maxHp;
      const premium = BARRICADE_LEVELS[lv - 1].upgradeCost - delta / BARRICADE_HP_PER_SCRAP;
      expect(delta).toBeGreaterThan(0);
      expect(premium).toBeLessThanOrEqual(lv === 1 ? 12 : 28);
    }
  });

  it('醫療包定價不高於開鎖工具', () => {
    expect(SUPPLY_PRICE.medkit).toBeLessThanOrEqual(SUPPLY_PRICE.lockpick);
    expect(45 / SUPPLY_PRICE.medkit).toBeGreaterThanOrEqual(3); // 回復 45 生命
  });

  it('隊員版仍受 P1 類型上限約束（十字弓/MP5）', () => {
    for (const id of ['crossbow', 'mp5']) {
      const d = getFirearm(id)!;
      expect(companionDps(companionGunFor(id))).toBeLessThanOrEqual(COMPANION_DPS_CAP[d.cls] + 0.6);
    }
  });
});
