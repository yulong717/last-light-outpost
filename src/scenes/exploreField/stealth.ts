// 探索潛行：睡著的霧屍巡邏、視野、暗殺與警報。
import Phaser from 'phaser';
import { LANE_BOTTOM, LANE_TOP } from '../../config';
import { AudioManager } from '../../audio/AudioManager';
import { Zombie } from '../../entities/Zombie';
import { GameEvents } from '../../systems/GameEvents';
import { pixelText } from '../../utils/text';
import { PROP_TUNING } from '../../data/scenery';
import { LIGHT } from '../../data/light';
import type { ExploreFieldScene } from '../ExploreFieldScene';
import { fireHints, makeZombie } from './setup';
import { isHiding, roomBright, roomLures } from './room';
import { KNOCKOUT, type Sleeper, TAKEDOWN_X, TAKEDOWN_Y, VISION, VISION_DY } from './shared';
import { TutorialQueue } from '../../ui/TutorialQueue';

/** 序章：還沒醒的霧屍在原地晃，主角走近才撲過來 */
export function dormant(self: ExploreFieldScene, z: Zombie): boolean {
  const st = self.stage;
  if (!st?.wakeRange || self.awake.has(z)) return false;
  if (Math.abs(z.footX - self.player.footX) <= st.wakeRange || z.hp < z.maxHp) {
    self.awake.add(z);
    return false;
  }
  return true;
}

