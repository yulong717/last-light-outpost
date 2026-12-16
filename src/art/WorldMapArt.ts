import Phaser from 'phaser';
import { ROUTE_EDGES, WORLD_H, WORLD_W, edgePath, getNode } from '../data/route';
import { park, parking } from './MapArt';
import { canvasTexture, mix, OUTLINE, tone, type Painter } from './Painter';

/**
 * 城市大地圖（俯視像素畫，世界座標 1:1）。
 * 真實的對照景物：中間一條大河（中正大橋、斷掉的舊鐵橋）、南邊鐵路、中央公園、
 * 東北山區與往北撤離的快速公路。路線沿著馬路走，每個地點畫出自己的招牌建築。
 * 之後換成 Meta AI 的 A2 正式圖時，只要換掉這張貼圖（見 docs/ROUTE.md）。
 */

export const WORLD_MAP_KEY = 'world_map';

const GROUND = 0x232a35;
const ROAD = 0x1c212a;
const LANE = 0x8a7a48;
const WALK = 0x323a47;
const WATER = 0x1a3550;

/** 河道中心線（給地圖和畫面共用） */
export function riverX(y: number): number {
  return 610 + Math.sin(y * 0.012) * 28 + (y - 360) * 0.06;
}

export function ensureWorldMap(scene: Phaser.Scene): string {
  if (scene.textures.exists(WORLD_MAP_KEY)) return WORLD_MAP_KEY;
  canvasTexture(scene, WORLD_MAP_KEY, WORLD_W, WORLD_H, (p) => {
    p.rect(0, 0, WORLD_W, WORLD_H, GROUND);
    blocks(p);
    hills(p);
    park(p, 250, 452, 70, 70);
    pond(p, 285, 488);
    railway(p);
    arterials(p);
    routeRoads(p);
    river(p);
    highway(p);
    landmarks(p);
    debris(p);
    fog(p);
  }, WORLD_MAP_KEY, { detail: true, density: 3 });
  return WORLD_MAP_KEY;
}

// ── 底：街區 ──

function blocks(p: Painter): void {
  const BW = 40;
  const BH = 34;
  for (let by = 4; by < WORLD_H; by += BH) {
    for (let bx = 4; bx < WORLD_W; bx += BW) {
      // 街區內縮隨機：建築退縮與巷寬不一，不再整片等距格子
      const ix = p.rnd.between(2, 6);
      const iy = p.rnd.between(2, 5);
      const w = BW - ix - p.rnd.between(2, 6);
      const h = BH - iy - p.rnd.between(2, 5);
      p.rect(bx + ix - 2, by + iy - 2, w + 4, h + 4, WALK);
      p.rect(bx + ix - 2, by + iy - 2, w + 4, 1, tone(WALK, 0.15));
      const r = p.rnd.frac();
      if (r < 0.06) park(p, bx + ix, by + iy, w, h);
      else if (r < 0.12) parking(p, bx + ix, by + iy, w, h);
      else if (r < 0.16) {
        // 空地/廢墟：碎磚與雜草，打破建築連續面
        p.rect(bx + ix, by + iy, w, h, 0x2c2c26);
        for (let i = 0; i < 26; i++) p.px(bx + ix + p.rnd.between(1, w - 2), by + iy + p.rnd.between(1, h - 2), p.rnd.pick([0x4a4438, 0x3a4a34, 0x5a5040]));
      } else townhouses(p, bx + ix, by + iy, w, h);
    }
  }
}

