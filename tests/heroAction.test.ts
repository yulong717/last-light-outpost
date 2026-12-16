import { describe, expect, it } from 'vitest';
import {
  ACTION_MUZZLES,
  ACTION_ORIGIN,
  gunActionFrame,
  gunMuzzle,
  gunPose,
  meleeActionFrame,
  meleePoseFrames,
} from '../src/art/HeroActionArt';

/** 主角動作影格表守門（批次1）：類別覆蓋、格號範圍、槍口、非等速挑格 */
describe('HeroActionArt', () => {
  it('槍械類別全覆蓋（手槍/步槍/霰彈/狙擊/衝鋒共用姿勢換外觀），bow 退回 rig', () => {
    for (const cls of ['pistol', 'revolver', 'rifle', 'lmg', 'smg', 'shotgun', 'sniper']) {
      const p = gunPose(cls);
      expect(p, cls).not.toBeNull();
      for (const f of [p!.aim, p!.fire, ...p!.reload, ...p!.walk, p!.ready]) {
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThan(24);
      }
    }
    expect(gunPose('bow')).toBeNull();
    // 每類瞄準格不同（武器外觀不同），手槍/左輪共用
    const aims = ['pistol', 'rifle', 'smg', 'shotgun', 'sniper'].map((c) => gunPose(c)!.aim);
    expect(new Set(aims).size).toBe(5);
  });

  it('近戰覆蓋棒/刀/開山刀/斧/長矛', () => {
    for (const id of ['bat', 'knife', 'machete', 'axe', 'spear', 'katana']) {
      const f = meleePoseFrames(id);
      expect(f, id).not.toBeNull();
      expect(f!.contact).toBeLessThan(24);
    }
    expect(meleePoseFrames('fists')).toBeNull();
  });

  it('非等速挑格：蓄力慢（蓄力格）、命中快（命中格）、收招前段跟隨後段緩出', () => {
    expect(meleeActionFrame('bat', 'windup', 0.9)).toBe(16);
    expect(meleeActionFrame('bat', 'active', 0)).toBe(17);
    expect(meleeActionFrame('bat', 'recovery', 0.1)).toBe(17);
    expect(meleeActionFrame('bat', 'recovery', 0.9)).toBe(16);
    expect(meleeActionFrame('axe', 'active', 0.5)).toBe(21);
  });

  it('槍械挑格：開火格、換彈兩格非等速、走路瞄準交替', () => {
    const base = { firing: false, reloading: false, walking: false, walkPhase: 0, gunT: 0 };
    expect(gunActionFrame('rifle', base)).toBe(0);
    expect(gunActionFrame('rifle', { ...base, firing: true })).toBe(1);
    expect(gunActionFrame('rifle', { ...base, reloading: true, gunT: 0.1 })).toBe(2);
    expect(gunActionFrame('rifle', { ...base, reloading: true, gunT: 0.4 })).toBe(3);
    expect(gunActionFrame('rifle', { ...base, walking: true, walkPhase: 0 })).toBe(12);
    expect(gunActionFrame('rifle', { ...base, walking: true, walkPhase: Math.PI })).toBe(13);
    expect(gunActionFrame('pistol', { ...base, walking: true })).toBe(7);
  });

  it('槍口在身體前方、肩高附近；錨點腳底一致', () => {
    for (const hero of ['student', 'soldier', 'lucky']) {
      for (const cls of ['pistol', 'rifle', 'shotgun', 'sniper', 'smg']) {
        const mz = gunMuzzle(hero, cls)!;
        expect(mz[0], `${hero}/${cls}`).toBeGreaterThan(15);
        expect(mz[1]).toBeLessThan(-30);
        expect(mz[1]).toBeGreaterThan(-60);
      }
    }
    expect(ACTION_MUZZLES.akai).toHaveLength(24);
    expect(ACTION_ORIGIN.x).toBeCloseTo(40 / 96);
    expect(ACTION_ORIGIN.y).toBeCloseTo(69 / 72);
  });
});
