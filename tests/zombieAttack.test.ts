import { describe, expect, it } from 'vitest';
import { HitstopCore } from '../src/feel/Hitstop';
import {
  ZOMBIE_HITSTOP_TABLE,
  ZOMBIE_LUNGE_PEAK,
  classifyZombieAttack,
  zombieAttackAnimRate,
  zombieFollowCurve,
  zombieFollowDur,
  zombieHitstopSpec,
  zombieWindupPose,
  zombieWindupTremble,
} from '../src/entities/zombieAttackFeel';

/**
 * 霧屍攻擊加強守門測試（批次3）：分類、命中頓幀參數、蓄力／跟隨
 * 非等速 timing 對齊攻擊間隔、取最長不疊加。
 * 規格：一般60ms、跑屍50、巨屍90、動物50；不改傷害／攻速／擊退。
 */
describe('霧屍攻擊分類', () => {
  it('動物看 body：屍犬／屍鴉／屍熊都是 animal', () => {
    expect(classifyZombieAttack('dog', 'dog')).toBe('animal');
    expect(classifyZombieAttack('crow', 'crow')).toBe('animal');
    expect(classifyZombieAttack('bear', 'bear')).toBe('animal');
  });

  it('巨屍看底圖 base=brute；跑屍含狂奔屍', () => {
    expect(classifyZombieAttack('human', 'brute', 'brute')).toBe('brute');
    expect(classifyZombieAttack('human', 'runner')).toBe('runner');
    expect(classifyZombieAttack('human', 'sprinter')).toBe('runner');
  });

  it('職業變體（工人／警察／護理師／消防員／囚犯／士兵／平民）都是一般', () => {
    for (const id of ['basic', 'worker', 'police', 'nurse', 'firefighter', 'prisoner', 'soldier']) {
      expect(classifyZombieAttack('human', id)).toBe('normal');
    }
  });
});

describe('霧屍命中頓幀參數', () => {
  it('一般60、跑屍50、巨屍90、動物50；閃白同時長', () => {
    expect(zombieHitstopSpec('normal')).toMatchObject({ ms: 60, shakePx: 1, flashMs: 60 });
    expect(zombieHitstopSpec('runner')).toMatchObject({ ms: 50, shakePx: 1, flashMs: 50 });
    expect(zombieHitstopSpec('brute')).toMatchObject({ ms: 90, shakePx: 2, flashMs: 90 });
    expect(zombieHitstopSpec('animal')).toMatchObject({ ms: 50, shakePx: 1, flashMs: 50 });
    for (const spec of Object.values(ZOMBIE_HITSTOP_TABLE)) expect(spec.flashMs).toBe(spec.ms);
  });

  it('多隻同時命中同一受擊者取最長、不疊加（巨屍90 蓋過一般60）', () => {
    const core = new HitstopCore();
    const player = {};
    const z1 = {};
    const z2 = {};
    core.trigger(0, zombieHitstopSpec('normal'), [z1, player]);
    core.trigger(10, zombieHitstopSpec('brute'), [z2, player]);
    // 玩家凍到 max(60, 10+90)=100，不是 60+90 疊加
    expect(core.remaining(player, 10)).toBe(90);
    expect(core.isFrozen(player, 99)).toBe(true);
    expect(core.isFrozen(player, 100)).toBe(false);
    // 攻擊者各自凍自己的時長
    expect(core.remaining(z1, 10)).toBe(50);
    expect(core.remaining(z2, 10)).toBe(90);
  });

  it('頓幀不延長攻擊間隔：attackTimer 照真實時間走', () => {
    // 模擬 attack()：間隔 1.0s、前搖 0.3s，命中凍 60ms；
    // 下一次出手時刻仍是間隔到期，凍結只停呈現（zombieAI 不扣 attackTimer）
    const interval = 1.0;
    const windup = 0.3;
    let attackTimer = 0;
    let nextStrikeAt = -1;
    for (let t = 0; t <= 2000; t += 10) {
      attackTimer += 0.01; // 真實 dt，頓幀期間也照走
      if (attackTimer >= interval - windup && nextStrikeAt < 0) nextStrikeAt = t + windup * 1000;
    }
    expect(nextStrikeAt).toBeLessThanOrEqual(1000); // 間隔到期就出手，不是被頓幀推到 1060
    expect(nextStrikeAt).toBeGreaterThan(940);
  });
});

