// 霧屍行為：每格 update、選目標、攻擊、衝刺／撲擊／烏鴉／特殊能力。
import Phaser from 'phaser';
import { clampLaneY } from '../config';
import { CHARGE, CROW, HEAL_AURA, POUNCE, PRONE, SPRINT } from '../data/zombies';
import { Fx } from '../fx/Fx';
import { GameEvents } from '../systems/GameEvents';
import type { HitstopBody, Zombie, ZombieContext, ZombieTarget } from './Zombie';
import { AGGRO_RANGE, ATTACK, BOWL_MAX, CHASE, KNOCK_SLIDE_DECAY, LAUNCH, REACH_X, REACH_Y } from './zombieTuning';
import {
  zombieAttackAnimRate,
  zombieFollowDur,
  zombieHitstopSpec,
  zombieWindupPose,
  zombieWindupTremble,
} from './zombieAttackFeel';
import { headPoint, restoreTint, sync, updateAir, updateProne } from './zombieBody';

/**
 * 霧屍這一下真的打中了（批次3）：命中頓幀凍結攻擊者＋受擊者
 * （一般60／跑屍50／巨屍90／動物50ms，取最長不疊加），受擊者閃白、
 * 攻擊者不閃；身體停在跟隨過衝姿勢，頓幀結束才收招。
 * 揮空、被閃開、無敵中沒打中都不呼叫這裡。傷害／攻速／擊退不變：
 * attackTimer 等計時照真實時間走，凍結只停呈現與移動。
 */
export function landHit(self: Zombie, dir: number, victim?: HitstopBody, hitX?: number, hitY?: number): number {
  const spec = zombieHitstopSpec(self.attackKind);
  const fx = Fx.of(self.scene);
  const targets: object[] = victim ? [self, victim] : [self];
  fx?.hitstop(spec, targets, false, victim ? [victim] : []);
  self.startFollow(dir);
  // 攻速不變：頓幀凍結期間 AI 計時停走，先把頓幀時長補進攻擊計時，
  // 下一次出手時刻和改版前一樣（撲咬計時同理先扣掉）
  self.attackTimer += spec.ms / 1000;
  if (self.pounceT > 0) self.pounceT = Math.max(0.01, self.pounceT - spec.ms / 1000);
  fx?.impactBurst(
    hitX ?? self.footX + dir * 14 * self.s,
    hitY ?? self.footY - 30 * self.s,
    dir,
    self.attackKind === 'brute' ? 1.3 : 0.9,
  );
  return spec.ms;
}

