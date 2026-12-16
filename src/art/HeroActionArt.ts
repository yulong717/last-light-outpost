/**
 * 主角武器動作影格表（批次1）：整個人連武器一起畫的影格，取代 WeaponRig 拼接手臂。
 *
 * 素材：tools/art/make_hero_action_sheets.py 由圖像生成 4x6 格切幀清理，
 * act_akai / act_mark / act_lucky，每表 24 格、邏輯影格 96x72，
 * 腳底中心固定在邏輯 (40, 69)（origin 40/96, 69/72），168 密度 WebP 格狀 atlas 延遲載入。
 *
 * 格序（4 欄 x 6 列，列優先）：
 *  0 步槍瞄準   1 步槍開火   2 步槍換彈(卸) 3 步槍換彈(裝)
 *  4 手槍瞄準   5 手槍開火   6 手槍換彈     7 手槍走路瞄準
 *  8 霰彈瞄準   9 霰彈開火  10 狙擊瞄準    11 衝鋒瞄準
 * 12 長槍走瞄A 13 長槍走瞄B 14 長槍低備戰  15 手槍低備戰
 * 16 球棒蓄力  17 球棒命中  18 開山刀蓄力  19 開山刀命中
 * 20 斧蓄力    21 斧命中    22 刀突刺命中  23 長矛突刺命中
 * 槍械類別共用姿勢、換武器外觀（每類有自己的瞄準格）；近戰每種武器蓄力＋命中格。
 * 遊戲內目前沒有長矛武器，23 格先備好（突刺類），武士刀借開山刀格。
 */

export const ACTION_FRAME_W = 96;
export const ACTION_FRAME_H = 72;
/** 腳底中心在影格內的邏輯座標（錨點） */
export const ACTION_FOOT = { x: 40, y: 69 } as const;
export const ACTION_ORIGIN = { x: ACTION_FOOT.x / ACTION_FRAME_W, y: ACTION_FOOT.y / ACTION_FRAME_H } as const;

export type ActionHero = 'akai' | 'mark' | 'lucky';

export function actionKey(heroId: string | undefined): string | null {
  if (heroId === 'student') return 'act_akai';
  if (heroId === 'soldier') return 'act_mark';
  if (heroId === 'lucky') return 'act_lucky';
  return null;
}

export interface GunPose {
  aim: number;
  fire: number;
  reload: [number, number];
  walk: [number, number];
  ready: number;
  /** 開火格停留（後座短停，毫秒；依 v2 樣板 timing） */
  fireHoldMs: number;
}

/** 槍械類別（weapons.ts WeaponClass）→ 影格姿勢；bow 無影格，回傳 null 走 WeaponRig */
export function gunPose(cls: string | undefined): GunPose | null {
  switch (cls) {
    case 'pistol':
    case 'revolver':
      return { aim: 4, fire: 5, reload: [6, 6], walk: [7, 4], ready: 15, fireHoldMs: 85 };
    case 'rifle':
    case 'lmg':
      return { aim: 0, fire: 1, reload: [2, 3], walk: [12, 13], ready: 14, fireHoldMs: 90 };
    case 'smg':
      return { aim: 11, fire: 11, reload: [2, 3], walk: [12, 13], ready: 14, fireHoldMs: 60 };
    case 'shotgun':
      return { aim: 8, fire: 9, reload: [2, 3], walk: [8, 8], ready: 14, fireHoldMs: 140 };
    case 'sniper':
      return { aim: 10, fire: 10, reload: [2, 3], walk: [10, 10], ready: 14, fireHoldMs: 150 };
    default:
      return null;
  }
}

export interface MeleePoseFrames {
  windup: number;
  contact: number;
}

/** 近戰武器 id → 蓄力／命中格；fists 無影格 */
export function meleePoseFrames(weaponId: string | undefined): MeleePoseFrames | null {
  switch (weaponId) {
    case 'bat':
      return { windup: 16, contact: 17 };
    case 'machete':
    case 'katana':
      return { windup: 18, contact: 19 };
    case 'axe':
      return { windup: 20, contact: 21 };
    case 'knife':
      return { windup: 22, contact: 22 };
    case 'spear':
      return { windup: 23, contact: 23 };
    default:
      return null;
  }
}

