import { getZone, type ZoneDef } from './explore';
import type { HeroId } from './heroes';

/**
 * 路線圖：主角帶著隊伍一邊搜刮、一邊找能過夜的地方。
 * 城市分成 7 段，由西往東推進：完成那一段的主線章節才開放下一段，走過的段可以回頭。
 * 每天白天有一條時間條（08:00～18:00）。沿路線移動、搜刮都要花時間；
 * 走到據點可以選擇在那裡過夜，時間用完就只能退回最後經過的據點防守。
 * 說明見 docs/ROUTE.md。
 */

/** 白天幾點出發、有幾個小時 */
export const DAY_START = 8;
export const DAY_HOURS = 10;

/** 城市地圖的大小（世界座標；畫面只顯示目前這一段附近） */
export const WORLD_W = 1200;
export const WORLD_H = 720;

export interface StageDef {
  name: string;
  /** 地圖上的範圍（世界座標） */
  rect: [number, number, number, number];
  /** 完成幾章後開放（阿凱的主線） */
  afterChapters: number;
  /** 標題卡插圖（public/assets/sprites/stage/stage_<art>.png） */
  art: string;
}

export const STAGES: StageDef[] = [
  { name: '校園', rect: [40, 240, 150, 140], afterChapters: 0, art: 'school' },
  { name: '住宅巷弄', rect: [110, 64, 225, 180], afterChapters: 1, art: 'homes' },
  { name: '商店街', rect: [285, 268, 185, 150], afterChapters: 2, art: 'market' },
  { name: '鬧區・夜市', rect: [330, 428, 230, 172], afterChapters: 3, art: 'downtown' },
  { name: '醫院區', rect: [655, 176, 220, 150], afterChapters: 3, art: 'hospital' },
  { name: '警察局路口', rect: [780, 340, 215, 150], afterChapters: 4, art: 'police' },
  { name: '撤離公路', rect: [1000, 130, 190, 280], afterChapters: 5, art: 'checkpoint' },
];

/**
 * 這一段開放了沒。阿凱照章節一段段開；馬克、好運姐從城中間開局，前四段一開始就開放
 * （第二大關的路線另外再排，見 docs/ROUTE.md）。
 */
export function stageOpen(stage: number, chaptersDone: number, hero: HeroId, storyDone: boolean): boolean {
  if (storyDone) return true;
  if (hero !== 'student' && stage <= 3) return true;
  return chaptersDone >= STAGES[stage].afterChapters;
}

/** 有 A2 插圖的探索區（Meta AI 矩陣切出來的，見 tools/art/ai/build_stagemap.py） */
export const STAGE_ART = ['school', 'homes', 'market', 'downtown', 'nightmarket', 'hospital', 'police', 'gas', 'checkpoint'];

/** 這個地點面板用哪張插圖：自己有就用自己的，小據點用所在那一段的 */
export function nodeArt(n: { zone: string; stage: number }): string {
  return STAGE_ART.includes(n.zone) ? n.zone : STAGES[n.stage].art;
}

export type RouteNodeKind = 'explore' | 'outpost';

export interface RouteNode {
  id: string;
  kind: RouteNodeKind;
  name: string;
  /** 第幾段（STAGES 的索引） */
  stage: number;
  /** 世界座標 */
  x: number;
  y: number;
  /** 搜刮的區域。據點也都兼小搜刮 */
  zone: string;
  /** outpost：守夜的戰場地圖（src/data/scenery.ts 的 OUTPOST_MAPS） */
  map?: string;
  blurb?: string;
}

/** 路線圖從哪裡出發：阿凱逃出市立高中；馬克在鬧區、好運姐在夜市開局 */
export function heroStartNode(hero: HeroId): string {
  return hero === 'student' ? 'school' : hero === 'soldier' ? 'street' : 'nightmarket';
}

const NODES: Omit<RouteNode, 'name'>[] = [
  // ── STAGE 1 校園 ──
  { id: 'school', kind: 'explore', stage: 0, x: 98, y: 318, zone: 'school' },
  // ── STAGE 2 住宅巷弄 ──
  { id: 'homes', kind: 'explore', stage: 1, x: 190, y: 170, zone: 'homes' },
  { id: 'house', kind: 'outpost', stage: 1, x: 282, y: 206, zone: 'house', map: 'house', blurb: '一樓鐵門、二樓陽台的老透天厝。鐵門被撞開就只能退上二樓。' },
  { id: 'schoolyard', kind: 'outpost', stage: 1, x: 168, y: 104, zone: 'schoolyard', map: 'school' },
  // ── STAGE 3 商店街 ──
  { id: 'market', kind: 'explore', stage: 2, x: 345, y: 340, zone: 'market' },
  { id: 'alley', kind: 'outpost', stage: 2, x: 430, y: 380, zone: 'alley', map: 'alley' },
  // ── STAGE 4 鬧區・夜市 ──
  { id: 'street', kind: 'outpost', stage: 3, x: 500, y: 486, zone: 'downtown', map: 'street' },
  { id: 'nightmarket', kind: 'explore', stage: 3, x: 392, y: 556, zone: 'nightmarket' },
  // ── STAGE 5 醫院區（過中正大橋） ──
  { id: 'hospital', kind: 'explore', stage: 4, x: 718, y: 252, zone: 'hospital' },
  { id: 'tower', kind: 'outpost', stage: 4, x: 822, y: 226, zone: 'tower', map: 'tower', blurb: '停工的三層樓骨架。1F、2F 都要守，霧屍還會沿鷹架爬上頂樓。' },
  // ── STAGE 6 警察局路口 ──
  { id: 'police', kind: 'explore', stage: 5, x: 832, y: 424, zone: 'police' },
  { id: 'islandshop', kind: 'outpost', stage: 5, x: 935, y: 424, zone: 'islandshop', map: 'islandshop', blurb: '路口正中間的便利商店，兩邊都會有霧屍來。' },
  // ── STAGE 7 撤離公路 ──
  { id: 'gasstation', kind: 'outpost', stage: 6, x: 1062, y: 340, zone: 'gas', map: 'gasstation' },
  { id: 'checkpoint', kind: 'explore', stage: 6, x: 1118, y: 186, zone: 'checkpoint' },
];