export function update(self: Zombie, dt: number, ctx: ZombieContext): void {
  if (self.dead) return;
  self.hitT = Math.max(0, self.hitT - dt);
  if (self.downed && self.stunTimer <= 0) self.downed = false;
  if (self.airborne) updateAir(self, dt);
  if (self.knockVX !== 0) {
    // 被打飛滑行：速度指數衰減，總位移 ≈ knockVX / KNOCK_SLIDE_DECAY；空中幾乎不減速
    self.footX += self.knockVX * dt;
    self.x = self.footX;
    self.knockVX *= Math.exp(-(self.airborne ? LAUNCH.airDecay : KNOCK_SLIDE_DECAY) * dt);
    if (Math.abs(self.knockVX) < 4) {
      self.knockVX = 0;
      if (!self.airborne) self.bowled.clear();
    }
    if (dt > 0 && (self.airborne || Math.abs(self.knockVX) > 140)) bowl(self, ctx);
  }
  updateAbilities(self, dt, ctx);
  self.tripCd = Math.max(0, self.tripCd - dt);
  if (self.proneState && updateProne(self, dt)) return;
  if (self.stunTimer > 0) {
    // 硬直：原地晃，不走也不打
    self.stunTimer = Math.max(0, self.stunTimer - dt);
    self.attackTimer = 0;
    cancelWindup(self);
    if (self.dashState === 'windup' || self.dashState === 'dash') cancelDash(self);
    if (self.anims.isPlaying) self.anims.pause();
    sync(self, 0, dt);
    return;
  }
  if (self.anims.isPaused) self.anims.resume();
  if (self.spec.body === 'crow') {
    updateCrow(self, dt, ctx);
    return;
  }
  if (self.pounceT > 0) {
    updatePounce(self, dt, ctx);
    return;
  }
  if (self.spec.profession.ability === 'sprint' && !self.legLost && !self.proneState && updateDash(self, dt, ctx)) return;
  self.pounceCd -= dt;
  self.groanIn -= dt;
  if (self.groanIn <= 0) {
    self.groanIn = 4 + Math.random() * 8;
    GameEvents.of(self.scene).emit('enemy:groan', { enemyId: self.def.id, x: self.footX, y: self.footY });
  }
  self.hitLean *= Math.max(0, 1 - dt * 12);
  const blk = ctx.blockerFor?.(self.footX, self.footY);
  const blockX = blk ? blk.blockX : ctx.blockX;
  const rawHit = blk ? blk.hit : ctx.hitBlock;
  const blockBody = blk?.body ?? ctx.blockBody;
  // 工人的鐵鎚、消防員的斧頭：拆路障、建築特別快
  const hitBlock = (d: number, y: number) => rawHit(d * self.spec.structureMul, y);
  const side = self.side;
  const minX = blockX + side * 18 * self.s;
  // 爬行是一下一下往前拖：撐起來時前進，趴下時幾乎不動
  const crawling = self.legLost || self.proneState === 'crawl';
  // 4 格的趴姿爬行一圈拖兩下（第 1、3 格），舊的 2 格暫代一圈拖一下
  const fourBeat = self.proneState === 'crawl' || (self.legLost && self.texture.has('3'));
  const pulse = !crawling ? 1 : fourBeat ? 0.25 + 1.6 * Math.max(0, -Math.sin(self.walkPhase * 2)) : 0.25 + 1.6 * Math.max(0, Math.sin(self.walkPhase));
  const speed = self.speedNow * pulse * self.speedJitter * (ctx.speedMul?.(self.footX, self.footY) ?? 1);
  // 主角或夥伴在擋路線外側、而且夠近 → 改追最近的那個（2D 追擊）
  const p = pickTarget(self, ctx);
  const dx = p ? p.x - self.footX : 0;
  const dy = p ? p.y - self.footY : 0;

  let moved = false;
  // 屍犬：夠近就撲上去
  if (p && self.spec.body === 'dog' && self.pounceCd <= 0) {
    const dist = Math.hypot(dx, dy * 1.6);
    if (dist < POUNCE.range && dist > REACH_X) {
      startPounce(self, dx, dy);
      sync(self, 1, dt);
      return;
    }
  }
  if (p) {
    const inReach = () => Math.abs(p.x - self.footX) <= REACH_X + 2 && Math.abs(p.y - self.footY) <= REACH_Y + 2;
    if (self.atkWind > 0 || (Math.abs(dx) <= REACH_X && Math.abs(dy) <= REACH_Y)) {
      // 前搖一旦開始就把這下打完（人退開就揮空），不會邊蓄力邊追
      if (self.atkWind <= 0) self.setFlipX(dx < 0);
      // 趴著的那下是抓腳（傷害打折；主角那邊依 PRONE.ankleGrab 決定要不要定住）
      const dmg = self.proneState ? self.damageNow * PRONE.ankleGrab.damageMul : self.damageNow;
      attack(
        self,
        dt,
        () => (p.alive && inReach() ? p.hit(dmg, self.footX, self.footY, self) : false),
        self.atkWind > 0 ? self.atkDir : Math.sign(dx) || -1,
        true,
        p.body,
      );
    } else {
      // 盯上活人：加速逼近，貼近時再撲一段
      const gap = Math.hypot(dx, dy * 1.6);
      const chase = crawling ? 1 : gap < CHASE.closeDist ? CHASE.closeMul : CHASE.speedMul;
      // 站到主角的左邊或右邊，而不是疊在主角身上
      const side = dx >= 0 ? -1 : 1;
      const ex = p.x + side * (REACH_X - 4) - self.footX;
      const d = Math.hypot(ex, dy) || 1;
      // 前後（y）移動比左右慢，和主角一樣做出縱深感
      self.footX += (ex / d) * speed * chase * dt;
      self.footY += (dy / d) * speed * chase * 0.7 * dt;
      self.setFlipX(ex < 0);
      moved = true;
    }
    self.laneY = self.footY;
  } else if ((self.footX - minX) * side > 0) {
    // 主角躲在路障後：往主角那一排擠（聞得到活人），不是隨便找個位置敲路障
    const seen = nearestLiving(self, ctx);
    if (seen) self.laneY = Phaser.Math.Linear(self.laneY, seen.y, Math.min(1, dt * 0.8));
    // 屍熊：接近擋路線時衝撞，撞上的第一下特別重
    const charging = self.spec.body === 'bear' && !self.charged && (self.footX - minX) * side < CHARGE.from;
    const v = charging ? speed * CHARGE.speedMul : speed;
    self.footX = clampFront(self, self.footX - side * v * dt, minX);
    if (charging && (self.footX - minX) * side <= 0) {
      self.charged = true;
      const landed = hitBlock(self.damageNow * CHARGE.impactMul, self.footY);
      if (landed !== false) landHit(self, -side, blockBody, self.footX - side * 16, self.footY - 26);
      // 屍熊撞上路障：木屑、揚塵、鏡頭重重一晃，不跳字
      Fx.of(self.scene)?.woodChips(self.footX - side * 10, self.footY - 24, self.footY, 8);
      Fx.of(self.scene)?.dust(self.footX - side * 10, self.footY, 8);
      self.scene.cameras.main.shake(160, 0.005);
      GameEvents.of(self.scene).emit('enemy:attack', { enemyId: self.def.id, x: self.footX, y: self.footY });
    }
    self.footY += Phaser.Math.Clamp(self.laneY - self.footY, -speed * 0.5 * dt, speed * 0.5 * dt);
    self.setFlipX(side > 0);
    moved = true;
  } else {
    self.setFlipX(side > 0);
    // 敲路障時也慢慢往主角那一排挪
    const seen = nearestLiving(self, ctx);
    if (seen && self.atkWind <= 0) self.footY += Phaser.Math.Clamp(seen.y - self.footY, -speed * 0.25 * dt, speed * 0.25 * dt);
    attack(self, dt, () => hitBlock(self.damageNow, self.footY), -side, false, blockBody);
  }

  // 不能穿過路障
  self.footX = clampFront(self, self.footX, minX);
  self.footY = clampLaneY(self.footY);
  if (moved) {
    cancelWindup(self);
    // 一貼上來很快就出手（first 秒後開始前搖），不是先發呆一整個攻擊間隔
    self.attackTimer = Math.max(0, self.attackIntervalNow - self.windupLen - ATTACK.first);
    if (crawling) {
      if (self.anims.isPlaying && (self.proneState || self.anims.currentAnim?.key !== self.attackKey)) self.anims.stop();
    } else if (self.anims.currentAnim?.key !== self.walkKey && self.scene.anims.exists(self.walkKey)) self.play(self.walkKey);
    self.walkPhase += dt * (4 + self.speedNow * 0.12);
  } else if (self.anims.currentAnim?.key === self.walkKey) {
    // 停下來攻擊：不再原地踏步，回到站姿
    self.anims.stop();
    self.setFrame(0);
  }
  sync(self, moved ? 1 : 0, dt);
}