/**
 * 非等速 timing（v2 樣板）：蓄力慢 → 揮擊快 → 命中頓 → 跟隨快 → 收招慢。
 * 近戰 phase 內以權重挑格：windup 全程蓄力格（慢），active 立刻命中格（快），
 * recovery 前段跟隨（命中格過衝）後段回蓄力／備戰格（慢）。
 * phase 總長由 MeleeSystem 既有攻擊間隔決定，這裡只決定格的分配，不改冷卻。
 */
export function meleeActionFrame(weaponId: string | undefined, phase: string, k: number): number | null {
  const f = meleePoseFrames(weaponId);
  if (!f) return null;
  const c = Math.min(0.999, Math.max(0, k));
  if (phase === 'ready' || phase === 'windup') return f.windup;
  if (phase === 'active') return f.contact;
  // recovery：前 35% 跟隨過衝（命中格），之後緩出回備戰
  return c < 0.35 ? f.contact : f.windup;
}

/**
 * 槍械格挑選：換彈兩格以 300/320ms 非等速輪替（樣板手槍換彈），
 * 走路瞄準兩格依步伐相位交替，開火格停留 fireHoldMs，否則瞄準格。
 */
export function gunActionFrame(
  cls: string | undefined,
  state: { firing: boolean; reloading: boolean; walking: boolean; walkPhase: number; gunT: number },
): number | null {
  const p = gunPose(cls);
  if (!p) return null;
  if (state.reloading) {
    const cycle = (state.gunT * 1000) % 620;
    return cycle < 300 ? p.reload[0] : p.reload[1];
  }
  if (state.firing) return p.fire;
  if (state.walking) {
    const idx = Math.floor(state.walkPhase / Math.PI) % 2;
    return p.walk[idx];
  }
  return p.aim;
}

/**
 * 每格槍口位置（邏輯座標，相對腳底中心，面向右；面向左鏡射 x）。
 * 由 make_hero_action_sheets.py 量測（肩高帶最右像素），開火格含火光所以偏右，
 * 瞄準格才是真槍口；子彈起點一律用瞄準格的槍口。
 */
export const ACTION_MUZZLES: Record<ActionHero, [number, number][]> = {
  akai: [[36, -38], [44, -39], [9, -47], [8, -51], [28, -42], [43, -40], [10, -47], [27, -40], [38, -40], [45, -45], [45, -39], [27, -38], [33, -37], [32, -37], [10, -47], [10, -47], [11, -46], [43, -38], [20, -40], [6, -45], [17, -34], [32, -34], [35, -37], [49, -35]],
  mark: [[37, -47], [46, -47], [10, -36], [11, -36], [28, -49], [40, -48], [19, -48], [27, -48], [39, -47], [46, -48], [48, -46], [29, -46], [35, -45], [35, -45], [11, -36], [9, -37], [19, -44], [42, -45], [21, -45], [34, -39], [20, -47], [34, -36], [36, -44], [50, -45]],
  lucky: [[33, -43], [43, -42], [11, -34], [10, -50], [30, -46], [44, -46], [20, -48], [29, -45], [36, -44], [45, -49], [42, -42], [26, -42], [32, -42], [31, -42], [7, -51], [8, -51], [10, -38], [41, -40], [8, -46], [4, -47], [10, -46], [36, -39], [32, -42], [47, -35]],
};

export function actionHeroOf(heroId: string | undefined): ActionHero | null {
  if (heroId === 'student') return 'akai';
  if (heroId === 'soldier') return 'mark';
  if (heroId === 'lucky') return 'lucky';
  return null;
}

/** 瞄準格槍口（世界座標換算由 Player 做） */
export function gunMuzzle(heroId: string | undefined, cls: string | undefined): [number, number] | null {
  const hero = actionHeroOf(heroId);
  const pose = gunPose(cls);
  if (!hero || !pose) return null;
  return ACTION_MUZZLES[hero][pose.aim];
}
