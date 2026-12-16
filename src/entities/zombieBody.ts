// 霧屍身體狀態：受傷、護甲減傷、斷肢、倒地爬行、擊飛與動畫幀同步。
import Phaser from 'phaser';
import { depthForY } from '../config';
import { BURST, ENRAGE, GORE, PRONE } from '../data/zombies';
import { Fx } from '../fx/Fx';
import { GEAR_TEXTURE, PRONE_FRAMES, REACT_FRAMES, zombieAnchor } from '../art/ZombieComposer';
import { zombieSeqs } from '../art/frameAnim';
import { canDismember, crawlInfoOf, goreParts } from '../art/ZombieGore';
import { GameEvents } from '../systems/GameEvents';
import { armorAfter } from '../combat/Damage';
import type { HitInfo, Zombie } from './Zombie';
import { KNOCK_SLIDE_DECAY, LAUNCH, REACT } from './zombieTuning';
import { ZOMBIE_WINDUP_POSE } from './zombieAttackFeel';
import { cancelWindup} from './zombieAI';

export function restoreTint(self: Zombie): void {
  const t = self.dashState === 'windup' ? 0xff9a8a : self.enraged ? ENRAGE.tint : (self.spec.tint ?? self.def.tint);
  if (t) self.setTint(t);
  else self.clearTint();
  if (self.hat) {
    if (self.spec.hatTint) self.hat.setTint(self.spec.hatTint);
    else self.hat.clearTint();
  }
}

/** 頭頂在世界座標的位置（跟著影格、翻轉、縮放與搖晃）；倒地影格回傳 null */
export function headPoint(self: Zombie): { x: number; y: number } | null {
  if (self.spec.body !== 'human') {
    // 動物：判定框上緣、偏向頭的那一側
    const r = self.getHitRect();
    return { x: r.centerX + (self.flipX ? -1 : 1) * r.width * 0.3, y: r.y };
  }
  // 趴著：頭在前面貼地，頭飾先藏起來（起身後再出現）
  if (self.proneState) return null;
  const a = self.legLost
    ? (crawlInfoOf(self.texture.key)?.head[Number(self.frame.name)] ?? null)
    : (zombieAnchor(self.base, Number(self.frame.name)) ?? (self.anims.isPlaying ? null : self.base.anchors[0]));
  if (!a) return null;
  const ox = self.originX * self.frame.width;
  const oy = self.originY * self.frame.height;
  let lx = (a.x + 0.5 - ox) * self.scaleX;
  if (self.flipX) lx = -lx;
  const ly = (a.y - oy) * self.scaleY;
  const r = self.rotation;
  return { x: self.x + lx * Math.cos(r) - ly * Math.sin(r), y: self.y + lx * Math.sin(r) + ly * Math.cos(r) };
}

/** 頭飾、變異標記跟著頭走 */
export function syncGear(self: Zombie): void {
  const hp = headPoint(self);
  if (self.hat) {
    if (hp) {
      const ox = self.hat.getData('ox') as number;
      const oy = self.hat.getData('oy') as number;
      // char168 新頭較小（4.5 頭身）：帽子縮到 0.78 寬、往臉側挪 1.5、抬高 2，
      // 不再像蘑菇蓋住整顆頭（舊錨點是照 3.5 頭身舊底圖量的）
      const facing = self.flipX ? -1 : 1;
      self.hat
        .setVisible(true)
        .setFlipX(self.flipX)
        .setOrigin(self.flipX ? 1 - ox : ox, oy)
        .setPosition(hp.x + facing * 1.5 * self.s, hp.y - 2 * self.s)
        .setScale(self.scaleX * 0.78, self.scaleY * 0.85)
        .setRotation(self.rotation)
        .setDepth(self.depth + 0.001);
    } else self.hat.setVisible(false);
  }
  if (self.healMark) {
    // 綠十字壓在頭飾／變異標記上方，輕輕脈動；趴著時貼回身體上方
    const bob = Math.sin(self.scene.time.now / 280) * 1.5;
    const px = hp ? hp.x : self.footX;
    const py = (hp ? hp.y - (self.hat ? 19 : 15) * self.s : self.footY - 26 * self.s) + bob;
    const pulse = 1 + 0.12 * Math.sin(self.scene.time.now / 280);
    self.healMark.setPosition(px, py).setScale(pulse).setDepth(self.depth + 0.003).setVisible(!self.dead);
  }
  if (self.mark && hp) {
    const bob = Math.sin(self.walkPhase * 0.7) * 1;
    const pulse = self.spec.burst === 'small' ? 1 + 0.25 * Math.abs(Math.sin(self.scene.time.now / 160)) : 1;
    self.mark
      .setPosition(hp.x, hp.y - (self.hat ? 10 : 7) * self.s + bob)
      .setScale(pulse)
      .setDepth(self.depth + 0.002);
  }
}

