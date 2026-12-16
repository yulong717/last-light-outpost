import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 2 倍素材覆蓋率與影格表上限（1280×720 規格）。
 * 量測邏輯在 tools/hires/audit_coverage.mjs（解析程式清單＋分包規則），
 * 這裡跑它的 --json 輸出做斷言，避免測試與稽核腳本各算一套。
 */

interface Audit {
  loadedKeys: number;
  hiresKeys: number;
  onlyOneX: number;
  missing: string[];
  orphanHires: string[];
  warnings: string[];
  oversized: { file: string; w: number; h: number }[];
  packStats: { pack: string; keys: number; downloadHiresMode: number }[];
  onlyOneXKeys: string[];
}

const audit: Audit = JSON.parse(
  execFileSync('node', ['tools/hires/audit_coverage.mjs', '--json'], { cwd: process.cwd(), encoding: 'utf8' }),
);

/** 已知超寬且執行期有折列打包處理的影格表（HiResAssets.wrapOversizedSheet） */
const HANDLED_OVERSIZED = new Set(['public/assets/sprites/hires/zombie_basic.png']);

describe('hires 覆蓋率稽核', () => {
  it('沒有缺檔、孤兒 hires、解析警告', () => {
    expect(audit.missing).toEqual([]);
    expect(audit.orphanHires).toEqual([]);
    expect(audit.warnings).toEqual([]);
  });

  it('多數載入 key 有 2 倍版（覆蓋率 > 75%）', () => {
    expect(audit.hiresKeys / audit.loadedKeys).toBeGreaterThan(0.75);
  });

  it('首屏 core 包 hires 下載量受控（< 5MiB，JS bundle 另計）', () => {
    const core = audit.packStats.find((p) => p.pack === 'core');
    expect(core).toBeDefined();
    expect(core!.downloadHiresMode).toBeLessThan(5 * 1024 * 1024);
  });

  it('每個延遲包都有 key（分包規則沒把包吃掉）', () => {
    for (const pack of ['lucky', 'luckyInterior', 'exploreArt', 'stageArt', 'outpostArt', 'interiorArt', 'siegeArt', 'animal', 'armoryDisplay']) {
      expect(audit.packStats.find((p) => p.pack === pack)?.keys, pack).toBeGreaterThan(0);
    }
  });

  it('只有 1 倍版的 key 都是已知類別（舊阿凱武器格／player／stage／展示圖／qte 剪影）', () => {
    const known = /^(akai_ai_|player|stage|wpn_.+_(disp|big)$|qte_lunge_)/;
    const unknown = audit.onlyOneXKeys.filter((k) => !known.test(k));
    expect(unknown, '新增的 1 倍-only 素材要嘛補 2 倍版，要嘛在這裡登記原因').toEqual([]);
  });
});

describe('影格表邊長上限（WebGL 8192）', () => {
  it('超寬影格表只有已知且有折列打包處理的那張', () => {
    const unhandled = audit.oversized.filter((o) => !HANDLED_OVERSIZED.has(o.file.replace(/\\/g, '/')));
    expect(unhandled, '新增超寬影格表：先確認執行期折列打包涵蓋它，再登記到 HANDLED_OVERSIZED').toEqual([]);
  });

  it('hires 目錄所有 PNG 邊長 ≤8192 或在已知清單', () => {
    const dir = join(process.cwd(), 'public/assets/sprites/hires');
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.png'))) {
      const buf = readFileSync(join(dir, f));
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      if (w > 8192 || h > 8192) expect(HANDLED_OVERSIZED.has(`public/assets/sprites/hires/${f}`), f).toBe(true);
    }
  });
});