/** 一排窄長的透天厝：斜俯視，看得到朝南的正面（騎樓、窗）、頂樓水塔與鐵皮加蓋 */
function townhouses(p: Painter, x: number, y: number, w: number, h: number): void {
  if (p.rnd.frac() < 0.35) {
    roofs3d(p, x, y, w, h);
    return;
  }
  // 建築寬度隨機分割（4~9 格），不再每棟等寬
  const widths: number[] = [];
  for (let rest = w; rest > 0;) {
    const cw = rest <= 9 ? rest : p.rnd.between(4, 9);
    widths.push(cw);
    rest -= cw;
  }
  const pal = [0x5a4a40, 0x4a4e56, 0x5c5446, 0x3e4650, 0x4e443c, 0x56504a, 0x60504a, 0x44505c, 0x6a5a48, 0x4c5a52];
  let bx = x;
  for (const cw of widths) {
    const c = tone(p.rnd.pick(pal), p.rnd.frac() * 0.24 - 0.12);
    // 樓高不一：正面牆 3～7 格，頂樓跟著往上錯落；屋頂深度也隨機退縮
    const z = p.rnd.between(3, 7);
    const top = y + 7 - z + p.rnd.between(0, 2);
    const roofH = Math.max(8, h - 7 - p.rnd.between(0, 3));
    castShadow(p, bx, top, cw - 1, roofH + z, z);
    p.rect(bx, top, cw - 1, roofH + z, OUTLINE);
    p.rect(bx + 1, top + 1, cw - 3, roofH - 1, c);
    p.rect(bx + 1, top + 1, cw - 3, 1, tone(c, 0.3));
    facade(p, bx + 1, top + roofH, cw - 3, z - 1, c);
    // 屋頂種類：鐵皮條紋（直/橫）、綠屋頂、太陽能板、素面
    const roofKind = p.rnd.frac();
    if (roofKind < 0.32) {
      const tc = p.rnd.pick([0x6a7a8a, 0x8a5a3a, 0x5a7a6a, 0x7a6a52]);
      if (p.rnd.frac() < 0.5) for (let k = 0; k < cw - 3; k += 2) p.rect(bx + 1 + k, top + 2, 1, Math.floor(roofH / 2) - 1, tc);
      else for (let k = 0; k < Math.floor(roofH / 2); k += 2) p.rect(bx + 1, top + 2 + k, cw - 3, 1, tc);
    } else if (roofKind < 0.44) {
      p.rect(bx + 1, top + 1, cw - 3, Math.floor(roofH / 2), 0x3c4c36);
      for (let i = 0; i < cw; i++) p.px(bx + 1 + p.rnd.between(0, Math.max(0, cw - 4)), top + 1 + p.rnd.between(0, Math.max(0, Math.floor(roofH / 2) - 1)), 0x54684a);
    } else if (roofKind < 0.54 && cw >= 6) {
      p.rect(bx + 2, top + 2, cw - 5, 4, 0x24384e);
      p.rect(bx + 2, top + 2, cw - 5, 1, 0x3c5c7c);
    }
    // 水塔/冷氣位置隨機，不再每棟置中
    if (p.rnd.frac() < 0.55 && cw >= 5) {
      const tx = bx + p.rnd.between(2, cw - 3);
      p.px(tx, top + roofH - 3, 0x0c0e10);
      p.circle(tx, top + roofH - 5, 1, 0xa8b0b8);
      p.px(tx, top + roofH - 6, 0xd8dde2);
    }
    bx += cw;
  }
}

/** 往右下投的影子：樓越高影子越長，整張圖才有高低起伏 */
function castShadow(p: Painter, x: number, y: number, w: number, h: number, z: number): void {
  const d = Math.max(2, Math.round(z * 0.6));
  p.rect(x + d, y + d, w, h, 0x07080b, 0.55);
}

/** 朝南的正面牆：比屋頂暗，一排窗（夜裡零星亮著暖光） */
function facade(p: Painter, x: number, y: number, w: number, z: number, c: number): void {
  if (z <= 0 || w <= 0) return;
  const wall = tone(c, -0.42);
  p.rect(x, y, w, z, wall);
  p.rect(x, y, w, 1, tone(c, -0.6));
  for (let wy = y + 1; wy < y + z - 1; wy += 3) {
    for (let wx = x + 1; wx < x + w - 1; wx += 3) {
      const lit = p.rnd.frac() < 0.22;
      p.px(wx, wy, lit ? p.rnd.pick([0xffc86a, 0xffb050, 0xffe0a0]) : tone(wall, -0.35));
    }
  }
}