/**
 * 擺位與程式化動態：走路時上下顛簸＋前後搖晃，停下時身體微微起伏，
 * 再疊上被打中的後仰。有影格動畫時只留很小的搖晃，避免和步伐打架。
 */
export function sync(self: Zombie, walking: number, dt = 0): void {
  // 攻擊前搖蓄力：往後拉（幅度依體型，巨屍拉最遠）＋停頓段抖動
  const pose = ZOMBIE_WINDUP_POSE[self.attackKind];
  self.x = self.footX + self.lunge - self.atkDir * pose.pull * self.atkPose * self.s;
  if (self.atkPose > 0 && self.atkTremble > 0) {
    const now = self.scene.game.loop.time;
    self.x += (Math.floor(now / 30) % 2 ? 1 : -1) * self.atkTremble;
  }
  if (self.spec.body === 'crow') {
    // 飛行：位置在空中，地上留一個隨高度變小的影子；畫在地面角色之上
    self.y = self.footY - self.alt + Math.sin(self.walkPhase * 2) * 1.5;
    self.angle = self.hitLean;
    self.setDepth(depthForY(self.footY) + 25);
    const k = Phaser.Math.Clamp(1 - self.alt / 120, 0.3, 1);
    self.crowShadow?.setPosition(self.footX, self.footY).setScale(k).setDepth(depthForY(self.footY) - 0.5);
    syncGear(self);
    return;
  }
  const now = self.scene.game.loop.time;
  if (now < self.shakeUntil) self.x += (Math.floor(now / 25) % 2 ? 1 : -1) * self.shakeAmp;
  if (self.legLost || self.proneState) {
    // 爬行：沒有走路顛簸；兩格依爬的節奏交替（撐起來的那格往前拖）；趴姿的影格由 applyReactFrame 決定
    self.y = self.footY;
    self.angle = 0;
    if (self.legLost && walking && !self.anims.isPlaying) {
      // 趴姿爬行貼圖 8 格逐格（舊的暫代貼圖 2 格）
      if (self.texture.has('7')) self.setFrame(Math.floor(((((self.walkPhase / (Math.PI * 2)) % 1) + 1) % 1) * 8) % 8);
      else if (self.texture.has('3')) self.setFrame(Math.floor(((((self.walkPhase / (Math.PI * 2)) % 1) + 1) % 1) * 4) % 4);
      else self.setFrame(Math.sin(self.walkPhase) > 0 ? 1 : 0);
    }
  } else if (self.airborne || self.lift > 0) {
    self.y = self.footY - self.lift;
    self.angle = self.hitLean;
  } else if (walking) {
    // 12 格走路影格已含身體起伏，程式浮動／搖晃只留一點點
    self.y = self.footY - Math.abs(Math.sin(self.walkPhase)) * self.s * 0.35;
    self.angle = Math.sin(self.walkPhase) * (self.anims.isPlaying ? 0.6 : 4) + self.hitLean;
  } else {
    self.y = self.footY;
    self.angle = Math.sin((self.walkPhase += dt * 3)) * 0.8 + self.hitLean;
  }
  // 前搖後仰＋蹲低蓄力（疊在其他姿勢上；受擊影格會蓋掉，那時本來就被打斷）
  if (self.atkPose > 0) {
    self.angle -= self.atkDir * pose.lean * self.atkPose;
    self.y += pose.crouch * self.atkPose * self.s;
  }
  self.setDepth(depthForY(self.footY));
  applyReactFrame(self);
  syncGear(self);
}