export function setupStealth(self: ExploreFieldScene, count: number): void {
  // 潛行：腳步放輕，走得比較慢
  self.player.speedMul = 0.75;
  // 陰影區：躲在裡面比較不容易被看到
  for (let i = 0; i < 4; i++) {
    const x = 160 + i * 190 + self.rng.int(-30, 30);
    const w = self.rng.int(60, 90);
    const r = new Phaser.Geom.Rectangle(x, LANE_TOP - 6, w, LANE_BOTTOM - LANE_TOP + 12);
    self.shadows.push(r);
    self.add.rectangle(r.x, r.y, r.width, r.height, 0x000000, 0.42).setOrigin(0).setDepth(9);
  }
  const span = (self.exitX - 80 - 220) / Math.max(1, count);
  // 白天戶外：霧屍怕光，一半躲在陰影裡（只在陰影裡來回）
  const sunny = !!self.light && !self.light.indoor && self.light.level(0, LANE_TOP + 40, false) >= LIGHT.strong;
  const shade = sunny ? Phaser.Utils.Array.Shuffle(self.shadows.slice()) : [];
  for (let i = 0; i < count; i++) {
    const hide = i % 2 === 0 ? shade.pop() : undefined;
    const x = hide ? hide.centerX : 220 + span * (i + 0.5) + self.rng.int(-20, 20);
    const y = self.rng.int(LANE_TOP + 6, LANE_BOTTOM - 6);
    const z = makeZombie(self, x, y, true);
    const range = hide ? Math.max(0, hide.width / 2 - 10) : self.rng.int(20, 70);
    const dir = self.rng.chance(0.5) ? 1 : -1;
    z.setFlipX(dir < 0);
    const icon = pixelText(self, x, y - 70, '', 10, '#ffd24a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
    const cone = self.add.graphics().setDepth(8);
    self.sleepers.push({ z, minX: x - range, maxX: x + range, dir, pause: self.rng.float(0, 2), alert: 0, icon, cone });
  }
}

export function inShadow(self: ExploreFieldScene, x: number, y: number): boolean {
  return self.shadows.some((r) => r.contains(x, y));
}

export function updateSleepers(self: ExploreFieldScene, dt: number): void {
  const p = self.player;
  const range = VISION * self.exp.stealthMul();
  const inCloset = isHiding(self);
  const hidden = inCloset || inShadow(self, p.footX, p.footY) || self.props.isHidden(p.footX, p.footY);
  const lit = !hidden && ((self.room ? roomBright(self) : self.props.isLit(p.footX, p.footY)) || !!self.light?.flashOn);
  const dark = self.props.powerOff ? PROP_TUNING.stealthDark : 1;
  self.hiddenHint.setVisible(p.alive && (hidden || lit)).setText(inCloset ? '躲藏中' : hidden ? '隱蔽中' : '燈光下！').setColor(hidden ? '#9ad17a' : '#ffd24a');
  self.hiddenHint.setPosition(p.footX, p.footY - 62);
  const alarms = [...self.props.alarms(), ...roomLures(self)];
  let best: Sleeper | null = null;
  for (const s of self.sleepers) {
    const z = s.z;
    if (z.dead) {
      s.icon.destroy();
      s.cone.destroy();
      continue;
    }
    // 被空手撞昏：站著不動、看不到人，醒來時有點警覺
    if (s.out) {
      s.out = Math.max(0, s.out - dt);
      z.idle(0);
      s.cone.clear();
      s.icon.setPosition(z.footX, z.footY - 64 * z.def.scale!).setText(s.out > 0 ? '昏' : '').setColor('#b8c0c8').setScale(1);
      if (s.out <= 0) s.alert = KNOCKOUT.wakeAlert;
      continue;
    }
    // 車子警報：附近巡邏的霧屍被吸過去，之後就在車旁邊晃
    const near = alarms.find((a) => Math.abs(a.x - z.footX) < PROP_TUNING.car.lureRange * 0.6);
    if (near) {
      s.minX = near.x - 24;
      s.maxX = near.x + 24;
      s.alert = Math.max(0, s.alert - dt * 0.8);
      const dir = near.x > z.footX ? 1 : -1;
      if (Math.abs(near.x - z.footX) > 20) {
        s.dir = dir;
        s.pause = 0;
        z.footX += dir * 30 * dt;
        z.footY += Phaser.Math.Clamp(near.y + 6 - z.footY, -20 * dt, 20 * dt);
        z.setFlipX(dir < 0);
        z.idle(dt);
        s.icon.setPosition(z.footX, z.footY - 64 * z.def.scale!).setText('♪').setColor('#90caf9').setScale(1);
        s.cone.clear();
        continue;
      }
    }
    // 巡邏
    if (s.pause > 0) {
      s.pause -= dt;
      if (s.pause <= 0 && self.rng.chance(0.5)) s.dir = s.dir === 1 ? -1 : 1;
    } else if (self.light?.avoids(z.footX, z.footX + s.dir * 10, z.footY)) {
      // 怕光：不走進強光，回頭
      s.dir = s.dir === 1 ? -1 : 1;
      s.pause = self.rng.float(0.6, 1.4);
    } else {
      z.footX += s.dir * 14 * (self.light?.speedMul(z.footX, z.footY) ?? 1) * dt;
      if (z.footX < s.minX || z.footX > s.maxX) {
        z.footX = Phaser.Math.Clamp(z.footX, s.minX, s.maxX);
        s.dir = s.dir === 1 ? -1 : 1;
        s.pause = self.rng.float(1, 2.6);
      } else if (self.rng.chance(dt * 0.15)) s.pause = self.rng.float(0.8, 2);
    }
    z.setFlipX(s.dir < 0);
    z.idle(s.pause > 0 ? 0 : dt);

    // 視野
    const dx = p.footX - z.footX;
    const dy = Math.abs(p.footY - z.footY);
    const ahead = dx * s.dir > 0;
    // 霧屍在強光裡看不清、在暗處看得遠；主角比牠亮很多（或開手電筒）就很好認
    const zr = range * (self.light?.visionMul(z.footX, z.footY) ?? 1);
    const exposed = !hidden && (lit || !!self.light?.playerExposed(z.footX, z.footY));
    const light = (exposed ? (self.light?.flashOn ? LIGHT.flashlight.detectMul : PROP_TUNING.stealthLit) : 1) * dark;
    let rate = 0;
    if (p.alive && ahead && Math.abs(dx) < zr && dy < VISION_DY) {
      rate = (0.5 + (1 - Math.abs(dx) / zr) * 1.8) * light;
      if (hidden) rate *= 0.3;
      if (inCloset) rate = 0;
      if (p.moveFactor > 0.7) rate *= 1.3;
    } else if (!inCloset && Math.hypot(dx, dy * 1.6) < 26 && p.moveFactor > 0.3) {
      // 貼太近、腳步太大聲也會被聽到
      rate = 0.7;
    }
    s.alert = rate > 0 ? Math.min(1, s.alert + rate * dt) : Math.max(0, s.alert - 0.35 * dt);
    s.icon.setPosition(z.footX, z.footY - 64 * z.def.scale!).setText(s.alert > 0.05 ? '?' : '');
    s.icon.setColor(s.alert > 0.6 ? '#ff6b6b' : '#ffd24a').setScale(0.8 + s.alert * 0.6);
    // 視野錐（地面上的淡色扇形）
    s.cone.clear();
    s.cone.fillStyle(s.alert > 0.5 ? 0xff6b6b : 0xfff3a0, 0.07 + s.alert * 0.12);
    s.cone.fillTriangle(z.footX, z.footY, z.footX + s.dir * zr, z.footY - VISION_DY, z.footX + s.dir * zr, z.footY + VISION_DY);
    if (s.alert >= 1) {
      raiseAlarm(self, z);
      return;
    }
    // 背後暗殺
    const behind = !inCloset && !s.dazed && dx * s.dir < 0 && Math.abs(dx) < TAKEDOWN_X && dy < TAKEDOWN_Y;
    if (behind && p.alive) best = s;
  }
  self.sleepers = self.sleepers.filter((s) => !s.z.dead);
  self.takedownHint.setVisible(!!best);
  if (best) {
    self.takedownHint.setPosition(best.z.footX, best.z.footY - 78);
    const st = self.input2.state;
    // 近戰模式下點畫面（攻擊鍵）也能暗殺
    if (st.meleePressed || (self.melee.stance && st.firePressed)) {
      takedown(self, best);
      st.meleePressed = false;
      st.meleeHeld = false;
      st.firePressed = false;
      st.fireHeld = false;
    }
  }
}

export function takedown(self: ExploreFieldScene, s: Sleeper): void {
  TutorialQueue.of(self).notify('takedown');
  const z = s.z;
  self.player.facing = z.footX > self.player.footX ? 1 : -1;
  if (self.melee.def.id === 'fists') return knockOut(self, s);
  self.player.playStab();
  AudioManager.play('melee_slash', { volume: 0.6 });
  // 安靜的一刀：不會吵醒其他霧屍
  if (z.takeDamage(99999, 0, { dirX: self.player.facing, type: 'slash' })) self.kills++;
  self.fx.blood(z.footX, z.footY - 30, self.player.facing, z.footY, 8, 0.6);
  self.fx.mist(z.footX, z.footY - 30, self.player.facing, 0.35, 0.8);
  self.camFeel.addTrauma(0.1);
}

/** 空手背後偷襲：殺不死，撞昏幾秒讓你溜過去；每隻只能撞一次 */
function knockOut(self: ExploreFieldScene, s: Sleeper): void {
  const z = s.z;
  s.out = KNOCKOUT.secs;
  s.dazed = true;
  s.alert = 0;
  AudioManager.play('melee_blunt', { volume: 0.45 });
  z.hitShake(160, 3);
  self.player.push(self.player.facing * 30);
  self.camFeel.addTrauma(0.06);
  self.fx.popText(z.footX, z.footY - 80, `撞昏 ${KNOCKOUT.secs} 秒`, '#c8e6c9');
}

/** 被發現了：所有霧屍醒來，變成戰鬥 */
export function raiseAlarm(self: ExploreFieldScene, by?: Zombie): void {
  if (self.alerted) return;
  self.alerted = true;
  self.player.speedMul = 1;
  for (const s of self.sleepers) {
    s.icon.destroy();
    s.cone.destroy();
  }
  self.sleepers = [];
  self.takedownHint.setVisible(false);
  if (by) {
    self.fx.popText(by.footX, by.footY - 70, '！', '#ff6b6b');
    GameEvents.of(self).emit('enemy:groan', { enemyId: by.def.id, x: by.footX, y: by.footY });
  }
  AudioManager.play('wave_horn', { volume: 0.6 });
  self.exp.addNoise(15);
  self.goalText.setText(self.room ? '被發現了！打倒牠們，或找地方躲起來' : self.stage ? '被發現了！衝到樓梯口' : '被發現了！殺光牠們，或衝到出口').setColor('#ff8a80');
  fireHints(self, (w) => w === 'alert');
}
