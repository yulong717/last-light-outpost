// 各種建築正面的程式繪圖（街道、住宅、加油站、醫院、學校…）。
import Phaser from 'phaser';
import { OUTLINE, Painter, desat, mix, tone } from '../art/Painter';
import type { LocationTheme } from '../data/scenery';
import {
  B,
  FLOOR_H,
  M,
  type Sign,
  acUnit,
  sandbagAt,
  shutter,
  sidewalkTrim,
} from './sceneryCommon';

/** 二樓窗（1.2 × 1.4m → 38×45，32px/m） */
export function upperWindows(p: Painter, x: number, w: number, top: number, rnd: Phaser.Math.RandomDataGenerator, bars = false): void {
  const n = Math.max(1, Math.floor((w - 20) / 56));
  const gap = (w - n * 38) / (n + 1);
  for (let i = 0; i < n; i++) {
    const wx = Math.round(x + gap + i * (38 + gap));
    p.window(wx, top, 38, 45, { lit: rnd.frac() < 0.07, broken: rnd.frac() < 0.25, bars: bars || rnd.frac() < 0.35, blinds: rnd.frac() < 0.2 });
    if (rnd.frac() < 0.4) acUnit(p, wx + 6, top + 49);
  }
}

/** 一排店面：一樓鐵捲門＋招牌，上面是二樓窗戶；偶爾是倒塌的空地 */
export function facadeStreet(p: Painter, W: number, t: LocationTheme, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  const names = ['五金行', '小吃', '藥局', '當舖', '網咖', '早餐', '機車行', '眼鏡', '自助餐', '理髮'];
  rnd.shuffle(names);
  let shop = 0;
  const signCols = [0xc83a2a, 0x2a6ac8, 0x3a9a50, 0xd8a020, 0x8a3ac0].map((c) => desat(c, 0.38)); // 招牌非互動物件，降飽和
  for (let x = 0; x < W; ) {
    const w = rnd.between(4, 6) * M;
    if (rnd.frac() < 0.12) {
      // 倒塌的空地：瓦礫堆、露出的鋼筋
      for (let i = 0; i < 30; i++) p.rect(x + rnd.between(0, w - 16), B - rnd.between(4, 40), rnd.between(8, 22), rnd.between(4, 12), tone(t.wall, rnd.frac() * 0.2 - 0.1));
      for (let i = 0; i < 4; i++) p.line(x + 20 + i * 30, B - 30, x + 26 + i * 30, B - 90 - i * 10, 0x5a3a22);
      x += w;
      continue;
    }
    const wall = tone(t.wall, rnd.frac() * 0.25 - 0.1);
    p.box(x, 0, w, B, wall, { light: 0.08 });
    // 樓層分隔
    p.rect(x + 1, B - FLOOR_H - 4, w - 2, 4, tone(wall, -0.3));
    upperWindows(p, x, w, B - FLOOR_H - 72, rnd);
    // 招牌（70cm 高）
    const sc = signCols[rnd.between(0, signCols.length - 1)];
    p.box(x + 6, B - FLOOR_H + 4, w - 12, 24, sc);
    p.rect(x + 8, B - FLOOR_H + 6, w - 16, 1, tone(sc, 0.4));
    signs.push({ x: x + w / 2, y: B - FLOOR_H + 16, text: names[shop++ % names.length], color: '#f4ecd8', size: 11 });
    // 一樓：2.6m 高的鐵捲門
    const open = rnd.frac();
    shutter(p, x + 10, B - 83, w - 20, 83, open < 0.25 ? 0.35 : open < 0.4 ? 0.15 : 0);
    // 塗鴉
    if (rnd.frac() < 0.4) p.dither(x + 20, B - 60, rnd.between(30, 60), 16, rnd.pick([0xc83a2a, 0x3a9ae0, 0xe8e040]), 0.4, 0.7);
    x += w;
  }
  sidewalkTrim(p, W);
}

