import Phaser from 'phaser';
import { CHAR_DISPLAY, DEPTH_FX, clampLaneY, depthForY } from '../config';
import { CREW_SHOULDER, crewArmColors, crewBreath, crewShootAnim, ensureCrewTexture, hasCrewFrames } from '../art/CrewArt';
import { CREW_FRAMES, CREW_MELEE_POSES, crewMeleeFrame } from '../art/frameAnim';
import type { CompanionRoleDef, CrewMember } from '../data/companions';
import { AMMO, getFirearm } from '../data/weapons';
import { IMPROVISED_MELEE, crewWeapon } from '../data/crewLoadout';
import type { DamageInfo } from '../combat/Damage';
import { GameState } from '../state/GameState';
import { TRAIT_TUNING, resolveCrewStats, type CrewStats } from '../data/crewTraits';
import { Fx } from '../fx/Fx';
import { isArmless, stripArms } from '../art/WeaponArt';
import { CLOTH, SKIN_TONES } from '../data/crewLooks';
import { CREW_BASE_ANCHORS } from '../data/crewBaseAnchors';
import { WeaponRig } from './WeaponRig';
import { ensureCrewActionSheet, type CrewActionSheet } from '../art/CrewActionArt';
import { CREW_ACTION_ORIGIN, crewFireHoldMs, crewGunFrame, crewHoldFrame, crewMeleeActionFrame } from '../art/crewActionPose';
import { firearmHitstopKind, hitstopSpec, meleeHitstopKind } from '../feel/Hitstop';
import { GameEvents } from '../systems/GameEvents';
import type { Zombie } from './Zombie';

/** 夥伴每幀需要知道的戰場資訊（由 CompanionSystem 組好傳進來） */
export interface CompanionIntent {
  /** 想走到的位置 */
  moveX: number;
  moveY: number;
  /** 可移動的左右範圍 */
  minX: number;
  maxX: number;
  /** 這一幀能不能開槍（工兵修理中就不行） */
  canShoot: boolean;
  /** 隊友鼓舞等外部射速加成 */
  fireRateMult?: number;
  zombies: Zombie[];
}

export interface CompanionShot {
  kills: number;
  headshots: number;
}

type SwingPhase = 'idle' | 'windup' | 'active' | 'recovery';

/**
 * NPC 夥伴：每人一張依外觀換裝的專屬精靈圖（src/art/CrewArt.ts），頭上有職業顏色標記。
 * 數值 = 職業基礎 × 個人屬性 × 特質（src/data/crewTraits.ts 的 resolveCrewStats）。
 * 行為由 CompanionSystem 決定「要去哪、能不能開槍」，這裡只負責移動、自動瞄準射擊、受傷與陣亡。
 * 一樣用 footX / footY（腳底）做所有判定。
 */

export class Companion {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly member: CrewMember;
  readonly def: CompanionRoleDef;
  /** 這位隊員實際的數值（子彈打光換回隨身手槍時會重算） */
  stats: CrewStats;
  footX: number;
  footY: number;
  hp: number;
  facing = 1;
  ammo: number;
  /** 目前在做什麼，給 HUD 顯示 */
  status = '';
  private cooldown = 0;
  private reloadLeft = 0;
  private hurtCooldown = 0;
  private walkPhase = Math.random() * 6;
  private mark: Phaser.GameObjects.Rectangle;
  private hpBack: Phaser.GameObjects.Rectangle;
  private hpBar: Phaser.GameObjects.Rectangle;
  /** 反應時間：剛看到目標不會立刻開槍，比較像人 */
  private aimDelay = 0;
  private lastTarget: Zombie | null = null;
  /** 有專屬貼圖時不染色 */
  private tint: number | null;
  private shootAnim: string | null;
  /** 手上的武器（有擦掉手臂的身體圖時才有） */
  private rig: WeaponRig | null = null;
  private aim = 0;
  private bob = 0;
  /** 待機呼吸（2 倍新風格隊員才有呼吸格）：肩膀抬高量（邏輯像素），手臂跟著抬 */
  private breathLift = 0;
  private breathPhase = Math.random() * 3;
  private hurtT = 0;
  private shootBodyT = 0;
  private bodyKey: string | null = null;
  /** 前肩離腳底多高：新風格底圖（無手臂、6.5 頭身）44，舊圖 35 */
  private shoulder = 35;
  private visualWeapon: string;
  private baseScale: number;
  /** 顯示高（邏輯 px，腳底到頭頂）：頭上標記／血條依它定位 */
  private displayH: number;
  /** 「命硬」這晚用掉了沒 */
  private secondWindUsed = false;
  /** 「膽小」或膽識低：這一幀被霧屍貼身 */
  private panicking = false;
  /** 近戰揮擊 */
  private swing: SwingPhase = 'idle';
  private swingT = 0;
  private swingDir = 1;
  private swingHit = new Set<Zombie>();
  /** 近戰身體影格（相對索引 0–7，-1 = 沒在近戰姿勢）；手臂肩膀偏移也依它算 */
  private meleeBody = -1;
  /** 批次2 動作影格表（整個人連武器烘焙）；null = 退回 WeaponRig 拼接（降級） */
  private actionSheet: CrewActionSheet | null = null;
  private armColors: { sleeve: number; sleeveHi: number; skin: number } | null = null;
  /** 開火格停留（後座短停）、換彈計時（兩格非等速輪替） */
  private fireHoldT = 0;
  private reloadT = 0;
  private hasTargetNow = false;
  private aimSteep = false;
  private swingK = 0;
  /** 頓幀凍結到何時（真實時間 ms）：期間移動與換格停住，冷卻／換彈／揮擊 phase 照真實時間 */
  private hitstopUntil = 0;
  private heldFrame = -1;
  private heldUntil = 0;