/** 街區切成 1～3 棟的公寓：屋頂＋正面牆＋投影 */
function roofs3d(p: Painter, x: number, y: number, w: number, h: number): void {
  const split = p.rnd.between(1, 3);
  // 不等寬分割＋色調抖動，避免公寓棟棟同寬同色
  const cuts = [0, ...Array.from({ length: split - 1 }, () => p.rnd.between(6, Math.max(7, w - 6))).sort((a, b) => a - b), w];
  for (let i = 0; i < split; i++) {
    const bx = x + cuts[i];
    const bw = cuts[i + 1] - cuts[i] - 1;
    if (bw < 4) continue;
    const c = tone(p.rnd.pick([0x4a4e56, 0x56504a, 0x5a5048, 0x44505a, 0x50565e, 0x5e5244, 0x46524c]), p.rnd.frac() * 0.24 - 0.12);
    const z = p.rnd.between(5, 10);
    const top = y + 9 - z;
    const roofH = Math.max(9, h - 9 - p.rnd.between(0, 3));
    castShadow(p, bx, top, bw, roofH + z, z);
    p.rect(bx, top, bw, roofH + z, OUTLINE);
    p.rect(bx + 1, top + 1, bw - 2, roofH - 1, c);
    p.rect(bx + 1, top + 1, bw - 2, 1, tone(c, 0.3));
    p.rect(bx + 1, top + 1, 1, roofH - 1, tone(c, 0.15));
    facade(p, bx + 1, top + roofH, bw - 2, z - 1, c);
    // 屋頂上的冷氣、水塔
    const n = p.rnd.between(0, 2);
    for (let k = 0; k < n; k++) {
      const ox = bx + p.rnd.between(2, Math.max(2, bw - 5));
      const oy = top + p.rnd.between(2, Math.max(2, roofH - 5));
      p.rect(ox + 1, oy + 1, 3, 3, 0x0c0e10, 0.6);
      p.rect(ox, oy, 3, 3, tone(c, 0.35));
      p.px(ox + 1, oy + 1, tone(c, -0.3));
    }
  }
}

function hills(p: Painter): void {
  for (let x = 900; x < WORLD_W; x++) {
    const top = 0;
    const bottom = Math.round(70 + Math.sin(x * 0.03) * 12 + (x - 900) * 0.12);
    p.rect(x, top, 1, bottom, 0x223228);
    if (x % 3 === 0) p.rect(x, bottom - 2, 1, 2, 0x2c4434);
  }
  for (let i = 0; i < 140; i++) {
    const x = p.rnd.between(905, WORLD_W - 4);
    const y = p.rnd.between(4, 90);
    if (y > 70 + (x - 900) * 0.12) continue;
    p.circle(x + 1, y + 1, 2, 0x121c14);
    p.circle(x, y, 2, 0x34583a);
    p.px(x - 1, y - 1, 0x4a7a4e);
  }
}

function pond(p: Painter, cx: number, cy: number): void {
  p.ellipse(cx, cy, 14, 7, 0x0e1a10);
  p.ellipse(cx, cy, 12, 6, 0x24506e);
  p.rect(cx - 6, cy - 2, 5, 1, 0x4a7aa0);
}

function railway(p: Painter): void {
  const y = 628;
  p.rect(0, y - 4, 560, 9, 0x2c2a28);
  for (let x = 0; x < 560; x += 4) p.rect(x, y - 3, 2, 7, 0x4a3a2c);
  p.rect(0, y - 2, 560, 1, 0x9a9aa0);
  p.rect(0, y + 2, 560, 1, 0x9a9aa0);
}

/** 主要幹道（不一定在路線上，讓城市看起來有路網） */
function arterials(p: Painter): void {
  road(p, [[0, 430], [WORLD_W, 430]], 12);
  road(p, [[0, 250], [560, 250]], 10);
  road(p, [[282, 0], [282, 720]], 8);
  road(p, [[500, 380], [500, 720]], 10);
  road(p, [[718, 90], [718, 720]], 10);
  road(p, [[640, 360], [1000, 360]], 8);
}

function routeRoads(p: Painter): void {
  for (const e of ROUTE_EDGES) road(p, edgePath(e), e.branch ? 7 : 10);
}

/** 一條路（折線）：柏油、邊線、中線虛線 */
function road(p: Painter, pts: [number, number][], w: number): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / n);
      const y = Math.round(y0 + ((y1 - y0) * k) / n);
      p.rect(x - w / 2 - 1, y - w / 2 - 1, w + 2, w + 2, tone(WALK, -0.1));
    }
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / n);
      const y = Math.round(y0 + ((y1 - y0) * k) / n);
      p.rect(x - w / 2, y - w / 2, w, w, ROAD);
      if (w >= 10 && k % 8 < 4) p.px(x, y, LANE);
    }
  }
}