describe('蓄力非等速曲線', () => {
  it('慢仰 → 停頓 → 蓄滿：起訖正確、單調不減', () => {
    expect(zombieWindupPose(0)).toBe(0);
    expect(zombieWindupPose(1)).toBeCloseTo(1);
    let prev = 0;
    for (let k = 0; k <= 1.001; k += 0.05) {
      const v = zombieWindupPose(k);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });

  it('前半段就仰到大半、停頓段幾乎不動（讀得出要咬了）', () => {
    expect(zombieWindupPose(0.55)).toBeCloseTo(0.7);
    // 停頓段 0.55→0.85 只加深 0.12，遠慢於起手段
    expect(zombieWindupPose(0.85) - zombieWindupPose(0.55)).toBeCloseTo(0.12);
    expect(zombieWindupPose(0.55) - zombieWindupPose(0)).toBeGreaterThan(0.6);
  });

  it('抖動只在停頓段、巨屍最明顯、蓄滿收掉', () => {
    expect(zombieWindupTremble(0.2, 'normal')).toBe(0);
    expect(zombieWindupTremble(0.7, 'brute')).toBeGreaterThan(zombieWindupTremble(0.7, 'normal'));
    expect(zombieWindupTremble(0.7, 'normal')).toBeGreaterThan(zombieWindupTremble(0.7, 'runner'));
    expect(zombieWindupTremble(0.99, 'brute')).toBe(0);
  });
});

describe('跟隨收招 timing', () => {
  it('收招長度對齊攻擊間隔：跑屍快、巨屍慢，夾在 0.18–0.34s', () => {
    expect(zombieFollowDur(0.6)).toBeCloseTo(0.192); // 跑屍間隔 0.6
    expect(zombieFollowDur(1.0)).toBeCloseTo(0.32); // 一般 1.0
    expect(zombieFollowDur(1.6)).toBe(0.34); // 巨屍 1.6 夾上限
    expect(zombieFollowDur(0.55)).toBe(0.18); // 屍犬 0.55 夾下限
    expect(zombieFollowDur(2.0)).toBe(0.34); // 屍熊 2.0
  });

  it('過衝曲線：快速到峰值、停住微沉、緩出歸零', () => {
    expect(zombieFollowCurve(0)).toBe(0);
    expect(zombieFollowCurve(0.2)).toBeCloseTo(1);
    expect(zombieFollowCurve(0.45)).toBeCloseTo(0.92);
    expect(zombieFollowCurve(1)).toBeCloseTo(0);
    // 收招後半段比前半段慢（緩出）：同樣 0.2 進度，尾段位移變化較小
    const head = zombieFollowCurve(0.2) - zombieFollowCurve(0);
    const tail = zombieFollowCurve(0.8) - zombieFollowCurve(1);
    expect(tail).toBeLessThan(head);
  });

  it('過衝峰值依體型：巨屍最遠', () => {
    expect(ZOMBIE_LUNGE_PEAK.brute).toBeGreaterThan(ZOMBIE_LUNGE_PEAK.runner);
    expect(ZOMBIE_LUNGE_PEAK.runner).toBeGreaterThan(ZOMBIE_LUNGE_PEAK.normal);
  });

  it('攻擊影格速率對齊收招＋頓幀，夾在 0.7–1.8', () => {
    // 一般霧屍 7 格 25fps = 0.28s，目標 0.32+0.06=0.38 → 播慢一點
    expect(zombieAttackAnimRate(7, 25, 0.32, 60)).toBeCloseTo(0.28 / 0.38);
    // 跑屍 6 格、收招 0.192＋頓 50ms → 接近原速偏快
    expect(zombieAttackAnimRate(6, 25, 0.192, 50)).toBeCloseTo(0.24 / 0.242);
    // 極端值夾住
    expect(zombieAttackAnimRate(20, 25, 0.18, 50)).toBe(1.8);
    expect(zombieAttackAnimRate(2, 25, 0.34, 90)).toBe(0.7);
    expect(zombieAttackAnimRate(0, 25, 0.3, 60)).toBe(1);
  });
});