/**
 * 狂奔屍的衝刺狀態機。回傳 true 代表這一幀由衝刺接管（不再走一般的走路／攻擊）。
 * 預警分三層，讓玩家有明確的反應窗口：尖嘯音效 + 頭上紅色「！」+ 先後仰再蹲低的姿勢與抖動。
 */
export function updateDash(self: Zombie, dt: number, ctx: ZombieContext): boolean {
  const blk = ctx.blockerFor?.(self.footX, self.footY);
  const blockX = blk ? blk.blockX : ctx.blockX;
  const side = self.side;
  const minX = blockX + side * 18 * self.s;
  switch (self.dashState) {
    case 'stalk': {
      self.dashCd -= dt;
      if (self.dashCd > 0) return false;
      // 先找擋路線外側、在範圍內的主角／夥伴；沒有就看離路障夠不夠近
      let best: ZombieTarget | null = null;
      let bestD = SPRINT.range;
      for (const t of targets(self, ctx)) {
        if (!t.alive || behind(self, t.x, ctx.blockX)) continue;
        const d = Math.hypot(t.x - self.footX, (t.y - self.footY) * 1.6);
        if (d < bestD && d > SPRINT.minRange) {
          bestD = d;
          best = t;
        }
      }
      const gap = (self.footX - minX) * side;
      if (!best && !(gap < SPRINT.range && gap > SPRINT.minRange)) return false;
      startWindup(self, best);
      return true;
    }
    case 'windup': {
      self.dashT -= dt;
      const tgt = self.dashTarget;
      if (tgt && !tgt.alive) self.dashTarget = null;
      const tx = self.dashTarget ? self.dashTarget.x : minX - side * 40;
      self.dashDir = Math.sign(tx - self.footX) || -side;
      self.setFlipX(self.dashDir < 0);
      const k = 1 - self.dashT / SPRINT.windup;
      self.alertIcon?.setVisible(Math.floor(self.dashT * 10) % 2 === 0 || k > 0.6);
      drawDashLine(self, tx, self.dashTarget ? self.dashTarget.y : self.footY, k);
      if (self.dashT <= 0) startDash(self, minX);
      sync(self, 0, dt);
      // 前 40%：仰頭尖嘯；後 60%：壓低身體、越來越抖
      self.angle = k < 0.4 ? -self.dashDir * 10 * (k / 0.4) : self.dashDir * 16;
      self.y = self.footY + (k < 0.4 ? 0 : 2);
      self.x = self.footX + (k >= 0.4 ? (Math.floor(self.scene.game.loop.time / 30) % 2 ? 1 : -1) * (0.5 + k) : 0);
      syncAlert(self);
      return true;
    }
    case 'dash': {
      self.dashT -= dt;
      self.footX += self.dashVx * dt;
      self.footY = clampLaneY(self.footY + self.dashVy * dt);
      if (Math.random() < dt * 20) Fx.of(self.scene)?.footDust(self.footX, self.footY, self.dashDir);
      const t = self.dashTarget;
      let ended = self.dashT <= 0;
      if (t && t.alive && Math.abs(t.x - self.footX) <= REACH_X + 4 && Math.abs(t.y - self.footY) <= REACH_Y + 3) {
        const landed = t.hit(self.damageNow * SPRINT.impactMul, self.footX, self.footY, self);
        impact(self, landed !== false ? t.body : undefined, landed !== false);
        ended = true;
      } else if ((self.footX - minX) * side <= 0) {
        // 撞上路障／建築
        self.footX = minX;
        const rawHit = blk ? blk.hit : ctx.hitBlock;
        const landed = rawHit(self.damageNow * SPRINT.impactMul * self.spec.structureMul, self.footY);
        impact(self, landed !== false ? (blk?.body ?? ctx.blockBody) : undefined, landed !== false);
        ended = true;
      }
      self.footX = clampFront(self, self.footX, minX);
      if (ended) {
        self.dashState = 'recover';
        // 喘氣收招扣掉命中頓幀，衝刺節奏不被頓幀拖慢
        self.dashT = SPRINT.recover - (self.hitstopUntil > self.scene.game.loop.time ? zombieHitstopSpec(self.attackKind).ms / 1000 : 0);
        if (self.anims.isPlaying) self.anims.timeScale = Phaser.Math.Clamp(self.def.speed / 18, 0.6, 2);
      }
      self.walkPhase += dt * 14;
      sync(self, 1, dt);
      self.angle = self.dashDir * 14;
      return true;
    }
    case 'recover': {
      // 撞完喘氣：站著不動，是反擊的好時機
      self.dashT -= dt;
      if (self.anims.currentAnim?.key === self.walkKey) {
        self.anims.stop();
        self.setFrame(0);
      }
      sync(self, 0, dt);
      if (self.dashT <= 0) {
        self.dashState = 'stalk';
        self.dashCd = SPRINT.cooldown * Phaser.Math.FloatBetween(0.8, 1.2);
      }
      return true;
    }
  }
}