/** 透天厝：一樓騎樓與鐵捲門、二樓陽台鐵窗、冷氣機、直立招牌 */
export function facadeHomes(p: Painter, W: number, _t: LocationTheme, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  const tiles = [0xa89a88, 0x8a7a6a, 0xb8b0a0, 0x7a8a8a, 0x9a8070];
  for (let x = 0; x < W; ) {
    const w = Math.round(rnd.between(42, 50) * M / 10);
    const c = tiles[rnd.between(0, tiles.length - 1)];
    p.box(x, 0, w, B, c, { light: 0.06 });
    for (let y = 2; y < B - FLOOR_H; y += 5) p.rect(x + 1, y, w - 2, 1, tone(c, -0.08));
    // 二樓：凸出的陽台＋整片鐵窗
    const by = B - FLOOR_H - 4;
    p.rect(x + 2, by - 76, w - 4, 76, tone(c, -0.35));
    p.window(x + 8, by - 70, w - 16, 54, { lit: rnd.frac() < 0.08, glass: 0x1c2630 });
    for (let i = x + 6; i < x + w - 6; i += 5) p.rect(i, by - 72, 1, 70, 0x2a2a2a);
    p.rect(x + 4, by - 72, w - 8, 2, 0x2a2a2a);
    p.rect(x + 4, by - 40, w - 8, 1, 0x2a2a2a);
    p.box(x, by - 4, w, 8, tone(c, -0.2));
    if (rnd.frac() < 0.35) for (let i = 0; i < 4; i++) p.rect(x + 16 + i * 22, by - 60, 12, 18, rnd.pick([0xc83a2a, 0xe8e8e0, 0x3a6ac8]));
    if (rnd.frac() < 0.6) acUnit(p, x + w - 36, by - 100);
    // 一樓騎樓：前面兩根柱子，裡面暗暗的鐵捲門
    p.rect(x, B - FLOOR_H + 4, w, FLOOR_H - 4, tone(c, -0.55));
    const open = rnd.frac() < 0.25 ? 0.3 : 0;
    shutter(p, x + 18, B - 80, w - 36, 80, open);
    p.box(x, B - FLOOR_H + 4, 12, FLOOR_H - 4, tone(c, 0.05));
    p.box(x + w - 12, B - FLOOR_H + 4, 12, FLOOR_H - 4, tone(c, 0.05));
    // 直立招牌
    if (rnd.frac() < 0.35) {
      const sc = desat(rnd.pick([0xc83a2a, 0x2a6ac8, 0x3a9a50]), 0.38);
      p.box(x + w - 22, by - 150, 18, 90, sc);
      signs.push({ x: x + w - 13, y: by - 105, text: rnd.pick(['診所', '補習', '小吃', '茶']), color: '#ffffff', size: 9 });
    }
    x += w;
  }
  sidewalkTrim(p, W);
}

/** 加油站：5m 高的雨棚、便利商店、修車間、價目牌 */
export function facadeGas(p: Painter, W: number, _t: LocationTheme, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[], start = 0): void {
  for (let x0 = start; x0 < W; x0 += 760) {
    // 便利商店（3.6m 高）
    const sx = x0 + 330;
    const sw = 220;
    p.box(sx, B - 124, sw, 124, 0xd8d4c8);
    p.rect(sx + 1, B - 124, sw - 2, 22, 0x2a8a4a);
    p.rect(sx + 1, B - 104, sw - 2, 4, 0xe8a020);
    signs.push({ x: sx + sw / 2, y: B - 113, text: '便利商店', color: '#ffffff', size: 11 });
    for (let wx = sx + 10; wx < sx + sw - 50; wx += 52) p.window(wx, B - 92, 46, 76, { glass: 0x1a2a2a, lit: wx === sx + 62, broken: rnd.frac() < 0.4 });
    p.rect(sx + sw - 46, B - 80, 36, 80, OUTLINE);
    p.rect(sx + sw - 45, B - 79, 34, 79, 0x1a2830);
    // 修車間（兩個 3m 寬的車位）
    const gx = x0 + 570;
    p.box(gx, B - 140, 230, 140, 0x8a8478);
    p.rect(gx + 1, B - 140, 228, 10, 0x4a4a4a);
    signs.push({ x: gx + 115, y: B - 122, text: '修車保養', color: '#3a3a3a', size: 10 });
    for (const dx of [10, 120]) shutter(p, gx + dx, B - 102, 100, 102, rnd.frac() < 0.5 ? 0.55 : 0);
    // 雨棚（底部離地 5m）
    const cx = x0 + 20;
    const cw = 290;
    for (const px of [cx + 40, cx + cw - 56]) p.box(px, B - 170, 16, 170, 0xd8d4c8, { light: 0.1 });
    p.box(cx, B - 204, cw, 36, 0xe8e4d8);
    p.rect(cx + 1, B - 190, cw - 2, 10, 0xc83020);
    p.rect(cx + 2, B - 169, cw - 4, 2, 0xfff4c0);
    signs.push({ x: cx + cw / 2, y: B - 196, text: '加油站', color: '#c83020', size: 10 });
    // 價目牌（立柱）
    const px = x0 + 300;
    p.rect(px + 8, 10, 6, B - 10, 0x3a3f46);
    p.box(px - 6, 0, 34, 60, 0x1a1a1a);
    p.rect(px - 4, 2, 30, 10, 0xc83020);
    for (let i = 0; i < 4; i++) p.rect(px - 3, 16 + i * 10, 28, 8, 0x3a1a0a);
    for (let i = 0; i < 4; i++) p.rect(px - 1, 18 + i * 10, rnd.between(12, 24), 4, 0xe86020);
  }
  sidewalkTrim(p, W);
}

