import { describe, expect, it } from 'vitest';
import {
  CREW_ACTION_ORIGIN,
  GUN_FRAME,
  MELEE_FRAME,
  crewFireHoldMs,
  crewGunClassOk,
  crewGunFrame,
  crewGunMuzzle,
  crewHoldFrame,
  crewMeleeActionFrame,
  crewMeleeOk,
  crewMeleeTwoHand,
  protectCrewActionTextures,
  protectedCrewActionTextures,
} from '../src/art/crewActionPose';
import { CREW_BASES } from '../src/data/crewBases';
import { FIREARMS, MELEE } from '../src/data/weapons';
import { WEAPON_MAPS } from '../src/art/weaponMaps';
import { HitstopCore, firearmHitstopKind, hitstopSpec, meleeHitstopKind } from '../src/feel/Hitstop';
import { collectProtectedTextures } from '../src/render/textureBudget';

/** 隊員／持武器 NPC 動作影格表守門（批次2）：覆蓋、timing 非等速、頓幀不疊加、槍口 */
describe('CrewActionPose', () => {
  it('18 種隊員底圖齊全（共用人台套全部底圖）', () => {
    expect(CREW_BASES).toHaveLength(18);
    expect(new Set(CREW_BASES.map((b) => b.id)).size).toBe(18);
  });

  it('全部實際槍械類別可烘（手槍/左輪/衝鋒/步槍/機槍/霰彈/狙擊/十字弓）', () => {
    const classes = new Set(FIREARMS.map((f) => f.cls));
    expect([...classes].sort()).toEqual(['bow', 'lmg', 'pistol', 'revolver', 'rifle', 'shotgun', 'smg', 'sniper']);
    for (const f of FIREARMS) expect(crewGunClassOk(f.cls), f.id).toBe(true);
    expect(crewGunClassOk(undefined)).toBe(false);
  });

  it('全部實際近戰可烘（匕首/開山刀/球棒/斧/武士刀），拳頭不烘', () => {
    for (const m of MELEE) {
      if (m.id === 'fists') expect(crewMeleeOk(m.id)).toBe(false);
      else expect(crewMeleeOk(m.id), m.id).toBe(true);
    }
    expect(crewMeleeTwoHand('bat')).toBe(true);
    expect(crewMeleeTwoHand('axe')).toBe(true);
    expect(crewMeleeTwoHand('katana')).toBe(true);
    expect(crewMeleeTwoHand('knife')).toBe(false);
    expect(crewMeleeTwoHand('machete')).toBe(false);
  });

  it('槍械挑格：換彈兩格 300/320 非等速、開火、走路瞄準交替、瞄準、低備戰', () => {
    const base = { firing: false, reloading: false, walking: false, hasTarget: true, walkPhase: 0, reloadT: 0 };
    expect(crewGunFrame(base)).toBe(GUN_FRAME.aim);
    expect(crewGunFrame({ ...base, hasTarget: false })).toBe(GUN_FRAME.ready);
    expect(crewGunFrame({ ...base, firing: true })).toBe(GUN_FRAME.fire);
    expect(crewGunFrame({ ...base, reloading: true, reloadT: 0.1 })).toBe(GUN_FRAME.reloadA);
    expect(crewGunFrame({ ...base, reloading: true, reloadT: 0.4 })).toBe(GUN_FRAME.reloadB);
    expect(crewGunFrame({ ...base, reloading: true, reloadT: 0.7 })).toBe(GUN_FRAME.reloadA);
    expect(crewGunFrame({ ...base, walking: true, walkPhase: 0 })).toBe(GUN_FRAME.walkA);
    expect(crewGunFrame({ ...base, walking: true, walkPhase: Math.PI })).toBe(GUN_FRAME.walkB);
    // 換彈優先於開火（換彈中不會開火），開火優先於走路
    expect(crewGunFrame({ ...base, reloading: true, firing: true })).toBe(GUN_FRAME.reloadA);
    expect(crewGunFrame({ ...base, firing: true, walking: true })).toBe(GUN_FRAME.fire);
  });

  it('開火格停留依類別（後座短停，同主角樣板）', () => {
    expect(crewFireHoldMs('pistol')).toBe(85);
    expect(crewFireHoldMs('rifle')).toBe(90);
    expect(crewFireHoldMs('smg')).toBe(60);
    expect(crewFireHoldMs('shotgun')).toBe(140);
    expect(crewFireHoldMs('sniper')).toBe(150);
    expect(crewFireHoldMs('bow')).toBe(90);
  });

  it('近戰挑格非等速：蓄力慢（蓄力格）、命中快（命中格）、跟隨過衝、收招緩出', () => {
    expect(crewMeleeActionFrame('ready', 0)).toBe(MELEE_FRAME.ready);
    expect(crewMeleeActionFrame('windup', 0)).toBe(MELEE_FRAME.windup);
    expect(crewMeleeActionFrame('windup', 0.95)).toBe(MELEE_FRAME.windup);
    expect(crewMeleeActionFrame('active', 0)).toBe(MELEE_FRAME.contact);
    expect(crewMeleeActionFrame('recovery', 0.1)).toBe(MELEE_FRAME.follow);
    expect(crewMeleeActionFrame('recovery', 0.9)).toBe(MELEE_FRAME.windup);
  });

  it('每把槍瞄準格槍口在身體前方、肩高附近（用實際 weaponMaps 幾何）', () => {
    for (const f of FIREARMS) {
      const map = WEAPON_MAPS[f.id];
      expect(map, f.id).toBeTruthy();
      const [mx, my] = crewGunMuzzle(f.cls, map);
      expect(mx, f.id).toBeGreaterThan(12);
      expect(mx, f.id).toBeLessThan(60);
      expect(my, f.id).toBeLessThan(-32);
      expect(my, f.id).toBeGreaterThan(-52);
    }
    expect(CREW_ACTION_ORIGIN.x).toBeCloseTo(40 / 96);
    expect(CREW_ACTION_ORIGIN.y).toBeCloseTo(69 / 72);
  });

  it('頓幀保持格：頓幀結束前保持命中格，之後恢復挑格', () => {
    expect(crewHoldFrame(100, 180, MELEE_FRAME.contact, MELEE_FRAME.follow)).toBe(MELEE_FRAME.contact);
    expect(crewHoldFrame(200, 180, MELEE_FRAME.contact, MELEE_FRAME.follow)).toBe(MELEE_FRAME.follow);
  });

  it('隊員攻擊頓幀參數照批次1；多隊員同時攻擊取最長不疊加、連射夾 40ms', () => {
    expect(hitstopSpec(meleeHitstopKind('bat')).ms).toBe(80);
    expect(hitstopSpec(meleeHitstopKind('machete')).ms).toBe(90);
    expect(hitstopSpec(meleeHitstopKind('axe')).ms).toBe(90);
    expect(hitstopSpec(meleeHitstopKind('knife')).ms).toBe(60);
    expect(hitstopSpec(firearmHitstopKind('pistol')).ms).toBe(35);
    expect(hitstopSpec(firearmHitstopKind('rifle')).ms).toBe(40);
    expect(hitstopSpec(firearmHitstopKind('smg')).ms).toBe(30);
    expect(hitstopSpec(firearmHitstopKind('shotgun')).ms).toBe(50);
    expect(hitstopSpec(firearmHitstopKind('sniper')).ms).toBe(60);

    const core = new HitstopCore();
    const allyA = {};
    const allyB = {};
    const zombie = {};
    // 兩位隊員同一幀命中同一隻：結束時間取最長（90），不是 80+90
    core.trigger(1000, hitstopSpec('bat'), [allyA, zombie]);
    core.trigger(1000, hitstopSpec('macheteAxe'), [allyB, zombie]);
    expect(core.remaining(zombie, 1000)).toBe(90);
    expect(core.remaining(allyA, 1000)).toBe(80);
    expect(core.remaining(allyB, 1000)).toBe(90);
    // 連射（全自動）微頓上限 40ms
    const core2 = new HitstopCore();
    expect(core2.trigger(0, hitstopSpec('sniper'), [allyA], true)).toBe(40);
  });

  it('動作表與身體圖受貼圖預算淘汰保護（受擊／倒地要切回身體圖）', () => {
    protectCrewActionTextures('crew_x_act_ak47', 'crew_x');
    expect(protectedCrewActionTextures().has('crew_x_act_ak47')).toBe(true);
    expect(collectProtectedTextures().has('crew_x')).toBe(true);
    // 保護清單有上限，舊隊員照常回收
    for (let i = 0; i < 20; i++) protectCrewActionTextures(`crew_${i}_act_bat`, `crew_${i}`);
    expect(protectedCrewActionTextures().size).toBeLessThanOrEqual(12);
    expect(protectedCrewActionTextures().has('crew_19_act_bat')).toBe(true);
  });
});