  constructor(private scene: Phaser.Scene, member: CrewMember, def: CompanionRoleDef, x: number, y: number) {
    this.member = member;
    this.def = def;
    this.footX = x;
    this.footY = clampLaneY(y);
    // 武器：配發的（會用才拿）> 隨身手槍 > 沒碰過槍的人拿隨身小刀
    this.stats = resolveCrewStats(def, member, crewWeapon(member));
    this.hp = this.stats.maxHp;
    this.ammo = 0;
    this.loadMagazine(true);
    const key = ensureCrewTexture(scene, member);
    this.tint = key ? null : def.tint;
    const anim = key ? crewShootAnim(member) : 'player_shoot';
    this.shootAnim = scene.anims.exists(anim) ? anim : null;
    // 身體沒有手臂（新風格底圖本來就沒畫；舊圖擦掉），手與武器由 WeaponRig 畫（和主角一樣會換彈、拉栓）
    const body = key ? stripArms(scene, key) : null;
    if (key && isArmless(key)) this.shoulder = CREW_SHOULDER;
    this.visualWeapon = this.stats.weaponId;
    if (body) {
      // 袖子顏色從畫好的圖取樣（底圖沒換色時是原本衣服的顏色；背心的人是膚色）
      const look = member.look;
      const cloth = CLOTH[look?.jacket ?? 0]?.ramp ?? CLOTH[0].ramp;
      const skin = SKIN_TONES[look?.skin ?? 0] ?? SKIN_TONES[0];
      const arm = crewArmColors(member) ?? { sleeve: cloth[1], sleeveHi: cloth[2], skin: skin[2] };
      this.armColors = arm;
      this.rig = new WeaponRig(scene, arm);
      this.rig.setWeapon(this.visualWeapon);
      this.shootAnim = null;
    }
    this.bodyKey = body;
    // 批次2：上場才烘這個人這把武器的動作影格表（只載入場上隊員，見 CrewActionArt）
    this.refreshActionSheet();
    this.sprite = scene.add.sprite(x, this.footY, body ?? key ?? 'player', 0);
    if (this.tint !== null) this.sprite.setTint(this.tint);
    this.sprite.setOrigin(0.5, scene.anims.exists('player_shoot') || key ? 63 / 64 : 1);
    // 體型：一律等比縮放。隊員底圖原生高約 61（tinyold 54 是 S 體型），
    // 以 56/61 縮到 M56，再乘個人高矮 build.h（體格＋隨機，0.9–1.12：
    // 瘦小約 53、標準 56、精實約 58、巨漢約 62 = XL）；胖瘦靠底圖像素加寬（widen），不再非等比拉伸
    const build = member.look?.build ?? { w: 1, h: 1 };
    const hMul = Math.min(1.12, Math.max(0.9, build.h));
    this.baseScale = (56 / 61) * hMul * CHAR_DISPLAY; // 場景顯示放大（P1-5），站位邏輯不動
    const nativeH = member.look?.base ? 63 - (CREW_BASE_ANCHORS[member.look.base]?.top ?? 2) : 61;
    this.displayH = nativeH * this.baseScale;
    this.sprite.setScale(this.baseScale);
    // 頭上的職業標記與小血條
    this.mark = scene.add.rectangle(x, 0, 5, 5, def.markColor).setStrokeStyle(1, 0x000000);
    this.hpBack = scene.add.rectangle(x, 0, 16, 3, 0x000000, 0.7);
    this.hpBar = scene.add.rectangle(x, 0, 14, 1, 0x81c784).setOrigin(0, 0.5);
    Fx.of(scene)?.attachShadow(this.sprite, 20 * CHAR_DISPLAY);
    this.sync();
    this.updateRig(0, null);
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  get frozen(): boolean {
    return this.scene.game.loop.time < this.hitstopUntil;
  }

  private flashWhiteUntil = 0;
  private flashGen = 0;
  /** 受擊擊退滑行速度（px/s，指數衰減；頓幀期間凍結，與主角／霧屍一致） */
  private pushVX = 0;
  private pushVY = 0;
  /** 上次真的被打中的真實時間（ms）：CompanionSystem 用它判斷這下有沒有命中 */
  lastHurtAt = -1;

  /**
   * 頓幀：凍結移動與換格 ms 毫秒（取最長不疊加）；flashMs > 0 才閃白
   * （受擊者閃、攻擊者不閃）。冷卻／換彈／phase 計時不受影響。
   */
  setHitstop(ms: number, flashMs = 0): void {
    this.hitstopUntil = Math.max(this.hitstopUntil, this.scene.game.loop.time + ms);
    if (flashMs > 0) this.flashHit(flashMs);
  }

  /**
   * 受擊閃白一致化（批次3）：白閃 whiteMs → 轉紅 75ms → 回復原色，
   * 與主角／霧屍同一套節奏；重複受擊取 max 不疊加，舊計時器失效。
   */
  flashHit(whiteMs: number): void {
    if (!this.alive) return;
    const now = this.scene.game.loop.time;
    this.flashWhiteUntil = Math.max(this.flashWhiteUntil, now + whiteMs);
    this.sprite.setTintFill(0xffffff);
    const gen = ++this.flashGen;
    this.scene.time.delayedCall(this.flashWhiteUntil - now, () => {
      if (!this.sprite.active || !this.alive || gen !== this.flashGen) return;
      if (this.scene.game.loop.time < this.flashWhiteUntil) return;
      this.sprite.setTintFill(0xff5252);
      this.scene.time.delayedCall(75, () => {
        if (!this.sprite.active || !this.alive || gen !== this.flashGen) return;
        if (this.tint === null) this.sprite.clearTint();
        else this.sprite.setTint(this.tint);
      });
    });
  }

  /** 命中頓幀時把命中／開火格保持到頓幀結束（視覺定格，不延長冷卻） */
  private holdActionFrame(frame: number, ms: number): void {
    this.heldFrame = frame;
    this.heldUntil = Math.max(this.heldUntil, this.scene.game.loop.time + ms);
  }

  /** 烘（或換）目前武器的動作影格表；烘不出來就退回 WeaponRig */
  private refreshActionSheet(): void {
    this.actionSheet =
      this.bodyKey && this.armColors
        ? ensureCrewActionSheet(this.scene, `crew_${this.member.id}_act_${this.visualWeapon}`, this.bodyKey, this.armColors, this.visualWeapon)
        : null;
  }

  /** 現在是不是用動作影格表呈現（受擊／瞄準太陡時退回身體圖＋WeaponRig） */
  private get actionFramed(): boolean {
    return !!this.actionSheet && this.alive && this.hurtT <= 0 && !this.aimSteep;
  }

  /** 動作影格表槍口的世界座標（面向左鏡射）；沒表回傳 null */
  private actionMuzzle(): { x: number; y: number } | null {
    const mz = this.actionSheet?.muzzle;
    if (!mz || !this.actionFramed) return null;
    return { x: this.footX + this.facing * mz[0] * this.baseScale, y: this.footY + mz[1] * this.baseScale };
  }

  /** 白天直接擺到某個位置（雙面據點換守的那一側）；facing 是要面向的方向 */
  placeAt(x: number, y: number, facing?: number): void {
    this.footX = x;
    this.footY = clampLaneY(y);
    if (facing) this.facing = facing > 0 ? 1 : -1;
    this.sync();
    this.updateRig(0, null);
  }

  /** 白天不跑 update：只更新待機呼吸（身體影格和手臂高度） */
  idle(): void {
    if (!this.alive) return;
    this.hasTargetNow = false;
    this.sync();
    this.updateRig(0, null);
  }

  get reloading(): boolean {
    return this.reloadLeft > 0;
  }

  private get gunX(): number {
    return this.footX + 9 * this.facing;
  }

  private get gunY(): number {
    return this.footY - (this.shoulder + 3) * this.sprite.scaleY;
  }

  update(dt: number, intent: CompanionIntent): CompanionShot | null {
    // 頓幀只凍移動與換格：所有冷卻／換彈／受擊計時照真實時間推進，不延長攻擊間隔
    const frozen = this.frozen;
    this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.shootBodyT = Math.max(0, this.shootBodyT - dt);
    if (!frozen) this.fireHoldT = Math.max(0, this.fireHoldT - dt);
    if (!this.alive) return null;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.reloadLeft > 0) {
      this.reloadT += dt;
      this.reloadLeft -= dt;
      if (this.reloadLeft <= 0) {
        this.reloadLeft = 0;
        this.loadMagazine(false);
        this.rig?.endReload();
      }
    }

    // 移動：走向想去的位置，到了就停（小死區避免抖動）
    // 受擊擊退滑行（頓幀凍結時不滑，定格在受擊姿勢；結束後才滑出去）
    if (!frozen && (this.pushVX !== 0 || this.pushVY !== 0)) {
      this.footX += this.pushVX * dt;
      this.footY = clampLaneY(this.footY + this.pushVY * dt);
      const decay = Math.exp(-10 * dt);
      this.pushVX *= decay;
      this.pushVY *= decay;
      if (Math.abs(this.pushVX) < 4) this.pushVX = 0;
      if (Math.abs(this.pushVY) < 4) this.pushVY = 0;
    }
    const dx = intent.moveX - this.footX;
    const dy = intent.moveY - this.footY;
    const dist = Math.hypot(dx, dy);
    let moving = false;
    if (!frozen && dist > 3) {
      const step = Math.min(dist, this.stats.speed * dt);
      this.footX += (dx / dist) * step;
      this.footY += (dy / dist) * step * 0.7;
      moving = true;
    }
    this.footX = Phaser.Math.Clamp(this.footX, intent.minX, intent.maxX);
    this.footY = clampLaneY(this.footY);
    if (moving) {
      this.walkPhase += dt * 14;
      this.facing = dx >= 0 ? 1 : -1;
    }

    // 近戰型：貼近就揮
    if (this.stats.melee) {
      this.hasTargetNow = true;
      this.aimSteep = false;
      const shot = this.updateMelee(dt, intent);
      this.sync(moving);
      this.updateRig(dt, null);
      return shot;
    }

    // 自動瞄準：射程內最近的霧屍
    let shot: CompanionShot | null = null;
    const target = this.nearestZombie(intent.zombies);
    this.hasTargetNow = !!target;
    if (target && !frozen) this.facing = target.footX >= this.footX ? 1 : -1;
    // 瞄準太陡（>50°）水平動作格不合，退回 WeaponRig（同主角）
    this.aimSteep = !!target && Math.abs(Math.atan2(target.footY - 30 - (this.footY - 40), Math.abs(target.footX - this.footX))) > Phaser.Math.DegToRad(50);
    if (target !== this.lastTarget) {
      this.lastTarget = target;
      this.aimDelay = this.stats.aimDelay;
    }
    this.aimDelay = Math.max(0, this.aimDelay - dt);
    this.panicking = this.closestDistance(intent.zombies) < TRAIT_TUNING.skittishRange;
    if (target && !frozen && intent.canShoot && !this.reloading && this.cooldown <= 0 && this.aimDelay <= 0) {
      shot = this.fire(target, intent.zombies, intent.fireRateMult ?? 1);
    }
    this.sync(moving);
    this.updateRig(dt, target);
    return shot;
  }