/** 超市：4.5m 高的立面、整片玻璃窗裡看得到貨架、綠色招牌 */
export function facadeMarket(p: Painter, W: number, _t: LocationTheme, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  p.box(0, 0, W, B, 0xa8a49a, { outline: null });
  for (let x0 = 0; x0 < W; x0 += 640) {
    const w = Math.min(600, W - x0 - 20);
    if (w < 140) break;
    p.box(x0 + 10, B - 154, w, 154, 0xc8c4b8);
    p.rect(x0 + 11, B - 154, w - 2, 34, 0x2a8a4a);
    p.rect(x0 + 11, B - 122, w - 2, 3, 0xf0d040);
    signs.push({ x: x0 + 10 + w / 2, y: B - 137, text: '全聯社區超市', color: '#ffffff', size: 14 });
    const doorX = x0 + 10 + Math.round(w / 2) - 34;
    for (let wx = x0 + 20; wx < x0 + w - 60; wx += 66) {
      if (wx + 60 > doorX && wx < doorX + 68) continue;
      p.window(wx, B - 112, 60, 96, { glass: 0x1a2830, broken: rnd.frac() < 0.3 });
      for (let sy = B - 100; sy < B - 22; sy += 16) {
        p.rect(wx + 3, sy, 54, 2, 0x4a5058);
        for (let k = wx + 4; k < wx + 56; k += 5) if (rnd.frac() < 0.55) p.rect(k, sy - 7, 4, 7, rnd.pick([0x8a2a22, 0x2a5a8a, 0x8a7a2a]), 0.6);
      }
      if (rnd.frac() < 0.4) p.rect(wx + 8, B - 70, 16, 22, 0xf0e070);
    }
    // 自動門（2m 寬、2.2m 高）
    p.rect(doorX, B - 76, 68, 76, OUTLINE);
    p.rect(doorX + 1, B - 75, 33, 75, 0x1a2830);
    p.rect(doorX + 34, B - 75, 33, 75, 0x0a1014);
    p.rect(doorX, B - 82, 68, 6, 0x6a6e72);
  }
  sidewalkTrim(p, W);
}

/** 停車場：遠處的商場側牆＋2m 高的鐵絲網圍籬 */
export function facadeParking(p: Painter, W: number, t: LocationTheme, _rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  p.box(0, B - 150, W, 120, tone(t.wall, -0.1), { outline: null });
  for (let x = 40; x < W; x += 220) {
    p.rect(x, B - 130, 110, 60, tone(t.wall, -0.25));
    p.rect(x + 3, B - 127, 104, 3, tone(t.wall, 0.1));
  }
  for (let x = 160; x < W; x += 440) {
    p.box(x, B - 140, 40, 40, 0x2a5aa8);
    signs.push({ x: x + 20, y: B - 120, text: 'P', color: '#ffffff', size: 20 });
  }
  // 鐵絲網圍籬（2m）
  const top = B - 68;
  for (let x = 0; x < W; x += 3) for (let y = top; y < B; y += 6) p.px(x, y + (x % 6 === 0 ? 0 : 3), 0x6a7078, 0.6);
  for (let x = 0; x < W; x += 80) p.rect(x, top - 2, 3, 70, 0x5a6068);
  p.rect(0, top - 2, W, 2, 0x7a8088);
  sidewalkTrim(p, W);
}