function river(p: Painter): void {
  for (let y = 0; y < WORLD_H; y++) {
    const cx = Math.round(riverX(y));
    const half = 22;
    p.rect(cx - half - 3, y, 3, 1, 0x4a4a3a);
    p.rect(cx + half, y, 3, 1, 0x4a4a3a);
    p.rect(cx - half, y, half * 2, 1, WATER);
    if (y % 3 === 0) p.rect(cx - half + ((y * 13) % (half * 2 - 6)), y, 5, 1, mix(WATER, 0x7aa0c0, 0.4));
  }
  // 中正大橋（主線過河的地方）
  bridge(p, 470, 0x6a6c72);
  // 北邊的舊鐵橋：中間斷了
  const by = 214;
  const cx = Math.round(riverX(by));
  p.rect(cx - 34, by - 4, 26, 8, OUTLINE);
  p.rect(cx - 33, by - 3, 24, 6, 0x5a4a3a);
  p.rect(cx + 10, by - 4, 26, 8, OUTLINE);
  p.rect(cx + 11, by - 3, 24, 6, 0x5a4a3a);
  for (let x = cx - 33; x < cx + 35; x += 4) if (x < cx - 9 || x > cx + 10) p.px(x, by - 3, 0x8a7a5a);
}

function bridge(p: Painter, y: number, c: number): void {
  const cx = Math.round(riverX(y));
  p.rect(cx - 36, y - 8, 72, 16, OUTLINE);
  p.rect(cx - 35, y - 7, 70, 14, c);
  p.rect(cx - 35, y - 7, 70, 1, tone(c, 0.3));
  p.rect(cx - 35, y + 6, 70, 1, tone(c, -0.3));
  for (let x = cx - 32; x < cx + 34; x += 6) p.rect(x, y - 1, 3, 1, LANE);
}

function highway(p: Painter): void {
  const pts: [number, number][] = [];
  for (let t = 0; t <= 1; t += 0.002) {
    // 東南進城 → 公路加油站 → 往北出城
    const x = 940 + t * 260 - Math.sin(t * Math.PI) * 40;
    const y = 720 - t * 690;
    pts.push([x, y]);
  }
  for (const [x, y] of pts) p.rect(x - 10, y - 1, 20, 3, 0x34373c);
  for (const [x, y] of pts) p.rect(x - 9, y, 18, 1, 0x3c3f45);
  pts.forEach(([x, y], i) => {
    if (i % 10 < 5) p.px(x, y, 0xc8b060);
    p.px(x - 9, y, 0x8a8a8a);
    p.px(x + 8, y, 0x8a8a8a);
  });
}

// ── 地點的招牌建築 ──