export function applyReactFrame(self: Zombie): void {
  if (!self.hasReact) return;
  let f = -1;
  if (self.proneState) f = proneFrame(self);
  else if (self.airborne) f = self.bouncing ? REACT_FRAMES.bounce : self.liftVy < 0 ? REACT_FRAMES.rise : REACT_FRAMES.fall;
  else if (self.downed) {
    const g = zombieSeqs(36).getup;
    const k = 1 - self.stunTimer / REACT.getup;
    f = k < 0 ? REACT_FRAMES.down : g[Math.min(g.length - 1, Math.floor(Math.max(0, k) * g.length))];
  } else if (self.hitT > 0) {
    const h = zombieSeqs(36).hit;
    const k = 1 - self.hitT / REACT.hit;
    f = h[Math.min(h.length - 1, Math.floor(Math.max(0, k) * h.length))];
  }
  if (f >= 0) {
    if (self.anims.isPlaying) self.anims.pause();
    self.setFrame(f);
    // 動作影格本身就是姿勢，不再疊程式搖晃
    self.angle = 0;
  } else if (self.reactFrame >= 0) {
    // 動作播完：回到原本的動畫
    if (self.anims.currentAnim) self.anims.play(self.anims.currentAnim.key, true);
    else self.setFrame(0);
  }
  self.reactFrame = f;
}

export function startProneGetup(self: Zombie): void {
  self.proneState = 'getup';
  self.proneT = self.proneLen = PRONE.getup;
  cancelWindup(self);
}

/** 撲倒、起身這兩段不能動也不能打：回傳 true 代表這一幀到此為止 */
export function updateProne(self: Zombie, dt: number): boolean {
  self.proneT -= dt;
  if (self.proneState === 'crawl') {
    // 爬行中被打出硬直：照一般硬直處理（不計爬行時間）
    if (self.stunTimer <= 0 && self.proneT <= 0) startProneGetup(self);
    else return false;
  }
  if (self.proneT > 0) {
    self.attackTimer = 0;
    sync(self, 0, dt);
    return true;
  }
  if (self.proneState === 'fall') {
    // 著地：揚塵，開始趴著爬
    Fx.of(self.scene)?.dust(self.footX, self.footY, 5);
    self.proneState = 'crawl';
    self.proneT = self.proneLen = Phaser.Math.FloatBetween(PRONE.crawl[0], PRONE.crawl[1]);
    sync(self, 0, dt);
    return true;
  }
  // 起身完成：回到走路
  self.proneState = null;
  self.reactFrame = -1;
  if (self.scene.anims.exists(self.walkKey)) self.play({ key: self.walkKey, startFrame: 0 });
  return false;
}

/** 趴姿目前該顯示的影格 */
export function proneFrame(self: Zombie): number {
  const k = 1 - self.proneT / Math.max(0.01, self.proneLen);
  const seqs = zombieSeqs(36);
  if (self.proneState === 'fall') return seqs.proneDeath[Math.min(seqs.proneDeath.length - 1, Math.floor(Math.max(0, k) * seqs.proneDeath.length))];
  if (self.proneState === 'getup') return seqs.proneGetup[Math.min(seqs.proneGetup.length - 1, Math.floor(Math.max(0, k) * seqs.proneGetup.length))];
  // 爬行：8 格逐格伸手、拖身體；停著（攻擊、硬直）時停在伸手那格
  const c = seqs.crawl;
  const ph = ((self.walkPhase / (Math.PI * 2)) % 1 + 1) % 1;
  return c[Math.floor(ph * c.length) % c.length];
}

/** 趴著時頭的位置（爆頭碎片從這裡噴；頭在前面貼地） */
export function proneHeadPoint(self: Zombie): { x: number; y: number } {
  const b = self.base.proneHeads?.[Number(self.frame.name)];
  const F = self.base.size;
  const hx = b ? (b.x0 + b.x1) / 2 : F * 0.75;
  const hy = b ? (b.y0 + b.y1) / 2 : self.base.foot - 6;
  let lx = (hx - self.originX * F) * self.scaleX;
  if (self.flipX) lx = -lx;
  return { x: self.x + lx, y: self.y + (hy - self.originY * F) * self.scaleY };
}

