import type { InputState } from './InputManager';
import type { Zombie } from '../entities/Zombie';
import { ControlSettings } from '../state/ControlSettings';

/**
 * 觸控的面向與瞄準：把「移動方向」和「面向」分開。
 *
 * - 沒在攻擊：面向跟著搖桿左右轉，瞄準點擺在正前方。
 * - 攻擊中（手指按在畫面上、按住近戰鍵、揮擊中，放開後再留 LOCK_GRACE 秒）：面向鎖住，
 *   搖桿往反方向推就是倒退走、繼續打。
 * - 手動（預設）：手指點哪裡就朝哪裡打；近戰鍵照目前面向揮。
 * - 自動瞄準（設定裡開啟）：點畫面開火時鎖定面向那一側最近／最危險的霧屍（那一側沒有才轉身），
 *   近戰鍵轉向攻擊範圍內的霧屍（正在出手的優先）；手指按住拖曳超過 DRAG_MIN 就改成手動，往拖的方向打。
 *
 * 滑鼠操作完全照舊：面向跟著游標。
 */
const LOCK_GRACE = 0.35;
const DRAG_MIN = 12;
/** 槍的自動鎖定最遠多少 px（大約半個畫面，看不到的不鎖） */
const GUN_LOCK_RANGE = 320;
/** 正在出手的霧屍算「近了」多少 px（威脅優先） */
const WINDUP_BONUS = 60;
/** 胸口高度：判定框中心往上一點，自動瞄準的修正落點 */
const CHEST = 0.15;

export interface TouchAimOpts {
  /** 近戰模式（槍收著，攻擊鍵就是揮） */
  stance: boolean;
  meleeBusy: boolean;
  meleeReach: number;
  gunRange: number;
}

export interface AimResult {
  /** 給 Player.update 決定面向用的 x */
  faceX: number;
  /** 近戰往哪邊揮的 x */
  meleeX: number;
}

export class TouchAim {
  private lock = 0;
  private wasAttacking = false;
  private dragLatched = false;
  private target: Zombie | null = null;
  private lastAim = { x: 0, y: 0 };

  /** 目前鎖定的目標（HUD 可以畫標記） */
  get locked(): Zombie | null {
    return this.target && !this.target.dead ? this.target : null;
  }

