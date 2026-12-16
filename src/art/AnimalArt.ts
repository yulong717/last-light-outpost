import Phaser from 'phaser';
import { ANIMAL_SEQS } from './frameAnim';

/**
 * 動物霧屍的程式化像素圖（fallback，hires PNG 存在時不用）：屍犬、屍鴉、屍熊。
 * 精細像素畫法（ART_STYLE_SPEC §2）：左上 45° 光、每體積 4 階、1px selout 外框
 * （鄰近色最暗階、右下更深）、毛髮斑點與肌肉分界線。影格順序不變。
 * 本體尺寸照規格 §2.1：屍犬約 38×27、屍熊約 64×48（人立更高）、屍鴉 24×18 邏輯 px；
 * 畫格（canvas）維持原尺寸留邊距，Grid 用座標縮放把本體畫到規格大小。
 *
 * 每種動物的影格（朝右繪製）：
 *   屍犬 48×32：0–3 奔跑、4 蓄勢、5 撲咬、6–8 倒地
 *   屍鴉 32×24：0–3 拍翅、4 俯衝、5–6 墜落
 *   屍熊 80×56：0–3 行走、4 人立、5 揮掌、6–8 倒地
 */

export type AnimalKind = 'dog' | 'crow' | 'bear';

export interface AnimalFrameInfo {
  w: number;
  h: number;
  frames: number;
  /** 腳底所在列（屍鴉是「身體中心」所在列，飛行高度另外加） */
  footRow: number;
  walk: number[];
  attack: number[];
  death: number[];
  walkRate: number;
}

export const ANIMAL_FRAMES: Record<AnimalKind, AnimalFrameInfo> = {
  dog: { w: 48, h: 32, frames: 9, footRow: 30, walk: [0, 1, 2, 3], attack: [4, 5, 5, 0], death: [6, 7, 8], walkRate: 12 },
  crow: { w: 32, h: 24, frames: 7, footRow: 12, walk: [0, 1, 2, 3], attack: [4], death: [5, 6], walkRate: 14 },
  bear: { w: 80, h: 56, frames: 9, footRow: 54, walk: [0, 1, 2, 3], attack: [4, 4, 5, 5, 0], death: [6, 7, 8], walkRate: 6 },
};

/** 每種動物的毛色（暗、中、亮） */
export const ANIMAL_PALETTES: Record<AnimalKind, [number, number, number][]> = {
  dog: [
    [0x3a2c20, 0x5a4430, 0x7a6044],
    [0x1e1e22, 0x323238, 0x4a4a52],
    [0x56564e, 0x76766a, 0x96968a],
    [0x6a4a26, 0x8e6838, 0xae8a52],
  ],
  crow: [
    [0x101018, 0x1e1e2c, 0x343448],
    [0x141414, 0x262624, 0x3c3a38],
  ],
  bear: [
    [0x2e1e12, 0x4a321e, 0x684830],
    [0x18141a, 0x2a2428, 0x403638],
  ],
};

/** selout：鄰近色最暗階往灰綠收，右下更深（同 Painter.selout） */
function seloutOf(c: number, deep: boolean): number {
  const k = deep ? 0.2 : 0.34;
  const r = Math.round(((c >> 16) & 255) * k * 0.65 + 0x14 * 0.35);
  const g = Math.round(((c >> 8) & 255) * k * 0.65 + 0x1a * 0.35);
  const b = Math.round((c & 255) * k * 0.65 + 0x16 * 0.35);
  return (r << 16) | (g << 8) | b;
}
const FLESH = [0x6a1a1a, 0x9a3a3a, 0xc06a6a];
const BONE = 0xd8d0b8;
const EYE = 0xff3a2a;

