import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from '../src/state/GameState';
import { SUPPLIES } from '../src/data/explore';
import { AMMO, getMelee, getWeapon } from '../src/data/weapons';

/**
 * 存檔 normalize/遷移：壞 JSON、版本不符、缺欄位、垃圾值都不能讓主選單崩掉。
 * 經公開介面測（peekSave/load + localStorage stub），不碰未 export 的 normalizeSave。
 * SAVE_VERSION 目前是 6（src/state/GameState.ts）；改版時這裡要跟著改，
 * 順便想清楚舊版存檔的預期行為。
 */
const SAVE_KEY = 'llo-save';
const SAVE_VERSION = 6;

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  GameState.reset('soldier');
});

function putSave(raw: unknown): void {
  store.set(SAVE_KEY, typeof raw === 'string' ? raw : JSON.stringify(raw));
}

describe('存檔讀取防呆', () => {
  it('沒有存檔：peek/load 都回空', () => {
    expect(GameState.peekSave()).toBeNull();
    expect(GameState.load()).toBe(false);
  });

  it('壞 JSON：不丟例外、當作沒有存檔', () => {
    putSave('{這不是JSON');
    expect(() => GameState.peekSave()).not.toThrow();
    expect(GameState.peekSave()).toBeNull();
    expect(GameState.load()).toBe(false);
  });

  it('JSON 不是物件（字串/數字/null）：當作沒有存檔', () => {
    for (const raw of ['"hello"', '42', 'null', '[]']) {
      putSave(raw);
      expect(GameState.peekSave(), raw).toBeNull();
    }
  });

  it('版本不符：當作沒有存檔（開發階段不做舊版轉換）', () => {
    putSave({ version: SAVE_VERSION - 1, day: 5 });
    expect(GameState.peekSave()).toBeNull();
    expect(GameState.load()).toBe(false);
    putSave({ day: 5 }); // 缺 version
    expect(GameState.peekSave()).toBeNull();
  });
});

describe('存檔欄位補齊（normalize）', () => {
  it('只有 version 的極簡存檔：全部補安全預設', () => {
    putSave({ version: SAVE_VERSION });
    expect(GameState.load()).toBe(true);
    const d = GameState.data;
    expect(d.day).toBe(1);
    expect(d.hero).toBe('soldier');
    expect(d.campaign).toBe('mark');
    expect(d.resume.scene).toBe('assault');
    expect(d.baseHp).toBeGreaterThan(0);
    expect(d.baseHp).toBeLessThanOrEqual(d.baseMaxHp);
    expect(d.scrap).toBeGreaterThanOrEqual(0);
    expect(d.crew).toEqual([]);
    expect(d.buildings).toEqual([]);
    expect(d.armory.owned.length).toBeGreaterThan(0);
    expect(getMelee(d.armory.melee)).toBeDefined();
    for (const id of Object.keys(SUPPLIES)) expect(d.supplies[id as keyof typeof SUPPLIES]).toBeGreaterThanOrEqual(0);
    for (const t of Object.keys(AMMO)) expect(d.armory.ammo[t as keyof typeof AMMO]).toBeGreaterThanOrEqual(0);
    expect(d.flags).toEqual({ buildSeen: false, firstNightDone: false, gunHintSeen: false });
  });

  it('舊存檔缺 campaign/resume/flags：第 3 天起推測已過第一夜', () => {
    putSave({ version: SAVE_VERSION, hero: 'student', day: 4 });
    expect(GameState.load()).toBe(true);
    expect(GameState.data.campaign).toBe('akai');
    expect(GameState.data.flags.firstNightDone).toBe(true);
    expect(GameState.data.flags.buildSeen).toBe(true);
  });

  it('垃圾值被夾回安全範圍、無效 id 被濾掉', () => {
    putSave({
      version: SAVE_VERSION,
      hero: 'nobody',
      day: -3,
      baseMaxHp: 100,
      baseHp: 9999,
      scrap: -50,
      barricadeLevel: 99,
      barricadeHp: -10,
      buildings: [
        { slot: 'tower-far', kind: 'turret', level: 2, hp: 1 },
        { slot: 'x', kind: 'castle', level: 1, hp: 10 },
        null,
        { slot: 42, kind: 'lamp', level: 1, hp: 1 },
      ],
      armory: {
        owned: ['m1911', 'laser_gun', 42],
        primary: 'not_a_gun',
        secondary: 'm1911',
        melee: 'lightsaber',
        ammo: { '9mm': -5, bolt: 3 },
      },
      supplies: { medkit: -2, grenade: 9 },
      crew: [null, 'bob', { id: 'c1' }, { id: 'c2', name: '阿哲', role: 'shooter' }, { id: 'c3', name: '路人', role: 'wizard' }],
      route: { node: 'nowhere', hours: -1 },
      nightSnapshot: { version: 999 },
    });
    expect(GameState.load()).toBe(true);
    const d = GameState.data;
    expect(d.hero).toBe('soldier');
    expect(d.day).toBe(1);
    expect(d.baseHp).toBe(100);
    expect(d.scrap).toBe(0);
    expect(d.barricadeLevel).toBe(3);
    expect(d.barricadeHp).toBe(0);
    expect(d.buildings).toEqual([{ slot: 'tower-far', kind: 'turret', level: 2, hp: 1 }]);
    expect(d.armory.owned).toEqual(['m1911']);
    expect(d.armory.primary).toBeNull();
    expect(d.armory.secondary).toBe('m1911');
    expect(getMelee(d.armory.melee)).toBeDefined();
    expect(d.armory.ammo['9mm']).toBe(0);
    expect(d.armory.ammo.bolt).toBe(3);
    expect(d.supplies.medkit).toBe(0);
    expect('grenade' in d.supplies).toBe(false);
    expect(d.crew.length).toBe(1); // 只有完整紀錄留下來，舊格式補齊外觀/能力
    expect(d.crew[0].name).toBe('阿哲');
    expect(d.crew[0].look).toBeDefined();
    expect(d.route).toBeUndefined();
    expect(d.nightSnapshot).toBeUndefined();
  });

  it('存檔裡的武器 id 都真實存在（補齊後）', () => {
    putSave({ version: SAVE_VERSION, hero: 'lucky' });
    expect(GameState.load()).toBe(true);
    for (const id of GameState.data.armory.owned) expect(getWeapon(id), id).toBeDefined();
    expect(GameState.data.campaign).toBe('lucky');
    expect(GameState.data.resume.scene).toBe('interior');
  });
});

describe('存檔往返', () => {
  it('reset → save → peek 摘要 → load 回來', () => {
    GameState.reset('student');
    GameState.data.day = 3;
    GameState.data.scrap = 123;
    GameState.save();
    const peek = GameState.peekSave();
    expect(peek).not.toBeNull();
    expect(peek!.campaign).toBe('akai');
    expect(peek!.day).toBe(3);
    GameState.reset('soldier');
    expect(GameState.load()).toBe(true);
    expect(GameState.data.hero).toBe('student');
    expect(GameState.data.scrap).toBe(123);
  });

  it('入夜前快照：capture 後 save/load 還原得回來', () => {
    GameState.reset('student');
    GameState.data.scrap = 77;
    GameState.captureNightSnapshot();
    GameState.save();
    GameState.data.scrap = 0;
    expect(GameState.restoreNightSnapshot()).toBe(true);
    expect(GameState.data.scrap).toBe(77);
  });
});