export const ROUTE_NODES: RouteNode[] = NODES.map((n) => {
  const z = getZone(n.zone)!;
  return { ...n, name: z.name, blurb: n.blurb ?? z.blurb };
});

export interface RouteEdge {
  a: string;
  b: string;
  hours: number;
  /** 岔路（虛線） */
  branch?: boolean;
  /** 沿著馬路轉彎的中間點（世界座標）；沒寫就是直線 */
  via?: [number, number][];
}

export const ROUTE_EDGES: RouteEdge[] = [
  { a: 'school', b: 'homes', hours: 1, via: [[98, 250], [190, 250]] },
  { a: 'homes', b: 'house', hours: 1, via: [[190, 206]] },
  { a: 'homes', b: 'schoolyard', hours: 1, branch: true, via: [[168, 170]] },
  { a: 'schoolyard', b: 'house', hours: 2, branch: true, via: [[282, 104]] },
  { a: 'house', b: 'market', hours: 2, via: [[282, 300], [345, 300]] },
  { a: 'market', b: 'alley', hours: 1, via: [[430, 340]] },
  { a: 'alley', b: 'street', hours: 2, via: [[430, 430], [500, 430]] },
  { a: 'alley', b: 'nightmarket', hours: 2, branch: true, via: [[392, 380]] },
  { a: 'nightmarket', b: 'street', hours: 1, branch: true, via: [[500, 556]] },
  { a: 'street', b: 'hospital', hours: 2, via: [[560, 486], [650, 430], [718, 430]] },
  { a: 'hospital', b: 'tower', hours: 1, via: [[822, 252]] },
  { a: 'hospital', b: 'police', hours: 2, via: [[718, 360], [832, 360]] },
  { a: 'tower', b: 'police', hours: 2, branch: true },
  { a: 'police', b: 'islandshop', hours: 1 },
  { a: 'islandshop', b: 'gasstation', hours: 2, via: [[1020, 424], [1062, 380]] },
  { a: 'gasstation', b: 'checkpoint', hours: 1, via: [[1090, 260]] },
];

export function getNode(id: string | undefined): RouteNode | undefined {
  return ROUTE_NODES.find((n) => n.id === id);
}

/** 走這條路要經過的點（含頭尾） */
export function edgePath(e: RouteEdge): [number, number][] {
  const a = getNode(e.a)!;
  const b = getNode(e.b)!;
  return [[a.x, a.y], ...(e.via ?? []), [b.x, b.y]];
}

/** 這裡能不能搜刮 */
export function canExplore(n: RouteNode): boolean {
  return !!n.zone;
}

/** 相鄰的地點與路程 */
export function neighbors(id: string): { node: RouteNode; hours: number }[] {
  const out: { node: RouteNode; hours: number }[] = [];
  for (const e of ROUTE_EDGES) {
    const other = e.a === id ? e.b : e.b === id ? e.a : null;
    const n = other ? getNode(other) : undefined;
    if (n) out.push({ node: n, hours: e.hours });
  }
  return out;
}

export function travelHours(from: string, to: string): number | null {
  return neighbors(from).find((x) => x.node.id === to)?.hours ?? null;
}

/** 在這裡搜刮要花幾小時：近區 2 小時、遠區 4 小時、據點的小搜刮 1 小時 */
export function exploreHours(zone: ZoneDef): number {
  return zone.hours ?? zone.time * 2;
}

/** 現在幾點（字串），hoursLeft 是今天還剩幾小時 */
export function clockText(hoursLeft: number): string {
  const h = DAY_START + DAY_HOURS - Math.max(0, hoursLeft);
  return `${String(Math.floor(h)).padStart(2, '0')}:00`;
}

/** 離這裡最近的據點（照路程時數），時間用完又沒經過據點時用 */
export function nearestOutpost(from: string): RouteNode | undefined {
  const dist = new Map<string, number>([[from, 0]]);
  const queue = [from];
  while (queue.length) {
    queue.sort((a, b) => dist.get(a)! - dist.get(b)!);
    const cur = queue.shift()!;
    for (const { node, hours } of neighbors(cur)) {
      const d = dist.get(cur)! + hours;
      if (d < (dist.get(node.id) ?? Infinity)) {
        dist.set(node.id, d);
        queue.push(node.id);
      }
    }
  }
  return ROUTE_NODES.filter((n) => n.kind === 'outpost' && dist.has(n.id)).sort((a, b) => dist.get(a.id)! - dist.get(b.id)!)[0];
}