  private nearestZombie(zombies: Zombie[]): Zombie | null {
    let best: Zombie | null = null;
    let bestD = this.stats.gun.range;
    for (const z of zombies) {
      if (z.dead) continue;
      const d = Math.hypot(z.footX - this.footX, (z.footY - this.footY) * 1.4);
      if (d < bestD) {
        bestD = d;
        best = z;
      }
    }
    return best;
  }

  get isMelee(): boolean {
    return !!this.stats.melee;
  }

  /** 近戰攻擊距離（給 CompanionSystem 決定要站多前面） */
  get meleeReach(): number {
    return this.stats.melee?.reach ?? 0;
  }

  /**
   * 裝填：配發的槍從據點彈藥庫扣子彈（和主角共用）；隨身手槍備彈無限。
   * 庫存打光就換回隨身手槍。
   */
  private loadMagazine(first: boolean): void {
    if (this.stats.melee) return;
    const g = this.stats.gun;
    const fd = !this.stats.sidearm ? getFirearm(this.stats.weaponId) : undefined;
    if (!fd || fd.infiniteReserve) {
      this.ammo = g.magazine;
      return;
    }
    const reserve = GameState.data.armory.ammo;
    const need = g.magazine - Math.max(0, this.ammo);
    const take = Math.min(need, reserve[fd.ammo] ?? 0);
    reserve[fd.ammo] = (reserve[fd.ammo] ?? 0) - take;
    this.ammo = Math.max(0, this.ammo) + take;
    if (this.ammo > 0) return;
    // 沒子彈了：換回隨身手槍（不會用手槍的人拿隨身小刀）
    const fallback = (this.member.prof?.handgun ?? 2) > 0 ? undefined : IMPROVISED_MELEE;
    const hp = this.hp;
    this.stats = resolveCrewStats(this.def, this.member, fallback);
    this.hp = Math.min(hp, this.stats.maxHp);
    this.ammo = this.stats.melee ? 0 : this.stats.gun.magazine;
    this.visualWeapon = this.stats.weaponId;
    this.rig?.setWeapon(this.visualWeapon);
    this.refreshActionSheet();
    if (!first) Fx.of(this.scene)?.popText(this.footX, this.footY - 62, `${AMMO[fd.ammo].name}打光了`, '#ffcc80');
  }

