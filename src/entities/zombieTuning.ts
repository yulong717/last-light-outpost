// 霧屍共用手感參數（Zombie 與 zombieAI／zombieBody 都會用到）。

/**
 * 全體霧屍的攻擊性總旋鈕（2026-12-07 使用者要求「攻擊性跟速度加強」）：
 * 在 ZombieFactory 產生霧屍時套到 def 上，所以走路動畫速度、前搖長度都會跟著變。
 * - speedMul：移動速度倍率；attackIntervalMul：攻擊間隔倍率（越小出手越頻繁）
 */
export const AGGRESSION = { speedMul: 1.25, attackIntervalMul: 0.8 };
/** 主角離多近會被盯上（以地面距離計，y 方向加權） */
export const AGGRO_RANGE = 260;
/**
 * 攻擊慾望：盯上活人時加速逼近，貼近時再撲一段；
 * 主角躲在路障後面時，走向路障的霧屍會往主角所在的那一排靠（看得到人就往人那邊擠）。
 */
export const CHASE = { speedMul: 1.45, closeMul: 1.75, closeDist: 64, laneSense: 340 };
/**
 * 近身攻擊的前搖：身體往後仰、低吼，前搖結束才判定（這時人已經退開就揮空）。
 * 前搖長度 = 攻擊間隔 × ratio，夾在 min～max；第一次貼上來後 first 秒就開始前搖。
 * 前搖中被打出硬直就取消。
 */
export const ATTACK = { ratio: 0.3, min: 0.2, max: 0.45, first: 0.06 };
// 蓄力姿勢幅度（後仰／後拉／蹲低）與跟隨收招見 zombieAttackFeel.ts（依體型分參數）
/** 近戰攻擊的觸及範圍 */
export const REACH_X = 20;
export const REACH_Y = 9;

/** 擊退滑行的衰減率（每秒）：越大停得越快 */
export const KNOCK_SLIDE_DECAY = 14;
/** 擊飛：重力、落地彈跳保留的速度、倒地多久才爬起來 */
export const LAUNCH = { gravity: 900, bounce: 0.35, airDecay: 2.5, down: 0.8 };
/** 受擊動作、爬起動作的秒數（有 H3 影格時） */
export const REACT = { hit: 0.24, getup: 0.5 };
/** 被打飛的霧屍撞到別隻：一次最多撞倒幾隻 */
export const BOWL_MAX = 3;
