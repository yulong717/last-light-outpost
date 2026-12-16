import { describe, expect, it } from 'vitest';
import { COMPOSITE_TEXTURE_BUDGET_BYTES, TextureBudget, isManagedTexture, textureBytes } from '../src/render/textureBudget';
import { packOfKey } from '../src/render/packPolicy';

describe('isManagedTexture 合成貼圖管理範圍', () => {
  it('霧屍／路人／隊員合成圖受管理（含斷肢衍生）', () => {
    for (const k of ['zb_abc', 'zb_abc~arm', 'zb_abc~crawl', 'zb_abc~parts', 'civ_explore_123', 'crew_m1']) {
      expect(isManagedTexture(k), k).toBe(true);
    }
  });

  it('底圖與載入素材不受管理', () => {
    for (const k of ['crew_bases', 'crew_bases_regions', 'zombie_basic', 'akai_ready_idle', 'hero_student', 'scenery_sky_night']) {
      expect(isManagedTexture(k), k).toBe(false);
    }
  });
});

describe('TextureBudget LRU 淘汰', () => {
  const MiB = 1024 * 1024;

  it('預算內不淘汰', () => {
    const b = new TextureBudget(64 * MiB, 48);
    b.track('zb_a', 4 * MiB);
    b.track('zb_b', 4 * MiB);
    expect(b.evictCandidates(new Set())).toEqual([]);
    expect(b.count).toBe(2);
  });

  it('超額時由最久沒用的開始淘汰到預算內', () => {
    const b = new TextureBudget(10 * MiB, 48);
    b.track('zb_old', 6 * MiB);
    b.track('zb_mid', 6 * MiB);
    b.track('zb_new', 6 * MiB);
    expect(b.evictCandidates(new Set())).toEqual(['zb_old', 'zb_mid']);
    expect(b.totalBytes).toBeLessThanOrEqual(10 * MiB);
    expect(b.stats().evictedTotal).toBe(2);
  });

  it('touch 過的排到最後（使用中的不會先被淘汰）', () => {
    const b = new TextureBudget(10 * MiB, 48);
    b.track('zb_a', 6 * MiB);
    b.track('zb_b', 6 * MiB);
    b.touch('zb_a');
    expect(b.evictCandidates(new Set())).toEqual(['zb_b']);
  });

  it('使用中的永遠不淘汰，允許暫時超額', () => {
    const b = new TextureBudget(10 * MiB, 48);
    b.track('zb_a', 8 * MiB);
    b.track('zb_b', 8 * MiB);
    expect(b.evictCandidates(new Set(['zb_a', 'zb_b']))).toEqual([]);
    expect(b.count).toBe(2);
    // 之後不用了，下一次就能回收
    expect(b.evictCandidates(new Set())).toEqual(['zb_a']);
  });

  it('張數上限也觸發淘汰', () => {
    const b = new TextureBudget(1024 * MiB, 2);
    b.track('civ_1', 1);
    b.track('civ_2', 1);
    b.track('civ_3', 1);
    expect(b.evictCandidates(new Set())).toEqual(['civ_1']);
  });

  it('預設預算 64MiB：約 14 張 2 倍霧屍合成圖（每張約 4.4MiB）', () => {
    expect(COMPOSITE_TEXTURE_BUDGET_BYTES).toBe(64 * MiB);
    const zbBytes = textureBytes(4480, 256); // 69 格折成 35×2 的打包尺寸
    expect(zbBytes).toBeGreaterThan(4 * MiB);
    expect(Math.floor(COMPOSITE_TEXTURE_BUDGET_BYTES / zbBytes)).toBeGreaterThanOrEqual(14);
  });
});

describe('packOfKey 分包規則', () => {
  it('核心包（開機就載）', () => {
    for (const k of ['akai_ready_idle', 'zombie_basic', 'scenery_sky_night', 'illus_menu', 'prop_barrel', 'wpn_m4a1_body']) {
      expect(packOfKey(k), k).toBeNull();
    }
  });

  it('延遲包各自歸位', () => {
    // lucky_idle 是核心包例外（選角立繪），其餘好運姐影格延遲
    expect(packOfKey('lucky_idle')).toBeNull();
    expect(packOfKey('lucky_walk')).toBe('lucky');
    expect(packOfKey('prop_lt_safe')).toBe('lucky');
    expect(packOfKey('scenery_lt_shop_lit')).toBe('luckyInterior');
    expect(packOfKey('comic_door_s1')).toBe('exploreArt');
    expect(packOfKey('evart_patrol')).toBe('exploreArt');
    expect(packOfKey('qte_lunge_side')).toBe('exploreArt');
    expect(packOfKey('scenery_fac_school_wall')).toBe('outpostArt');
    expect(packOfKey('scenery_int_store')).toBe('interiorArt');
    expect(packOfKey('scenery_siege_bus')).toBe('siegeArt');
    expect(packOfKey('animal_dog_0')).toBe('animal');
    expect(packOfKey('wpn_m4a1_disp')).toBe('armoryDisplay');
    expect(packOfKey('wpn_m4a1_big')).toBe('armoryDisplay');
  });

  it('stage_ 與 stagebn_ 都屬 stageArt（舊 regex 只配到 stagebn_，stage_ 誤入核心包）', () => {
    expect(packOfKey('stage_school')).toBe('stageArt');
    expect(packOfKey('stagebn_school')).toBe('stageArt');
  });
});