/** 一格畫布：顏色格子（0 = 透明） */
class Grid {
  readonly px: Int32Array;
  /** 座標縮放：繞錨點 (ax, ay) 把本體畫到規格尺寸（外框仍 1px） */
  sx = 1;
  sy = 1;
  ax = 0;
  ay = 0;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.px = new Int32Array(w * h).fill(-1);
  }
  private tx(x: number): number {
    return Math.round(this.ax + (x - this.ax) * this.sx);
  }
  private ty(y: number): number {
    return Math.round(this.ay + (y - this.ay) * this.sy);
  }
  set(x: number, y: number, c: number): void {
    x = this.tx(x);
    y = this.ty(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px[y * this.w + x] = c;
  }
  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return -1;
    return this.px[y * this.w + x];
  }
  /** 四階陰影橢圓：左上 45° 光（左上最亮、右下最暗），含毛髮斑點 */
  ellipse(cx: number, cy: number, rx: number, ry: number, pal: readonly number[], tilt = 0): void {
    const deep = darken(pal[0], 0.72);
    for (let y = Math.floor(cy - ry - Math.abs(tilt) * rx); y <= Math.ceil(cy + ry + Math.abs(tilt) * rx); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx) / rx;
        const yy = y - tilt * (x - cx);
        const dy = (yy - cy) / ry;
        if (dx * dx + dy * dy > 1) continue;
        const v = -(dx + dy) / 2; // 左上 +、右下 -
        let c = v > 0.42 ? pal[2] : v > 0.1 ? pal[1] : v > -0.32 ? pal[0] : deep;
        // 毛髮：確定性斑點，亮區加深一階、暗區提亮一階，避免平塗
        const n = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        if (n % 11 === 0) c = c === pal[2] ? pal[1] : c === pal[1] ? pal[0] : c === pal[0] ? pal[1] : pal[0];
        this.set(x, y, c);
      }
    }
  }
  /** 粗線（四肢、尾巴） */
  line(x0: number, y0: number, x1: number, y1: number, width: number, c: number): void {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const r = width / 2;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const y = y0 + ((y1 - y0) * i) / n;
      for (let oy = -r; oy < r; oy++) for (let ox = -r; ox < r; ox++) this.set(x + ox + 0.5, y + oy + 0.5, c);
    }
  }
  rect(x: number, y: number, w: number, h: number, c: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  tri(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: number): void {
    const minX = Math.floor(Math.min(ax, bx, cx));
    const maxX = Math.ceil(Math.max(ax, bx, cx));
    const minY = Math.floor(Math.min(ay, by, cy));
    const maxY = Math.ceil(Math.max(ay, by, cy));
    const sgn = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
      (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d1 = sgn(x, y, ax, ay, bx, by);
        const d2 = sgn(x, y, bx, by, cx, cy);
        const d3 = sgn(x, y, cx, cy, ax, ay);
        const neg = d1 < 0 || d2 < 0 || d3 < 0;
        const pos = d1 > 0 || d2 > 0 || d3 > 0;
        if (!(neg && pos)) this.set(x, y, c);
      }
    }
  }
  /** 只畫在已經有顏色的地方（傷口、肋骨） */
  paint(x: number, y: number, c: number): void {
    if (this.get(this.tx(x), this.ty(y)) >= 0) this.set(x, y, c);
  }
  /** 自動 selout 外框：取鄰近色的最暗階，右下背光側更深（同 Painter.selout） */
  outline(): void {
    const add: [number, number][] = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.get(x, y) >= 0) continue;
        const nb: [number, number, boolean][] = [
          [x - 1, y, true],
          [x, y - 1, true],
          [x + 1, y, false],
          [x, y + 1, false],
        ];
        for (const [nx, ny, deep] of nb) {
          const c = this.get(nx, ny);
          if (c >= 0) {
            add.push([y * this.w + x, seloutOf(c, deep)]);
            break;
          }
        }
      }
    }
    for (const [i, c] of add) this.px[i] = c;
  }
}

/** 前後腿擺動：phase 0..1，回傳腳掌相對髖部的位移 */
function legSwing(phase: number, len: number, amp: number): [number, number] {
  const a = Math.sin(phase * Math.PI * 2) * amp;
  const lift = Math.max(0, Math.cos(phase * Math.PI * 2)) * 2;
  return [Math.sin(a) * len, Math.cos(a) * len - lift];
}

// ───────────────────────── 屍犬 ─────────────────────────