/**
 * 護甲結算：回傳實際扣血量。爆頭打頭盔、打身體打防彈背心，再套天生減傷（消防衣、硬皮）。
 * 減傷用 src/combat/Damage.ts 的 armorAfter()：護甲 × 傷害類型係數 − 穿甲
 * （霰彈對護甲最無力、鈍器與爆炸無視部分護甲）。被吸收的傷害扣在裝備耐久上，歸零就壞掉。
 */
export function mitigate(self: Zombie, amount: number, info: HitInfo): number {
  const pen = info.penetration ?? 0;
  const blast = info.type === 'blast';
  const bus = GameEvents.of(self.scene);
  const fx = Fx.of(self.scene);
  const dir = Math.sign(info.dirX ?? 1) || 1;
  let dmg = amount;
  self.lastArmorRatio = 0;
  if (info.headshot && !blast && self.helmet) {
    const piece = self.helmet;
    const a = armorAfter(piece.armor, info.type, pen);
    const absorbed = dmg * a;
    dmg -= absorbed;
    // 鈍擊特別容易把頭盔敲飛
    piece.hp -= absorbed * (info.type === 'blunt' ? 2 : 1) + 1;
    const hp = headPoint(self) ?? { x: self.footX, y: self.footY - 50 * self.s };
    fx?.sparks(hp.x, hp.y + 3, info.dirX ?? 1, self.footY, 5);
    if (a > 0) fx?.armorMark(hp.x, hp.y + 3);
    const broke = piece.hp <= 0;
    if (broke) {
      knockOffHat(self, dir, 1.2);
      fx?.popText(hp.x, hp.y - 14, '頭盔飛了', '#b8bec8');
    }
    bus.emit('enemy:armor', { enemyId: self.def.id, x: hp.x, y: hp.y, part: 'helmet', broke, ratio: a });
  } else if (!info.headshot || blast) {
    const hadVest = !!self.vest;
    if (self.vest) {
      const piece = self.vest;
      const a = armorAfter(piece.armor, info.type, pen);
      const absorbed = dmg * a;
      dmg -= absorbed;
      piece.hp -= absorbed;
      const broke = piece.hp <= 0;
      if (broke) {
        self.vest = null;
        // 破甲：一大把火花＋身體被震一下，聲音在 enemy:armor 那邊加重
        fx?.sparks(self.footX, self.footY - 30 * self.s, info.dirX ?? 1, self.footY, 12);
        fx?.dust(self.footX, self.footY, 3);
        self.hitShake(140, 3);
      }
      if (a > 0) {
        fx?.sparks(self.footX, self.footY - 30 * self.s, info.dirX ?? 1, self.footY, 3);
        fx?.armorMark(self.footX, self.footY - 30 * self.s);
        if (broke) fx?.popText(self.footX, self.footY - 52 * self.s, '防彈衣破了', '#b8bec8');
        bus.emit('enemy:armor', { enemyId: self.def.id, x: self.footX, y: self.footY - 30 * self.s, part: 'vest', broke, ratio: a });
      }
    }
    const body = armorAfter(self.spec.bodyArmor, info.type, pen);
    if (body > 0 && !hadVest) {
      // 天生減傷（消防衣／硬皮）以前完全沒回饋：一樣給灰標記＋護甲聲（音調低一點）
      fx?.armorMark(self.footX, self.footY - 30 * self.s);
      bus.emit('enemy:armor', { enemyId: self.def.id, x: self.footX, y: self.footY - 30 * self.s, part: 'body', broke: false, ratio: body });
    }
    dmg *= 1 - body;
  }
  self.lastArmorRatio = amount > 0 ? Math.max(0, Math.min(1, 1 - dmg / amount)) : 0;
  return dmg;
}

