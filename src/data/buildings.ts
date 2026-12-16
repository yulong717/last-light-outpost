/**
 * 據點布置的數值：建築種類、固定建造槽位、廢料收支。
 * 想調平衡只要改這個檔案。
 */

export type BuildingKind = 'sandbag' | 'spikes' | 'lamp' | 'turret';

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  /** 一句話說明，顯示在建造選單 */
  desc: string;
  /** 建造花費（廢料）；升到 Lv n 要花 cost × (n - 1) */
  cost: number;
  maxLevel: number;
  /** 耐久（Lv1），每升一級 +50% */
  hp: number;
  texture: string;
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  sandbag: {
    kind: 'sandbag',
    name: '沙包牆',
    desc: '擋住霧屍，牠們會停下來拆',
    cost: 15,
    maxLevel: 3,
    hp: 140,
    texture: 'bld_sandbag',
  },
  spikes: {
    kind: 'spikes',
    name: '尖刺陷阱',
    desc: '踩上去持續受傷並減速；刺中越多隻壞越快',
    cost: 20,
    maxLevel: 3,
    hp: 40,
    texture: 'bld_spikes',
  },
  lamp: {
    kind: 'lamp',
    name: '照明燈',
    desc: '光圈內大幅減速（疊加遞減）；便宜、維護費低，買時間給全隊',
    cost: 20,
    maxLevel: 3,
    hp: 1,
    texture: 'bld_lamp',
  },
  turret: {
    kind: 'turret',
    name: '自動砲塔',
    desc: '自動射擊前方最近的霧屍；每晚維護費',
    cost: 60,
    maxLevel: 3,
    hp: 1,
    texture: 'bld_turret',
  },
};

/** 各等級的效果數值（索引 0 = Lv1） */
export const SPIKES = {
  /** 每次刺傷的傷害 */
  damage: [6, 9, 13],
  /** 刺傷間隔（秒） */
  interval: 0.5,
  /** 踩在上面的速度倍率 */
  slow: [0.55, 0.5, 0.45],
  /** 每刺中一隻掉多少耐久（依命中隻數扣，屍群一起踩壞得快；Lv1 耐久 40 = 80 次命中） */
  wearPerHit: 0.5,
  /** 判定範圍（以槽位腳底為中心的半寬、半高） */
  halfW: 16,
  halfH: 12,
};

export const LAMP = {
  /** 光圈半徑（地面距離，y 方向加權 1.6）。高台槽跟砲塔搶位置：靠便宜＋大範圍減速買時間，
   *  Lv1 就讓平民穿越光圈多花約 3.3 秒（試算 tools/balance/niche-options.mjs） */
  radius: [80, 96, 112],
  slow: [0.68, 0.6, 0.52],
};

export const TURRET = {
  damage: [8, 11, 15],
  /** 射擊間隔（秒） */
  interval: [0.8, 0.65, 0.5],
  /** 只打前方（右側）這個距離內的霧屍 */
  range: [220, 260, 300],
};

/** 沙包擋住的上下範圍（以槽位腳底為中心的半高）；三個前排槽位剛好連成一道牆 */
export const SANDBAG_HALF_H = 20;

/**
 * 減速疊加：最強的一道全額生效，其餘每道只吃 SLOW_STACK_FACTOR 的減速量，
 * 且速度倍率不低於 SLOW_FLOOR。直接全乘的話 3 燈＋尖刺是 ×0.097（幾乎定住），
 * 改完同組合約 ×0.30；單燈、燈＋尖刺（×0.39）仍有感，第二盞燈也還有邊際價值。
 * 試算：node tools/balance/economy-dominance.mjs
 */
export const SLOW_STACK_FACTOR = 0.35;
export const SLOW_FLOOR = 0.3;

export function combineSlows(slows: number[]): number {
  const sorted = slows.filter((s) => s < 1).sort((a, b) => a - b);
  if (!sorted.length) return 1;
  let mul = sorted[0];
  for (const s of sorted.slice(1)) mul *= 1 - (1 - s) * SLOW_STACK_FACTOR;
  return Math.max(SLOW_FLOOR, mul);
}

/**
 * 固定建造槽位。x / y 是建築腳底的世界座標（y 在地面帶 226–346 之內）。
 * kinds 是這個槽位能蓋的建築。
 * - 路障後方兩座高台：砲塔、照明燈
 * - 路障前方三排地面點：沙包、陷阱、照明燈
 */
export interface SlotDef {
  id: string;
  x: number;
  y: number;
  kinds: BuildingKind[];
  /** 雙面據點的槽位：霧屍從哪一側來（1 = 右、-1 = 左）。一般據點不填 */
  dir?: 1 | -1;
}