  /**
   * 每幀在讀完輸入之後呼叫。觸控時會改寫 inp.aimX／aimY（槍的瞄準點）。
   */
  update(dt: number, inp: InputState, player: { footX: number; footY: number; facing: number }, zombies: readonly Zombie[], o: TouchAimOpts): AimResult {
    const fx = player.footX;
    if (!inp.touch) {
      this.target = null;
      this.wasAttacking = false;
      // 滑鼠：照游標；游標還沒動過就看鍵盤方向或目前面向
      const meleeX = inp.aimStale ? fx + (Math.abs(inp.moveX) > 0.3 ? Math.sign(inp.moveX) : player.facing) * 100 : inp.aimX;
      return { faceX: o.stance ? meleeX : inp.aimX, meleeX };
    }

    const auto = ControlSettings.prefs.autoAim;
    const finger = inp.fireHeld || inp.firePressed;
    const meleeKey = inp.meleeHeld || inp.meleePressed;
    const attacking = finger || meleeKey || o.meleeBusy;
    const starting = attacking && !this.wasAttacking;
    this.wasAttacking = attacking;
    this.lock = attacking ? LOCK_GRACE : Math.max(0, this.lock - dt);
    if (!inp.fireHeld) this.dragLatched = false;
    const drag = inp.fireDrag;
    if (drag && Math.hypot(drag.x, drag.y) > DRAG_MIN) this.dragLatched = true;

    let facing = player.facing;
    const chestY = player.footY - 34;
    let aim: { x: number; y: number } | null = null;

    if (attacking) {
      if (finger && !auto) {
        // 手動：手指點哪就打哪，面向跟著手指那一側
        this.target = null;
        facing = inp.aimX >= fx ? 1 : -1;
        aim = { x: inp.aimX, y: inp.aimY };
      } else if (finger && this.dragLatched && drag) {
        // 自動瞄準下按住拖曳：雙搖桿式手動瞄準
        this.target = null;
        const len = Math.hypot(drag.x, drag.y) || 1;
        if (Math.abs(drag.x) > 4) facing = drag.x > 0 ? 1 : -1;
        aim = { x: fx + (drag.x / len) * 220, y: chestY + (drag.y / len) * 220 };
      } else if (auto) {
        const melee = o.stance || (!finger && (meleeKey || o.meleeBusy));
        const valid = this.target && !this.target.dead && this.inRange(this.target, player, melee, o, facing);
        if (starting || !valid) {
          // 剛出手可以轉身鎖背後的；攻擊中只在鎖住的那一側換目標
          this.target = this.pick(zombies, player, melee, o, facing, starting) ?? (starting ? null : this.target && !this.target.dead ? this.target : null);
        }
        const t = this.target;
        if (t) {
          facing = t.footX >= fx ? 1 : -1;
          const r = t.getHitRect();
          aim = { x: r.centerX, y: r.centerY - r.height * CHEST };
        }
      }
      // 近戰鍵（手動）或沒有目標：維持目前面向
    } else if (this.lock <= 0) {
      this.target = null;
      // 沒在攻擊：面向跟著搖桿
      if (Math.abs(inp.moveX) > 0.3) facing = Math.sign(inp.moveX);
    } else {
      // 剛放開的緩衝：面向和瞄準點都不動，連點時不會轉來轉去
      aim = this.lastAim;
    }

    if (!aim) aim = { x: fx + facing * 200, y: chestY };
    inp.aimX = aim.x;
    inp.aimY = aim.y;
    this.lastAim = { x: aim.x, y: aim.y };
    const faceX = fx + facing * 100;
    return { faceX, meleeX: faceX };
  }

  private inRange(z: Zombie, p: { footX: number; footY: number }, melee: boolean, o: TouchAimOpts, facing: number): boolean {
    const dx = z.footX - p.footX;
    if (Math.sign(dx || facing) !== facing) return false;
    if (melee) return Math.abs(dx) <= o.meleeReach + 34 && Math.abs(z.footY - p.footY) <= 26;
    return Math.abs(dx) <= Math.min(o.gunRange, GUN_LOCK_RANGE);
  }

  /**
   * 挑目標：近戰挑攻擊範圍內最近的，槍挑面向那一側最近／最危險的。
   * anySide：剛出手時，面向那一側沒有目標就找背後的。
   */
  private pick(zombies: readonly Zombie[], p: { footX: number; footY: number }, melee: boolean, o: TouchAimOpts, facing: number, anySide: boolean): Zombie | null {
    let best: Zombie | null = null;
    let bestScore = Infinity;
    let bestBack: Zombie | null = null;
    let bestBackScore = Infinity;
    for (const z of zombies) {
      if (z.dead) continue;
      const dx = z.footX - p.footX;
      const dy = z.footY - p.footY;
      const ahead = Math.sign(dx || facing) === facing;
      let score: number;
      if (melee) {
        if (Math.abs(dx) > o.meleeReach + 34 || Math.abs(dy) > 26) continue;
        score = Math.abs(dx) - (z.winding ? WINDUP_BONUS : 0);
      } else {
        if (Math.abs(dx) > Math.min(o.gunRange, GUN_LOCK_RANGE)) continue;
        score = Math.hypot(dx, dy * 1.5) - (z.winding ? WINDUP_BONUS : 0);
      }
      if (ahead) {
        if (score < bestScore) {
          bestScore = score;
          best = z;
        }
      } else if (score < bestBackScore) {
        bestBackScore = score;
        bestBack = z;
      }
    }
    if (!anySide) return best;
    // 近戰：背後那隻正在出手、又比前面的近很多，就轉身先打牠
    if (melee && best && bestBack && bestBackScore + 20 < bestScore) return bestBack;
    return best ?? bestBack;
  }
}