/** 頭飾飛走（頭盔被打爆，或死亡時掉落） */
export function knockOffHat(self: Zombie, dir: number, power = 1): void {
  if (!self.hat) return;
  const fx = Fx.of(self.scene);
  const hp = headPoint(self) ?? { x: self.footX, y: self.footY - 50 * self.s };
  if (fx) {
    fx.fling(GEAR_TEXTURE, self.spec.hat, hp.x, hp.y - 2, dir, self.footY + Phaser.Math.Between(-3, 3), {
      scale: self.displayScale,
      tint: self.spec.hatTint,
      flipX: self.flipX,
      power,
    });
  }
  self.hat.destroy();
  self.hat = null;
  self.helmet = null;
}

export function takeDamage(self: Zombie, amount: number, knockback: number, info: HitInfo = {}): boolean {
  if (self.dead) return false;
  const dealt = mitigate(self, amount, info);
  self.hp -= dealt;
  self.sinceHit = 0;
  // 擊退：小的當下推開；大的（鈍器）先推一截、剩下的滑出去，看得到被打飛
  const kb = knockback * (1 - self.spec.knockbackResist) * Math.sign(info.dirX ?? 1);
  // 大的擊退整段用滑的：卡肉時原地抖，停頓結束才飛出去（街機的打法）
  if (Math.abs(kb) > 12) self.knockVX += kb * KNOCK_SLIDE_DECAY;
  else self.footX += kb;
  self.x = self.footX;
  const fx = Fx.of(self.scene);
  if (self.hp <= 0) {
    self.dead = true;
    const dir = (info.dirX ?? 1) >= 0 ? 1 : -1;
    // 爆頭：頭整個炸開；近戰重擊殺掉也有機會
    const human = self.spec.body === 'human';
    const explode = human && (!!info.headshot || (!!info.heavy && Math.random() < GORE.heavyHeadBurst));
    const parts = explode ? goreParts(self.scene, self.baseKey) : null;
    GameEvents.of(self.scene).emit('enemy:death', { enemyId: self.def.id, x: self.footX, y: self.footY, headshot: !!info.headshot, explode });
    // 倒下時頭飾一定掉
    knockOffHat(self, dir, info.headshot ? 1.3 : 0.7);
    self.mark?.destroy();
    self.mark = null;
    self.healMark?.destroy();
    self.healMark = null;
    self.alertIcon?.destroy();
    self.alertIcon = null;
    self.dashLine?.destroy();
    self.dashLine = null;
    if (self.spec.burst) {
      const b = BURST[self.spec.burst];
      fx?.burst(self.footX, self.footY - 24 * self.s, self.footY, b.radius);
      GameEvents.of(self.scene).emit('enemy:burst', {
        enemyId: self.def.id,
        x: self.footX,
        y: self.footY,
        radius: b.radius,
        damage: b.damage,
      });
    }
    restoreTint(self);
    self.y = self.footY;
    if (fx && self.spec.body === 'crow') {
      // 屍鴉：從空中墜落，落地躺著
      fx.fling(self.texture.key, '6', self.x, self.y, dir, self.footY, { scale: self.displayScale, flipX: self.flipX, power: 0.25 });
      fx.blood(self.x, self.y, dir, self.footY, 6, 0.6);
      self.destroy();
    } else if (fx && self.spec.body !== 'human') {
      // 屍犬、屍熊：身體是橫的，一律播倒地影格
      fx.fall(self, { dir, headshot: false, deathAnim: `${self.def.texture}_death`, forceAnim: true });
      self.destroy();
    } else if (fx && self.proneState) {
      // 趴著被打死：原地癱平（撲倒到一半的直接用趴地那格）
      if (self.proneState === 'fall' || self.proneState === 'getup') self.setFrame(PRONE_FRAMES.down);
      const hb = self.base.proneHeads?.[Number(self.frame.name)];
      const hp = proneHeadPoint(self);
      fx.fall(self, {
        headX: hp.x,
        headY: hp.y,
        dir,
        headshot: explode,
        flat: { neckX: hb ? hb.x0 : Math.round(self.base.size * 0.62) },
        explode: explode ? { parts } : undefined,
      });
      self.destroy();
    } else if (fx && self.legLost) {
      // 爬行中被打死：原地癱平
      const hp = headPoint(self);
      fx.fall(self, {
        headX: hp?.x,
        headY: hp ? hp.y + 5 * self.s : undefined,
        dir,
        headshot: explode,
        flat: { neckX: crawlInfoOf(self.texture.key)?.neckX ?? 40 },
        explode: explode ? { parts } : undefined,
      });
      self.destroy();
    } else if (fx) {
      // 程式化倒地：複製當下影格成屍體，自己立刻移除
      const frame = self.frame.name;
      fx.fall(self, {
        dir,
        headshot: !!info.headshot || explode,
        explode: explode ? { parts } : undefined,
        headX: headPoint(self)?.x,
        headFrame: self.texture.has(`head_${frame}`) ? `head_${frame}` : undefined,
        neckRow: self.base.neck,
        deathAnim: `${self.def.texture}_death`,
        // 從背後打死、或腳被打中而死：往前撲倒趴著
        deathAnimFwd: self.hasProne ? `${self.def.texture}_death_fwd` : undefined,
        forward: legHit(self, info),
      });
      self.destroy();
    } else {
      self.scene.tweens.add({ targets: self, angle: 90, alpha: 0, duration: 350, onComplete: () => self.destroy() });
    }
    return true;
  }
  tryDismember(self, dealt, info);
  tryTrip(self, dealt, info);
  // 囚犯：血量過半暴走
  if (self.spec.profession.ability === 'enrage' && !self.enraged && self.hp < self.maxHp * ENRAGE.below) {
    self.enraged = true;
    // 暴走不跳字：渾身一抖、噴口血霧，顏色變紅（restoreTint）＋低吼
    self.hitShake(260, 2);
    fx?.mist(self.footX, self.footY - 40 * self.s, -(info.dirX ?? 1), 0.4, 0.9);
    GameEvents.of(self.scene).emit('enemy:enrage', { enemyId: self.def.id, x: self.footX, y: self.footY });
    if (self.anims.isPlaying) self.anims.timeScale *= ENRAGE.speedMul;
  }
  // 狂奔屍蓄力中被爆頭或重創：硬直，衝刺被打斷
  if (self.dashState === 'windup' && (info.headshot || info.heavy || dealt >= self.maxHp * 0.3)) self.stagger(0.5);
  // 受擊閃白一致化（批次3）：白閃 45ms → 轉紅 → 回正，與主角／隊員同一套；
  // 武器命中頓幀會把白閃延長到頓幀時長（flashHit 取 max，不疊加）
  self.flashHit(45);
  fx?.squash(self, self.displayScale, info.headshot ? 1.4 : 1, self.displayScale); // 受擊 squash 是短暫演出，基準寬 = 等比縮放
  if (self.hasReact && !self.airborne && !self.downed) self.hitT = REACT.hit;
  if (!self.airborne && !self.downed) self.hitLean = (info.headshot ? 12 : 7) * Math.sign(info.dirX ?? 1) * (1 - self.spec.knockbackResist * 0.5) * (self.hasReact ? 0 : 1);
  return false;
}