export const SLOTS: SlotDef[] = [
  { id: 'tower-far', x: 122, y: 258, kinds: ['turret', 'lamp'] },
  { id: 'tower-near', x: 122, y: 324, kinds: ['turret', 'lamp'] },

  { id: 'front-1', x: 214, y: 250, kinds: ['sandbag', 'spikes'] },
  { id: 'front-2', x: 214, y: 290, kinds: ['sandbag', 'spikes'] },
  { id: 'front-3', x: 214, y: 330, kinds: ['sandbag', 'spikes'] },

  { id: 'mid-1', x: 300, y: 244, kinds: ['sandbag', 'spikes', 'lamp'] },
  { id: 'mid-2', x: 300, y: 288, kinds: ['sandbag', 'spikes', 'lamp'] },
  { id: 'mid-3', x: 300, y: 332, kinds: ['sandbag', 'spikes', 'lamp'] },

  { id: 'far-1', x: 390, y: 262, kinds: ['spikes', 'lamp', 'sandbag'] },
  { id: 'far-2', x: 390, y: 318, kinds: ['spikes', 'lamp', 'sandbag'] },
];

/**
 * 雙面據點（孤島小店）的格局：小店在戰場正中間，左右各一道路障。
 * 霧屍敲到小店門面（center ± storeHalf）就是在打據點。
 */
export const DUAL = {
  center: 640,
  storeHalf: 40,
  /** 路障離中心多遠 */
  barricadeOff: 150,
};

/** 雙面據點每一側的槽位（dx 是離中心的距離，左側鏡像） */
const DUAL_SIDE: { id: string; dx: number; y: number; kinds: BuildingKind[] }[] = [
  { id: 'tower-far', dx: 106, y: 258, kinds: ['turret', 'lamp'] },
  { id: 'tower-near', dx: 106, y: 324, kinds: ['turret', 'lamp'] },
  { id: 'front-1', dx: 204, y: 250, kinds: ['sandbag', 'spikes'] },
  { id: 'front-2', dx: 204, y: 290, kinds: ['sandbag', 'spikes'] },
  { id: 'front-3', dx: 204, y: 330, kinds: ['sandbag', 'spikes'] },
  { id: 'mid-2', dx: 290, y: 288, kinds: ['sandbag', 'spikes', 'lamp'] },
];

export const DUAL_SLOTS: SlotDef[] = ([1, -1] as const).flatMap((dir) =>
  DUAL_SIDE.map((s) => ({ id: `${dir > 0 ? 'R' : 'L'}-${s.id}`, x: DUAL.center + dir * s.dx, y: s.y, kinds: s.kinds, dir })),
);

/**
 * 多樓層據點（爛尾樓）的槽位：每層地板上一排。y 對準 src/data/scenery.ts 的 TOWER_F1／F2／F3。
 * 頂樓沒有路障，只能靠沙包和砲塔守住爬上來的霧屍。
 */
const FLOOR_ROWS: { f: string; y: number; cells: { id: string; x: number; kinds: BuildingKind[] }[] }[] = [
  {
    f: 'F1',
    y: 338,
    cells: [
      { id: 'tower', x: 122, kinds: ['turret', 'lamp'] },
      { id: 'front', x: 214, kinds: ['sandbag', 'spikes'] },
      { id: 'mid', x: 300, kinds: ['sandbag', 'spikes', 'lamp'] },
      { id: 'far', x: 390, kinds: ['spikes', 'lamp', 'sandbag'] },
    ],
  },
  {
    f: 'F2',
    y: 250,
    cells: [
      { id: 'tower', x: 122, kinds: ['turret', 'lamp'] },
      { id: 'front', x: 214, kinds: ['sandbag', 'spikes'] },
      { id: 'mid', x: 300, kinds: ['sandbag', 'spikes', 'lamp'] },
    ],
  },
  {
    f: 'F3',
    y: 162,
    cells: [
      { id: 'tower', x: 122, kinds: ['turret', 'lamp'] },
      { id: 'front', x: 250, kinds: ['sandbag', 'spikes'] },
      { id: 'mid', x: 400, kinds: ['sandbag', 'spikes', 'lamp'] },
    ],
  },
  {
    // 透天厝二樓陽台（y 對準 HOUSE_F2）：只能架砲塔或燈，往下打院子
    f: 'H2',
    y: 104,
    cells: [
      { id: 'tower', x: 200, kinds: ['turret', 'lamp'] },
      { id: 'tower2', x: 270, kinds: ['turret', 'lamp'] },
    ],
  },
];

export const FLOOR_SLOTS: SlotDef[] = FLOOR_ROWS.flatMap((r) => r.cells.map((c) => ({ id: `${r.f}-${c.id}`, x: c.x, y: r.y, kinds: c.kinds })));

