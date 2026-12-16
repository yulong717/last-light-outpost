import { describe, expect, it } from 'vitest';
import {
  AKAI_DEATH_SEQ,
  AKAI_HIT_SEQ,
  AKAI_IDLE_SEQ,
  AKAI_MELEE_SEQ,
  AKAI_WALK_SEQ,
  ANIMAL_SEQS,
  CREW_FRAMES,
  CREW_MELEE_CONTACT,
  CREW_MELEE_POSES,
  LUCKY_GUN_INBETWEEN,
  LUCKY_SEQS,
  PLAYER_RELOAD_SEQ,
  PLAYER_SHOOT_SEQ,
  crewMeleeFrame,
  inbetweenSeq,
  zombieAppendedSource,
  zombieSeqs,
} from '../src/art/frameAnim';

/**
 * 影格序列完整性：所有序列索引必須落在對應影格表的總格數內。
 * 總格數是實際素材的格數（hires PNG 寬 ÷ 影格寬），素材換版時要一起更新這裡。
 * 執行期 BootScene 會 filter 超界索引（不會崩），但超界代表補幀烘焙或序列寫錯，
 * 動畫會默默少格，所以在測試裡當錯誤抓。
 */
function expectWithin(seq: readonly number[], total: number, label: string): void {
  expect(seq.length, label).toBeGreaterThan(0);
  for (const f of seq) {
    expect(Number.isInteger(f), `${label}: ${f}`).toBe(true);
    expect(f, `${label}: ${f}`).toBeGreaterThanOrEqual(0);
    expect(f, `${label}: ${f} >= ${total}`).toBeLessThan(total);
  }
}

describe('inbetweenSeq', () => {
  it('非循環：最後一格後不補幀', () => {
    expect(inbetweenSeq([0, 1, 2], 3, 2)).toEqual([0, 3, 4, 1, 5, 6, 2]);
  });
  it('循環：最後一格後也補（接回第一格）', () => {
    expect(inbetweenSeq([0, 1], 2, 1, true)).toEqual([0, 2, 1, 3]);
  });
  it('原幀順序保留、補幀索引遞增不重複', () => {
    const seq = inbetweenSeq([10, 11, 12, 13], 20, 2, true);
    expect(seq.filter((f) => f < 20)).toEqual([10, 11, 12, 13]);
    const appended = seq.filter((f) => f >= 20);
    expect(appended).toEqual([...appended].sort((a, b) => a - b));
    expect(new Set(appended).size).toBe(appended.length);
  });
});

describe('主角序列不超界', () => {
  it('阿凱（idle 8／walk 16／hit 7／death 11／melee 11 格）', () => {
    expectWithin(AKAI_IDLE_SEQ, 8, 'akai_idle');
    expectWithin(AKAI_WALK_SEQ, 16, 'akai_walk');
    expectWithin(AKAI_HIT_SEQ, 7, 'akai_hit');
    expectWithin(AKAI_DEATH_SEQ, 11, 'akai_death');
    expectWithin(AKAI_MELEE_SEQ, 11, 'akai_melee');
    // 近戰命中格仍是原第 2 格（序列第 5 位），傷害時刻不因補幀漂移
    expect(AKAI_MELEE_SEQ[4]).toBe(2);
  });
  it('好運姐（各表格數見 hires/lucky_*.png）', () => {
    const totals: Record<string, number> = {
      lucky_idle: 8,
      lucky_walk: 12,
      lucky_crouch_walk: 12,
      lucky_hit: 7,
      lucky_death: 10,
      lucky_hide: 7,
      lucky_stab: 10,
      lucky_gun_walk: 12,
    };
    for (const [key, seq] of Object.entries(LUCKY_SEQS)) {
      expect(totals[key], `未知的好運姐序列 ${key}`).toBeDefined();
      expectWithin(seq, totals[key], key);
    }
    for (const f of Object.values(LUCKY_GUN_INBETWEEN)) expect(f).toBeLessThan(8); // lucky_gun 共 8 格
  });
  it('共用槍身（player_shoot 5 格／player_reload 17 格）', () => {
    expectWithin(PLAYER_SHOOT_SEQ, 5, 'player_shoot');
    expectWithin(PLAYER_RELOAD_SEQ, 17, 'player_reload');
  });
});

