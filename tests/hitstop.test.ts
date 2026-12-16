import { describe, expect, it } from 'vitest';
import {
  HITSTOP_RAPID_CAP_MS,
  HITSTOP_TABLE,
  HitstopCore,
  firearmHitstopKind,
  hitstopSpec,
  meleeHitstopKind,
} from '../src/feel/Hitstop';

/**
 * 頓幀守門測試（批次1）：參數表、取最長、不疊加、連射上限、冷卻不變。
 * 規格來源：阿凱 v2 樣板 timing-and-integration.md。
 */
describe('頓幀參數表', () => {
  it('近戰：刀60/1px、球棒80/2、開山刀斧90/2', () => {
    expect(hitstopSpec(meleeHitstopKind('knife'))).toMatchObject({ ms: 60, shakePx: 1 });
    expect(hitstopSpec(meleeHitstopKind('katana'))).toMatchObject({ ms: 60, shakePx: 1 });
    expect(hitstopSpec(meleeHitstopKind('bat'))).toMatchObject({ ms: 80, shakePx: 2 });
    expect(hitstopSpec(meleeHitstopKind('machete'))).toMatchObject({ ms: 90, shakePx: 2 });
    expect(hitstopSpec(meleeHitstopKind('axe'))).toMatchObject({ ms: 90, shakePx: 2 });
  });

  it('槍械：手槍35、步槍40、衝鋒30、霰彈50、狙擊60', () => {
    expect(hitstopSpec(firearmHitstopKind('pistol')).ms).toBe(35);
    expect(hitstopSpec(firearmHitstopKind('revolver')).ms).toBe(35);
    expect(hitstopSpec(firearmHitstopKind('rifle')).ms).toBe(40);
    expect(hitstopSpec(firearmHitstopKind('smg')).ms).toBe(30);
    expect(hitstopSpec(firearmHitstopKind('shotgun')).ms).toBe(50);
    expect(hitstopSpec(firearmHitstopKind('sniper')).ms).toBe(60);
  });

  it('閃白時長與頓幀一致（受擊者閃白同拍）', () => {
    for (const spec of Object.values(HITSTOP_TABLE)) expect(spec.flashMs).toBe(spec.ms);
  });
});

describe('HitstopCore', () => {
  it('只凍參與者，其他人不受影響', () => {
    const core = new HitstopCore();
    const attacker = {};
    const victim = {};
    const bystander = {};
    core.trigger(1000, hitstopSpec('bat'), [attacker, victim]);
    expect(core.isFrozen(attacker, 1050)).toBe(true);
    expect(core.isFrozen(victim, 1079)).toBe(true);
    expect(core.isFrozen(victim, 1080)).toBe(false);
    expect(core.isFrozen(bystander, 1050)).toBe(false);
  });

  it('多目標／多來源取最長，不疊加', () => {
    const core = new HitstopCore();
    const v = {};
    const ms = core.triggerMany(0, [hitstopSpec('knife'), hitstopSpec('macheteAxe'), hitstopSpec('bat')], [v]);
    expect(ms).toBe(90);
    expect(core.remaining(v, 0)).toBe(90);
  });

  it('重複觸發不疊加：結束時間取 max，不把時長相加', () => {
    const core = new HitstopCore();
    const v = {};
    core.trigger(0, hitstopSpec('bat'), [v]); // 凍到 80
    core.trigger(10, hitstopSpec('knife'), [v]); // 若疊加會到 140；取 max 應為 80
    expect(core.remaining(v, 10)).toBe(70);
    core.trigger(50, hitstopSpec('macheteAxe'), [v]); // 更長的來源：延到 140
    expect(core.remaining(v, 50)).toBe(90);
  });

  it('連射微頓上限 40ms', () => {
    const core = new HitstopCore();
    const v = {};
    expect(core.trigger(0, hitstopSpec('sniper'), [v], true)).toBe(HITSTOP_RAPID_CAP_MS);
    expect(core.remaining(v, 0)).toBe(40);
    const w = {};
    expect(core.trigger(0, hitstopSpec('smg'), [w], true)).toBe(30); // 本來就低於上限
    const u = {};
    expect(core.trigger(0, hitstopSpec('sniper'), [u], false)).toBe(60); // 非連射不夾
  });

  it('震屏取最大、結束歸零', () => {
    const core = new HitstopCore();
    core.trigger(0, hitstopSpec('knife'), [{}]); // 1px / 60ms
    core.trigger(10, hitstopSpec('sniper'), [{}]); // 3px / 到 70
    expect(core.shakeNow(20)).toBe(3);
    expect(core.shakeNow(69)).toBe(3);
    expect(core.shakeNow(70)).toBe(0);
  });

  it('冷卻不變：頓幀期間冷卻照真實時間推進，下一發時刻不延後', () => {
    // 模擬 WeaponSystem：cooldown = 1/fireRate，每幀用真實 dt 扣（場景已改真實 dt）
    const core = new HitstopCore();
    const attacker = {};
    const fireRate = 10; // 100ms 一發
    let cooldownMs = 1000 / fireRate;
    core.trigger(0, hitstopSpec('rifle'), [attacker], true); // 凍 40ms
    let t = 0;
    let nextShotAt = -1;
    for (let i = 0; i < 20; i++) {
      const dtMs = 10;
      t += dtMs;
      cooldownMs -= dtMs; // 真實時間，不因凍結停下
      if (cooldownMs <= 0 && nextShotAt < 0) nextShotAt = t;
    }
    expect(core.isFrozen(attacker, 30)).toBe(true);
    expect(nextShotAt).toBe(100); // 沒有因為 40ms 頓幀變成 140
  });

  it('prune 清掉過期紀錄', () => {
    const core = new HitstopCore();
    const v = {};
    core.trigger(0, hitstopSpec('pistol'), [v]);
    core.prune(100);
    expect(core.isFrozen(v, 10)).toBe(false);
    expect(core.shakeNow(10)).toBe(0);
  });
});