  /** 近戰：最近的霧屍在攻擊距離內就起手；判定在 active 那一瞬間掃一次扇形 */
  private updateMelee(dt: number, intent: CompanionIntent): CompanionShot | null {
    const ms = this.stats.melee!;
    const res: CompanionShot = { kills: 0, headshots: 0 };
    const near = this.nearestZombieWithin(intent.zombies, ms.reach + 14);
    if (near && this.swing === 'idle') this.facing = near.footX >= this.footX ? 1 : -1;
    this.panicking = this.closestDistance(intent.zombies) < TRAIT_TUNING.skittishRange;
    const rage = this.lastStand;
    const speed = rage ? 1 / TRAIT_TUNING.lastStandFireRate : 1;
    this.swingT += dt;
    switch (this.swing) {
      case 'idle':
        if (near && !this.frozen && intent.canShoot && this.cooldown <= 0) {
          this.swing = 'windup';
          this.swingT = 0;
          this.swingDir = -this.swingDir;
          this.swingHit.clear();
        }
        break;
      case 'windup':
        if (this.swingT >= ms.windup * speed) {
          this.swing = 'active';
          this.swingT = 0;
          this.sweep(intent.zombies, res, rage);
          GameEvents.of(this.scene).emit('ally:shoot', { role: this.def.role, x: this.footX, y: this.footY - 30, angle: this.facing > 0 ? 0 : Math.PI, weaponId: ms.id });
        }
        break;
      case 'active':
        if (this.swingT >= ms.active) {
          this.swing = 'recovery';
          this.swingT = 0;
        }
        break;
      case 'recovery':
        if (this.swingT >= ms.recovery * speed) {
          this.swing = 'idle';
          this.swingT = 0;
          this.cooldown = 0.08;
        }
        break;
    }
    const dur = this.swing === 'windup' ? ms.windup * speed : this.swing === 'active' ? ms.active : ms.recovery * speed;
    const k = this.swing === 'idle' ? 0 : Math.min(1, this.swingT / Math.max(0.01, dur));
    const phase = this.swing === 'idle' ? 'ready' : this.swing;
    this.swingK = k;
    // 身體跟著揮：蓄力後扭、打擊幀前壓（crewMeleeFrame 與手臂同階段挑格）
    this.meleeBody = crewMeleeFrame(phase, k, this.swingDir);
    if (this.rig) this.rig.setMelee({ id: ms.id, phase, k, dir: this.swingDir });
    return res.kills || res.headshots ? res : null;
  }