export function startWindup(self: Zombie, target: ZombieTarget | null): void {
  self.dashState = 'windup';
  self.dashT = SPRINT.windup;
  self.dashTarget = target;
  self.attackTimer = 0;
  if (self.anims.isPlaying) self.anims.stop();
  self.setFrame(0);
  self.setTint(0xff9a8a);
  if (!self.alertIcon) {
    self.alertIcon = self.scene.add
      .text(0, 0, '!', { fontFamily: 'monospace', fontSize: '20px', fontStyle: 'bold', color: '#ff3a2a' })
      .setOrigin(0.5, 1)
      .setStroke('#1a0a08', 4)
      .setResolution(2);
  }
  self.alertIcon.setVisible(true);
  // 尖嘯的聲波圈
  const hp = headPoint(self) ?? { x: self.footX, y: self.footY - 50 * self.s };
  for (let i = 0; i < 2; i++) {
    const ring = self.scene.add
      .ellipse(hp.x, hp.y, 6, 6)
      .setStrokeStyle(1.5, 0xff4a3a, 0.9)
      .setDepth(self.depth + 0.01);
    self.scene.tweens.add({ targets: ring, width: 46, height: 46, alpha: 0, delay: i * 180, duration: 420, onComplete: () => ring.destroy() });
  }
  GameEvents.of(self.scene).emit('enemy:scream', { enemyId: self.def.id, x: self.footX, y: self.footY });
}

