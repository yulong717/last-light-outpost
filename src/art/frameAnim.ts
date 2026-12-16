/**
 * 逐格動畫補幀的影格序列（2026-12-16 全專案動畫升級）。
 *
 * 作法：原始影格索引完全保留，補幀由 tools/art/expand_frame_animation.py
 * 以光流補間烘焙後「追加」在每張影格表尾端；這裡負責把原幀與補幀交錯成
 * 播放序列。總時長與升級前相同（frameRate 依幀數等比提高），打擊幀仍是
 * 原本的命中格，所以傷害時刻、握把資料、霧屍合成與斷肢索引都不受影響。
 */

/** 把原幀與尾端補幀交錯：frames 原幀、first 第一張補幀索引、inserts 每段補幾幀 */
export function inbetweenSeq(frames: readonly number[], first: number, inserts: number, loop = false): number[] {
  const out: number[] = [];
  let app = first;
  frames.forEach((f, i) => {
    out.push(f);
    if (loop || i < frames.length - 1) for (let k = 0; k < inserts; k++) out.push(app++);
  });
  return out;
}

const range = (start: number, count: number): number[] => Array.from({ length: count }, (_, i) => start + i);

// ── 阿凱 ────────────────────────────────────────────────────────────────
/** 待機 4→8 格（補幀 4–7） */
export const AKAI_IDLE_SEQ = inbetweenSeq(range(0, 4), 4, 1, true);
/** 走路／跑步／備戰走路 8→16 格（補幀 8–15） */
export const AKAI_WALK_SEQ = inbetweenSeq(range(0, 8), 8, 1, true);
/** 受擊 3→7 格（補幀 3–6） */
export const AKAI_HIT_SEQ = inbetweenSeq(range(0, 3), 3, 2);
/** 死亡 6→11 格（補幀 6–10） */
export const AKAI_DEATH_SEQ = inbetweenSeq(range(0, 6), 6, 1);
/** 近戰揮擊 6→11 格（補幀 6–10）；命中格仍是原第 2 格（序列第 5 位） */
export const AKAI_MELEE_SEQ = inbetweenSeq(range(0, 6), 6, 1);

// ── 好運姐 ──────────────────────────────────────────────────────────────
export const LUCKY_SEQS: Record<string, number[]> = {
  lucky_idle: inbetweenSeq(range(0, 4), 4, 1, true), // 4→8
  lucky_walk: inbetweenSeq(range(0, 4), 4, 2, true), // 4→12
  lucky_crouch_walk: inbetweenSeq(range(0, 4), 4, 2, true),
  lucky_hit: inbetweenSeq(range(0, 3), 3, 2), // 3→7
  lucky_death: inbetweenSeq(range(0, 4), 4, 2), // 4→10
  lucky_hide: inbetweenSeq(range(0, 4), 4, 1), // 4→7
  lucky_stab: inbetweenSeq(range(0, 4), 4, 2), // 4→10
  lucky_gun_walk: inbetweenSeq(range(0, 4), 4, 2, true),
};
/** 好運姐持槍補幀：4 瞄準→後座、5 後座→瞄準、6/7 換彈兩格之間 */
export const LUCKY_GUN_INBETWEEN = { aimToKick: 4, kickToAim: 5, reloadAB: 6, reloadBA: 7 } as const;

// ── 共用槍身（馬克／退回版）────────────────────────────────────────────
/** 開火：1 火光 →(3) 2 後座 →(4) 0 瞄準 */
export const PLAYER_SHOOT_SEQ = [1, 3, 2, 4, 0];
/** 換彈 9→17 格（補幀 9–16） */
export const PLAYER_RELOAD_SEQ = inbetweenSeq(range(0, 9), 9, 1);

// ── 霧屍 ────────────────────────────────────────────────────────────────
/**
 * 霧屍補幀在影格表尾端的排列（tools/art/expand_frame_animation.py 的
 * zombie_groups 順序）：走路 8、攻擊 4、死亡 8、受擊 2、爬起 3、
 * 往前撲倒 2、趴姿爬行 4、趴姿起身 2。original = 原始影格數
 * （一般 36、巨屍 26、跑屍 15）。
 */
