import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHAR168_IMAGES, CHAR168_SHEETS } from '../src/render/char168Manifest';

/**
 * 角色 168px 細緻質感素材（3 倍密度 WebP，public/assets/sprites/char168/）守門：
 * 清單內的檔案都要存在、影格表邊長 ≤4096（格狀 atlas）、尺寸是邏輯格的整數倍。
 */

const DIR = join(process.cwd(), 'public/assets/sprites/char168');

/** WebP 尺寸（VP8X／VP8L／VP8） */
function webpSize(path: string): { w: number; h: number } | null {
  const buf = readFileSync(path);
  if (buf.subarray(0, 4).toString('ascii') !== 'RIFF' || buf.subarray(8, 12).toString('ascii') !== 'WEBP') return null;
  const type = buf.subarray(12, 16).toString('ascii');
  if (type === 'VP8X') return { w: buf.readUIntLE(24, 3) + 1, h: buf.readUIntLE(27, 3) + 1 };
  if (type === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
  }
  if (type === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  return null;
}

describe('角色 168 素材清單', () => {
  it('清單不為空（全面套用）', () => {
    expect(CHAR168_SHEETS.length + CHAR168_IMAGES.length).toBeGreaterThan(0);
  });

  it('馬克專屬素材在清單內（不再共用隊員 soldier 底圖）且有 64 備用版', () => {
    for (const k of ['mark_base', 'mark_portrait']) expect(CHAR168_IMAGES, k).toContain(k);
    for (const k of ['mark_idle', 'mark_walk']) expect(CHAR168_SHEETS.map((s) => s[0]), k).toContain(k);
    for (const k of ['mark_base', 'mark_portrait', 'mark_idle', 'mark_walk'])
      expect(existsSync(join(process.cwd(), 'public/assets/sprites', `${k}.png`)), `${k} 備用版`).toBe(true);
  });

  it('單圖檔案存在且邊長 ≤4096', () => {
    for (const k of CHAR168_IMAGES) {
      const p = join(DIR, `${k}.webp`);
      expect(existsSync(p), k).toBe(true);
      const dim = webpSize(p);
      expect(dim, k).not.toBeNull();
      expect(Math.max(dim!.w, dim!.h), k).toBeLessThanOrEqual(4096);
    }
  });

  it('影格表檔案存在、邊長 ≤4096、尺寸為邏輯格 3 倍整數倍', () => {
    for (const [k, w, h, grip, cols] of CHAR168_SHEETS) {
      const p = join(DIR, `${k}.webp`);
      expect(existsSync(p), k).toBe(true);
      const dim = webpSize(p);
      expect(dim, k).not.toBeNull();
      expect(Math.max(dim!.w, dim!.h), k).toBeLessThanOrEqual(4096);
      expect(dim!.w % (w * 3), `${k} 寬`).toBe(0);
      expect(dim!.h % (h * 3), `${k} 高`).toBe(0);
      if (cols) expect(dim!.w / (w * 3), `${k} 每列幀數`).toBeLessThanOrEqual(cols);
      if (grip) expect(existsSync(join(DIR, `${k}.json`)), `${k} 握把 json`).toBe(true);
    }
  });
});