  private nearestZombieWithin(zombies: Zombie[], range: number): Zombie | null {
    let best: Zombie | null = null;
    let bestD = range;
    for (const z of zombies) {
      if (z.dead) continue;
      const d = Math.hypot(z.footX - this.footX, (z.footY - this.footY) * 2);
      if (d < bestD) {
        bestD = d;
        best = z;
      }
    }
    return best;
  }

  /** 揮擊判定：和主角的近戰一樣，前方扇形、最多打 maxTargets 隻 */
  private sweep(zombies: Zombie[], res: CompanionShot, rage: boolean): void {
    const ms = this.stats.melee!;
    const half = Phaser.Math.DegToRad(ms.arc / 2);
    const cands: { z: Zombie; d: number }[] = [];
    for (const z of zombies) {
      if (z.dead || this.swingHit.has(z)) continue;
      const fwd = (z.footX - this.footX) * this.facing;
      const side = (z.footY - this.footY) * 2;
      const d = Math.hypot(fwd, side);
      if (d > ms.reach + 10 * (z.def.scale ?? 1) || fwd < -6) continue;
      if (Math.atan2(Math.abs(side), Math.max(0.01, fwd)) > half && d > 10) continue;
      cands.push({ z, d });
    }
    cands.sort((a, b) => a.d - b.d);
    const fx = Fx.of(this.scene);
    const bus = GameEvents.of(this.scene);
    const victims: Zombie[] = [];
    for (const { z } of cands.slice(0, ms.maxTargets)) {
      victims.push(z);
      this.swingHit.add(z);
      const info: DamageInfo = {
        amount: ms.damage * (rage ? TRAIT_TUNING.lastStandDamage : 1),
        type: ms.damageType,
        penetration: ms.penetration,
        knockback: ms.knockback,
        stagger: ms.stagger,
        headshot: false,
        dirX: this.facing,
        source: 'ally',
        weaponId: ms.id,
      };
      const hx = z.footX - 4 * this.facing;
      const hy = z.footY - 30 * (z.def.scale ?? 1);
      fx?.blood(hx, hy, this.facing, z.footY, ms.damageType === 'slash' ? 6 : 3, 0.9);
      const killed = z.takeHit(info);
      if (killed) res.kills++;
      bus.emit('enemy:hit', { enemyId: z.def.id, x: hx, y: hy, damage: info.amount, headshot: false, killed, armored: z.lastArmorRatio });
    }
    // 頓幀（批次2）：命中才觸發，參數照批次1；多目標／多隊員同時命中取最長不疊加
    // （Fx.hitstop 核心 max 語意），不延長揮擊 phase 與冷卻（計時照走，命中格定格保持）
    if (victims.length && fx) {
      const spec = hitstopSpec(meleeHitstopKind(ms.id));
      const stop = fx.hitstop(spec, [this, ...victims], false, victims);
      this.holdActionFrame(crewMeleeActionFrame('active', 0), stop);
      const v0 = victims[0];
      fx.impactBurst(v0.footX - 4 * this.facing, v0.footY - 30 * (v0.def.scale ?? 1), this.facing, ms.swing === 'heavy' ? 1.3 : 1);
      for (const z of victims) z.hitShake(stop + 20, ms.swing === 'heavy' ? 1.6 : 1);
    }
  }

  /** 最近一隻霧屍的距離（判斷有沒有被貼身） */
  private closestDistance(zombies: Zombie[]): number {
    let best = Infinity;
    for (const z of zombies) {
      if (z.dead) continue;
      best = Math.min(best, Math.hypot(z.footX - this.footX, (z.footY - this.footY) * 1.4));
    }
    return best;
  }

  /** 背水一戰：血量低時觸發 */
  get lastStand(): boolean {
    return this.stats.hooks.has('lastStand') && this.hp / this.stats.maxHp < TRAIT_TUNING.lastStandRatio;
  }

  /** 被貼身時手抖：膽小的人特別嚴重，膽識 1～2 星的人也會受影響（冷靜不受影響） */
  private get panicSpread(): number {
    if (!this.panicking) return 1;
    if (this.stats.hooks.has('skittish')) return TRAIT_TUNING.skittishSpread;
    if ((this.member.attrs?.nerve ?? 3) <= 2 && !this.member.traits?.includes('coolhead')) return TRAIT_TUNING.lowNervePanicSpread;
    return 1;
  }

