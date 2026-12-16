import Phaser from 'phaser';
import type { DamageInfo } from '../combat/Damage';
import { fullReloadTime, getFirearm, stoppingCarry, stoppingKnockback, stoppingStagger, type AmmoType, type FirearmDef } from '../data/weapons';
import type { Zombie } from '../entities/Zombie';
import { DEPTH_FX, PLACEHOLDER_COLORS } from '../config';
import { Fx } from '../fx/Fx';
import { FEEL } from '../feel/FeelConfig';
import { firearmHitstopKind, hitstopSpec } from '../feel/Hitstop';
import type { Player } from '../entities/Player';
import { GameEvents } from './GameEvents';

export interface WeaponRuntime {
  def: FirearmDef;
  /** 彈匣（含膛內）目前幾發 */
  ammo: number;
}

export interface ShotResult {
  /** 命中幾次（霰彈每顆彈丸各算一次） */
  hits: number;
  kills: number;
  headshots: number;
  /** 這一槍實際用的散射角（度） */
  spread: number;
  /** 這一槍實際射出的角度（含槍口上揚），弧度 */
  angle: number;
  /** 這一槍觸發的頓幀時長（毫秒；沒命中 = 0）。場景拿來讓火光停留同樣久 */
  hitstopMs: number;
}

/** 可回收的彈藥（十字弓的箭）落在哪裡：插在霧屍身上（z）或掉在地上 */
export interface LandedProjectile {
  ammo: AmmoType;
  x: number;
  y: number;
  /** 射出時的槍口高度：沒打中時用來換算落點的地面 y */
  fromY: number;
  z?: Zombie;
}

/** 各口徑備彈；WeaponSystem 直接扣這個物件（通常就是 GameState.data.armory.ammo） */
export type AmmoPool = Record<AmmoType, number>;

type ReloadPhase = 'fixed' | 'prep' | 'insert' | 'rack';

interface ReloadState {
  phase: ReloadPhase;
  /** 這個階段還剩幾秒 */
  left: number;
  /** 整次換彈預估總長（HUD 進度條用） */
  total: number;
  elapsed: number;
  /** 打空才換：最後要多拉一次 */
  empty: boolean;
}

/** 按扳機的緩衝：冷卻快結束時先按，冷卻一好就射出去（半自動連點不會吃鍵） */
const FIRE_BUFFER = 0.14;

/**
 * 槍械系統：即時命中（hitscan）射擊。
 *
 * 每把槍的差異（見 src/data/weapons.ts）：
 * - 擊發：半自動、全自動、泵動、栓動（泵動／栓動每發之間要上膛，期間不能開火）
 * - 裝填：換彈匣（膛內留一發較快且 +1）、一顆顆塞（隨時可開火打斷）、一次裝滿
 * - 後座：連射散射（bloom）、槍口上揚（climb，連射時準星一路往上飄）、左右亂跳
 * - 彈道：距離衰減、穿透幾隻與每穿一隻的衰減、穿甲（碰到護甲太硬就停）
 */
export class WeaponSystem {
  weapons: WeaponRuntime[];
  current = 0;
  private cooldown = 0;
  private buffer = 0;
  private bloom = 0;
  /** 槍口上揚（度） */
  private climb = 0;
  private rl: ReloadState | null = null;
  /** 栓動／泵動槍打斷換彈後，下一發前要先上膛 */
  private needsRack = false;
  /** 這一槍打中的霧屍（頓幀參與者；tryFire 期間收集） */
  private shotVictims: Zombie[] = [];
  private shotHitPoint: { x: number; y: number } | null = null;
  /** 開鏡中（巴雷特）：場景的 ScopeView 每幀設定 */
  scoped = false;
  /** 可回收的彈藥落地時通知（BoltPickups 會接） */
  onLanded?: (l: LandedProjectile) => void;

  constructor(
    private scene: Phaser.Scene,
    ids: string[],
    private pool: AmmoPool,
    /** 起始手槍改成有限備彈（阿凱撿來的 M1911） */
    private finitePistol = false,
    /** 每顆子彈變成「幸運一擊」（必定爆頭）的機率：好運姐 */
    private critChance = 0,
  ) {
    const defs = ids.map((id) => getFirearm(id)).filter((d): d is FirearmDef => !!d);
    // 沒有槍（阿凱開局）：放一把不能用的佔位，開火／換彈都無效，只能近戰
    this.unarmed = defs.length === 0;
    if (this.unarmed) defs.push(getFirearm('m1911')!);
    // 入夜時從備彈裝滿彈匣（備彈不夠就裝多少算多少）
    this.weapons = defs.map((def) => ({ def, ammo: this.unarmed ? 0 : this.take(def, def.magazine) }));
  }