/** 所有槽位（存檔還原用）；一般據點只開放沒有 dir 的那些 */
export const ALL_SLOTS: SlotDef[] = [...SLOTS, ...DUAL_SLOTS, ...FLOOR_SLOTS];

/**
 * 廢料收支。擊殺收入隨同夜擊殺數遞減（前段全額保前期建造，後段打折壓後期通膨），
 * 守夜獎勵掛鉤路障完整度，砲塔／照明燈每晚收維護費當後期出口。
 * 試算（第 2–8 天收入 vs 建造／修理成本）：node tools/balance/economy-dominance.mjs
 */
export const ECONOMY = {
  startScrap: 80,
  /** 撐過一夜的基礎獎勵 */
  nightBonusBase: 10,
  /** 路障完整度獎勵上限：獎勵 = base + round(這個值 × 路障平均完整度 0..1)，全滿 40、倒塌 10 */
  nightBonusIntegrity: 30,
  /** 每天白天固定入帳（據點附近的零星撿拾；主要收入來自白天探索） */
  dailySalvage: 10,
  // 擊殺掉落的廢料改在 src/data/zombies.ts（各職業的 scrap ＋ 變異加成）
  /** 同夜擊殺廢料遞減：第 upTo 隻（含）以前用 mul 倍；小數由場景累積進位，不會被無條件捨去 */
  killTiers: [
    { upTo: 30, mul: 1 },
    { upTo: 60, mul: 0.5 },
    { upTo: Infinity, mul: 0.25 },
  ],
  /** 每晚維護費（天亮結算扣）：砲塔彈藥與保養、照明燈燃料，依等級計 */
  upkeep: { turretPerLevel: 4, lampPerLevel: 1 },
  /**
   * 拆除／換據點退還比例（以投入的總花費計）。
   * 選 80%：換據點本來就賠路障等級（強化 25＋45 全歸零），建築再只退一半是雙重懲罰、
   * 會逼玩家死守舊據點；退全額又讓布置零成本亂試。80% 留兩成搬運損耗，仍鼓勵跟著路線搬。
   */
  refundRatio: 0.8,
  /** 修理：補滿耐久要花「投入總花費 × 這個比例」，依缺損比例計（Lv3 修起來比 Lv1 貴，後期出口） */
  repairRatio: 0.5,
};

/** 今晚第 killIndex 隻（1 起算）擊殺的廢料倍率 */
export function killScrapMul(killIndex: number): number {
  for (const t of ECONOMY.killTiers) if (killIndex <= t.upTo) return t.mul;
  return ECONOMY.killTiers[ECONOMY.killTiers.length - 1].mul;
}

/** 守夜獎勵：integrity 是所有路障的平均完整度（hp/maxHp，0..1） */
export function nightBonusFor(integrity: number): number {
  const k = Math.max(0, Math.min(1, integrity));
  return ECONOMY.nightBonusBase + Math.round(ECONOMY.nightBonusIntegrity * k);
}

/** 主路障：等級、耐久與花費。升級費只比「立即多出的耐久」修理價貴一點（溢價買上限與守夜完整度獎勵，
 *  試算 tools/balance/niche-options.mjs）；舊價 40/80 對 +120/+140 上限太貴，永遠不如修理 */
export const BARRICADE_LEVELS = [
  { maxHp: 300, upgradeCost: 25 },
  { maxHp: 460, upgradeCost: 45 },
  { maxHp: 660, upgradeCost: 0 },
];
/** 修理主路障：每 1 廢料補多少耐久 */
export const BARRICADE_HP_PER_SCRAP = 10;
/** 修理據點外牆：每 1 廢料補多少耐久 */
export const BASE_HP_PER_SCRAP = 4;

export function buildingMaxHp(kind: BuildingKind, level: number): number {
  return Math.round(BUILDINGS[kind].hp * (1 + 0.5 * (level - 1)));
}

/** 從 Lv1 蓋到指定等級總共花了多少 */
export function investedCost(kind: BuildingKind, level: number): number {
  const c = BUILDINGS[kind].cost;
  let sum = c;
  for (let lv = 2; lv <= level; lv++) sum += c * (lv - 1);
  return sum;
}

/** 拆掉一座建築退回多少（拆除與換據點共用，面板預覽和實際入帳一致） */
export function refundFor(kind: BuildingKind, level: number): number {
  return Math.floor(investedCost(kind, level) * ECONOMY.refundRatio);
}

let activeIds: string[] | null = null;

/** 這個據點開放的槽位（窄巷只有高台和走道上的兩格）；null = 全部 */
export function setActiveSlots(ids: string[] | null): void {
  activeIds = ids;
}

export function activeSlots(): SlotDef[] {
  return activeIds ? ALL_SLOTS.filter((s) => activeIds!.includes(s.id)) : SLOTS;
}