export function startDash(self: Zombie, minX: number): void {
  const t = self.dashTarget;
  // 方向在這一刻鎖定：看到牠起跑時往旁邊閃就能躲掉
  const tx = t ? t.x : minX - self.side * 40;
  const ty = t ? t.y : self.footY;
  const dx = tx - self.footX;
  const dy = ty - self.footY;
  const d = Math.hypot(dx, dy) || 1;
  self.dashVx = (dx / d) * SPRINT.speed;
  self.dashVy = (dy / d) * SPRINT.speed * 0.7;
  self.dashDir = Math.sign(dx) || -self.side;
  self.dashState = 'dash';
  self.dashT = SPRINT.maxTime;
  self.alertIcon?.setVisible(false);
  self.dashLine?.clear();
  restoreTint(self);
  if (self.scene.anims.exists(self.walkKey)) {
    self.play(self.walkKey);
    self.anims.timeScale = 3;
  }
  Fx.of(self.scene)?.dust(self.footX - self.dashDir * 6, self.footY, 6);
  GameEvents.of(self.scene).emit('enemy:sprint', { enemyId: self.def.id, x: self.footX, y: self.footY });
}

export function impact(self: Zombie, victim?: HitstopBody, landed = true): void {
  GameEvents.of(self.scene).emit('enemy:attack', { enemyId: self.def.id, x: self.footX, y: self.footY });
  Fx.of(self.scene)?.dust(self.footX + self.dashDir * 8, self.footY, 8);
  self.scene.cameras.main.shake(120, 0.004);
  if (self.scene.anims.exists(self.attackKey)) {
    self.play(self.attackKey);
    scaleAttackAnim(self);
  }
  // 衝刺撞擊命中頓幀（跑屍 50ms）：凍在撞擊姿勢，喘氣收招照原計時
  if (landed) landHit(self, self.dashDir, victim);
}

/** 攻擊影格速率對齊跟隨收招＋頓幀總長（非等速，依攻擊間隔縮放） */
export function scaleAttackAnim(self: Zombie): void {
  const anim = self.scene.anims.get(self.attackKey);
  if (!anim) return;
  const spec = zombieHitstopSpec(self.attackKind);
  self.anims.timeScale = zombieAttackAnimRate(
    anim.frames.length,
    self.spec.body === 'human' ? 25 : 18,
    zombieFollowDur(self.attackIntervalNow),
    spec.ms,
  );
}

/** 蓄力或衝刺途中被硬直（爆頭、近戰重擊）：打斷 */
export function cancelDash(self: Zombie): void {
  const wasWindup = self.dashState === 'windup';
  self.dashState = 'stalk';
  self.dashCd = SPRINT.cooldown * 0.6;
  self.alertIcon?.setVisible(false);
  self.dashLine?.clear();
  restoreTint(self);
  if (self.anims.isPlaying) self.anims.timeScale = Phaser.Math.Clamp(self.def.speed / 18, 0.6, 2);
  // 蓄力被打斷：身體被打得一晃、腳下一蹬揚塵，不跳字
  if (wasWindup && !self.dead) {
    self.hitShake(180, 3);
    Fx.of(self.scene)?.dust(self.footX, self.footY, 4);
  }
}

/** 地上的衝刺路線：從腳底指向目標，長度＝衝刺能跑的距離；k 是蓄力進度 0..1 */
export function drawDashLine(self: Zombie, tx: number, ty: number, k: number): void {
  self.dashLine ??= self.scene.add.graphics();
  const g = self.dashLine.clear().setDepth(1.5);
  const dx = tx - self.footX;
  const dy = (ty - self.footY) * 0.7;
  const d = Math.hypot(dx, dy) || 1;
  const len = Math.min(d, SPRINT.speed * SPRINT.maxTime);
  const ux = dx / d;
  const uy = dy / d;
  const a = 0.2 + 0.6 * k;
  for (let s = 8; s < len; s += 10) {
    const x = self.footX + ux * s;
    const y = self.footY + uy * s;
    g.fillStyle(0xff2a1a, a * (1 - (s / len) * 0.5)).fillRect(Math.round(x - 3), Math.round(y - 1), 6, 2);
  }
}

export function syncAlert(self: Zombie): void {
  if (!self.alertIcon) return;
  const hp = headPoint(self) ?? { x: self.footX, y: self.footY - 50 * self.s };
  self.alertIcon.setPosition(hp.x, hp.y - (self.hat ? 12 : 6) * self.s).setDepth(self.depth + 0.01);
}

export function startPounce(self: Zombie, dx: number, dy: number): void {
  const d = Math.hypot(dx, dy) || 1;
  self.pounceT = POUNCE.time;
  self.pounceVx = (dx / d) * POUNCE.speed;
  self.pounceVy = (dy / d) * POUNCE.speed * 0.7;
  self.pounceHit = false;
  self.pounceCd = POUNCE.cooldown;
  self.anims.stop();
  self.setFrame(5); // 撲咬格：身體伸長往前
  self.setFlipX(dx < 0);
  // 起撲蹬地揚塵，讀得出「彈出去了」（不加前搖延遲，不改撲咬時機）
  Fx.of(self.scene)?.footDust(self.footX, self.footY, Math.sign(dx) || -1);
  GameEvents.of(self.scene).emit('enemy:attack', { enemyId: self.def.id, x: self.footX, y: self.footY });
}