export interface ZombieSeqs {
  walk: number[];
  attack: number[];
  death: number[];
  hit: number[];
  getup: number[];
  proneDeath: number[];
  crawl: number[];
  proneGetup: number[];
}

export function zombieSeqs(original: number): ZombieSeqs {
  const n = original;
  return {
    walk: inbetweenSeq(range(0, 4), n, 2, true), // 4→12
    attack: [4, 4, n + 8, n + 9, 5, 5, n + 10, n + 11, 0], // 蓄力停留→撲→收回
    // 倒地 9→17 格、總時長不變：前段小幅後仰（6→9）與落地後（13→14）的補幀乾淨，保留；
    // 中段大角度後倒（9→13，補幀 n+15..n+18）光流 morph 會出現雙影鬼影，
    // 改成關鍵幀停留（縮短 morph 區間到零），倒下那一下反而更俐落
    death: [6, n + 12, 7, n + 13, 8, n + 14, 9, 9, 10, 10, 11, 11, 12, 12, 13, n + 19, 14],
    hit: inbetweenSeq([15, 16, 17], n + 20, 1), // 3→5
    // 爬起 4→7 格：坐起→跪起（22→24，補幀 n+22、n+23）姿勢差太大會鬼影，改關鍵幀停留；
    // 最後半蹲→站直（24→25，補幀 n+24）幅度小，保留補幀
    getup: [22, 22, 23, 23, 24, n + 24, 25],
    // 往前撲倒：兩張補幀（n+25、n+26）都是大角度翻倒的鬼影，改關鍵幀停留，格數不變
    proneDeath: [26, 26, 27, 27, 27, 28],
    crawl: inbetweenSeq(range(29, 4), n + 27, 1, true), // 4→8
    // 趴姿起身 3→5 格：撐起上身（33→34，補幀 n+31）有鬼影改停留，跪起→半蹲（n+32）保留
    proneGetup: [33, 33, 34, n + 32, 35],
  };
}

/** 補幀是從哪兩張原幀補出來的（頭頂錨點、軀幹位置等要跟著內插時用） */
export function zombieAppendedSource(original: number, frame: number): { a: number; b: number; t: number } | null {
  if (frame < original) return null;
  let app = original;
  const groups: { pairs: [number, number][]; inserts: number }[] = [
    { pairs: [[0, 1], [1, 2], [2, 3], [3, 0]], inserts: 2 },
    { pairs: [[4, 5], [5, 0]], inserts: 2 },
    { pairs: range(6, 8).map((i) => [i, i + 1] as [number, number]), inserts: 1 },
  ];
  if (original >= 26) {
    groups.push(
      { pairs: [[15, 16], [16, 17]], inserts: 1 },
      { pairs: [[22, 23], [23, 24], [24, 25]], inserts: 1 },
    );
  }
  if (original >= 36) {
    groups.push(
      { pairs: [[26, 27], [27, 28]], inserts: 1 },
      { pairs: [[29, 30], [30, 31], [31, 32], [32, 29]], inserts: 1 },
      { pairs: [[33, 34], [34, 35]], inserts: 1 },
    );
  }
  for (const g of groups) {
    for (const [a, b] of g.pairs) {
      for (let k = 1; k <= g.inserts; k++) {
        if (app === frame) return { a, b, t: k / (g.inserts + 1) };
        app++;
      }
    }
  }
  return null;
}

// ── 動物 ────────────────────────────────────────────────────────────────
/** 屍犬／屍熊：原 9 格，補幀走路 9–16、攻擊 17–18、死亡 19–22 */
export const ANIMAL_SEQS = {
  dog: {
    walk: inbetweenSeq(range(0, 4), 9, 2, true),
    attack: [4, 17, 5, 5, 18, 0],
    death: inbetweenSeq(range(6, 3), 19, 2),
    original: 9,
  },
  bear: {
    walk: inbetweenSeq(range(0, 4), 9, 2, true),
    attack: [4, 4, 17, 5, 5, 18, 0],
    death: inbetweenSeq(range(6, 3), 19, 2),
    original: 9,
  },
  /** 屍鴉：原 7 格，補幀拍翅 7–14、俯衝 15–16、墜落 17–18 */
  crow: {
    walk: inbetweenSeq(range(0, 4), 7, 2, true),
    attack: [3, 15, 4, 4, 16, 0],
    death: inbetweenSeq(range(5, 2), 17, 2),
    original: 7,
  },
} as const;