/** 醫院：白色大樓、急診雨棚與自動門、紅十字 */
export function facadeHospital(p: Painter, W: number, _t: LocationTheme, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  p.box(0, 0, W, B, 0xc8ccc8, { outline: null });
  const fl = Math.round(3.6 * M);
  p.rect(0, B - fl - 6, W, 6, 0xa8aca8);
  for (let x = 14; x < W - 50; x += 72) p.window(x, B - fl - 60, 52, 46, { glass: 0x2a3a48, lit: rnd.frac() < 0.05, broken: rnd.frac() < 0.15, blinds: rnd.frac() < 0.4 });
  // 一樓：牆面窗
  for (let x = 14; x < W - 50; x += 72) p.window(x, B - 96, 52, 56, { glass: 0x2a3a48, broken: rnd.frac() < 0.2 });
  for (let x0 = 60; x0 < W; x0 += 520) {
    // 急診入口：雨棚（離地 3m）、2.4m 高的自動門
    p.rect(x0 - 10, B - 112, 240, 110, 0xb8bcb8);
    p.box(x0 - 20, B - 124, 260, 22, 0xe8e8e0);
    p.rect(x0 - 19, B - 112, 258, 6, 0xc82828);
    signs.push({ x: x0 + 110, y: B - 117, text: '急診 EMERGENCY', color: '#c82828', size: 10 });
    for (const px of [x0 - 12, x0 + 226]) p.box(px, B - 102, 8, 102, 0xd0d0c8);
    p.rect(x0 + 50, B - 82, 120, 82, OUTLINE);
    p.rect(x0 + 51, B - 81, 59, 81, 0x1a2830);
    p.rect(x0 + 111, B - 81, 58, 81, 0x1a2830);
    p.line(x0 + 54, B - 6, x0 + 90, B - 76, 0x3a4a58);
    p.rect(x0 + 80, B - 46, 6, 7, 0x6a1a12);
    p.rect(x0 + 140, B - 32, 7, 6, 0x6a1a12);
    // 紅十字（在二樓牆上）
    p.box(x0 + 300, B - fl - 64, 50, 50, 0xf0f0f0);
    p.rect(x0 + 319, B - fl - 58, 12, 38, 0xc82828);
    p.rect(x0 + 306, B - fl - 45, 38, 12, 0xc82828);
  }
  signs.push({ x: Math.min(W - 120, 420), y: B - fl - 20, text: '市立醫院', color: '#2a4a6a', size: 12 });
  sidewalkTrim(p, W);
}

/** 警察局：藍色腰帶、窗加鐵條、台階入口、旗桿 */
export function facadePolice(p: Painter, W: number, _t: LocationTheme, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  p.box(0, 0, W, B, 0x8a909a, { outline: null });
  const fl = FLOOR_H;
  p.rect(0, B - fl - 2, W, 26, 0x2a4a9a);
  p.rect(0, B - fl + 24, W, 3, 0xf0f0f0);
  for (let x0 = 0; x0 < W; x0 += 520) {
    signs.push({ x: x0 + 260, y: B - fl + 11, text: '警察局 POLICE', color: '#ffffff', size: 12 });
    for (let wx = x0 + 20; wx < x0 + 500; wx += 64) {
      p.window(wx, B - fl - 72, 41, 56, { bars: true, blinds: true, lit: rnd.frac() < 0.06 });
      if (Math.abs(wx - (x0 + 240)) > 50) p.window(wx, B - 74, 41, 50, { bars: true, broken: rnd.frac() < 0.3 });
    }
    // 入口：雙開門 2.4m、台階
    const ex = x0 + 222;
    p.rect(ex - 6, B - 92, 80, 4, 0x6a7078);
    p.rect(ex, B - 82, 68, 78, OUTLINE);
    p.rect(ex + 1, B - 81, 33, 77, 0x14181c);
    p.rect(ex + 35, B - 81, 32, 77, 0x14181c);
    p.rect(ex - 10, B - 4, 88, 4, 0xa8aca8);
    p.rect(ex + 32, B - 88, 4, 4, 0xff3030);
  }
  sidewalkTrim(p, W);
}

