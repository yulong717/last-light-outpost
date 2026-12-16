/**
 * 霧屍攻擊手感（批次3，依阿凱 v2 樣板 timing-and-integration.md 的節奏原則）：
 * 蓄力慢 → 揮擊快 → 命中頓（凍結攻擊者＋受擊者）→ 跟隨過衝 → 收招慢。
 *
 * 純邏輯、不碰 Phaser，方便守門測試。所有 timing 都對齊既有攻擊間隔：
 * 前搖長度沿用 Zombie.windupLen（間隔×0.3 夾 0.2–0.45s），跟隨收招長度
 * 由間隔等比算出；頓幀只凍呈現與移動，攻擊計時照真實時間推進，
 * 不改傷害、攻速、擊退數值。多隻同時命中同一目標取最長、不疊加
 * （HitstopCore 與各實體 setHitstop 都是 max 語意）。
 */
import type { HitstopSpec } from '../feel/Hitstop';

/** 霧屍攻擊分類（依體型）：一般／跑屍（含狂奔屍）／巨屍／動物（屍犬、屍鴉、屍熊） */
export type ZombieAttackKind = 'normal' | 'runner' | 'brute' | 'animal';

/**
 * 命中頓幀參數（批次3規格）：一般60ms、跑屍50、巨屍90、動物50。
 * 震屏：巨屍2px、其餘1px；受擊者閃白與頓幀同時長。
 */
export const ZOMBIE_HITSTOP_TABLE: Record<ZombieAttackKind, HitstopSpec> = {
  normal: { ms: 60, shakePx: 1, flashMs: 60 },
  runner: { ms: 50, shakePx: 1, flashMs: 50 },
  brute: { ms: 90, shakePx: 2, flashMs: 90 },
  animal: { ms: 50, shakePx: 1, flashMs: 50 },
};

/**
 * 分類：動物看 body；巨屍看底圖 base='brute'（腫脹霧屍與其職業變體）；
 * 跑屍看職業 runner／sprinter（狂奔屍衝刺撞擊也算跑屍）；其餘職業變體
 * （工人、警察、護理師、消防員、囚犯、士兵、平民）都是一般。
 * 巨型變異（hulking）只是等比放大，仍歸原本分類，不另外加重頓幀。
 */
export function classifyZombieAttack(body: string, professionId: string, base?: string): ZombieAttackKind {
  if (body !== 'human') return 'animal';
  if (base === 'brute' || professionId === 'brute') return 'brute';
  if (professionId === 'runner' || professionId === 'sprinter') return 'runner';
  return 'normal';
}

export function zombieHitstopSpec(kind: ZombieAttackKind): HitstopSpec {
  return ZOMBIE_HITSTOP_TABLE[kind];
}

/** 各分類的蓄力姿勢幅度：後仰角度（度）、往後拉距離（px）、蹲低（px） */
export const ZOMBIE_WINDUP_POSE: Record<ZombieAttackKind, { lean: number; pull: number; crouch: number }> = {
  normal: { lean: 14, pull: 4, crouch: 2 },
  runner: { lean: 10, pull: 3, crouch: 3 }, // 跑屍蓄力短而低，像要彈出去
  brute: { lean: 18, pull: 6, crouch: 1 }, // 巨屍整隻往後拉，壓迫感最重
  animal: { lean: 8, pull: 3, crouch: 3 },
};

/**
 * 蓄力姿勢曲線（非等速）：k = 前搖進度 0..1，回傳姿勢程度 0..1。
 * 前 55% 慢慢仰到 0.7（蓄力慢），55–85% 幾乎停住只微微加深（停頓、
 * 抖動最明顯，讓玩家讀得出「要咬了」），最後 15% 快速蓄滿到 1，
 * 下一瞬間就揮出。舊版是 min(1, k*1.6) 的等速仰到底再乾等。
 */
export function zombieWindupPose(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  if (t < 0.55) {
    const u = t / 0.55;
    return 0.7 * (1 - (1 - u) * (1 - u)); // easeOut：起手快、越仰越慢
  }
  if (t < 0.85) return 0.7 + 0.12 * ((t - 0.55) / 0.3); // 停頓段只加深一點
  const u = (t - 0.85) / 0.15;
  return 0.82 + 0.18 * u * u; // 最後蓄滿加速
}

/** 蓄力抖動幅度（px）：停頓段最抖，蓄滿瞬間收掉；巨屍抖得最明顯 */
export function zombieWindupTremble(k: number, kind: ZombieAttackKind): number {
  const t = Math.min(1, Math.max(0, k));
  if (t < 0.4 || t >= 0.97) return 0;
  const amp = kind === 'brute' ? 1.6 : kind === 'runner' || kind === 'animal' ? 0.8 : 1.1;
  const envelope = t < 0.55 ? (t - 0.4) / 0.15 : t < 0.85 ? 1 : 1 - (t - 0.85) / 0.12;
  return amp * Math.max(0, envelope);
}

/**
 * 跟隨收招總長（秒）：對齊攻擊間隔等比縮放，夾在 0.18–0.34s。
 * 間隔短的跑屍／屍犬收招快，巨屍／屍熊收招慢；不延長下一次出手
 * （attackTimer 照真實時間走，跟隨只是身體位移與攻擊影格的呈現）。
 */
export function zombieFollowDur(attackInterval: number): number {
  return Math.min(0.34, Math.max(0.18, attackInterval * 0.32));
}

/** 跟隨過衝的峰值位移（px，往攻擊方向）：巨屍撲得最遠，跑屍次之 */
export const ZOMBIE_LUNGE_PEAK: Record<ZombieAttackKind, number> = {
  normal: 7,
  runner: 9,
  brute: 10,
  animal: 8,
};

/**
 * 跟隨位移曲線：t = 跟隨進度 0..1（命中瞬間起算，頓幀期間計時凍結，
 * 所以畫面會先定格在過衝姿勢、頓幀結束才收回），回傳 0..1 倍率。
 * 前 20% 快速衝到峰值（揮擊快＋過衝），20–45% 停在峰值附近，
 * 之後緩出收回（收招慢），t=1 回到 0。
 */
export function zombieFollowCurve(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  if (u < 0.2) {
    const v = u / 0.2;
    return 1 - (1 - v) * (1 - v) * (1 - v); // easeOutCubic：一下撲到底
  }
  if (u < 0.45) return 1 - 0.08 * ((u - 0.2) / 0.25); // 峰值微沉
  const v = (u - 0.45) / 0.55;
  return 0.92 * (1 - v * v * (3 - 2 * v)); // smoothstep 緩出收招
}

/**
 * 攻擊影格播放速率倍率：讓攻擊動畫（原速 25fps 人形／18fps 動物）
 * 的總長對齊「跟隨收招＋頓幀」，非等速對齊既有攻擊間隔——
 * 間隔短的播快一點、巨屍播慢一點，而不是所有霧屍同速揮完乾等。
 * 夾在 0.7–1.8，避免影格快到看不清或慢到像慢動作。
 */
export function zombieAttackAnimRate(frames: number, baseFps: number, followDur: number, hitstopMs: number): number {
  if (frames <= 0 || baseFps <= 0) return 1;
  const baseDur = frames / baseFps;
  const targetDur = followDur + hitstopMs / 1000;
  return Math.min(1.8, Math.max(0.7, baseDur / Math.max(0.05, targetDur)));
}
