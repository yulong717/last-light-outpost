/**
 * 資產分包規則（純邏輯，不碰 Phaser）：哪個貼圖 key 屬於哪個延遲包。
 * 載入實作在 assetPacks.ts；覆蓋率稽核（tools/hires/audit_coverage.mjs）
 * 直接解析這個檔案的規則，確保量測與遊戲用同一套分包。
 */

export type AssetPack =
  | 'lucky' // 好運姐動作影格＋彩券行互動物件（小包，選角也要用）
  | 'luckyInterior' // 好運姐篇室內房間背景 30 張（最大的一包，約 12.6MiB）
  | 'exploreArt' // 探索事件分鏡、QTE 漫畫格
  | 'stageArt' // 大地圖章節插圖與面板圖
  | 'outpostArt' // 後期據點建築模組與替代遠景／地面
  | 'interiorArt' // 一般室內牆與地板（探索室內事件、好運姐房間備用牆）
  | 'siegeArt' // 圍困救援背景
  | 'animal' // 屍犬／屍鴉／屍熊（只有 128 版，64 模式由 AnimalArt 程式畫）
  | 'armoryDisplay' // 軍械庫武器展示圖
  | 'akaiWeapons' // 阿凱刀／開山刀影格（168 版約 1MiB，進防守／探索前載）
  | 'heroAction'; // 主角武器動作影格表 act_*（168 版約 660KB，進防守／探索前載）

export const ASSET_PACKS: AssetPack[] = [
  'lucky',
  'luckyInterior',
  'exploreArt',
  'stageArt',
  'outpostArt',
  'interiorArt',
  'siegeArt',
  'animal',
  'armoryDisplay',
  'akaiWeapons',
  'heroAction',
];

/** 這個貼圖 key 屬於哪個延遲包；null = 核心包（開機就載） */
export function packOfKey(key: string): AssetPack | null {
  if (/^scenery_lt_/.test(key)) return 'luckyInterior';
  // lucky_idle 是核心包：主選單「選擇篇章」的好運姐立繪由它衍生（同阿凱 akai_ready_idle），
  // 延遲載入會讓選角先退回舊龐克底圖。其餘好運姐動作影格仍是延遲包。
  if (key === 'lucky_idle') return null;
  if (/^lucky_/.test(key) || /^prop_lt_/.test(key)) return 'lucky';
  if (/^(comic_|evart_|qte_)/.test(key)) return 'exploreArt';
  if (/^stage(bn)?_/.test(key)) return 'stageArt';
  if (/^scenery_(fac_|far_hills|far_industrial|mid_suburb|ground_(dirt|concrete|court|asphalt))/.test(key)) return 'outpostArt';
  if (/^scenery_(int_|floor_)/.test(key)) return 'interiorArt';
  if (/^scenery_siege_/.test(key)) return 'siegeArt';
  if (/^animal_/.test(key)) return 'animal';
  if (/^wpn_.+_(disp|big)$/.test(key)) return 'armoryDisplay';
  if (/^akai_ai_(idle|walk|melee)_(knife|machete)/.test(key)) return 'akaiWeapons';
  if (/^act_(akai|mark|lucky)$/.test(key)) return 'heroAction';
  return null;
}