// ── 隊員／馬克（執行期由單張底圖生成，見 src/art/CrewArt.ts）────────────
/** 隊員貼圖影格佈局：0 站姿、1–2 呼吸、3–14 走路 12 格、15–18 受擊、19–26 倒地、27–29 開火身體後座、30–37 近戰揮擊 8 格 */
export const CREW_FRAMES = {
  idle: 0,
  breath: [1, 2],
  walkStart: 3,
  walkCount: 12,
  hurtStart: 15,
  hurtCount: 4,
  deathStart: 19,
  deathCount: 8,
  shootStart: 27,
  shootCount: 3,
  meleeStart: 30,
  meleeCount: 8,
  total: 38,
} as const;

/**
 * 近戰身體揮擊 8 格的姿勢參數（邏輯像素，CrewArt.expandCrewFrames 烘焙用）：
 * 0 備戰微扭、1–2 蓄力（身體後扭、重心後移）、3 出手、4 打擊幀（前傾＋重心前壓，
 * 對齊 WeaponRig 手臂掃到正前方、active 中段）、5 跟隨、6–7 收招。
 * twist 是上半身繞垂直軸的扭轉（水平壓縮量，負＝反扭過頭）；shift 是重心水平位移；
 * head 是頭部相對軀幹的滯後／前探。18 種底圖與馬克共用同一組參數。
 */
export interface CrewMeleePose {
  bob: number;
  lean: number;
  swing: number;
  liftFront: number;
  liftBack: number;
  crouch: number;
  shift: number;
  twist: number;
  head: number;
}
export const CREW_MELEE_POSES: CrewMeleePose[] = [
  { bob: 0, lean: -1, swing: -1, liftFront: 0, liftBack: 0, crouch: 0.5, shift: -0.5, twist: 0.06, head: 0 },
  { bob: 0.5, lean: -3, swing: -2, liftFront: 0, liftBack: 0, crouch: 1, shift: -1.5, twist: 0.14, head: -0.5 },
  { bob: 0.5, lean: -4.5, swing: -2.5, liftFront: 0, liftBack: 0, crouch: 1.5, shift: -2, twist: 0.2, head: -1 },
  { bob: 0, lean: 0, swing: 0.5, liftFront: 0, liftBack: 0.5, crouch: 0.5, shift: 0, twist: 0.05, head: 0 },
  { bob: 0, lean: 5, swing: 3, liftFront: 0, liftBack: 1.5, crouch: 1, shift: 2, twist: -0.06, head: 1 },
  { bob: 0.5, lean: 6, swing: 3.5, liftFront: 0, liftBack: 2, crouch: 1.5, shift: 2.5, twist: -0.1, head: 1 },
  { bob: 0, lean: 3, swing: 1.5, liftFront: 0, liftBack: 0.5, crouch: 0.5, shift: 1, twist: -0.04, head: 0.5 },
  { bob: 0, lean: 1, swing: 0.5, liftFront: 0, liftBack: 0, crouch: 0, shift: 0.5, twist: 0, head: 0 },
];
/** 打擊幀在 8 格中的索引（active 中段，手臂掃到正前方時） */
export const CREW_MELEE_CONTACT = 4;

/**
 * 依近戰階段挑身體影格（回傳 0–7 的相對索引）。dir < 0 是反手回掃：
 * 身體由前壓低姿反扭回來，用同一組影格倒序播。
 */
export function crewMeleeFrame(phase: string, k: number, dir = 1): number {
  const c = Math.min(0.999, Math.max(0, k));
  let f: number;
  if (phase === 'ready') f = 0;
  else if (phase === 'windup') f = c < 0.4 ? 0 : c < 0.75 ? 1 : 2;
  else if (phase === 'active') f = c < 0.35 ? 3 : c < 0.7 ? CREW_MELEE_CONTACT : 5;
  else f = c < 0.4 ? 5 : c < 0.75 ? 6 : 7; // recovery
  return dir < 0 && phase !== 'ready' ? CREW_FRAMES.meleeCount - 1 - f : f;
}