/** 撲咬中：沿直線飛撲，途中碰到目標咬一口（傷害加成），落地後回到一般行為 */
export function updatePounce(self: Zombie, dt: number, ctx: ZombieContext): void {
  self.pounceT -= dt;
  self.footX += self.pounceVx * dt;
  self.footY = clampLaneY(self.footY + self.pounceVy * dt);
  if (!self.pounceHit) {
    for (const t of targets(self, ctx)) {
      if (!t.alive || behind(self, t.x, ctx.blockX)) continue;
      if (Math.abs(t.x - self.footX) <= REACH_X && Math.abs(t.y - self.footY) <= REACH_Y + 4) {
        const landed = t.hit(self.damageNow * POUNCE.damageMul, self.footX, self.footY, self);
        // 撲咬命中頓幀（動物 50ms）：凍在咬住的姿勢，撲咬計時一併凍結
        if (landed !== false) landHit(self, Math.sign(self.pounceVx) || -self.side, t.body, t.x, t.y - 26);
        self.pounceHit = true;
        break;
      }
    }
  }
  // 不能撲過路障
  self.footX = clampFront(self, self.footX, ctx.blockX + self.side * 18 * self.s);
  // 撲的時候身體離地一點（跟隨過衝位移由 tickFollow 維持，不歸零）
  sync(self, 0, dt);
  self.y -= Math.sin((1 - self.pounceT / POUNCE.time) * Math.PI) * 6;
  if (self.pounceT <= 0) {
    self.pounceT = 0;
    if (self.scene.anims.exists(self.walkKey)) self.play(self.walkKey);
  }
}

/**
 * 屍鴉：無視路障，在高空飛向最近的人（主角或夥伴），靠近後俯衝啄一下再拉高飛走，循環。
 * 主角躲在路障後面也會被啄，要抬高槍口打牠。
 */
export function updateCrow(self: Zombie, dt: number, ctx: ZombieContext): void {
  const live = targets(self, ctx).filter((t) => t.alive);
  let tgt: ZombieTarget | null = null;
  let bestD = Infinity;
  for (const t of live) {
    const d = Math.hypot(t.x - self.footX, t.y - self.footY);
    if (d < bestD) {
      bestD = d;
      tgt = t;
    }
  }
  const speed = self.speedNow * self.speedJitter;
  const towards = (tx: number, ty: number, v: number) => {
    const dx = tx - self.footX;
    const dy = ty - self.footY;
    const d = Math.hypot(dx, dy) || 1;
    const step = Math.min(d, v * dt);
    self.footX += (dx / d) * step;
    self.footY = self.clampY(self.footY + (dy / d) * step);
    if (Math.abs(dx) > 1) self.setFlipX(dx < 0);
  };
  const climb = (alt: number, rate: number) => {
    self.alt += Phaser.Math.Clamp(alt - self.alt, -rate * dt, rate * dt);
  };
  self.crowTimer -= dt;
  if (!tgt) {
    // 沒人可啄：在原地盤旋
    climb(CROW.cruiseAlt, 40);
    self.footX += Math.cos(self.walkPhase) * 20 * dt;
  } else if (self.crowState === 'approach') {
    climb(CROW.cruiseAlt, 40);
    towards(tgt.x + (self.footX > tgt.x ? 30 : -30), tgt.y, speed);
    if (Math.abs(tgt.x - self.footX) < 46 && self.crowTimer <= 0) {
      self.crowState = 'dive';
      self.anims.stop();
      self.setFrame(4);
    }
  } else if (self.crowState === 'dive') {
    climb(CROW.strikeAlt, CROW.diveSpeed);
    towards(tgt.x, tgt.y, CROW.diveSpeed);
    if (self.alt <= CROW.strikeAlt + 4 && Math.abs(tgt.x - self.footX) < 12 && Math.abs(tgt.y - self.footY) < 10) {
      const landed = tgt.hit(self.damageNow, self.footX, self.footY, self);
      // 俯衝啄擊命中頓幀（動物 50ms）：凍在啄到的瞬間再拉高飛走
      const stopMs = landed !== false ? landHit(self, self.flipX ? -1 : 1, tgt.body, tgt.x, tgt.y - 34) : 0;
      GameEvents.of(self.scene).emit('enemy:attack', { enemyId: self.def.id, x: self.footX, y: self.footY });
      self.crowState = 'retreat';
      self.crowTimer = CROW.retreatTime - stopMs / 1000;
      if (self.scene.anims.exists(self.walkKey)) self.play(self.walkKey);
    } else if (self.alt <= CROW.strikeAlt + 1 && Math.abs(tgt.x - self.footX) > 40) {
      // 撲空：拉高重來
      self.crowState = 'retreat';
      self.crowTimer = CROW.retreatTime * 0.6;
      if (self.scene.anims.exists(self.walkKey)) self.play(self.walkKey);
    }
  } else {
    climb(CROW.cruiseAlt, 70);
    const away = self.footX < tgt.x ? -1 : 1;
    self.footX = Phaser.Math.Clamp(self.footX + away * speed * dt, 20, 1260);
    self.setFlipX(away < 0);
    if (self.crowTimer <= 0) {
      self.crowState = 'approach';
      self.crowTimer = self.attackIntervalNow;
    }
  }
  self.walkPhase += dt * 6;
  sync(self, 1, dt);
}

