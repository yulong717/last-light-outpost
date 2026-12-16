import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HIRES_GEN_IMAGES, HIRES_GEN_SHEETS } from '../src/render/hiresManifest';

/**
 * hires manifest 與資產檔對應：manifest 是 tools/hires/gen_manifest.py 產生的，
 * 新增/刪除 hires 素材卻忘了重跑產生器時，這裡會抓到（遊戲裡會變成載入失敗或黑圖）。
 * 手寫清單（阿凱/霧屍/好運姐等）在 src/render/HiResAssets.ts，兩邊合起來
 * 必須恰好覆蓋 public/assets/sprites/hires/ 的全部 PNG。
 */
const HIRES_DIR = join(process.cwd(), 'public/assets/sprites/hires');

/** PNG IHDR 寬高（不引影像套件） */
function pngSize(path: string): { w: number; h: number } {
  const buf = readFileSync(path);
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

/** HiResAssets.ts 手寫清單的 key（同 gen_manifest.py 的 HAND 擷取方式） */
function handKeys(): { images: string[]; sheets: [string, number, number, boolean][] } {
  const src = readFileSync(join(process.cwd(), 'src/render/HiResAssets.ts'), 'utf8');
  const sheets = [...src.matchAll(/\['(\w+)', (\d+), (\d+), (true|false)\]/g)].map(
    (m) => [m[1], Number(m[2]), Number(m[3]), m[4] === 'true'] as [string, number, number, boolean],
  );
  const images = [...src.matchAll(/^ {2}'(\w+)',$/gm)].map((m) => m[1]);
  return { images, sheets };
}

describe('hires manifest', () => {
  it('沒有重複 key、圖片與影格表不重疊', () => {
    const imageKeys = new Set(HIRES_GEN_IMAGES);
    const sheetKeys = HIRES_GEN_SHEETS.map(([k]) => k);
    expect(imageKeys.size).toBe(HIRES_GEN_IMAGES.length);
    expect(new Set(sheetKeys).size).toBe(sheetKeys.length);
    for (const k of sheetKeys) expect(imageKeys.has(k), k).toBe(false);
  });

  it('每個 manifest key 都有對應 PNG 檔', () => {
    for (const k of HIRES_GEN_IMAGES) {
      expect(existsSync(join(HIRES_DIR, `${k}.png`)), `缺圖 ${k}.png`).toBe(true);
    }
    for (const [k] of HIRES_GEN_SHEETS) {
      expect(existsSync(join(HIRES_DIR, `${k}.png`)), `缺圖 ${k}.png`).toBe(true);
    }
  });

  it('影格表 PNG 尺寸是影格尺寸（2 倍）的整數倍', () => {
    for (const [k, w, h] of HIRES_GEN_SHEETS) {
      const { w: iw, h: ih } = pngSize(join(HIRES_DIR, `${k}.png`));
      expect(iw % (w * 2), `${k}: 寬 ${iw} 不是 ${w * 2} 的倍數`).toBe(0);
      expect(ih % (h * 2), `${k}: 高 ${ih} 不是 ${h * 2} 的倍數`).toBe(0);
      expect(iw).toBeGreaterThanOrEqual(w * 2);
      expect(ih).toBeGreaterThanOrEqual(h * 2);
    }
  });

  it('manifest＋手寫清單恰好覆蓋 hires 目錄全部 PNG（不多不少）', () => {
    const hand = handKeys();
    const listed = new Set([...HIRES_GEN_IMAGES, ...HIRES_GEN_SHEETS.map(([k]) => k), ...hand.images, ...hand.sheets.map(([k]) => k)]);
    const onDisk = new Set(
      readdirSync(HIRES_DIR)
        .filter((f) => f.endsWith('.png'))
        .map((f) => f.slice(0, -4)),
    );
    const missingFromList = [...onDisk].filter((k) => !listed.has(k));
    const missingFromDisk = [...listed].filter((k) => !onDisk.has(k));
    expect(missingFromList, '有 PNG 沒進清單（重跑 python tools/hires/gen_manifest.py）').toEqual([]);
    expect(missingFromDisk, '清單有 key 但沒 PNG 檔').toEqual([]);
  });

  it('手寫影格表的握把 json 存在', () => {
    for (const [k, , , grip] of handKeys().sheets) {
      if (grip) expect(existsSync(join(HIRES_DIR, `${k}.json`)), `缺握把 ${k}.json`).toBe(true);
    }
  });
});