/** 打中的是腳（判定框下方 PRONE.legBelow 以下）；沒有打中高度的不算 */
export function legHit(self: Zombie, info: HitInfo): boolean {
  if (info.hitY === undefined || self.legLost || self.proneState) return false;
  const r = self.getHitRect();
  return (info.hitY - r.y) / r.height >= PRONE.legBelow;
}

/** 腳被打中：有機率往前絆倒、趴著爬過來（機率見 PRONE） */
export function tryTrip(self: Zombie, dealt: number, info: HitInfo): void {
  if (self.dead || self.proneState || self.airborne || self.downed || self.tripCd > 0 || !self.hasProne) return;
  if (!legHit(self, info) || dealt < self.maxHp * PRONE.tripDamage) return;
  const chance = PRONE.trip * (info.heavy ? PRONE.heavyMul : 1) * (1 - self.spec.knockbackResist);
  if (Math.random() >= chance) return;
  // 腳被打掉：上半身照原本的方向往前撲（往牠面向的那邊），被打退的力道變成往後滑一點
  const facing = self.flipX ? -1 : 1;
  const kv = self.knockVX;
  self.fallForward(facing, 0);
  self.knockVX = kv * 0.3;
}

/** 這一下有沒有把手或腳打斷（機率見 GORE） */
export function tryDismember(self: Zombie, dealt: number, info: HitInfo): void {
  if (self.dead || self.spec.body !== 'human' || self.airborne || dealt <= 0) return;
  if (self.spec.knockbackResist >= GORE.resistAbove) return;
  if (self.armLost && self.legLost) return;
  if (!canDismember(self.scene, self.baseKey)) return;
  const type = info.type ?? 'ballistic';
  let part: 'arm' | 'leg' | null;
  if (info.hitY !== undefined) {
    const r = self.getHitRect();
    const rel = (info.hitY - r.y) / r.height;
    // 爬行中整隻都很矮，打到身體就算手
    part = self.legLost || self.proneState ? (rel < 0.4 ? null : 'arm') : rel < 0.25 ? null : rel < 0.6 ? 'arm' : 'leg';
  } else part = Math.random() < (type === 'blast' ? 0.4 : 0.55) ? 'arm' : 'leg';
  if (part === 'arm' && self.armLost) part = info.hitY === undefined ? 'leg' : null;
  if (part === 'leg' && self.legLost) part = info.hitY === undefined ? 'arm' : null;
  if (!part || (part === 'arm' && self.armLost) || (part === 'leg' && self.legLost)) return;
  const base = GORE.chance[type] ?? GORE.chance.ballistic;
  const chance = Math.min(GORE.max, base * (info.gore ?? 1) * (info.heavy ? GORE.heavyMul : 1) * Phaser.Math.Clamp((dealt / self.maxHp) * 3, 0.4, 1.6));
  if (Math.random() >= chance) return;
  const dir = (info.dirX ?? 1) >= 0 ? 1 : -1;
  if (part === 'arm') self.loseArm(dir);
  else self.loseLegs(dir);
}