/** 軍方檢查站：3.6m 高的水泥 T 牆、蛇籠鐵絲網、探照燈、沙包工事 */
export function facadeMilitary(p: Painter, W: number, t: LocationTheme, rnd: Phaser.Math.RandomDataGenerator): void {
  const h = Math.round(3.6 * M);
  for (let x = 0; x < W; x += 52) {
    p.box(x, B - h, 50, h, 0x8a8678, { light: 0.12 });
    p.rect(x + 6, B - h + 10, 38, 2, 0x6a665a);
    p.rect(x + 22, B - h - 4, 6, 6, 0x5a564a);
    if (rnd.frac() < 0.2) p.rect(x + 10, B - h + 30, 28, 12, 0xd8c890);
    if (rnd.frac() < 0.3) p.dither(x + 2, B - h + 2, 46, 40, 0x2a2420, 0.25);
  }
  // 蛇籠鐵絲網
  for (let x = 0; x < W; x += 12) {
    p.circle(x + 6, B - h - 8, 6, 0x8a9098, 0.7);
    p.circle(x + 6, B - h - 8, 5, mix(t.sky[1], 0x000000, 0.5), 1);
  }
  // 探照燈塔
  for (let x = 200; x < W; x += 480) {
    p.rect(x, 0, 5, B - h, 0x3a3f46);
    p.box(x - 10, 6, 24, 16, 0x2a2e34);
    p.rect(x - 7, 10, 18, 8, 0xfff0b0);
  }
  // 沙包工事（1m 高）
  for (let x = 80; x < W; x += 340) {
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - r; i++) sandbagAt(p, x + i * 22 + r * 11, B - 9 - r * 8);
  }
  sidewalkTrim(p, W, 0x5a5444);
}

/** 國小：走廊式校舍（一樓走廊、教室門窗、二樓欄杆）、前面 1.8m 的圍牆 */
export function facadeSchool(p: Painter, W: number, _t: LocationTheme, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  const fl = Math.round(3.6 * M);
  p.box(0, 0, W, B, 0xd8c8a0, { outline: null });
  // 一樓走廊（暗）＋教室
  p.rect(0, B - fl + 10, W, fl - 10, 0x8a7a5a);
  for (let x = 20; x < W - 120; x += 240) {
    p.rect(x, B - 74, 34, 72, 0x3a5a7a);
    p.rect(x + 3, B - 70, 28, 22, 0x2a3a48);
    p.window(x + 50, B - 96, 150, 50, { glass: 0x2a3a48, broken: rnd.frac() < 0.2 });
    signs.push({ x: x + 17, y: B - 84, text: `${rnd.between(1, 6)}年${rnd.between(1, 5)}班`, color: '#2a2a2a', size: 7 });
  }
  // 走廊柱子
  for (let x = 0; x < W; x += 120) p.box(x, B - fl + 10, 14, fl - 10, 0xd8c8a0, { light: 0.1 });
  // 二樓：欄杆＋教室窗
  p.rect(0, B - fl, W, 12, 0xb8a880);
  for (let x = 0; x < W; x += 5) p.rect(x, B - fl - 34, 1, 34, 0x6a7a8a);
  p.rect(0, B - fl - 34, W, 2, 0x6a7a8a);
  for (let x = 30; x < W - 160; x += 240) p.window(x + 50, B - fl - 80, 150, 40, { glass: 0x2a3a48, broken: rnd.frac() < 0.2 });
  signs.push({ x: Math.min(W - 120, 520), y: B - fl - 60, text: '光明國小', color: '#8a2a22', size: 14 });
  // 圍牆（1.8m）與鐵欄
  const wallH = Math.round(1.2 * M);
  for (let x = 0; x < W; x += 102) {
    p.box(x, B - wallH, 102, wallH, 0xc8b898, { light: 0.1 });
    p.rect(x + 1, B - wallH, 100, 4, 0x9a2a22);
    p.box(x + 44, B - wallH - 22, 14, wallH + 22, 0xb8a880);
  }
  for (let x = 0; x < W; x += 6) p.rect(x, B - wallH - 20, 2, 20, 0x3a4a5a);
  p.rect(0, B - wallH - 20, W, 2, 0x3a4a5a);
  sidewalkTrim(p, W);
}