function drawDog(g: Grid, f: number, pal: [number, number, number], seed: number): void {
  const dark = pal[0];
  const far = darken(pal[0], 0.7);
  if (f >= 6) {
    // 倒地：側躺，腿僵直伸出
    const k = f - 6;
    const lift = [6, 2, 0][k];
    const tilt = [0.25, 0.08, 0][k];
    const cy = 24 - lift;
    g.line(14, cy + 3, 8, cy + 6, 2, dark);
    for (const [hx, dx] of [
      [17, 5],
      [20, 6],
      [30, 6],
      [33, 5],
    ])
      g.line(hx, cy + 3, hx + dx, cy + 5 + (k === 0 ? 2 : 0), 2, hx % 2 ? far : dark);
    g.ellipse(24, cy, 11, 4.5, pal, tilt);
    g.ellipse(36, cy + 1, 4, 3.5, pal, tilt);
    g.rect(39, cy + 1, 5, 2, pal[1]);
    for (let i = 0; i < 4; i++) g.paint(21 + i * 2, cy - 1, BONE);
    g.outline();
    g.set(38, cy, 0x4a1010);
    return;
  }
  const run = f <= 3;
  const phase = run ? f / 4 : 0;
  const bob = run ? (f % 2 === 0 ? 0 : -1) : 0;
  // 蓄勢：身體壓低；撲咬：前高後低、四肢伸直
  const pitch = f === 4 ? 0.08 : f === 5 ? -0.28 : 0;
  const crouch = f === 4 ? 3 : f === 5 ? -3 : 0;
  const Y = (x: number, y: number) => y + bob + crouch + pitch * (x - 24);

  // 尾巴（下垂、破爛）
  g.line(13, Y(13, 13), 7, Y(7, 15 + (f % 2)), 2, dark);
  // 遠側的腿（暗一點）
  const legs: [number, number, number][] = [
    [29, 0.5, 1],
    [16, 0, 1],
    [32, 0, 0],
    [19, 0.5, 0],
  ];
  for (const [hx, off, isFar] of legs) {
    const hy = Y(hx, 19);
    let dx: number;
    let dy: number;
    if (f === 5) {
      // 撲出去：前腳往前伸、後腳往後蹬
      [dx, dy] = hx > 24 ? [7, 6] : [-7, 6];
    } else if (f === 4) {
      [dx, dy] = hx > 24 ? [2, 7] : [-2, 7];
    } else [dx, dy] = legSwing(phase + off, 10, 0.55);
    const footY = Math.min(29, hy + dy);
    const kx = hx + dx * 0.4 + (hx > 24 ? -1 : 1);
    const ky = hy + (footY - hy) * 0.5;
    const c = isFar ? far : dark;
    g.line(hx, hy, kx, ky, 3, c);
    g.line(kx, ky, hx + dx, footY, 2, c);
  }
  // 身體
  g.ellipse(23, Y(23, 15), 11, 5, pal, pitch);
  g.ellipse(32, Y(32, 15), 5, 5.5, pal, pitch);
  // 脖子與頭
  g.line(34, Y(34, 13), 38, Y(38, 10), 5, pal[1]);
  g.ellipse(39, Y(39, 9), 4.5, 3.5, pal, pitch);
  const open = f === 5 || f === 4 ? 2 : run && f % 2 ? 1 : 0;
  g.rect(42, Y(42, 9), 5, 2, pal[1]);
  g.rect(42, Y(42, 11) + open, 4, 1, pal[0]);
  // 耳朵
  g.tri(36, Y(36, 7), 37, Y(37, 3), 39, Y(39, 6), pal[0]);
  // 腐爛：露出的肋骨與肉
  const r = rng(seed);
  for (let i = 0; i < 4; i++) {
    const x = 20 + i * 2;
    g.paint(x, Y(x, 14), BONE);
    g.paint(x, Y(x, 15), FLESH[0]);
    g.paint(x + 1, Y(x + 1, 14), FLESH[1]);
  }
  for (let i = 0; i < 3; i++) {
    const x = 14 + Math.floor(r() * 18);
    g.paint(x, Y(x, 12 + Math.floor(r() * 3)), FLESH[Math.floor(r() * 3)]);
  }
  // 肌肉分界：肩與臀的暗線、背線高光
  g.line(31, Y(31, 11), 33, Y(33, 18), 1, pal[0]);
  g.line(16, Y(16, 11), 14, Y(14, 18), 1, pal[0]);
  g.outline();
  // 眼睛與牙齒畫在外框之後，不會被描邊吃掉
  g.set(40, Y(40, 8), EYE);
  g.set(43, Y(43, 10) + (open ? 1 : 0), BONE);
  g.set(45, Y(45, 10) + (open ? 1 : 0), BONE);
}

// ───────────────────────── 屍鴉 ─────────────────────────

