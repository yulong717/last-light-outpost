/**
 * 頓幀（hitstop）核心（批次1，依阿凱 v2 樣板 timing-and-integration.md）。
 *
 * 原則：
 * - 打擊判定命中才觸發；只凍結攻擊者與受擊者的動畫／移動，
 *   背景、UI、特效、震屏照常播放（不再像舊版把整個場景 dt 歸零）。
 * - 不延長冷卻、不改傷害／射速／擊退：本模組只記錄「誰凍到何時」，
 *   所有冷卻計時器照真實時間推進，凍結只影響呈現與移動。
 * - 連射（全自動）微頓上限 40ms；多目標命中取最長、不疊加
 *   （同一目標重複觸發只把結束時間取 max，不把時長相加）。
 */

export interface HitstopSpec {
  /** 凍結時長（毫秒） */
  ms: number;
  /** 震屏幅度（邏輯像素） */
  shakePx: number;
  /** 受擊者閃白時長（毫秒） */
  flashMs: number;
}

export type HitstopKind =
  | 'knife'
  | 'bat'
  | 'macheteAxe'
  | 'fists'
  | 'pistol'
  | 'rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'bow';

/** 參數表（樣板規格）：刀60/1px、球棒80/2、開山刀斧90/2、手槍35、步槍40、衝鋒30、霰彈50、狙擊60 */
export const HITSTOP_TABLE: Record<HitstopKind, HitstopSpec> = {
  knife: { ms: 60, shakePx: 1, flashMs: 60 },
  bat: { ms: 80, shakePx: 2, flashMs: 80 },
  macheteAxe: { ms: 90, shakePx: 2, flashMs: 90 },
  fists: { ms: 45, shakePx: 1, flashMs: 45 },
  pistol: { ms: 35, shakePx: 1, flashMs: 35 },
  rifle: { ms: 40, shakePx: 1, flashMs: 40 },
  smg: { ms: 30, shakePx: 1, flashMs: 30 },
  shotgun: { ms: 50, shakePx: 2, flashMs: 50 },
  sniper: { ms: 60, shakePx: 3, flashMs: 60 },
  bow: { ms: 40, shakePx: 1, flashMs: 40 },
};

/** 連射微頓上限（毫秒） */
export const HITSTOP_RAPID_CAP_MS = 40;

/** 近戰武器 id → 頓幀種類（武士刀歸刀類；遊戲內無長矛，突刺類同刀） */
export function meleeHitstopKind(weaponId: string): HitstopKind {
  switch (weaponId) {
    case 'bat':
      return 'bat';
    case 'machete':
    case 'axe':
      return 'macheteAxe';
    case 'fists':
      return 'fists';
    default:
      return 'knife'; // knife / katana / 未知近戰
  }
}

/** 槍械類別（weapons.ts WeaponClass）→ 頓幀種類 */
export function firearmHitstopKind(cls: string): HitstopKind {
  switch (cls) {
    case 'smg':
      return 'smg';
    case 'shotgun':
      return 'shotgun';
    case 'sniper':
      return 'sniper';
    case 'rifle':
    case 'lmg':
      return 'rifle';
    case 'bow':
      return 'bow';
    default:
      return 'pistol'; // pistol / revolver
  }
}

export function hitstopSpec(kind: HitstopKind): HitstopSpec {
  return HITSTOP_TABLE[kind];
}

/**
 * 頓幀狀態：每個參與者（攻擊者／受擊者物件）一個凍結結束時間。
 * 純邏輯、時間由呼叫端傳入（毫秒），方便守門測試。
 */
export class HitstopCore {
  private until = new Map<object, number>();
  private shakeUntil = 0;
  private shakePx = 0;

  /**
   * 觸發一次頓幀。targets 是要凍結的參與者（攻擊者＋受擊者）。
   * - rapid（連射）：時長夾到上限 40ms。
   * - 不疊加：結束時間取 max(既有, now+ms)，重複觸發不會把時長相加；
   *   多目標同一次觸發共用同一個 ms（取最長由呼叫端先算好，或用 triggerMany）。
   * 回傳實際生效的時長（毫秒）。
   */
  trigger(now: number, spec: HitstopSpec, targets: readonly object[], rapid = false): number {
    const ms = rapid ? Math.min(spec.ms, HITSTOP_RAPID_CAP_MS) : spec.ms;
    if (ms <= 0) return 0;
    const end = now + ms;
    for (const t of targets) {
      const prev = this.until.get(t) ?? 0;
      if (end > prev) this.until.set(t, end);
    }
    if (spec.shakePx > 0) {
      // 震屏同樣取最長／最大，不疊加
      if (end >= this.shakeUntil) {
        this.shakeUntil = end;
        this.shakePx = spec.shakePx;
      } else if (spec.shakePx > this.shakePx) {
        this.shakePx = spec.shakePx;
      }
    }
    return ms;
  }

  /** 多個來源同時命中（例如霰彈多顆、多目標）：取最長的一個觸發，不疊加 */
  triggerMany(now: number, specs: readonly HitstopSpec[], targets: readonly object[], rapid = false): number {
    if (!specs.length) return 0;
    const longest = specs.reduce((a, b) => (b.ms > a.ms ? b : a));
    return this.trigger(now, longest, targets, rapid);
  }

  isFrozen(target: object, now: number): boolean {
    return (this.until.get(target) ?? 0) > now;
  }

  /** 還要凍多久（毫秒，≥0） */
  remaining(target: object, now: number): number {
    return Math.max(0, (this.until.get(target) ?? 0) - now);
  }

  /** 目前震屏幅度（px）；頓幀結束後歸 0。震屏本身不停，由呼叫端每幀套用 */
  shakeNow(now: number): number {
    return now < this.shakeUntil ? this.shakePx : 0;
  }

  /** 清掉已過期的紀錄，避免 Map 無限長大 */
  prune(now: number): void {
    for (const [k, v] of this.until) if (v <= now) this.until.delete(k);
    if (now >= this.shakeUntil) this.shakePx = 0;
  }
}