  /** 身上沒有任何槍 */
  unarmed: boolean;

  /** 關卡中途撿到一把槍（好運姐篇室內關卡）：空手時換掉佔位，從備彈裝進彈匣，並拿在手上 */
  arm(id: string): void {
    const def = getFirearm(id);
    if (!def) return;
    if (this.unarmed) {
      this.unarmed = false;
      this.weapons = [];
    }
    let i = this.weapons.findIndex((w) => w.def.id === id);
    if (i < 0) {
      this.weapons.push({ def, ammo: this.take(def, def.magazine) });
      i = this.weapons.length - 1;
    }
    this.current = i;
    this.rl = null;
  }

  get active(): WeaponRuntime {
    return this.weapons[this.current];
  }

  get reloading(): boolean {
    return this.rl !== null;
  }

  get reloadProgress(): number {
    return this.rl ? Phaser.Math.Clamp(this.rl.elapsed / this.rl.total, 0, 1) : 1;
  }

  /** 這次換彈預估總長（秒） */
  get reloadDuration(): number {
    return this.rl?.total ?? 0;
  }

  /** 槍口上揚（度），給準星往上飄用 */
  get climbDeg(): number {
    return this.climb;
  }

  /** 正在上膛或冷卻（栓動槍拉栓中） */
  get cycling(): boolean {
    return this.cooldown > 0.05;
  }

  /** 這把槍的備彈（無限 = Infinity） */
  /** 這把槍是不是無限備彈 */
  infinite(def: FirearmDef): boolean {
    return !!def.infiniteReserve && !this.finitePistol;
  }

  reserve(def = this.active.def): number {
    if (this.unarmed) return 0;
    return this.infinite(def) ? Infinity : this.pool[def.ammo] ?? 0;
  }

  private take(def: FirearmDef, n: number): number {
    if (this.infinite(def)) return n;
    const got = Math.min(n, this.pool[def.ammo] ?? 0);
    this.pool[def.ammo] -= got;
    return got;
  }

  /** 結算時把彈匣裡的子彈退回備彈 */
  unloadAll(): void {
    if (this.unarmed) return;
    for (const w of this.weapons) {
      if (!this.infinite(w.def)) this.pool[w.def.ammo] += w.ammo;
      w.ammo = 0;
    }
  }

  private capacity(w: WeaponRuntime): number {
    return w.def.magazine + (w.def.chamber && w.def.reload === 'magazine' && w.ammo > 0 ? 1 : 0);
  }

  select(index: number): void {
    if (this.unarmed) return;
    if (index < 0 || index >= this.weapons.length || index === this.current) return;
    this.cancelReload();
    this.current = index;
    // 換槍時間：手槍快、機槍慢
    this.cooldown = this.active.def.swapTime;
    this.bloom = 0;
    this.climb = 0;
    this.needsRack = false;
    GameEvents.of(this.scene).emit('player:weapon-switch', { weaponId: this.active.def.id });
  }

  next(): void {
    this.select((this.current + 1) % this.weapons.length);
  }

  reload(): void {
    if (this.unarmed) return;
    const w = this.active;
    const d = w.def;
    if (this.rl || w.ammo >= this.capacity(w) || this.reserve() <= 0) return;
    const empty = w.ammo === 0;
    const total = fullReloadTime(d, w.ammo);
    if (d.reload === 'single') {
      this.rl = { phase: 'prep', left: d.reloadTime, total, elapsed: 0, empty: empty || this.needsRack };
    } else {
      this.rl = { phase: 'fixed', left: total, total, elapsed: 0, empty };
    }
    GameEvents.of(this.scene).emit('player:reload-start', { weaponId: d.id, duration: total, style: d.reload, empty });
  }

  /**
   * 中斷換彈（換槍、近戰、一顆顆塞時開火）。
   * 換彈匣中斷 = 白換；一顆顆塞的已經塞進去的保留。
   */
  cancelReload(): void {
    if (!this.rl) return;
    const d = this.active.def;
    if (d.reload === 'single' && this.rl.empty && this.active.ammo > 0 && this.rl.phase !== 'rack') this.needsRack = true;
    this.rl = null;
    GameEvents.of(this.scene).emit('player:reload-cancel', { weaponId: d.id });
  }

