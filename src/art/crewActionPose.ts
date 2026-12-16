/**
 * 隊員／持武器 NPC 動作影格表（批次2）：共用人台姿勢定義（純邏輯，不碰 Phaser）。
 *
 * 18 種隊員底圖（src/data/crewBases.ts）與隨機服裝換色無法預先烘成靜態 atlas
 * （底圖 × 換色 × 配件 × 武器組合爆炸），所以影格表在執行期逐人烘焙
 * （src/art/CrewActionArt.ts）：同一套人台姿勢、每位上場隊員一張自己的表，
 * 整個人連武器雙手真握持、槍托抵肩一起畫進影格，取代 WeaponRig 每幀拼接。
 * 只烘上場者（延遲載入等價物），密度跟身體貼圖走（168 = K3，降級 = K1）。
 *
 * 格序（每張表只烘該武器需要的格，載入量控制）：
 *  槍械表 7 格：0 瞄準 1 開火後座 2 換彈A(卸/取彈) 3 換彈B(裝/上膛)
 *               4 走路瞄準A 5 走路瞄準B 6 低備戰
 *  近戰表 4 格：0 備戰 1 蓄力 2 命中 3 跟隨（收招前段過衝，後段回蓄力格緩出）
 * 影格邏輯尺寸與腳底錨點同主角動作表（HeroActionArt 96×72、腳底 (40,69)）。
 *
 * timing 非等速（阿凱 v2 樣板 timing-and-integration.md）：
 * 蓄力慢 → 揮擊快 → 命中頓幀 → 跟隨快（60ms 過衝）→ 收招慢；
 * 開火格停留依武器類別（fireHoldMs 同主角 gunPose），換彈兩格 300/320ms 輪替。
 * phase 總長由隊員既有攻擊間隔（crewTraits windup/active/recovery、gun.fireRate）
 * 決定，這裡只分配格，不改冷卻／傷害／射速。
 */

import { gunPose } from './HeroActionArt';
import { registerProtectedTextures } from '../render/textureBudget';

export const CREW_ACTION_FRAME_W = 96;
export const CREW_ACTION_FRAME_H = 72;
export const CREW_ACTION_FOOT = { x: 40, y: 69 } as const;
export const CREW_ACTION_ORIGIN = {
  x: CREW_ACTION_FOOT.x / CREW_ACTION_FRAME_W,
  y: CREW_ACTION_FOOT.y / CREW_ACTION_FRAME_H,
} as const;

/** 槍械表格號 */
export const GUN_FRAME = { aim: 0, fire: 1, reloadA: 2, reloadB: 3, walkA: 4, walkB: 5, ready: 6, total: 7 } as const;
/** 近戰表格號 */
export const MELEE_FRAME = { ready: 0, windup: 1, contact: 2, follow: 3, total: 4 } as const;

/**
 * 槍械類別是否能烘動作表：手槍/左輪/衝鋒/步槍/機槍/霰彈/狙擊/十字弓全部可以
 * （十字弓主角沒有影格走 rig，隊員烘焙用實際武器圖，所以連 bow 一起覆蓋）。
 */
export function crewGunClassOk(cls: string | undefined): boolean {
  return cls === 'bow' || gunPose(cls) !== null;
}

/** 開火格停留（後座短停 ms）：同主角樣板；十字弓比照步槍 */
export function crewFireHoldMs(cls: string | undefined): number {
  if (cls === 'bow') return 90;
  return gunPose(cls)?.fireHoldMs ?? 90;
}

export interface CrewGunState {
  firing: boolean;
  reloading: boolean;
  walking: boolean;
  /** 有目標（瞄準格）；沒目標站著用低備戰格 */
  hasTarget: boolean;
  walkPhase: number;
  /** 換彈已進行秒數（兩格 300/320ms 非等速輪替） */
  reloadT: number;
}