function landmarks(p: Painter): void {
  const at = (id: string) => getNode(id)!;
  // 市立高中：校舍＋紅土跑道
  {
    const n = at('school');
    track(p, n.x - 56, n.y - 50, 60, 34);
    building(p, n.x + 8, n.y - 46, 30, 40, 0xc8b89a);
    p.rect(n.x + 8, n.y - 46, 30, 3, 0x7a3a2a);
  }
  // 光明國小
  {
    const n = at('schoolyard');
    track(p, n.x - 44, n.y - 30, 44, 26);
    building(p, n.x + 4, n.y - 28, 22, 26, 0xd0c4a4);
  }
  // 巷口透天厝：比旁邊亮一點的老透天
  {
    const n = at('house');
    building(p, n.x - 8, n.y - 26, 16, 22, 0x8a6a4a);
    p.rect(n.x - 6, n.y - 6, 12, 2, 0x3a3a3a);
    p.circle(n.x + 3, n.y - 22, 2, 0xb0b8c0);
  }
  // 社區超市：綠色招牌、停車場與棄車
  {
    const n = at('market');
    p.rect(n.x - 34, n.y - 4, 70, 26, 0x3a3d42);
    for (let x = n.x - 32; x < n.x + 34; x += 7) p.rect(x, n.y + 4, 1, 16, 0xb8b8b0);
    for (let i = 0; i < 6; i++) if (p.rnd.frac() < 0.7) car(p, n.x - 30 + i * 11, n.y + 6);
    building(p, n.x - 30, n.y - 34, 62, 28, 0xd8d4c8);
    p.rect(n.x - 30, n.y - 34, 62, 4, 0x3c8a4a);
  }
  // 後巷：窄巷、垃圾桶、鐵捲門
  {
    const n = at('alley');
    p.rect(n.x - 4, n.y - 34, 9, 30, 0x18191c);
    for (let i = 0; i < 3; i++) p.rect(n.x - 3, n.y - 30 + i * 9, 4, 5, 0x2e4a2e);
    p.rect(n.x - 6, n.y - 4, 12, 4, 0x8a8a8a);
    for (let x = n.x - 6; x < n.x + 6; x += 2) p.rect(x, n.y - 4, 1, 4, 0x5a5a5a);
  }
  // 鬧區・五金行：十字路口、翻倒的警車、燒毀的公車
  {
    const n = at('street');
    building(p, n.x - 40, n.y - 34, 30, 26, 0x7a7070);
    p.rect(n.x - 40, n.y - 34, 30, 4, 0xc04030);
    p.rect(n.x + 12, n.y + 6, 7, 11, 0xe8e8e8);
    p.rect(n.x + 12, n.y + 10, 7, 3, 0x1a1a1a);
    p.px(n.x + 13, n.y + 6, 0xd03030);
    p.px(n.x + 17, n.y + 6, 0x3050d0);
    p.rect(n.x - 22, n.y + 8, 24, 8, 0x2a2422);
    p.rect(n.x - 21, n.y + 9, 22, 6, 0x3a2e28);
    for (let i = 0; i < 4; i++) fire(p, n.x - 20 + i * 6, n.y + 7);
  }
  // 夜市：兩排彩色攤棚、燈籠
  {
    const n = at('nightmarket');
    const cols = [0xd04a4a, 0xe0a030, 0x3a8ad0, 0xd05aa0, 0x4ab070];
    p.rect(n.x - 70, n.y - 8, 140, 16, 0x3b2e2e);
    for (let i = 0; i < 14; i++) {
      const x = n.x - 70 + i * 10;
      p.rect(x, n.y - 16, 8, 7, cols[i % 5]);
      for (let k = 0; k < 8; k += 2) p.rect(x + k, n.y - 16, 1, 7, 0xffffff, 0.25);
      p.rect(x, n.y + 9, 8, 7, cols[(i + 2) % 5]);
    }
    for (let i = 0; i < 26; i++) p.px(n.x - 68 + p.rnd.between(0, 136), n.y - 6 + p.rnd.between(0, 11), p.rnd.pick([0xffd75a, 0xff6a6a, 0xffffff]));
    building(p, n.x - 14, n.y + 18, 18, 16, 0xd0a020);
  }
  // 市立醫院：白色大樓、紅十字、救護車
  {
    const n = at('hospital');
    building(p, n.x - 30, n.y - 44, 56, 38, 0xd8dcdf);
    p.rect(n.x - 5, n.y - 32, 6, 16, 0xc03030);
    p.rect(n.x - 10, n.y - 27, 16, 6, 0xc03030);
    p.rect(n.x + 30, n.y - 14, 8, 12, 0xe8e8e8);
    p.rect(n.x + 30, n.y - 10, 8, 2, 0xc03030);
  }
  // 爛尾樓工地：水泥骨架＋塔吊
  {
    const n = at('tower');
    p.rect(n.x - 22, n.y - 40, 36, 32, 0x6a6a64);
    for (let x = n.x - 22; x < n.x + 14; x += 6) p.rect(x, n.y - 40, 1, 32, 0x4a4a46);
    for (let y = n.y - 40; y < n.y - 8; y += 8) p.rect(n.x - 22, y, 36, 1, 0x4a4a46);
    p.line(n.x + 18, n.y - 8, n.x + 18, n.y - 52, 0xd0a030);
    p.line(n.x - 10, n.y - 52, n.x + 40, n.y - 52, 0xd0a030);
  }
  // 警察局：藍頂、警車
  {
    const n = at('police');
    building(p, n.x - 26, n.y - 40, 48, 32, 0x4a5a7a);
    p.rect(n.x - 26, n.y - 40, 48, 4, 0x2a3a6a);
    car(p, n.x + 26, n.y - 20, 0xe8e8e8);
  }
  // 孤島小店：路口中間的便利商店
  {
    const n = at('islandshop');
    building(p, n.x - 12, n.y - 26, 24, 18, 0xe0e0d8);
    p.rect(n.x - 12, n.y - 26, 24, 3, 0x3a8ad0);
    p.rect(n.x - 12, n.y - 23, 24, 1, 0xe08030);
  }
  // 公路加油站：雨棚與加油機
  {
    const n = at('gasstation');
    p.rect(n.x - 26, n.y - 30, 30, 18, OUTLINE);
    p.rect(n.x - 25, n.y - 29, 28, 16, 0xd8d8d0);
    p.rect(n.x - 25, n.y - 29, 28, 3, 0xd04030);
    for (let i = 0; i < 3; i++) p.rect(n.x - 21 + i * 9, n.y - 22, 3, 5, 0x3a3a3a);
    building(p, n.x + 8, n.y - 28, 16, 14, 0xc8c0b0);
  }
  // 軍方檢查站：沙包、帳篷、拒馬
  {
    const n = at('checkpoint');
    for (let i = 0; i < 3; i++) {
      p.rect(n.x - 36 + i * 16, n.y - 34, 12, 10, 0x4a5a3a);
      p.rect(n.x - 36 + i * 16, n.y - 34, 12, 2, 0x5a6a4a);
    }
    for (let x = n.x - 40; x < n.x + 30; x += 5) p.rect(x, n.y - 18, 3, 3, 0x8a7a5a);
    for (let x = n.x - 40; x < n.x + 30; x += 8) p.line(x, n.y - 10, x + 5, n.y - 6, 0x9a9a9a);
  }
}

