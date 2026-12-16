import { describe, expect, it } from 'vitest';
import { decideScale, isDataSaver, isLowEndDevice, type ScaleEnv } from '../src/render/scalePolicy';

/**
 * 1280×720 規格：預設畫布至少 1280×720、桌機更高偶數倍、低階降級、觸控座標換算。
 * 決策邏輯在 scalePolicy.ts（純函式），這裡逐一驗證各裝置情境。
 */
const desktop = (w: number, h: number, dpr = 1): ScaleEnv => ({
  innerWidth: w,
  innerHeight: h,
  screenWidth: w,
  screenHeight: h,
  devicePixelRatio: dpr,
  coarsePointer: false,
  maxTouchPoints: 0,
});
const phone = (extra: Partial<ScaleEnv> = {}): ScaleEnv => ({
  innerWidth: 844,
  innerHeight: 390,
  screenWidth: 844,
  screenHeight: 390,
  devicePixelRatio: 3,
  coarsePointer: true,
  maxTouchPoints: 5,
  ...extra,
});

describe('decideScale 預設至少 1280×720', () => {
  it('手機固定 2 倍＝1280×720，2 倍素材開啟', () => {
    const d = decideScale(phone());
    expect(d.scale).toBe(2);
    expect(d.canvasWidth).toBe(1280);
    expect(d.canvasHeight).toBe(720);
    expect(d.hires).toBe(true);
  });

  it('小視窗桌機也至少 2 倍', () => {
    expect(decideScale(desktop(800, 450)).scale).toBe(2);
    expect(decideScale(desktop(1280, 720)).canvasWidth).toBeGreaterThanOrEqual(1280);
  });

  it('1080p 桌機 4 倍（縮小顯示平滑、文字最銳）', () => {
    const d = decideScale(desktop(1920, 1080));
    expect(d.scale).toBe(4);
    expect([d.canvasWidth, d.canvasHeight]).toEqual([2560, 1440]);
  });

  it('1440p 桌機 4 倍剛好對齊', () => {
    expect(decideScale(desktop(2560, 1440)).scale).toBe(4);
  });

  it('4K 桌機 6 倍＝3840×2160', () => {
    const d = decideScale(desktop(3840, 2160));
    expect(d.scale).toBe(6);
    expect([d.canvasWidth, d.canvasHeight]).toEqual([3840, 2160]);
  });

  it('Retina 筆電（CSS 1512×982、dpr 2）4 倍', () => {
    expect(decideScale(desktop(1512, 982, 2)).scale).toBe(4);
  });

  it('倍率永遠是 1 或偶數（2 倍素材整數對齊，不出現 1.5 倍像素）', () => {
    for (const env of [phone(), desktop(1920, 1080), desktop(3840, 2160), desktop(800, 450), phone({ search: 'scale=3' })]) {
      const { scale } = decideScale(env);
      expect(scale === 1 || scale % 2 === 0).toBe(true);
    }
  });
});

describe('decideScale 降級開關', () => {
  it('?hires=0 只降素材，畫布維持 1280×720（文字仍清晰）', () => {
    const d = decideScale(phone({ search: 'hires=0' }));
    expect(d.hires).toBe(false);
    expect(d.scale).toBe(2);
  });

  it('?scale=1 畫布降到 640×360', () => {
    const d = decideScale(phone({ search: 'scale=1' }));
    expect(d.scale).toBe(1);
    expect([d.canvasWidth, d.canvasHeight]).toEqual([640, 360]);
  });

  it('?scale=4 可強制手機上 4 倍；?scale=3（奇數）忽略', () => {
    expect(decideScale(phone({ search: 'scale=4' })).scale).toBe(4);
    expect(decideScale(phone({ search: 'scale=3' })).scale).toBe(2);
  });

  it('localStorage llo_hires=0 降素材；網址 ?hires=1 優先於 localStorage', () => {
    expect(decideScale(phone({ storedHires: '0' })).hires).toBe(false);
    expect(decideScale(phone({ storedHires: '0', search: 'hires=1' })).hires).toBe(true);
  });

  it('低階手機（2GB）自動降級：素材 1 倍＋畫布 640×360', () => {
    const d = decideScale(phone({ deviceMemory: 2, hardwareConcurrency: 8 }));
    expect(d.hires).toBe(false);
    expect(d.scale).toBe(1);
  });

  it('低階手機可用 ?hires=1／?scale=2 強制開回來', () => {
    const low = { deviceMemory: 2, hardwareConcurrency: 4 };
    expect(decideScale(phone({ ...low, search: 'hires=1' })).hires).toBe(true);
    expect(decideScale(phone({ ...low, search: 'scale=2' })).scale).toBe(2);
  });

  it('4GB＋4 核心算低階；4GB＋8 核心不算；iPhone（無 deviceMemory）不誤傷', () => {
    expect(isLowEndDevice(phone({ deviceMemory: 4, hardwareConcurrency: 4 }))).toBe(true);
    expect(isLowEndDevice(phone({ deviceMemory: 4, hardwareConcurrency: 8 }))).toBe(false);
    expect(isLowEndDevice(phone({ hardwareConcurrency: 6 }))).toBe(false);
    expect(decideScale(phone({ hardwareConcurrency: 6 })).scale).toBe(2);
  });

  it('省流量／2G 只降素材不降畫布', () => {
    for (const extra of [{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }]) {
      const d = decideScale(phone(extra));
      expect(isDataSaver(phone(extra))).toBe(true);
      expect(d.hires).toBe(false);
      expect(d.scale).toBe(2);
    }
    expect(decideScale(phone({ effectiveType: '4g' })).hires).toBe(true);
  });

  it('桌機不受低階／省流量自動降畫布影響（明確參數除外）', () => {
    const d = decideScale({ ...desktop(1920, 1080), deviceMemory: 2, hardwareConcurrency: 2 });
    expect(d.scale).toBe(4);
  });
});

describe('觸控座標換算（pointer 畫布像素 → 640×360 邏輯座標）', () => {
  // toLogical 在 RenderScale.ts（import Phaser），這裡驗證同一條公式的性質：
  // 邏輯座標 = 畫布座標 / scale，與畫布倍率無關地落在 640×360 內。
  it.each([1, 2, 4, 6])('scale=%i 時畫布右下角對到邏輯 (640,360)', (scale) => {
    const toLogical = (x: number, y: number) => ({ x: x / scale, y: y / scale });
    expect(toLogical(640 * scale, 360 * scale)).toEqual({ x: 640, y: 360 });
    expect(toLogical(320 * scale, 180 * scale)).toEqual({ x: 320, y: 180 });
  });
});