function drawCrow(g: Grid, f: number, pal: [number, number, number], seed: number): void {
  const wing = pal[0];
  const wingHi = pal[1];
  if (f === 6) {
    // 躺在地上：身體壓扁、翅膀攤開
    g.tri(6, 21, 15, 18, 26, 22, wing);
    g.ellipse(16, 20, 6, 2.5, pal);
    g.ellipse(22, 20, 2.5, 2, pal);
    g.rect(24, 20, 3, 1, 0x707070);
    g.outline();
    return;
  }
  const dive = f === 4;
  const fallen = f === 5;
  const pitch = dive ? 0.35 : fallen ? -0.5 : 0;
  const Y = (x: number, y: number) => y + pitch * (x - 15);
  // 尾羽
  g.tri(5, Y(5, 10), 10, Y(10, 11), 5, Y(5, 14), wing);
  // 遠側翅膀
  const tips: [number, number][] = [
    [7, 0],
    [2, 6],
    [5, 20],
    [2, 8],
  ];
  const [tx, ty] = dive ? [6, Y(6, 10)] : fallen ? [10, 4] : tips[f];
  g.tri(12, Y(12, 11), 18, Y(18, 11), tx + 3, ty + (f === 0 ? 1 : 0), darken(wing, 0.7));
  // 身體與頭
  g.ellipse(15, Y(15, 12), 6, 3.5, pal, pitch);
  g.ellipse(21, Y(21, 10), 3, 3, pal, pitch);
  // 嘴
  g.rect(24, Y(24, 10), 3, 1, 0x8a8a80);
  g.rect(24, Y(24, 11), 2, 1, 0x6a6a60);
  // 近側翅膀
  g.tri(11, Y(11, 11), 18, Y(18, 11), tx, ty, wingHi);
  if (!dive && !fallen) for (let i = 0; i < 3; i++) g.paint(tx + 1 + i, ty + (f === 2 ? -1 : 1) * i * 0.5, wing);
  // 羽毛分層：近側翅膀兩道暗線、背部左上高光
  g.line(12, Y(12, 12), 17, Y(17, 12), 1, wing);
  g.paint(13, Y(13, 10), pal[2]);
  g.paint(14, Y(14, 10), pal[2]);
  // 腐爛：翅膀破洞、露骨
  const r = rng(seed);
  g.paint(13, Y(13, 13), FLESH[1]);
  if (r() < 0.6) g.paint(16, Y(16, 14), BONE);
  // 腳（垂著）
  g.set(14, Y(14, 16), 0x5a5a50);
  g.set(17, Y(17, 16), 0x5a5a50);
  g.outline();
  g.set(22, Y(22, 9), EYE);
}

// ───────────────────────── 屍熊 ─────────────────────────