  /**
   * 目前的散射角（度）：基礎散射 + 連射累積 + 移動懲罰。
   * @param moveFactor 0 = 站定、1 = 全速移動
   */
  spreadNow(moveFactor: number): number {
    const d = this.active.def;
    // 開鏡：基礎散射幾乎歸零、連射散射減半；邊走邊開鏡照樣會晃
    const scoped = this.scoped && !!d.scope;
    const base = scoped ? d.scope!.spread : d.spread;
    const bloom = scoped ? this.bloom * 0.5 : this.bloom;
    return base + bloom + d.moveSpread * FEEL.aim.movePenalty * Phaser.Math.Clamp(moveFactor, 0, 1);
  }

  update(dt: number): void {
    const d = this.active.def;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.buffer = Math.max(0, this.buffer - dt);
    this.bloom = Math.max(0, this.bloom - d.bloomRecover * dt);
    // 冷卻（上膛）中槍口還沒回來，回正從冷卻結束才開始，連射時才會一路往上飄
    if (this.cooldown <= 0 || d.action !== 'auto') this.climb = Math.max(0, this.climb - d.climbRecover * dt);
    if (this.rl) this.tickReload(dt);
  }

  private tickReload(dt: number): void {
    const rl = this.rl!;
    const w = this.active;
    const d = w.def;
    const bus = GameEvents.of(this.scene);
    rl.elapsed += dt;
    rl.left -= dt;
    if (rl.left > 0) return;

    switch (rl.phase) {
      case 'fixed': {
        const want = this.capacity(w) - w.ammo;
        w.ammo += this.take(d, want);
        this.finishReload();
        return;
      }
      case 'prep':
        rl.phase = 'insert';
        // 打空又有橋夾：一次壓滿（時間 = 兩顆的份）
        rl.left += d.clip && w.ammo === 0 && this.reserve() >= d.clip ? d.perRound! * 2 : d.perRound!;
        return;
      case 'insert': {
        const clip = !!d.clip && w.ammo === 0 && this.reserve() >= d.clip;
        w.ammo += this.take(d, clip ? d.clip! : 1);
        bus.emit('player:reload-round', { weaponId: d.id, loaded: w.ammo, magazine: d.magazine, clip });
        if (w.ammo >= d.magazine || this.reserve() <= 0) {
          if (rl.empty) {
            rl.phase = 'rack';
            rl.left += d.rackTime ?? 0.3;
          } else this.finishReload();
        } else rl.left += d.perRound!;
        return;
      }
      case 'rack':
        bus.emit('player:rack', { weaponId: d.id });
        this.needsRack = false;
        this.finishReload();
        return;
    }
  }

  private finishReload(): void {
    this.rl = null;
    GameEvents.of(this.scene).emit('player:reload-end', { weaponId: this.active.def.id });
  }