  /** 膽小的人被貼身時會想往後退 */
  get wantsToRetreat(): boolean {
    return this.panicking && this.stats.hooks.has('skittish');
  }

  /** 和主角一樣的即時命中射擊（只打穿一隻），命中/擊殺特效沿用 Fx */
  private fire(target: Zombie, zombies: Zombie[], rateMult: number): CompanionShot {
    const g = this.stats.gun;
    const rage = this.lastStand;
    this.ammo -= 1;
    this.cooldown = 1 / (g.fireRate * rateMult * (rage ? TRAIT_TUNING.lastStandFireRate : 1));
    if (this.ammo <= 0) {
      this.reloadLeft = g.reloadTime;
      this.reloadT = 0;
      this.scene.time.delayedCall(250, () => this.alive && this.rig?.startReload(Math.max(0.3, g.reloadTime - 0.25), true, true));
    }

    const r = target.getHitRect();
    const aimHead = Math.random() < g.headChance;
    const aimY = aimHead ? r.y + r.height * 0.12 : r.y + r.height * Phaser.Math.FloatBetween(0.35, 0.7);
    // 從真正的槍口射出：動作影格表量好的槍口優先，退回 WeaponRig 槍口
    this.aim = Math.atan2(aimY - (this.footY - 35), target.footX - this.footX);
    const amz = this.actionMuzzle();
    const fromX = amz ? amz.x : this.rig ? this.rig.muzzle.x : this.gunX + 5 * this.facing;
    const fromY = amz ? amz.y : this.rig ? this.rig.muzzle.y : this.gunY;
    const angle =
      Math.atan2(aimY - fromY, target.footX - fromX) +
      Phaser.Math.DegToRad(Phaser.Math.FloatBetween(-1, 1) * g.spread * this.panicSpread);
    const ray = new Phaser.Geom.Line(fromX, fromY, fromX + Math.cos(angle) * g.range, fromY + Math.sin(angle) * g.range);

    let hit: { z: Zombie; x: number; y: number; d: number } | null = null;
    for (const z of zombies) {
      if (z.dead) continue;
      for (const p of Phaser.Geom.Intersects.GetLineToRectangle(ray, z.getHitRect())) {
        const d = Phaser.Math.Distance.Between(fromX, fromY, p.x, p.y);
        if (!hit || d < hit.d) hit = { z, x: p.x, y: p.y, d };
      }
    }

    const result: CompanionShot = { kills: 0, headshots: 0 };
    const fx = Fx.of(this.scene);
    const dirX = Math.cos(angle);
    if (hit) {
      const head = hit.z.isHeadshot(hit.y);
      if (head) result.headshots++;
      fx?.bulletHit(hit.x, hit.y, dirX, hit.z.footY, head);
      const dmg = g.damage * (head ? 2.5 : 1) * (rage ? TRAIT_TUNING.lastStandDamage : 1);
      const killed = hit.z.takeDamage(dmg, g.knockback, { headshot: head, dirX, hitY: hit.y });
      if (killed) result.kills++;
      GameEvents.of(this.scene).emit('enemy:hit', { enemyId: hit.z.def.id, x: hit.x, y: hit.y, damage: dmg, headshot: head, killed, armored: hit.z.lastArmorRatio });
    }
    const endX = hit ? hit.x : ray.x2;
    const endY = hit ? hit.y : ray.y2;
    if (fx) {
      fx.bulletTracer(fromX, fromY, endX, endY);
      fx.muzzleSmoke(fromX, fromY, angle);
    }
    GameEvents.of(this.scene).emit('ally:shoot', { role: this.def.role, x: fromX, y: fromY, angle, weaponId: g.weaponId ?? this.visualWeapon });
    this.shootBodyT = 0.18;
    // 開火格停留（後座短停，依武器類別 timing）；命中頓幀另外把開火格保持到頓幀結束
    const fd = getFirearm(this.visualWeapon);
    this.fireHoldT = crewFireHoldMs(fd?.cls) / 1000;
    if (hit && fx) {
      const spec = hitstopSpec(firearmHitstopKind(fd?.cls ?? 'pistol'));
      const stop = fx.hitstop(spec, [this, hit.z], fd?.action === 'auto', [hit.z]);
      this.holdActionFrame(crewGunFrame({ firing: true, reloading: false, walking: false, hasTarget: true, walkPhase: 0, reloadT: 0 }), stop);
      this.rig?.holdFlash(stop);
      fx.impactBurst(hit.x, hit.y, Math.sign(dirX) || 1, fd?.cls === 'shotgun' || fd?.cls === 'sniper' ? 1.3 : 0.8);
    }
    if (this.rig) this.rig.fire();
    else if (this.shootAnim) this.sprite.play(this.shootAnim);
    else {
      const flash = this.scene.add.circle(fromX, fromY, 3, 0xfff3a0).setDepth(DEPTH_FX + 2);
      this.scene.tweens.add({ targets: flash, scale: 0.2, alpha: 0, duration: 70, onComplete: () => flash.destroy() });
    }
    return result;
  }