function drawBear(g: Grid, f: number, pal: [number, number, number], seed: number): void {
  const dark = pal[0];
  const far = darken(pal[0], 0.75);
  if (f >= 6) {
    const k = f - 6;
    const lift = [8, 3, 0][k];
    const cy = 44 - lift;
    for (const [hx, dx] of [
      [22, 6],
      [30, 7],
      [48, 7],
      [54, 6],
    ])
      g.line(hx, cy + 5, hx + dx, cy + 8 + (k === 0 ? 2 : 0), 5, hx % 4 ? far : dark);
    g.ellipse(38, cy, 21, 8, pal, k === 0 ? 0.1 : 0);
    g.ellipse(60, cy + 2, 7, 6, pal);
    g.rect(64, cy + 3, 6, 4, pal[1]);
    for (let i = 0; i < 5; i++) g.paint(32 + i * 2, cy - 2, BONE);
    g.outline();
    return;
  }
  const walk = f <= 3;
  const phase = walk ? f / 4 : 0;
  const bob = walk ? (f % 2 === 0 ? 0 : -1) : 0;
  // 人立：前高後低；揮掌：身體前傾
  const pitch = f === 4 ? -0.35 : f === 5 ? 0.06 : 0;
  const Y = (x: number, y: number) => y + bob + pitch * (x - 30);

  const legs: [number, number, number][] = [
    [46, 0.5, 1],
    [22, 0, 1],
    [52, 0, 0],
    [28, 0.5, 0],
  ];
  for (const [hx, off, isFar] of legs) {
    const front = hx > 36;
    const hy = Y(hx, 38);
    let dx: number;
    let dy: number;
    if (f === 4 && front) [dx, dy] = [6, -4];
    else if (f === 5 && front) [dx, dy] = isFar ? [4, 10] : [14, 2];
    else if (walk) [dx, dy] = legSwing(phase + off, 16, 0.35);
    else [dx, dy] = [0, 16];
    const footY = Math.min(54, hy + dy);
    const c = isFar ? far : dark;
    g.line(hx, hy, hx + dx * 0.5, hy + (footY - hy) * 0.5, 7, c);
    g.line(hx + dx * 0.5, hy + (footY - hy) * 0.5, hx + dx, footY, 6, c);
    // 爪子
    if (!isFar || f === 5) for (let i = 0; i < 3; i++) g.set(hx + dx + 2 + i, footY + (f === 5 && front ? -1 : 0), BONE);
  }
  // 身體、肩峰
  g.ellipse(36, Y(36, 30), 20, 12, pal, pitch);
  g.ellipse(44, Y(44, 22), 10, 7, pal, pitch);
  // 頭
  g.ellipse(60, Y(60, 23), 8, 7, pal, pitch);
  g.rect(66, Y(66, 24), 6, 5, pal[1]);
  g.rect(70, Y(70, 24), 2, 2, 0x1a1414);
  // 張嘴
  const open = f === 4 || f === 5 ? 2 : 0;
  g.rect(65, Y(65, 29) + open, 6, 2, pal[0]);
  // 耳朵
  g.ellipse(55, Y(55, 16), 2.5, 2.5, pal);
  g.ellipse(61, Y(61, 15), 2.5, 2.5, pal);
  // 腐爛：側腹撕開露出肋骨
  for (let i = 0; i < 6; i++) {
    const x = 28 + i * 2;
    for (let j = 0; j < 6; j++) g.paint(x, Y(x, 29 + j), j % 2 ? FLESH[0] : FLESH[1]);
    for (let j = 0; j < 6; j++) g.paint(x, Y(x, 29 + j), BONE);
    g.paint(x + 1, Y(x + 1, 30), FLESH[0]);
    g.paint(x + 1, Y(x + 1, 33), FLESH[2]);
  }
  const r = rng(seed);
  for (let i = 0; i < 6; i++) {
    const x = 20 + Math.floor(r() * 36);
    g.paint(x, Y(x, 22 + Math.floor(r() * 14)), FLESH[Math.floor(r() * 3)]);
  }
  // 肌肉分界與背部鬃毛高光
  g.line(48, Y(48, 24), 50, Y(50, 36), 1, pal[0]);
  g.line(24, Y(24, 24), 22, Y(22, 36), 1, pal[0]);
  g.outline();
  g.set(63, Y(63, 20), EYE);
  g.set(64, Y(64, 20), EYE);
  if (open) for (const x of [66, 68, 70]) g.set(x, Y(x, 29), BONE);
}

// ───────────────────────── 合成 ─────────────────────────

function darken(c: number, k: number): number {
  return (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);
}

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const DRAW: Record<AnimalKind, (g: Grid, f: number, pal: [number, number, number], seed: number) => void> = {
  dog: drawDog,
  crow: drawCrow,
  bear: drawBear,
};

