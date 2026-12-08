/**
 * 光照：霧屍隨霧而行、怕光（世界觀規則見 docs/GAME_DESIGN.md §2）。
 * 每個位置有一個亮度 0～1；霧屍在強光裡變慢、看不清、不願走進來，在暗處更快更兇。
 * 主角站在光裡反而容易被看見（從暗處看亮處很清楚）。
 * 探索戰場（src/explore/LightField.ts）用這組數值；防守端之後也可以 import 同一組。
 */
export const LIGHT = {
  /** 亮度門檻：≥ strong 算強光、< dark 算暗 */
  strong: 0.75,
  dark: 0.35,

  /** 霧屍在強光／暗處的速度倍率（中間是 1） */
  speedStrong: 0.65,
  speedDark: 1.15,
  /** 霧屍在強光／暗處的視野倍率（潛入時看多遠） */
  visionStrong: 0.7,
  visionDark: 1.2,

  /** 戶外陽光：白天、傍晚（今天剩 ≤ duskHours 小時）、起霧（情報「霧很濃」） */
  sunDay: 1,
  sunDusk: 0.6,
  sunFog: 0.45,
  duskHours: 2,
  /** 陰影區、掩體後面的亮度上限 */
  shade: 0.3,

  /** 室內：入口（左）到最深處（右）的自然光 */
  indoorEntrance: 0.7,
  indoorDeep: 0.15,
  /** 好運姐篇的房間開燈時的亮度（整間算強光） */
  roomLit: 0.8,
  /** 室內斷電後，自然光以外的亮度再乘上這個值 */
  powerOffMul: 0.6,
  /** 日光燈下的最低亮度 */
  tubeLight: 0.6,
  /** 室內深處畫面最多再壓暗多少（視覺） */
  deepShade: 0.38,

  /** 拉開窗簾／打破的窗戶：窗前左右各多寬變成強光 */
  window: { half: 64, level: 0.92, noise: 3 },

  /** 防守據點的燈、亮著的招牌：燈下左右各多寬算強光（× 燈的 scale）；霧中人影不會走進來（src/fx/FogFront.ts） */
  lamp: { half: 70 },

  /** 手電筒：每趟電池秒數、光束長度、光束亮度、第一次被照到僵住幾秒 */
  flashlight: { battery: 40, range: 150, halfH: 22, spread: 0.18, level: 0.85, flinch: 0.6, detectMul: 1.6 },
} as const;

/** 亮度 → 霧屍速度倍率 */
export function zombieSpeedMul(level: number): number {
  if (level >= LIGHT.strong) return LIGHT.speedStrong;
  if (level < LIGHT.dark) return LIGHT.speedDark;
  return 1;
}

/** 亮度 → 霧屍視野倍率 */
export function zombieVisionMul(level: number): number {
  if (level >= LIGHT.strong) return LIGHT.visionStrong;
  if (level < LIGHT.dark) return LIGHT.visionDark;
  return 1;
}