describe('霧屍序列不超界', () => {
  // 一般 36 原格＋33 補幀=69；巨屍 26+25=51（無趴姿格）；跑屍 15+20=35（只有走/攻/死補幀）
  it('一般霧屍（69 格）：全部序列', () => {
    const seqs = zombieSeqs(36);
    for (const [name, seq] of Object.entries(seqs)) expectWithin(seq, 69, `basic.${name}`);
  });
  it('巨屍（51 格）：走/攻/死/受擊/爬起', () => {
    const seqs = zombieSeqs(26);
    for (const name of ['walk', 'attack', 'death', 'hit', 'getup'] as const) expectWithin(seqs[name], 51, `brute.${name}`);
  });
  it('跑屍（35 格）：走/攻/死', () => {
    const seqs = zombieSeqs(15);
    for (const name of ['walk', 'attack', 'death'] as const) expectWithin(seqs[name], 35, `runner.${name}`);
  });
  it('倒地／起身／撲倒不用鬼影補幀，格數與補幀版相同（時長不變）', () => {
    for (const n of [36, 26, 15]) {
      const seqs = zombieSeqs(n);
      // 倒地大角度段補幀 n+15..n+18 不進序列；乾淨的小幅補幀保留
      for (const ghost of [n + 15, n + 16, n + 17, n + 18]) expect(seqs.death).not.toContain(ghost);
      expect(seqs.death).toEqual([6, n + 12, 7, n + 13, 8, n + 14, 9, 9, 10, 10, 11, 11, 12, 12, 13, n + 19, 14]);
      expect(seqs.death.length).toBe(17);
    }
    const seqs = zombieSeqs(36);
    for (const ghost of [58, 59]) expect(seqs.getup).not.toContain(ghost); // 爬起鬼影
    expect(seqs.getup).toEqual([22, 22, 23, 23, 24, 60, 25]);
    for (const ghost of [61, 62]) expect(seqs.proneDeath).not.toContain(ghost); // 撲倒鬼影
    expect(seqs.proneDeath).toEqual([26, 26, 27, 27, 27, 28]);
    expect(seqs.proneGetup).not.toContain(67);
    expect(seqs.proneGetup).toEqual([33, 33, 34, 68, 35]);
  });
  it('攻擊序列回到站姿、命中格是原第 5 格', () => {
    const attack = zombieSeqs(36).attack;
    expect(attack[attack.length - 1]).toBe(0);
    expect(attack).toContain(5);
  });
  it('zombieAppendedSource：補幀都有來源、原幀與超界回 null', () => {
    for (const [original, total] of [
      [36, 69],
      [26, 51],
      [15, 35],
    ] as const) {
      for (let f = original; f < total; f++) {
        const src = zombieAppendedSource(original, f);
        expect(src, `original=${original} frame=${f}`).not.toBeNull();
        expect(src!.a).toBeGreaterThanOrEqual(0);
        expect(src!.a).toBeLessThan(original);
        expect(src!.b).toBeLessThan(original);
        expect(src!.t).toBeGreaterThan(0);
        expect(src!.t).toBeLessThan(1);
      }
      expect(zombieAppendedSource(original, original - 1)).toBeNull();
      expect(zombieAppendedSource(original, total)).toBeNull();
    }
  });
});

describe('動物與隊員序列', () => {
  it('屍犬/屍熊 23 格、屍鴉 19 格', () => {
    expectWithin(ANIMAL_SEQS.dog.walk, 23, 'dog.walk');
    expectWithin(ANIMAL_SEQS.dog.attack, 23, 'dog.attack');
    expectWithin(ANIMAL_SEQS.dog.death, 23, 'dog.death');
    expectWithin(ANIMAL_SEQS.bear.walk, 23, 'bear.walk');
    expectWithin(ANIMAL_SEQS.bear.attack, 23, 'bear.attack');
    expectWithin(ANIMAL_SEQS.bear.death, 23, 'bear.death');
    expectWithin(ANIMAL_SEQS.crow.walk, 19, 'crow.walk');
    expectWithin(ANIMAL_SEQS.crow.attack, 19, 'crow.attack');
    expectWithin(ANIMAL_SEQS.crow.death, 19, 'crow.death');
  });
  it('隊員影格佈局不重疊且覆蓋 0..total-1', () => {
    const used = new Set<number>();
    const claim = (f: number) => {
      expect(used.has(f), `影格 ${f} 重複`).toBe(false);
      used.add(f);
    };
    claim(CREW_FRAMES.idle);
    CREW_FRAMES.breath.forEach(claim);
    for (const [start, count] of [
      [CREW_FRAMES.walkStart, CREW_FRAMES.walkCount],
      [CREW_FRAMES.hurtStart, CREW_FRAMES.hurtCount],
      [CREW_FRAMES.deathStart, CREW_FRAMES.deathCount],
      [CREW_FRAMES.shootStart, CREW_FRAMES.shootCount],
      [CREW_FRAMES.meleeStart, CREW_FRAMES.meleeCount],
    ] as const) {
      for (let i = 0; i < count; i++) claim(start + i);
    }
    expect(used.size).toBe(CREW_FRAMES.total);
    expect(Math.max(...used)).toBe(CREW_FRAMES.total - 1);
  });
  it('隊員近戰姿勢數＝影格數、打擊幀在範圍內、挑幀不超界', () => {
    expect(CREW_MELEE_POSES.length).toBe(CREW_FRAMES.meleeCount);
    expect(CREW_MELEE_CONTACT).toBeGreaterThanOrEqual(0);
    expect(CREW_MELEE_CONTACT).toBeLessThan(CREW_FRAMES.meleeCount);
    for (const phase of ['ready', 'windup', 'active', 'recovery']) {
      for (const k of [0, 0.25, 0.5, 0.75, 1]) {
        for (const dir of [1, -1]) {
          const f = crewMeleeFrame(phase, k, dir);
          expect(f).toBeGreaterThanOrEqual(0);
          expect(f).toBeLessThan(CREW_FRAMES.meleeCount);
        }
      }
    }
    // active 中段就是打擊幀
    expect(crewMeleeFrame('active', 0.5)).toBe(CREW_MELEE_CONTACT);
  });
});