/** 合成（或取出快取）一種動物的一個毛色，回傳貼圖 key，並建立 _walk/_attack/_death 動畫 */
export function composeAnimal(scene: Phaser.Scene, kind: AnimalKind, variant: number): string {
  const pals = ANIMAL_PALETTES[kind];
  const v = ((variant % pals.length) + pals.length) % pals.length;
  const key = `animal_${kind}_${v}`;
  const info = ANIMAL_FRAMES[kind];
  // 2 倍版（public/assets/sprites/hires/animal_<kind>_<v>.png，tools/art/ai/build_hires_animals.py）已由 BootScene 載入：只補動畫
  if (scene.textures.exists(key)) {
    if (!scene.anims.exists(`${key}_walk`)) makeAnims(scene, kind, key);
    return key;
  }
  const cv = document.createElement('canvas');
  cv.width = info.w * info.frames;
  cv.height = info.h;
  const cx = cv.getContext('2d')!;
  const img = cx.createImageData(cv.width, cv.height);
  for (let f = 0; f < info.frames; f++) {
    const g = new Grid(info.w, info.h);
    // 本體尺寸校正到規格 §2.1（畫格不變）：屍犬 40×27→38×27、屍熊寬 56→64、高 41→45
    // （規格 48 高會讓人立影格超出 56 高畫格被裁，先到 45；屍鴉本體約 22×16、翼展已達規格，維持）
    if (kind === 'dog') {
      g.sx = 38 / 40;
      g.ax = 24;
      g.ay = info.footRow;
    } else if (kind === 'bear') {
      g.sx = 64 / 56;
      g.sy = 45 / 41;
      g.ax = 44;
      g.ay = info.footRow;
    }
    DRAW[kind](g, f, pals[v], 7 + v * 31);
    for (let y = 0; y < info.h; y++) {
      for (let x = 0; x < info.w; x++) {
        const c = g.px[y * info.w + x];
        if (c < 0) continue;
        const i = (y * cv.width + f * info.w + x) * 4;
        img.data[i] = (c >> 16) & 255;
        img.data[i + 1] = (c >> 8) & 255;
        img.data[i + 2] = c & 255;
        img.data[i + 3] = 255;
      }
    }
  }
  // 程式畫的備援版也補幀（和 hires 圖集同一套序列）：兩幀 alpha 加權、取主導色、門檻切邊
  const seq = ANIMAL_SEQS[kind];
  const total = seq.death[seq.death.length - 1] + 1;
  const wide = document.createElement('canvas');
  wide.width = info.w * total;
  wide.height = info.h;
  const wctx = wide.getContext('2d')!;
  const wimg = wctx.createImageData(wide.width, info.h);
  const srcFrame = (f: number, x: number, y: number) => (y * cv.width + f * info.w + x) * 4;
  const putFrame = (dst: number, a: number, b: number, t: number) => {
    for (let y = 0; y < info.h; y++) {
      for (let x = 0; x < info.w; x++) {
        const ia = srcFrame(a, x, y);
        const ib = srcFrame(b, x, y);
        const aa = img.data[ia + 3] / 255;
        const ab = img.data[ib + 3] / 255;
        if ((1 - t) * aa + t * ab <= 0.58) continue;
        const src = t * ab > (1 - t) * aa ? ib : ia;
        const j = (y * wide.width + dst * info.w + x) * 4;
        wimg.data[j] = img.data[src];
        wimg.data[j + 1] = img.data[src + 1];
        wimg.data[j + 2] = img.data[src + 2];
        wimg.data[j + 3] = 255;
      }
    }
  };
  for (let f = 0; f < info.frames; f++) putFrame(f, f, f, 0);
  const groups: { pairs: [number, number][]; inserts: number }[] =
    kind === 'crow'
      ? [
          { pairs: [[0, 1], [1, 2], [2, 3], [3, 0]], inserts: 2 },
          { pairs: [[3, 4], [4, 0]], inserts: 1 },
          { pairs: [[5, 6]], inserts: 2 },
        ]
      : [
          { pairs: [[0, 1], [1, 2], [2, 3], [3, 0]], inserts: 2 },
          { pairs: [[4, 5], [5, 0]], inserts: 1 },
          { pairs: [[6, 7], [7, 8]], inserts: 2 },
        ];
  let app = info.frames;
  for (const g of groups) {
    for (const [a, b] of g.pairs) {
      for (let k = 1; k <= g.inserts; k++) putFrame(app++, a, b, k / (g.inserts + 1));
    }
  }
  wctx.putImageData(wimg, 0, 0);
  const tex = scene.textures.addCanvas(key, wide)!;
  for (let f = 0; f < total; f++) tex.add(f, 0, f * info.w, 0, info.w, info.h);
  makeAnims(scene, kind, key);
  return key;
}

function makeAnims(scene: Phaser.Scene, kind: AnimalKind, key: string): void {
  const info = ANIMAL_FRAMES[kind];
  const seq = ANIMAL_SEQS[kind];
  const total = scene.textures.get(key).frameTotal - 1;
  const expanded = total > seq.original;
  const fr = (list: readonly number[]) => list.filter((f) => f < total).map((frame) => ({ key, frame }));
  // 逐格補幀：移動 4→12 格、攻擊與死亡同步加密，總時長不變
  scene.anims.create({ key: `${key}_walk`, frames: fr(expanded ? seq.walk : info.walk), frameRate: expanded ? info.walkRate * 3 : info.walkRate, repeat: -1 });
  scene.anims.create({ key: `${key}_attack`, frames: fr(expanded ? seq.attack : info.attack), frameRate: kind === 'crow' ? 18 : 18 });
  scene.anims.create({ key: `${key}_death`, frames: fr(expanded ? seq.death : info.death), frameRate: kind === 'crow' ? 12 : 23 });
}