  /** 嘗試開火；沒開成功回傳 null。 */
  tryFire(
    fromX: number,
    fromY: number,
    aimX: number,
    aimY: number,
    held: boolean,
    pressed: boolean,
    zombies: Zombie[],
    moveFactor = 0,
    attacker?: Player,
  ): ShotResult | null {
    if (this.unarmed) return null;
    const w = this.active;
    const d = w.def;
    const bus = GameEvents.of(this.scene);
    if (pressed) this.buffer = FIRE_BUFFER;
    const wants = d.action === 'auto' ? held || this.buffer > 0 : this.buffer > 0;

    if (this.rl) {
      // 一顆顆塞的槍：有子彈就能開火打斷換彈
      if (wants && d.reload === 'single' && w.ammo > 0 && this.rl.phase !== 'rack') {
        this.cancelReload();
        if (this.needsRack) {
          // 打空後塞了幾顆，先上膛才能打
          this.needsRack = false;
          this.cooldown = d.rackTime ?? 0.3;
          bus.emit('player:rack', { weaponId: d.id });
          return null;
        }
      } else {
        if (pressed) bus.emit('player:dryfire', { weaponId: d.id });
        return null;
      }
    }
    if (this.cooldown > 0 || !wants) return null;
    if (w.ammo <= 0) {
      this.buffer = 0;
      bus.emit('player:dryfire', { weaponId: d.id });
      this.reload();
      return null;
    }
    if (this.needsRack) {
      this.needsRack = false;
      this.cooldown = d.rackTime ?? 0.3;
      bus.emit('player:rack', { weaponId: d.id });
      return null;
    }

    this.buffer = 0;
    w.ammo -= 1;
    this.cooldown = 1 / d.fireRate;
    const aim = Math.atan2(aimY - fromY, aimX - fromX);
    // 槍口上揚：畫面上「往上」，面向左時角度方向相反
    const up = Math.cos(aim) >= 0 ? -1 : 1;
    const base = aim + Phaser.Math.DegToRad(up * this.climb + Phaser.Math.FloatBetween(-d.yawJitter, d.yawJitter));
    const spread = this.spreadNow(moveFactor);
    const result: ShotResult = { hits: 0, kills: 0, headshots: 0, spread, angle: base, hitstopMs: 0 };
    this.shotVictims = [];
    this.shotHitPoint = null;

    for (let i = 0; i < d.pellets; i++) {
      // 霰彈：彈丸平均分布在扇形裡再加一點亂數，不會全部擠在中間
      const t = d.pellets > 1 ? (i / (d.pellets - 1)) * 2 - 1 : 0;
      const jitter = d.pellets > 1 ? Phaser.Math.FloatBetween(-0.35, 0.35) : Phaser.Math.FloatBetween(-1, 1);
      const angle = base + Phaser.Math.DegToRad(Phaser.Math.Clamp(t + jitter, -1, 1) * spread);
      this.castRay(fromX, fromY, angle, d, zombies, result);
    }

    // 頓幀：命中才觸發，只凍攻擊者與受擊者；多彈丸／多目標取最長不疊加（整槍只觸發一次），
    // 連射（全自動）微頓上限 40ms。不改冷卻（cooldown 上面已照射速設定）／傷害／擊退。
    if (result.hits > 0) {
      const spec = hitstopSpec(firearmHitstopKind(d.cls));
      const targets: object[] = [...(attacker ? [attacker] : []), ...this.shotVictims];
      const fx = Fx.of(this.scene);
      result.hitstopMs = fx ? fx.hitstop(spec, targets, d.action === 'auto', this.shotVictims) : spec.ms;
      const hp = this.shotHitPoint as { x: number; y: number } | null;
      if (fx && hp) fx.impactBurst(hp.x, hp.y, Math.sign(Math.cos(base)) || 1, d.cls === 'shotgun' || d.cls === 'sniper' ? 1.3 : 0.8);
    }
    this.bloom = Math.min(d.bloomMax, this.bloom + d.bloomPerShot);
    this.climb = Math.min(d.climbMax, this.climb + d.climbPerShot);
    bus.emit('player:shoot', {
      weaponId: d.id,
      x: fromX,
      y: fromY,
      angle: base,
      pellets: d.pellets,
      ammoLeft: w.ammo,
      magazine: d.magazine,
    });
    if (d.cycleSound && w.ammo > 0) {
      bus.emit('player:cycle', { weaponId: d.id, kind: d.cycleSound, x: fromX, y: fromY, delay: Math.min(0.3, 0.35 / d.fireRate) });
    }
    if (w.ammo === 0) this.reload();
    return result;
  }

  /** 距離衰減倍率 */
  private falloff(def: FirearmDef, dist: number): number {
    if (dist <= def.falloffStart) return 1;
    const k = Phaser.Math.Clamp((dist - def.falloffStart) / (def.falloffEnd - def.falloffStart), 0, 1);
    return 1 - (1 - def.falloffMin) * k;
  }