/**
 * 頂樓：沒有建築立面，看出去是天空和遠方的城市。
 * 前景是女兒牆＋1.2m 鐵欄杆、水塔、冷氣主機，最右邊是樓梯間的小屋。
 */
export function facadeRooftop(p: Painter, W: number, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  const wallH = Math.round(0.6 * M);
  const railH = Math.round(1.1 * M);
  // 水塔（架高的圓桶）
  for (let x = 180; x < W - 300; x += 520) {
    const tx = x + rnd.between(-40, 40);
    p.rect(tx + 6, B - 150, 4, 110, 0x3a3e44);
    p.rect(tx + 70, B - 150, 4, 110, 0x3a3e44);
    p.rect(tx + 6, B - 100, 68, 3, 0x3a3e44);
    p.box(tx, B - 210, 80, 62, 0x8a9aa8, { light: 0.2 });
    for (let k = 0; k < 4; k++) p.rect(tx, B - 200 + k * 14, 80, 2, 0x6a7a88);
    p.rect(tx + 34, B - 220, 12, 10, 0x6a7a88);
  }
  // 冷氣主機
  for (let x = 420; x < W - 260; x += 380) {
    p.box(x, B - 44, 52, 30, 0xb8bcc0);
    p.circle(x + 18, B - 29, 10, 0x6a7076);
    p.circle(x + 18, B - 29, 3, 0x3a3e44);
  }
  // 女兒牆＋欄杆
  p.box(0, B - wallH, W, wallH, 0x9a968a, { light: 0.1 });
  p.rect(0, B - wallH, W, 3, 0xb8b4a8);
  for (let x = 0; x < W; x += 6) p.rect(x, B - wallH - railH, 2, railH, 0x4a5058);
  p.rect(0, B - wallH - railH, W, 3, 0x5a6068);
  p.rect(0, B - wallH - railH / 2, W, 2, 0x4a5058);
  // 樓梯間（右邊的小屋，門開著，裡面是黑的）
  // 門的中心對準關卡出口（世界寬 − 34）
  const hx = W - 150;
  const hh = Math.round(3 * M);
  p.box(hx, B - hh, 150, hh, 0xc8c0a8, { light: 0.12 });
  p.rect(hx, B - hh, 150, 6, 0x8a8470);
  p.rect(hx + 96, B - 76, 40, 76, 0x07080a);
  p.rect(hx + 96, B - 76, 40, 2, 0x3a3a34);
  p.box(hx + 20, B - 92, 34, 14, 0x2e6b3a);
  signs.push({ x: hx + 37, y: B - 85, text: '樓梯', color: '#ffffff', size: 7 });
  sidewalkTrim(p, W);
}

/**
 * 後巷：兩側高牆夾出來的窄巷。磚牆、鐵窗、冷氣主機、排水管、掛在頭上的電線，
 * 據點那一頭（左邊）是拉下一半的鐵捲門。
 */
export function facadeAlley(p: Painter, W: number, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  // 磚牆（整片蓋滿，看不到天空的下半）
  p.rect(0, 30, W, B - 30, 0x4a3a34);
  for (let y = 34; y < B; y += 8) {
    const off = (y / 8) % 2 ? 0 : 12;
    p.rect(0, y, W, 1, 0x3a2c28);
    for (let x = off; x < W; x += 24) p.rect(x, y, 1, 8, 0x3a2c28);
  }
  for (let x = 0; x < W; x += 37) p.dither(x, 40 + ((x * 13) % 120), 20 + (x % 30), 10, 0x2a201c, 0.3);
  // 二、三樓的鐵窗與冷氣
  for (let x = rnd.between(30, 90); x < W - 60; x += rnd.between(150, 230)) {
    const top = rnd.between(48, 70);
    p.window(x, top, 40, 44, { bars: true, glass: 0x1e252e, lit: rnd.frac() < 0.08, broken: rnd.frac() < 0.3 });
    if (rnd.frac() < 0.6) acUnit(p, x + 6, top + 48);
  }
  // 排水管
  for (let x = rnd.between(80, 160); x < W; x += rnd.between(220, 340)) {
    p.rect(x, 30, 5, B - 30, 0x5a5e64);
    p.rect(x - 1, B - 10, 7, 10, 0x4a4e54);
  }
  // 頭上的電線
  for (let k = 0; k < 3; k++) {
    const y0 = 34 + k * 9;
    for (let x = 0; x < W; x += 2) p.rect(x, y0 + Math.round(Math.sin(x / 90 + k) * 4), 2, 1, 0x101114);
  }
  // 後門與鐵捲門
  for (let x = rnd.between(300, 420); x < W - 80; x += rnd.between(260, 380)) {
    if (rnd.frac() < 0.5) shutter(p, x, B - 70, 64, 68, rnd.frac() * 0.3);
    else {
      p.box(x, B - 72, 34, 72, 0x3a4048);
      p.rect(x + 26, B - 38, 3, 3, 0xc8b070);
    }
  }
  signs.push({ x: Math.min(W - 80, 700), y: 46, text: '禁止停車', color: '#e8e0d0', size: 8 });
  sidewalkTrim(p, W);
}