/** 換成斷肢版本的貼圖，動畫 key 一起換 */
export function swapTexture(self: Zombie, key: string): void {
  const frame = self.legLost ? 0 : Number(self.frame.name) || 0;
  self.walkKey = `${key}_walk`;
  self.attackKey = `${key}_attack`;
  self.anims.stop();
  self.setTexture(key, frame);
  if (!self.legLost && self.scene.anims.exists(self.walkKey)) self.play({ key: self.walkKey, startFrame: Math.min(3, frame) });
}

export function updateAir(self: Zombie, dt: number): void {
  self.liftVy += LAUNCH.gravity * dt;
  self.lift -= self.liftVy * dt;
  const dir = Math.sign(self.knockVX) || 1;
  // 空中慢慢往後倒（有擊飛影格就用影格的姿勢）
  if (!self.hasReact) self.hitLean += (dir * 80 - self.hitLean) * Math.min(1, dt * 6);
  if (self.lift > 0 || self.liftVy < 0) return;
  self.lift = 0;
  const fx = Fx.of(self.scene);
  fx?.dust(self.footX, self.footY, 6);
  if (self.bounces > 0) {
    // 落地彈一下
    self.bounces--;
    self.liftVy = -self.liftVy * LAUNCH.bounce;
    self.knockVX *= 0.6;
    self.bouncing = true;
    return;
  }
  // 倒地：躺著滑一段，倒地時間到再爬起來（硬直結束後 hitLean 回正＝爬起）
  self.airborne = false;
  self.liftVy = 0;
  self.knockVX = dir * 60;
  self.bouncing = false;
  if (self.hasReact) {
    // 躺著 → 爬起影格（硬直最後 REACT.getup 秒播爬起）
    self.hitLean = 0;
    self.downed = true;
    self.stunTimer = LAUNCH.down + REACT.getup;
  } else {
    self.hitLean = dir * 85;
    self.stunTimer = LAUNCH.down;
  }
}