  heal(amount: number): number {
    if (!this.alive || this.hp >= this.stats.maxHp) return 0;
    const before = this.hp;
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
    this.sync();
    return this.hp - before;
  }

  /**
   * 回傳 true 代表這一下讓夥伴陣亡。fromX/fromY 是攻擊者位置（擊退方向）；
   * 閃避或無敵中沒打中時 lastHurtAt 不更新，呼叫端據此決定要不要頓幀。
   */
  takeDamage(amount: number, fromX = this.footX - this.facing, fromY = this.footY): boolean {
    if (!this.alive || this.hurtCooldown > 0) return false;
    const fx = Fx.of(this.scene);
    // 閃避：體格（瘦小難打中）＋身手矯健
    if (Math.random() < this.stats.dodge) {
      this.hurtCooldown = 0.35;
      fx?.footDust(this.footX, this.footY, Math.random() < 0.5 ? -1 : 1);
      return false;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.hurtCooldown = 0.35;
    this.hurtT = 0.3;
    this.lastHurtAt = this.scene.game.loop.time;
    // 擊退一致化（批次3）：往攻擊者反方向滑開，和主角同速（FEEL.hurt.knockback），
    // 以前隊員被咬完全不動、只有閃紅。數值只影響站位呈現，不改傷害。
    {
      const dx = this.footX - fromX;
      const dy = this.footY - fromY;
      const d = Math.hypot(dx, dy * 2) || 1;
      this.pushVX += (dx / d) * 150;
      this.pushVY += ((dy * 2) / d) * 150 * 0.35;
    }
    // 命硬：每晚一次，致命傷改為剩 1 血
    if (this.hp <= 0 && this.stats.hooks.has('secondWind') && !this.secondWindUsed) {
      this.secondWindUsed = true;
      this.hp = 1;
      this.hurtCooldown = 1.2;
      fx?.blood(this.footX, this.footY - 30, Math.random() < 0.5 ? -1 : 1, this.footY, 6, 1);
    }
    GameEvents.of(this.scene).emit('ally:hurt', {
      name: this.member.name,
      role: this.def.role,
      amount,
      hp: this.hp,
      maxHp: this.stats.maxHp,
      x: this.footX,
      y: this.footY,
    });
    // 閃白一致化：白閃 45ms → 轉紅 → 回復（霧屍命中頓幀會延長白閃）
    this.flashHit(45);
    if (this.alive) {
      this.sync();
      return false;
    }
    // 陣亡：倒地、變暗，標記與血條消失
    this.status = '陣亡';
    GameEvents.of(this.scene).emit('ally:death', { name: this.member.name, role: this.def.role, x: this.footX, y: this.footY });
    this.sprite.stop();
    this.sprite.setTint(0x555555);
    if (this.bodyKey && this.sprite.texture.key !== this.bodyKey) {
      this.sprite.setTexture(this.bodyKey, 0).setOrigin(0.5, 63 / 64);
    }
    const deathAnim = `${this.bodyKey}_death`;
    this.rig?.destroy();
    this.rig = null;
    this.mark.destroy();
    this.hpBack.destroy();
    this.hpBar.destroy();
    if (this.bodyKey && this.scene.anims.exists(deathAnim)) {
      // 逐格倒地影格（不再整張旋轉 90 度）
      this.sprite.setAngle(0).play(deathAnim);
      this.scene.tweens.add({ targets: this.sprite, alpha: 0.5, duration: 700 });
    } else {
      this.scene.tweens.add({ targets: this.sprite, angle: -90 * this.facing, alpha: 0.5, duration: 400 });
    }
    return true;
  }

  /** 手上的武器：有目標時指著目標（限制在前方 ±70°），沒目標就平舉 */
  private updateRig(dt: number, target: Zombie | null): void {
    if (!this.rig) return;
    // 動作影格表呈現時：手與武器畫在影格裡，WeaponRig 只負責槍口火光（framed 模式）
    if (this.actionFramed && this.actionSheet) {
      const mz = this.actionMuzzle();
      this.rig.bodyDrawsArms = this.actionSheet.kind === 'melee';
      this.rig.framed = mz;
      if (this.actionSheet.kind === 'melee') this.rig.setMelee(null);
      this.rig.update(this.frozen ? 0 : dt, {
        footX: this.footX,
        footY: this.footY,
        facing: this.facing,
        aim: this.facing > 0 ? 0 : Math.PI,
        bob: 0,
        depth: this.sprite.depth,
        shoulder: this.shoulder,
        scale: this.sprite.scaleY,
      });
      return;
    }
    this.rig.bodyDrawsArms = false;
    this.rig.framed = null;
    if (!target) this.aim = this.facing > 0 ? 0.12 : Math.PI - 0.12;
    const lim = Phaser.Math.DegToRad(70);
    let a = this.aim;
    if (this.facing > 0) a = Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(a), -lim, lim);
    else a = Math.PI + Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(a - Math.PI), -lim, lim);
    const mp = this.meleeBody >= 0 && this.swing !== 'idle' ? CREW_MELEE_POSES[this.meleeBody] : null;
    this.rig.update(dt, {
      footX: this.footX,
      footY: this.footY,
      facing: this.facing,
      aim: a,
      bob: this.bob + this.breathLift * this.sprite.scaleY - (mp ? (mp.crouch + mp.bob) * this.sprite.scaleY : 0),
      leanX: mp ? mp.shift + mp.lean * 0.75 : 0,
      depth: this.sprite.depth,
      shoulder: this.shoulder,
      scale: this.sprite.scaleY,
    });
  }

  private sync(moving = false): void {
    if (!this.alive) return;
    // 批次2 動作影格表：整個人連武器換格（頓幀期間保持命中／開火格）
    if (this.actionFramed && this.actionSheet) {
      const phase = this.swing === 'idle' ? 'ready' : this.swing;
      let frame =
        this.actionSheet.kind === 'melee'
          ? crewMeleeActionFrame(phase, this.swingK)
          : crewGunFrame({
              firing: this.fireHoldT > 0,
              reloading: this.reloading,
              walking: moving,
              hasTarget: this.hasTargetNow,
              walkPhase: this.walkPhase,
              reloadT: this.reloadT,
            });
      if (this.heldFrame >= 0) frame = crewHoldFrame(this.scene.game.loop.time, this.heldUntil, this.heldFrame, frame);
      if (this.sprite.texture.key !== this.actionSheet.key) this.sprite.setTexture(this.actionSheet.key, frame);
      else this.sprite.setFrame(frame);
      this.sprite.setOrigin(CREW_ACTION_ORIGIN.x, CREW_ACTION_ORIGIN.y);
      this.bob = 0;
      this.breathLift = 0;
      this.sprite.x = this.footX;
      this.sprite.y = this.footY;
      this.sprite.setFlipX(this.facing < 0);
      const depth = depthForY(this.footY);
      this.sprite.setDepth(depth);
      const top = this.footY - this.displayH;
      this.mark.setPosition(this.footX, top - 4).setDepth(depth);
      const ratio = this.hp / this.stats.maxHp;
      const showHp = ratio < 1;
      this.hpBack.setPosition(this.footX, top + 1).setDepth(depth).setVisible(showHp);
      this.hpBar
        .setPosition(this.footX - 7, top + 1)
        .setDepth(depth)
        .setVisible(showHp)
        .setFillStyle(ratio > 0.5 ? 0x81c784 : ratio > 0.25 ? 0xffd54f : 0xe57373);
      this.hpBar.width = 14 * ratio;
      return;
    }
    if (this.bodyKey && this.sprite.texture.key !== this.bodyKey) {
      this.sprite.setTexture(this.bodyKey, 0).setOrigin(0.5, 63 / 64);
    }
    const framed = hasCrewFrames(this.scene, this.bodyKey) && this.sprite.texture.key === this.bodyKey;
    // 有逐格影格時身體起伏畫在影格裡，不再疊程式浮動；bob 只給手臂跟隨
    const bob = framed ? (moving ? Math.abs(Math.sin(this.walkPhase)) : 0) : moving ? Math.abs(Math.sin(this.walkPhase)) * 1.5 : 0;
    this.bob = bob;
    const br = this.bodyKey && !moving ? crewBreath(this.bodyKey, this.scene.time.now / 1000 + this.breathPhase) : null;
    this.breathLift = br?.lift ?? 0;
    if (framed) {
      let frame: number;
      if (this.hurtT > 0) {
        const k = 1 - this.hurtT / 0.3;
        frame = CREW_FRAMES.hurtStart + Math.min(CREW_FRAMES.hurtCount - 1, Math.floor(k * CREW_FRAMES.hurtCount));
      } else if (this.meleeBody >= 0 && (this.swing !== 'idle' || !moving)) {
        frame = CREW_FRAMES.meleeStart + this.meleeBody;
      } else if (moving) {
        frame = CREW_FRAMES.walkStart + (Math.floor((this.walkPhase / (Math.PI * 2)) * CREW_FRAMES.walkCount) % CREW_FRAMES.walkCount);
      } else if (this.shootBodyT > 0) {
        const k = 1 - this.shootBodyT / 0.18;
        frame = CREW_FRAMES.shootStart + Math.min(CREW_FRAMES.shootCount - 1, Math.floor(k * CREW_FRAMES.shootCount));
      } else frame = br?.frame ?? 0;
      this.sprite.setFrame(frame);
    } else if (this.bodyKey && this.sprite.texture.key === this.bodyKey) this.sprite.setFrame(br?.frame ?? 0);
    this.sprite.x = this.footX;
    this.sprite.y = this.footY - (framed ? 0 : bob);
    this.sprite.setFlipX(this.facing < 0);
    const depth = depthForY(this.footY);
    this.sprite.setDepth(depth);
    const top = this.footY - this.displayH - bob;
    this.mark.setPosition(this.footX, top - 4).setDepth(depth);
    const ratio = this.hp / this.stats.maxHp;
    // 滿血時隱藏血條，畫面比較乾淨
    const showHp = ratio < 1;
    this.hpBack.setPosition(this.footX, top + 1).setDepth(depth).setVisible(showHp);
    this.hpBar
      .setPosition(this.footX - 7, top + 1)
      .setDepth(depth)
      .setVisible(showHp)
      .setFillStyle(ratio > 0.5 ? 0x81c784 : ratio > 0.25 ? 0xffd54f : 0xe57373);
    this.hpBar.width = 14 * ratio;
  }
}
