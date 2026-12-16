import Phaser from 'phaser';
import { PALETTE } from './palette';

/**
 * 程式畫的手臂與手（WeaponRig 用）：以「貼圖像素」為格子畫，跟 128 人物、新槍同精度。
 *
 * - 一格 = 0.5 邏輯像素（128 人物顯示成 64 高，一個貼圖像素就是半格）
 * - 每段是一個粗細漸變的膠囊（上臂 → 前臂 → 手），合成一個剪影後才描 1 格外框，
 *   關節處不會出現內部的框線
 * - 上緣亮一階、下緣暗一階（跟 WeaponArt 的上色規則一樣）
 * - 輸出時把同一列、同色的格子合併成一個矩形，Graphics 指令數很少
 */

export const CELL = 0.5;
const OUTLINE = PALETTE.ink_warm; // 對齊主調色盤 ink 系（暖膚色描邊）

export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** 兩端半徑（邏輯像素） */
  ra: number;
  rb: number;
  fill: number;
  hi: number;
  lo: number;
}

/** 調亮（amt > 0）或調暗（amt < 0） */
export function shade(c: number, amt: number): number {
  const f = (v: number) => Math.round(Math.max(0, Math.min(255, amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return (f((c >> 16) & 255) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
}

/**
 * 兩節 IK：肩膀到手，手肘往畫面下方彎。
 * 距離超過上臂＋前臂時兩節一起等比拉長（長槍的護木手），不會斷開。
 */
export function solveElbow(sx: number, sy: number, hx: number, hy: number, l1: number, l2: number): { x: number; y: number } {
  const dx = hx - sx;
  const dy = hy - sy;
  const d = Math.max(0.001, Math.hypot(dx, dy));
  let a = l1;
  let b = l2;
  // 永遠留一點彎，手臂不會變成死板的直棍
  if (d > (a + b) * 0.97) {
    const k = (d / 0.97) / (a + b);
    a *= k;
    b *= k;
  }
  // 餘弦定理：沿肩→手方向走 along，再往法線方向偏 h
  const along = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - along * along));
  const ux = dx / d;
  const uy = dy / d;
  // 兩條法線挑 y 比較大的（畫面往下）
  let nx = -uy;
  let ny = ux;
  if (ny < 0 || (ny === 0 && nx > 0)) {
    nx = -nx;
    ny = -ny;
  }
  return { x: sx + ux * along + nx * h, y: sy + uy * along + ny * h };
}

function segDist(px: number, py: number, s: Seg): { d: number; t: number; side: number } {
  const vx = s.bx - s.ax;
  const vy = s.by - s.ay;
  const L2 = vx * vx + vy * vy;
  const t = L2 > 0 ? Phaser.Math.Clamp(((px - s.ax) * vx + (py - s.ay) * vy) / L2, 0, 1) : 0;
  const cx = s.ax + vx * t;
  const cy = s.ay + vy * t;
  const ox = px - cx;
  const oy = py - cy;
  // side：沿「朝上」法線的投影，> 0 在上緣
  const L = Math.sqrt(L2) || 1;
  let nx = vy / L;
  let ny = -vx / L;
  if (ny > 0 || (ny === 0 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  return { d: Math.hypot(ox, oy), t, side: ox * nx + oy * ny };
}

/** 把一組膠囊畫成一個帶外框、明暗的像素剪影。後面的段蓋在前面的段上。 */
export function paintSegs(g: Phaser.GameObjects.Graphics, segs: Seg[]): void {
  if (!segs.length) return;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of segs) {
    const r = Math.max(s.ra, s.rb) + CELL * 1.5;
    x0 = Math.min(x0, s.ax - r, s.bx - r);
    y0 = Math.min(y0, s.ay - r, s.by - r);
    x1 = Math.max(x1, s.ax + r, s.bx + r);
    y1 = Math.max(y1, s.ay + r, s.by + r);
  }
  const i0 = Math.floor(x0 / CELL);
  const i1 = Math.ceil(x1 / CELL);
  const j0 = Math.floor(y0 / CELL);
  const j1 = Math.ceil(y1 / CELL);
  for (let j = j0; j <= j1; j++) {
    const py = (j + 0.5) * CELL;
    let runCol = -1;
    let runStart = 0;
    const flush = (end: number) => {
      if (runCol >= 0) g.fillStyle(runCol, 1).fillRect(runStart * CELL, j * CELL, (end - runStart) * CELL, CELL);
    };
    for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) * CELL;
      let col = -1;
      let edge = false;
      for (let k = segs.length - 1; k >= 0; k--) {
        const s = segs[k];
        const m = segDist(px, py, s);
        const r = s.ra + (s.rb - s.ra) * m.t;
        if (m.d <= r) {
          col = m.side > r * 0.4 ? s.hi : m.side < -r * 0.4 ? s.lo : s.fill;
          break;
        }
        if (m.d <= r + CELL) edge = true;
      }
      if (col < 0 && edge) col = OUTLINE;
      if (col !== runCol) {
        flush(i);
        runCol = col;
        runStart = i;
      }
    }
    flush(i1 + 1);
  }
}

export interface ArmColors {
  sleeve: number;
  sleeveHi: number;
  skin: number;
}

/** 一隻手臂（含手）的膠囊組。handDir：手掌朝向（弧度），握槍時沿握把往下，扶護木時沿槍管。 */
export function armSegs(
  c: ArmColors,
  sx: number,
  sy: number,
  hx: number,
  hy: number,
  s: number,
  opts: { hand?: boolean; handDir?: number; upper?: number; fore?: number } = {},
): Seg[] {
  const l1 = (opts.upper ?? 6.5) * s;
  const l2 = (opts.fore ?? 6) * s;
  const e = solveElbow(sx, sy, hx, hy, l1, l2);
  const lo = shade(c.sleeve, -0.3);
  const segs: Seg[] = [
    { ax: sx, ay: sy, bx: e.x, by: e.y, ra: 1.75 * s, rb: 1.45 * s, fill: c.sleeve, hi: c.sleeveHi, lo },
    { ax: e.x, ay: e.y, bx: hx, by: hy, ra: 1.45 * s, rb: 1.1 * s, fill: c.sleeve, hi: c.sleeveHi, lo },
  ];
  if (opts.hand !== false) segs.push(...handSegs(c, hx, hy, s, opts.handDir ?? Math.atan2(hy - e.y, hx - e.x)));
  return segs;
}

/** 手：一個短拳頭膠囊＋手腕一格袖口 */
export function handSegs(c: ArmColors, hx: number, hy: number, s: number, dir: number): Seg[] {
  const len = 1.6 * s;
  const ex = hx + Math.cos(dir) * len;
  const ey = hy + Math.sin(dir) * len;
  return [{ ax: hx, ay: hy, bx: ex, by: ey, ra: 1.25 * s, rb: 1.15 * s, fill: c.skin, hi: shade(c.skin, 0.18), lo: shade(c.skin, -0.25) }];
}
