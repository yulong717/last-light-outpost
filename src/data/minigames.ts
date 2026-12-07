/**
 * 探索小遊戲的手感數值（QTE、開鎖、電箱接線），集中在這裡方便調。
 * 場景本體：src/scenes/QteScene.ts、LockScene.ts、WiringScene.ts。
 */

/** 閃避 QTE：第一人稱，霧屍從左、右或上方撲向鏡頭，往反方向閃（從上撲下就蹲） */
export const DODGE = {
  /** 預設撲幾次 */
  count: 4,
  /** 預設每次撲擊從出現到撲到臉上的秒數（再乘寬容度 ease） */
  lunge: 1.1,
  /** 兩次撲擊之間的空檔（秒） */
  gap: 0.5,
  /** 第幾成進度之前按方向不算數（還在遠處，看不清楚） */
  tellAt: 0.12,
  /** 被撲中幾次以內還算成功（再多一次就失敗） */
  maxHits: 1,
  /** 撲到這一成進度之後，畫面那一側亮紅色警示 */
  warnAt: 0.45,
};

/**
 * 開鎖、接線的限時：原本的公式 × timeMul（0.6 ＝ 原本的六成）。
 * 開鎖：(base + 彈子數 × perPin) × ease × timeMul
 * 接線：(base + 格數 × perCell) × ease × timeMul
 * toolBonus：用開鎖工具補的秒數（也乘 timeMul）
 */
export const LOCK_TIME = { timeMul: 0.6, base: 24, perPin: 6, toolBonus: 8 };
export const WIRING_TIME = { timeMul: 0.6, base: 18, perCell: 1.4, toolBonus: 8 };
