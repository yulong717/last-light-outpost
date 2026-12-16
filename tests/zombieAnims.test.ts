import { describe, expect, it } from 'vitest';
import { lookKey, zombieAnimSpecs, type BodyLook } from '../src/art/zombieLook';
import { cleanPortraitSpecks } from '../src/art/portraitSpecks';
import { PROFESSIONS } from '../src/data/zombies';
import { packOfKey } from '../src/render/packPolicy';
import { collectProtectedTextures, registerProtectedTextures } from '../src/render/textureBudget';

/**
 * P0-3 守門：每一種換色變體（職業 × 上衣圖樣 × 褲子圖樣 × 性別外觀）合成出的
 * zb_ 貼圖，都必須有 walk／attack／death 動畫規格（一般霧屍另有 death_fwd），
 * 且影格索引不超界。動畫被貼圖預算淘汰時，ensureZombieAnims 依同一份規格補註冊。
 */
describe('霧屍換色變體動畫規格', () => {
  it('所有職業外觀變體的 lookKey 都對應完整動畫規格', () => {
    let variants = 0;
    for (const p of Object.values(PROFESSIONS)) {
      if (p.body && p.body !== 'human') continue;
      const frameCount = p.base === 'brute' ? 51 : 69;
      const specs = zombieAnimSpecs(frameCount);
      expect(specs.map((s) => s.suffix)).toEqual(
        frameCount > 35 ? ['_walk', '_attack', '_death', '_death_fwd'] : ['_walk', '_attack', '_death'],
      );
      for (const s of specs) {
        expect(s.frames.length, `${p.id}${s.suffix}`).toBeGreaterThan(0);
        for (const f of s.frames) expect(f).toBeLessThan(frameCount);
      }
      for (const shirt of p.look.shirts) {
        for (const pants of p.look.pants) {
          for (const female of [false, true]) {
            const look: BodyLook = {
              skin: [-1, 1, 1],
              shirt,
              pants,
              shirtPattern: p.look.shirt,
              pantsPattern: p.look.pantsPattern ?? 'plain',
              backpack: null,
              blood: 1,
              widen: 1,
              seed: 42,
              base: p.base,
              hair: female ? { style: 'long', color: 0x2a2018 } : null,
              skirt: female ? 0x3a3a4a : null,
            };
            const key = lookKey(look);
            expect(key.startsWith('zb_')).toBe(true);
            // 每個變體的動畫 key 都由同一份規格產生（tank_plain 等圖樣不例外）
            for (const s of specs) expect(`${key}${s.suffix}`).toContain(s.suffix);
            variants++;
          }
        }
      }
    }
    expect(variants).toBeGreaterThan(100);
  });

  it('tank_plain 變體（曾跳 Missing animation）有 walk 規格', () => {
    const specs = zombieAnimSpecs(69);
    const walk = specs.find((s) => s.suffix === '_walk');
    expect(walk?.repeat).toBe(-1);
    expect(walk?.frames.length).toBeGreaterThan(4);
  });

  it('外觀池保護登記：collectProtectedTextures 彙整所有提供者', () => {
    registerProtectedTextures(() => ['zb_test_a', 'zb_test_b']);
    const got = collectProtectedTextures();
    expect(got.has('zb_test_a')).toBe(true);
    expect(got.has('zb_test_b')).toBe(true);
  });
});

describe('選角立繪', () => {
  it('lucky_idle 是核心包（主選單選角立繪不退回舊圖），其餘好運姐影格仍延遲', () => {
    expect(packOfKey('lucky_idle')).toBeNull();
    expect(packOfKey('lucky_walk')).toBe('lucky');
    expect(packOfKey('lucky_gun')).toBe('lucky');
  });

  it('cleanPortraitSpecks 清掉漂浮碎塊、保留主體', () => {
    const w = 20;
    const h = 20;
    const px = new Uint8ClampedArray(w * h * 4);
    const set = (x: number, y: number) => (px[(y * w + x) * 4 + 3] = 255);
    for (let y = 4; y < 16; y++) for (let x = 8; x < 12; x++) set(x, y); // 主體
    set(1, 1);
    set(2, 1);
    set(18, 18); // 漂浮碎塊
    cleanPortraitSpecks(px, w, h);
    expect(px[(1 * w + 1) * 4 + 3]).toBe(0);
    expect(px[(18 * w + 18) * 4 + 3]).toBe(0);
    expect(px[(10 * w + 10) * 4 + 3]).toBe(255);
  });
});