/** 不能越過擋路線：x 夾在 front 的外側（依進攻方向） */
export function clampFront(self: Zombie, x: number, front: number): number {
  return self.side > 0 ? Math.max(front, x) : Math.min(front, x);
}

/** tx 在擋路線內側（據點那邊）：躲在路障後面的人不會被追 */
export function behind(self: Zombie, tx: number, blockX: number): boolean {
  return (tx - blockX) * self.side < 0;
}

export function targets(_self: Zombie, ctx: ZombieContext): ZombieTarget[] {
  const pl = ctx.player;
  return [{ x: pl.x, y: pl.y, alive: pl.alive, body: pl.body, hit: ctx.hitPlayer }, ...(ctx.others ?? [])];
}

/** 擋路線外側、仇恨範圍內最近的目標；沒有就回傳 null */
export function pickTarget(self: Zombie, ctx: ZombieContext): ZombieTarget | null {
  const list = targets(self, ctx);
  let best: ZombieTarget | null = null;
  // 探索戰鬥會把 aggroRange 設很大；屍犬本來就看得比較遠
  let bestD = Math.max(ctx.aggroRange ?? 0, self.spec.body === 'dog' ? POUNCE.aggro : AGGRO_RANGE);
  for (const t of list) {
    if (!t.alive || behind(self, t.x, ctx.blockX)) continue;
    const d = Math.hypot(t.x - self.footX, (t.y - self.footY) * 1.6) * (t.lure ?? 1);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

/** 最近的活人（不管在不在路障外），給走向路障的霧屍挑排用 */
export function nearestLiving(self: Zombie, ctx: ZombieContext): ZombieTarget | null {
  let best: ZombieTarget | null = null;
  let bestD = CHASE.laneSense;
  for (const t of targets(self, ctx)) {
    if (!t.alive) continue;
    const d = Math.abs(t.x - self.footX);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

export function cancelWindup(self: Zombie): void {
  self.atkWind = 0;
  self.atkPose = 0;
  self.atkTremble = 0;
}

/**
 * 近身攻擊：計時到了先前搖蓄力（往後仰、蹲低、低吼），前搖結束才真的出手。
 * hit 自己負責檢查人還在不在觸及範圍（退開就揮空），回傳 false = 沒打中。
 * 節奏（批次3）：蓄力慢 → 停頓抖動 → 蓄滿 → 揮擊快 → 命中頓幀 →
 * 跟隨過衝 → 收招緩出。前搖長度對齊攻擊間隔（windupLen），不改攻速。
 */
export function attack(
  self: Zombie,
  dt: number,
  hit: () => boolean | void,
  dir: number,
  cue = true,
  victim?: HitstopBody,
): void {
  if (self.atkWind > 0) {
    self.atkWind = Math.max(0, self.atkWind - dt);
    const k = 1 - self.atkWind / self.windupLen;
    // 非等速蓄力：慢仰 → 停頓微抖 → 最後蓄滿（zombieWindupPose）
    self.atkPose = zombieWindupPose(k);
    self.atkTremble = zombieWindupTremble(k, self.attackKind);
    if (self.atkWind > 0) return;
    self.atkPose = 0;
    self.atkTremble = 0;
    self.attackTimer = 0;
    const landed = hit();
    GameEvents.of(self.scene).emit('enemy:attack', { enemyId: self.def.id, x: self.footX, y: self.footY });
    if (!self.proneState && self.scene.anims.exists(self.attackKey)) {
      self.play(self.attackKey);
      scaleAttackAnim(self);
    }
    if (landed !== false) {
      // 命中：頓幀凍攻擊者＋受擊者，跟隨過衝停在命中姿勢
      landHit(self, dir, victim);
    } else {
      // 揮空：照樣撲出去再收回（跟隨曲線），只是沒有頓幀
      self.startFollow(dir);
    }
    return;
  }
  self.attackTimer += dt;
  if (self.attackTimer >= self.attackIntervalNow - self.windupLen) {
    self.atkWind = self.windupLen;
    self.atkDir = dir;
    self.atkPose = 0;
    self.atkTremble = 0;
    // 蓄力起手腳下揚塵，屍群裡讀得出哪隻要出手了
    Fx.of(self.scene)?.footDust(self.footX, self.footY, dir);
    if (cue) GameEvents.of(self.scene).emit('enemy:windup', { enemyId: self.def.id, x: self.footX, y: self.footY });
  }
}

/** 職業能力與變異：再生、護理師光環 */
export function updateAbilities(self: Zombie, dt: number, ctx: ZombieContext): void {
  self.sinceHit += dt;
  if (self.spec.regen > 0 && self.sinceHit > 2 && self.hp < self.maxHp) {
    self.hp = Math.min(self.maxHp, self.hp + self.spec.regen * dt);
    if (Math.random() < dt * 3) Fx.of(self.scene)?.popText(self.footX, self.footY - 50 * self.s, '+', '#4affb0');
  }
  if (self.spec.profession.ability === 'heal_aura' && ctx.zombies) {
    self.healTimer -= dt;
    if (self.healTimer <= 0) {
      self.healTimer = HEAL_AURA.interval;
      // 只治最傷的幾隻（血量比例最低優先）：整群回血會讓護理師變成 DPS 檢查，
      // 上限後牠是「優先目標」而不是「不先殺就打不動」
      const targets = ctx.zombies
        .filter(
          (z) =>
            z !== self &&
            !z.dead &&
            z.hp < z.maxHp &&
            Math.hypot(z.footX - self.footX, (z.footY - self.footY) * 1.6) <= HEAL_AURA.radius,
        )
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.hp - b.hp)
        .slice(0, HEAL_AURA.maxTargets);
      let n = 0;
      for (const z of targets) {
        z.hp = Math.min(z.maxHp, z.hp + HEAL_AURA.amount);
        Fx.of(self.scene)?.popText(z.footX, z.footY - 52 * z.s, '+', '#7aff9a');
        n++;
      }
      if (n > 0) {
        healPulse(self);
        GameEvents.of(self.scene).emit('enemy:heal', { enemyId: self.def.id, x: self.footX, y: self.footY, targets: n });
      }
    }
  }
}

export function healPulse(self: Zombie): void {
  const ring = self.scene.add
    .ellipse(self.footX, self.footY, 8, 4)
    .setStrokeStyle(1, 0x7aff9a, 0.8)
    .setDepth(self.depth - 0.02);
  self.scene.tweens.add({
    targets: ring,
    width: HEAL_AURA.radius * 2,
    height: HEAL_AURA.radius * 1.25,
    alpha: 0,
    duration: 500,
    onComplete: () => ring.destroy(),
  });
}

/** 被打飛／高速滑行時撞到路徑上的霧屍：對方被撞歪、小硬直，最多撞倒 BOWL_MAX 隻 */
export function bowl(self: Zombie, ctx: ZombieContext): void {
  if (!ctx.zombies || self.bowled.size >= BOWL_MAX) return;
  const dir = Math.sign(self.knockVX) || 1;
  for (const o of ctx.zombies) {
    if (o === self || o.dead || o.airborne || self.bowled.has(o) || o.spec.body === 'crow') continue;
    const dx = (o.footX - self.footX) * dir;
    if (dx < -2 || dx > 12 * Math.max(self.s, o.s) || Math.abs(o.footY - self.footY) > 7) continue;
    self.bowled.add(o);
    o.bowled.add(self);
    const dmg = Math.min(4, o.hp - 1);
    o.takeDamage(Math.max(0, dmg), 30 * dir, { dirX: dir, type: 'blunt' });
    o.stagger(0.45);
    o.hitShake(70, 1);
    Fx.of(self.scene)?.meleeImpact(o.footX - dir * 4, o.footY - 26 * o.s, dir, 'blunt', o.footY);
    self.knockVX *= 0.8;
    if (self.bowled.size >= BOWL_MAX) break;
  }
}