/** 槍械挑格：換彈 > 開火後座 > 走路瞄準 > 瞄準 > 低備戰 */
export function crewGunFrame(state: CrewGunState): number {
  if (state.reloading) {
    const cycle = (state.reloadT * 1000) % 620;
    return cycle < 300 ? GUN_FRAME.reloadA : GUN_FRAME.reloadB;
  }
  if (state.firing) return GUN_FRAME.fire;
  if (state.walking) return Math.floor(state.walkPhase / Math.PI) % 2 === 0 ? GUN_FRAME.walkA : GUN_FRAME.walkB;
  return state.hasTarget ? GUN_FRAME.aim : GUN_FRAME.ready;
}

/**
 * 近戰挑格（非等速）：ready 備戰、windup 全程蓄力格（慢）、
 * active 立刻命中格（快，判定幀對齊）、recovery 前 35% 跟隨過衝、後段回蓄力緩出。
 * k 是該 phase 內進度 0..1（由隊員攻擊間隔換算）。
 */
export function crewMeleeActionFrame(phase: string, k: number): number {
  const c = Math.min(0.999, Math.max(0, k));
  if (phase === 'ready' || phase === 'idle') return MELEE_FRAME.ready;
  if (phase === 'windup') return MELEE_FRAME.windup;
  if (phase === 'active') return MELEE_FRAME.contact;
  return c < 0.35 ? MELEE_FRAME.follow : MELEE_FRAME.windup;
}

/** 近戰武器是否能烘動作表（遊戲內實際存在的：匕首/開山刀/球棒/斧/武士刀；拳頭無武器不烘） */
export function crewMeleeOk(weaponId: string | undefined): boolean {
  return weaponId === 'knife' || weaponId === 'machete' || weaponId === 'bat' || weaponId === 'axe' || weaponId === 'katana';
}

/** 雙手握持的近戰（球棒/斧重武器＋武士刀雙手刀）；匕首/開山刀單手、另一手垂放平衡 */
export function crewMeleeTwoHand(weaponId: string | undefined): boolean {
  return weaponId === 'bat' || weaponId === 'axe' || weaponId === 'katana';
}

/**
 * 瞄準格槍口（相對腳底中心，面向右；面向左鏡射 x）。
 * 幾何同 WeaponRig：後肩在腳底 (-6.4, -40)（肩高 40、bk=40/44），
 * 手槍握把在後肩前方 reach 處；長槍握把讓槍托尾端抵後肩（reach 取 gripX-3）。
 * map 是 weaponMaps 座標（grip/muzzle/reach/drop），不含 PAD。
 */
export function crewGunMuzzle(
  cls: string | undefined,
  map: { grip: [number, number]; muzzle: [number, number]; reach: number; drop: number },
): [number, number] {
  const handgun = cls === 'pistol' || cls === 'revolver';
  const reach = handgun ? map.reach : Math.max(map.reach, map.grip[0] - 3);
  const gripX = -6.4 + reach;
  const gripY = -40 + map.drop;
  return [gripX + (map.muzzle[0] - map.grip[0]) + 1, gripY + (map.muzzle[1] - map.grip[1])];
}

/** 頓幀凍結期間的視覺保持：命中格／開火格至少停到頓幀結束（不延長冷卻，只保持畫面） */
export function crewHoldFrame(nowMs: number, holdUntilMs: number, heldFrame: number, nextFrame: number): number {
  return nowMs < holdUntilMs ? heldFrame : nextFrame;
}

/**
 * 動作影格表與身體圖的淘汰保護：上場隊員的 sprite 平常顯示動作表，
 * 身體圖當下沒被物件引用，但受擊／倒地要切回去，不能被貼圖預算淘汰
 * （淘汰了會變 missing texture）。烘焙時登記，預算淘汰時一併保護。
 */
const protectedKeys = new Set<string>();
registerProtectedTextures(() => protectedKeys);
export function protectCrewActionTextures(sheetKey: string, bodyKey: string): void {
  protectedKeys.delete(sheetKey);
  protectedKeys.delete(bodyKey);
  protectedKeys.add(sheetKey);
  protectedKeys.add(bodyKey);
  // 只保護最近上場的幾位（出戰上限 3＋夜裡加入），舊隊員的圖照常被預算回收
  while (protectedKeys.size > 12) protectedKeys.delete(protectedKeys.values().next().value as string);
}
export function protectedCrewActionTextures(): ReadonlySet<string> {
  return protectedKeys;
}