/**
 * 孤島小店：空曠路口正中間孤零零一間 24 小時便利商店，兩側是拆光的空地與倒掉的圍籬，
 * 看得出霧屍可以從左右兩邊同時過來。店裡的燈還亮著。
 */
export function facadeIslandShop(p: Painter, W: number, t: LocationTheme, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  const cx = Math.round(W / 2);
  // 兩側：空地上的瓦礫、倒塌的工地圍籬、孤立的電線桿
  for (let x = 0; x < W; x += rnd.between(18, 40)) {
    if (Math.abs(x - cx) < 150) continue;
    p.rect(x, B - rnd.between(3, 14), rnd.between(8, 26), rnd.between(3, 10), tone(t.wall, rnd.frac() * 0.2 - 0.25));
  }
  for (const side of [-1, 1]) {
    // 工地圍籬：一段立著、一段倒了
    const x0 = side < 0 ? 40 : cx + 190;
    const x1 = side < 0 ? cx - 190 : W - 40;
    for (let x = x0; x < x1; x += 46) {
      const down = rnd.frac() < 0.35;
      if (down) p.rect(x, B - 8, 44, 6, 0x6a7078);
      else {
        p.rect(x, B - 52, 44, 50, 0x8a9096);
        p.rect(x, B - 52, 44, 3, 0xb8bcc0);
        for (let k = 0; k < 44; k += 6) p.rect(x + k, B - 49, 1, 47, 0x6a7078);
        if (rnd.frac() < 0.4) p.dither(x + 4, B - 40, 30, 14, rnd.pick([0xc83a2a, 0x3a9ae0, 0xe8e040]), 0.35, 0.6);
      }
      p.rect(x, B - 56, 2, 56, 0x4a4e54);
    }
    // 電線桿
    const px = cx + side * 260;
    p.rect(px, 24, 5, B - 24, 0x5a4a3a);
    p.rect(px - 14, 40, 33, 3, 0x4a3a2a);
  }
  for (let k = 0; k < 2; k++) p.wire(cx - 258, 42 + k * 6, cx + 262, 42 + k * 6, 10, 0x101114);
  // ── 便利商店（7m 寬 × 一層樓高，平頂） ──
  const w = 7 * M;
  const x = cx - Math.round(w / 2);
  const top = B - FLOOR_H - 18;
  p.box(x - 4, top - 6, w + 8, 8, 0xd8dcd8);
  p.box(x, top, w, B - top, 0xe6e2d6, { light: 0.06 });
  // 招牌色帶（綠橘兩條）
  p.rect(x, top + 4, w, 6, 0x2a9a6a);
  p.rect(x, top + 10, w, 5, 0xe0782a);
  p.rect(x, top + 15, w, 3, 0xc83a2a);
  signs.push({ x: cx, y: top + 26, text: '孤島小店　24H', color: '#2a4a3a', size: 10 });
  // 大片玻璃窗：裡面的貨架和燈
  const gy = top + 36;
  const gh = B - gy - 8;
  p.rect(x + 8, gy, w - 16, gh, 0x1a2a30);
  p.rect(x + 8, gy, w - 16, gh, 0xf0e8a0, 0.22);
  for (let k = 0; k < 3; k++) {
    const sy = gy + 12 + k * 18;
    p.rect(x + 14, sy, w - 28, 2, 0x5a6a70);
    for (let i = x + 16; i < x + w - 18; i += rnd.between(4, 7)) p.rect(i, sy - rnd.between(4, 9), 3, 4, rnd.pick([0xc83a2a, 0x3a9ae0, 0xe8e040, 0x9ad17a, 0xe0e0e0]), 0.8);
  }
  // 窗框與玻璃反光、木板釘起來的破窗
  for (let i = x + 8; i <= x + w - 8; i += Math.round((w - 16) / 4)) p.rect(i - 1, gy, 2, gh, 0x9aa0a4);
  p.rect(x + 8, gy, w - 16, 2, 0x9aa0a4);
  for (let k = 0; k < 4; k++) p.line(x + 20 + k * 52, gy + 4, x + 32 + k * 52, gy + 20, 0xffffff, 0.25);
  for (const bx of [x + 14, x + w - 62]) {
    p.rect(bx, gy + 20, 48, 6, 0x8a6a44);
    p.rect(bx + 4, gy + 34, 44, 6, 0x7a5a3a);
  }
  // 自動門（中間）
  p.rect(cx - 18, gy + 6, 36, gh - 6, 0x22343a);
  p.rect(cx - 1, gy + 6, 2, gh - 6, 0x9aa0a4);
  p.rect(cx - 18, B - 10, 36, 2, 0x5a6064);
  // 外面的冰櫃與招牌燈箱
  p.box(x - 30, B - 34, 22, 34, 0x3a8ac8);
  p.rect(x - 28, B - 30, 18, 12, 0xd8f0ff, 0.7);
  p.box(x + w + 8, B - 26, 26, 26, 0xc83a2a);
  p.rect(x + w + 10, B - 22, 22, 8, 0xf8e0a0, 0.8);
  sidewalkTrim(p, W);
}