/** 招牌建築：(x, y, w, h) 是佔地，畫成斜俯視：屋頂在上、朝南的牆在下，高度 z（預設依大小） */
function building(p: Painter, x: number, y: number, w: number, h: number, c: number, z = Math.round(Math.min(14, 5 + Math.min(w, h) / 5))): void {
  const roofH = h - z;
  castShadow(p, x, y, w, h, z + 2);
  p.rect(x, y, w, h, OUTLINE);
  p.rect(x + 1, y + 1, w - 2, roofH - 1, c);
  p.rect(x + 1, y + 1, w - 2, 1, tone(c, 0.3));
  p.rect(x + 1, y + 1, 1, roofH - 1, tone(c, 0.15));
  p.rect(x + 1, y + roofH - 1, w - 2, 1, tone(c, -0.2));
  facade(p, x + 1, y + roofH, w - 2, z - 1, c);
  const n = Math.floor((w * roofH) / 260);
  for (let i = 0; i < n; i++) p.rect(x + p.rnd.between(2, Math.max(2, w - 6)), y + p.rnd.between(3, Math.max(3, roofH - 5)), 3, 2, tone(c, -0.3));
}

function track(p: Painter, x: number, y: number, w: number, h: number): void {
  p.rect(x, y, w, h, 0x4f6a3e);
  const r = Math.floor(h / 2) - 2;
  for (let k = 0; k < 3; k++) {
    const inset = 3 + k;
    for (let i = x + inset + r; i < x + w - inset - r; i++) {
      p.px(i, y + inset, 0xa8503c);
      p.px(i, y + h - inset - 1, 0xa8503c);
    }
  }
  p.ellipse(x + 3 + r, y + Math.floor(h / 2), r, r, 0xa8503c);
  p.ellipse(x + w - 4 - r, y + Math.floor(h / 2), r, r, 0xa8503c);
  p.ellipse(x + 3 + r, y + Math.floor(h / 2), r - 3, r - 3, 0x4f6a3e);
  p.ellipse(x + w - 4 - r, y + Math.floor(h / 2), r - 3, r - 3, 0x4f6a3e);
  p.rect(x + 3 + r, y + 6, w - 6 - 2 * r, h - 12, 0x4f6a3e);
}

function car(p: Painter, x: number, y: number, c?: number): void {
  const col = c ?? p.rnd.pick([0x8a3a2a, 0x3a5a8a, 0xb0b0b0, 0x303030, 0xc0a040]);
  p.rect(x, y, 6, 10, OUTLINE);
  p.rect(x + 1, y + 1, 4, 8, col);
  p.rect(x + 1, y + 2, 4, 2, 0x8ab0c8);
}

function fire(p: Painter, x: number, y: number): void {
  p.circle(x, y, 3, 0xff7a3a, 0.25);
  p.px(x, y, 0xffd070);
  p.px(x, y - 1, 0xff9a3a);
}

function debris(p: Painter): void {
  for (let i = 0; i < 60; i++) {
    const x = p.rnd.between(6, WORLD_W - 10);
    const y = p.rnd.between(100, WORLD_H - 10);
    if (Math.abs(x - riverX(y)) < 30) continue;
    p.rect(x, y, 6, 3, OUTLINE);
    p.rect(x + 1, y + 1, 4, 1, p.rnd.pick([0x8a3a2a, 0x3a5a8a, 0xb0b0b0, 0x5a6a3a]));
  }
}

/** 一層薄霧：冷藍色的稀疏點，讓整張圖偏 A2 的夜霧色調 */
function fog(p: Painter): void {
  for (let i = 0; i < 26; i++) {
    const cx = p.rnd.between(0, WORLD_W);
    const cy = p.rnd.between(0, WORLD_H);
    const rx = p.rnd.between(40, 110);
    const ry = Math.round(rx * 0.45);
    p.ellipse(cx, cy, rx, ry, 0x9ab4c8, 0.05);
    p.dither(cx - rx / 2, cy - ry / 2, rx, ry, 0xb8cad8, 0.12, 0.18);
  }
}