  private castRay(
    fromX: number,
    fromY: number,
    angle: number,
    def: FirearmDef,
    zombies: Zombie[],
    result: ShotResult,
  ): void {
    const ray = new Phaser.Geom.Line(
      fromX,
      fromY,
      fromX + Math.cos(angle) * def.range,
      fromY + Math.sin(angle) * def.range,
    );

    const hits: { z: Zombie; x: number; y: number; dist: number }[] = [];
    for (const z of zombies) {
      if (z.dead) continue;
      const pts = Phaser.Geom.Intersects.GetLineToRectangle(ray, z.getHitRect());
      if (pts.length === 0) continue;
      const p = pts.reduce((a, b) =>
        Phaser.Math.Distance.Between(fromX, fromY, a.x, a.y) <= Phaser.Math.Distance.Between(fromX, fromY, b.x, b.y) ? a : b,
      );
      hits.push({ z, x: p.x, y: p.y, dist: Phaser.Math.Distance.Between(fromX, fromY, p.x, p.y) });
    }
    hits.sort((a, b) => a.dist - b.dist);

    let endX = ray.x2;
    let endY = ray.y2;
    let carry = 1;
    const dirX = Math.cos(angle);
    const fx = Fx.of(this.scene);
    const chain = hits.slice(0, def.pierce);
    let rayKills = 0;
    let stoppedAt = -1;
    for (let i = 0; i < chain.length; i++) {
      const h = chain[i];
      // 好運姐：幸運一擊必定算爆頭
      const lucky = !h.z.isHeadshot(h.y) && this.critChance > 0 && Math.random() < this.critChance && h.z.spec.body !== 'crow';
      const head = h.z.isHeadshot(h.y) || lucky;
      const info: DamageInfo = {
        amount: def.damage * carry * this.falloff(def, h.dist) * (head ? def.headshotMul : 1),
        type: def.damageType,
        penetration: def.penetration,
        knockback: stoppingKnockback(def),
        stagger: stoppingStagger(def),
        headshot: head,
        dirX,
        source: 'player',
        weaponId: def.id,
        hitY: h.y,
      };
      if (head) result.headshots++;
      result.hits++;
      // 血落在這隻霧屍腳下（2.5D：每隻的地面 y 不同）
      fx?.bulletHit(h.x, h.y, dirX, h.z.footY, head);
      const stopped = h.z.stopsBullet(info);
      const killed = h.z.takeHit(info);
      if (!this.shotVictims.includes(h.z)) this.shotVictims.push(h.z);
      if (!this.shotHitPoint) this.shotHitPoint = { x: h.x, y: h.y };
      if (killed) {
        result.kills++;
        rayKills++;
      }
      GameEvents.of(this.scene).emit('enemy:hit', { enemyId: h.z.def.id, x: h.x, y: h.y, damage: info.amount, headshot: head, killed, armored: h.z.lastArmorRatio });
      if (!fx) this.spawnHitSpark(h.x, h.y, head);
      endX = h.x;
      endY = h.y;
      // 制動性越高，能量越留在第一隻身上，打穿後剩下的越少
      carry *= stoppingCarry(def);
      // 子彈被護甲擋住就不再往後穿
      if (stopped) {
        stoppedAt = i;
        break;
      }
      // 打穿：從背後噴出（射出口），子彈繼續往後飛
      if (i < chain.length - 1 || chain.length < def.pierce) {
        const bodyW = 12 * (h.z.def.scale ?? 1);
        fx?.blood(h.x + dirX * bodyW, h.y, dirX, h.z.footY, head ? 6 : 4, 1.4);
      }
    }
    // 沒被擋、穿透數還沒用完：曳光彈飛到射程盡頭（看得出子彈穿過去了）
    if (stoppedAt < 0 && chain.length < def.pierce) {
      endX = ray.x2;
      endY = ray.y2;
    }
    // 箭：插在第一隻身上，沒打中就掉在射程盡頭的地上
    if (def.recoverable) {
      const first = chain[0];
      this.onLanded?.({ ammo: def.ammo, x: first ? first.x : endX, y: first ? first.y : endY, fromY, z: first?.z });
      if (def.cls === 'bow') {
        this.drawBolt(fromX, fromY, endX, endY);
        return;
      }
    }
    this.drawTracer(fromX, fromY, endX, endY);
  }

  private drawTracer(x1: number, y1: number, x2: number, y2: number): void {
    const fx = Fx.of(this.scene);
    if (fx) {
      fx.bulletTracer(x1, y1, x2, y2);
      return;
    }
    const g = this.scene.add.graphics().setDepth(DEPTH_FX);
    g.lineStyle(1, PLACEHOLDER_COLORS.bullet, 0.9);
    g.lineBetween(x1, y1, x2, y2);
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 70, onComplete: () => g.destroy() });
  }

  /** 箭飛出去：一根短短的箭桿沿彈道快速飛到落點（不是曳光彈的亮線） */
  private drawBolt(x1: number, y1: number, x2: number, y2: number): void {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const g = this.scene.add.graphics().setDepth(DEPTH_FX);
    g.lineStyle(1, 0xc9a43a, 1).lineBetween(-5, 0, 3, 0);
    g.fillStyle(0xdfe4ea, 1).fillRect(3, -1, 2, 2);
    g.fillStyle(0x9b2b22, 1).fillRect(-6, -1, 2, 2);
    g.setPosition(x1, y1).setRotation(a);
    const dist = Phaser.Math.Distance.Between(x1, y1, x2, y2);
    this.scene.tweens.add({ targets: g, x: x2, y: y2, duration: Math.max(40, dist / 1.6), onComplete: () => g.destroy() });
  }

  private spawnHitSpark(x: number, y: number, head: boolean): void {
    const size = head ? 4 : 2;
    const r = this.scene.add.rectangle(x, y, size, size, head ? 0xff5252 : 0xaa2222).setDepth(DEPTH_FX + 1);
    this.scene.tweens.add({
      targets: r,
      y: y + 6,
      alpha: 0,
      duration: 220,
      onComplete: () => r.destroy(),
    });
  }
}