/**
 * 工地（爛尾樓據點的背景）：後面一整排蓋到一半的大樓，掛著綠色安全網，遠處一座塔吊。
 * 前景的樓板、樓梯、鷹架由 src/scenery/FloorsStructure.ts 畫（蓋在這張上面）。
 */
export function facadeSite(p: Painter, W: number, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): void {
  // 後排大樓：水泥骨架，有的包著安全網
  for (let x = -20; x < W; x += rnd.between(120, 190)) {
    const w = rnd.between(90, 150);
    const top = rnd.between(20, 70);
    const netted = rnd.frac() < 0.55;
    p.rect(x, top, w, B - top, 0x3a3c40);
    // 樓板線＋柱子
    for (let y = top + 6; y < B; y += 30) p.rect(x, y, w, 4, 0x5a5c60);
    for (let k = 0; k <= w; k += 36) p.rect(x + k, top, 4, B - top, 0x4e5054);
    // 還沒砌牆的格子：看得到裡面黑黑的
    for (let y = top + 10; y < B - 20; y += 30) for (let k = 6; k < w - 30; k += 36) if (rnd.frac() < 0.7) p.rect(x + k, y, 26, 20, 0x15171a);
    // 頂上冒出來的鋼筋
    for (let k = 2; k < w; k += 6) p.rect(x + k, top - rnd.between(4, 10), 1, 10, 0x7a5a44);
    if (netted) {
      p.rect(x - 2, top + 20, w + 4, B - top - 20, 0x2a6a3a, 0.75);
      for (let y = top + 22; y < B; y += 4) p.rect(x - 2, y, w + 4, 1, 0x1e4e2a, 0.6);
      p.dither(x + 6, top + 40, w - 12, 40, 0x3a8a4a, 0.25);
    }
  }
  // 塔吊：直立的格構塔、橫臂、吊鉤
  const cx = Math.round(W * 0.62);
  p.rect(cx, 4, 10, B - 4, 0xc8a030);
  for (let y = 8; y < B; y += 10) p.line(cx, y, cx + 10, y + 10, 0x8a6a20);
  p.rect(cx - 220, 10, 320, 6, 0xc8a030);
  for (let x = cx - 220; x < cx + 100; x += 10) p.line(x, 10, x + 10, 16, 0x8a6a20);
  p.box(cx + 60, 16, 30, 22, 0x6a6c70);
  p.rect(cx - 150, 16, 1, 70, 0x101114);
  p.rect(cx - 156, 86, 13, 4, 0x2a2c30);
  signs.push({ x: Math.min(W - 120, 900), y: 130, text: '工地重地　閒人勿進', color: '#f0d040', size: 8 });
}
