// 防守戰場：路障、隊員站位、霧屍生成與爬樓、撤退、丟雜物、爆炸。
import Phaser from 'phaser';
import { GAME_WIDTH, LANE_BOTTOM, LANE_TOP, WORLD_WIDTH, floorBand, floorOf } from '../../config';
import { DUAL } from '../../data/buildings';
import { BURST } from '../../data/zombies';
import { spawnEnemy } from '../../systems/ZombieFactory';
import { pixelText } from '../../utils/text';
import { Barricade } from '../../entities/Barricade';
import { Zombie } from '../../entities/Zombie';
import { GameState } from '../../state/GameState';
import { AMMO } from '../../data/weapons';
import { getFirearm } from '../../data/weapons';
import type { DefenseScene } from '../DefenseScene';
import { CLIMB_TIME } from './shared';
import { zombieContext } from './update';

/** 耐久比例最低的那道路障（一般據點就是主路障） */
export function weakestBarricade(self: DefenseScene): Barricade {
  let best = self.barricade;
  for (const f of self.fronts) if (f.barricade && f.barricade.hp / f.barricade.maxHp < best.hp / best.maxHp) best = f.barricade;
  return best;
}

/** 雙面據點白天：點隊員換守左邊／右邊；多樓層據點：換守哪一層 */
export function toggleCrewSide(self: DefenseScene, x: number, y: number): boolean {
  if (self.phase !== 'day') return false;
  const c = self.companions?.companionAt(x, y);
  if (!c) return false;
  if (self.floors) {
    const f = self.companions.toggleFloor(c);
    GameState.save();
    self.fx.popText(c.footX, c.footY - 64, `改守 ${self.floors.levels[f].name}`, '#fff59d');
    return true;
  }
  const side = self.companions.toggleSide(c);
  GameState.save();
  self.fx.popText(c.footX, c.footY - 64, side < 0 ? '改守左邊' : '改守右邊', '#fff59d');
  return true;
}

/** 隊員頭上的「守左／守右」小字（白天），提示可以點選換邊 */
export function showSideTags(self: DefenseScene): void {
  for (const t of self.sideTags) t.destroy();
  self.sideTags = self.companions.companions.map(() =>
    pixelText(self, 0, 0, '', 7, '#fff59d').setOrigin(0.5, 1).setDepth(150).setStroke('#000000', 3),
  );
  updateSideTags(self);
  if (self.floors) self.fx.popText(self.homeX + 160, self.floors.levels[self.floors.levels.length - 1].y - 70, '每一層都會有霧屍：點隊員切換守哪一層', '#fff59d');
  else self.fx.popText(DUAL.center, LANE_TOP - 70, '霧屍會從左右兩邊來：點隊員切換守哪一側', '#fff59d');
}

export function updateSideTags(self: DefenseScene): void {
  if (!self.sideTags.length) return;
  self.companions.companions.forEach((c, i) => {
    const t = self.sideTags[i];
    if (!t) return;
    t.setVisible(c.alive);
    const label = self.floors ? `守${self.floors.levels[self.companions.floorOf(c)].name}` : self.companions.sideOf(c) < 0 ? '◀守左' : '守右▶';
    t.setText(label).setPosition(c.footX, c.footY - 66 - (i % 2) * 10);
  });
}

/** 戰場上的物資箱：廢料，偶爾有手上槍的子彈 */
export function crateLoot(_self: DefenseScene) {
  const guns = GameState.data.armory.loadout.map((id) => getFirearm(id)).filter((d) => d && !d.infiniteReserve);
  const loot: { scrap: number; ammo?: Partial<Record<keyof typeof AMMO, number>> } = { scrap: Phaser.Math.Between(4, 10) };
  if (guns.length && Math.random() < 0.6) {
    const g = Phaser.Utils.Array.GetRandom(guns)!;
    loot.ammo = { [g.ammo]: Math.max(2, Math.round(AMMO[g.ammo].box * 0.5)) };
  }
  return loot;
}

export function spawnZombie(self: DefenseScene, id: string, atX?: number): void {
  if (self.ended) return;
  // 雙面據點：左右大致交錯，偶爾連續從同一邊來
  let side: 1 | -1 = 1;
  if (self.dual) {
    side = atX !== undefined ? (atX < DUAL.center ? -1 : 1) : self.nextSide;
    if (atX === undefined) self.nextSide = Math.random() < 0.7 ? (side > 0 ? -1 : 1) : side;
  }
  // 在鏡頭邊緣外生成，主角在據點附近時節奏不會被拉長
  const cam = self.cameras.main;
  const right = Math.min(WORLD_WIDTH, cam.scrollX + GAME_WIDTH);
  const left = Math.max(0, cam.scrollX);
  let x = atX ?? (side > 0 ? right + 20 + Phaser.Math.Between(0, 20) : left - 20 - Phaser.Math.Between(0, 20));
  let y = Phaser.Math.Between(LANE_TOP, LANE_BOTTOM);
  // 多樓層據點：照比例挑一層；有 spawnX 的那層（頂樓）是從鷹架爬上來的
  const level = self.floors && atX === undefined ? pickSpawnFloor(self, id) : -1;
  if (self.floors && level >= 0) {
    const lv = self.floors.levels[level];
    y = lv.band ? Phaser.Math.Between(lv.band[0], lv.band[1]) : lv.y + Phaser.Math.Between(-2, 2);
    if (lv.spawnX !== undefined) x = lv.spawnX;
  }
  // 職業／動物＋隨機外觀、體型、性別＋變異（見 src/systems/ZombieFactory.ts）
  const z = spawnEnemy(self, id, x, y, { day: GameState.data.day });
  z.side = side;
  z.setFlipX(side > 0);
  self.zombies.push(z);
  if (self.floors && level >= 0 && self.floors.levels[level].spawnX !== undefined) climbIn(self, z, self.floors.levels[level].name);
  const spec = z.spec;
  introduce(self, spec.profession.id);
}

/**
 * 多樓層據點：這隻霧屍從哪一層進來。狗和熊爬不了鷹架，只走一樓；
 * 烏鴉會飛，從頂樓高度飛進來，之後哪一層都能去。
 */
export function pickSpawnFloor(self: DefenseScene, id: string): number {
  const lv = self.floors!.levels;
  if (id === 'crow') return lv.length - 1;
  if (id === 'dog' || id === 'bear') return 0;
  let r = Math.random() * lv.reduce((a, l) => a + l.weight, 0);
  for (let i = 0; i < lv.length; i++) {
    r -= lv[i].weight;
    if (r <= 0) return i;
  }
  return 0;
}

/** 霧屍從鷹架翻上來：一陣灰塵，第一次出現時提示 */
export function climbIn(self: DefenseScene, z: Zombie, floorName: string): void {
  if (z.spec.body === 'crow') return;
  self.fx.dust(z.footX, z.footY, 6);
  if (self.climbHinted) return;
  self.climbHinted = true;
  self.fx.popText(z.footX - 20, z.footY - 70, `霧屍爬上${floorName}了！`, '#ff8a80');
}

/**
 * 多樓層據點：站在樓梯／爬梯上按上或下就換層（爬的時候不能開槍）。
 * 上下鍵要放開過才會再爬下一層。
 */
export function updateStairs(self: DefenseScene, dt: number, moveY: number): void {
  const fl = self.floors!;
  const p = self.player;
  if (self.climb) {
    const c = self.climb;
    c.t = Math.min(1, c.t + dt / CLIMB_TIME);
    const k = c.t < 0.5 ? 2 * c.t * c.t : 1 - Math.pow(-2 * c.t + 2, 2) / 2;
    p.placeAt(Phaser.Math.Linear(c.x0, c.x1, Math.min(1, c.t * 3)), Phaser.Math.Linear(c.y0, c.y1, k));
    if (c.t >= 1) self.climb = null;
    return;
  }
  if (Math.abs(moveY) < 0.3) self.stairReady = true;
  const stair = fl.stairs.find((s) => p.footX >= s.x0 && p.footX <= s.x1);
  if (!stair) return;
  const f = floorOf(p.footY);
  const reaches = (i: number) => i >= 0 && i < fl.levels.length && (fl.levels[i].x1 ?? WORLD_WIDTH) >= stair.x1;
  if (!self.stairHinted && p.alive) {
    self.stairHinted = true;
    self.fx.popText(p.footX, p.footY - 70, `${stair.name}：按 ▲／▼ 換樓層`, '#fff59d');
    if (self.junkLeft > 0) self.time.delayedCall(1800, () => self.fx.popText(p.footX + 60, p.footY - 70, `陽台上：瞄準樓下按近戰鍵（V）丟雜物 ×${self.junkLeft}`, '#fff59d'));
  }
  if (!self.stairReady || Math.abs(moveY) < 0.6 || !p.alive) return;
  const to = f + (moveY < 0 ? 1 : -1);
  if (!reaches(to) || !reaches(f)) return;
  // 2.5D 地面帶那層：樓梯在最裡面，要走到後牆邊才爬得上去（不然在院子裡往上走就變爬樓梯）
  const band = floorBand(f);
  if (moveY < 0 && fl.levels[f].band && band && p.footY > band[0] + 10) return;
  const toBand = fl.levels[to].band;
  self.stairReady = false;
  self.climb = { x0: p.footX, x1: Phaser.Math.Clamp(p.footX, stair.x0 + 6, stair.x1 - 6), y0: p.footY, y1: toBand ? toBand[0] + 4 : fl.levels[to].y, t: 0 };
  self.weapons.cancelReload();
  self.fx.dust(p.footX, p.footY, 3);
  self.fx.popText(p.footX, fl.levels[to].y - 64, fl.levels[to].name, '#e0e0e0');
}

/**
 * 透天厝：鐵門被撞開。全隊退到 to 那層（隊員直接傳上去，主角自己爬），
 * 之後走到樓梯的霧屍會爬上去，從樓梯口打過來。
 */
export function retreat(self: DefenseScene, to: number): void {
  if (self.retreated >= 0 || !self.floors) return;
  self.retreated = to;
  const lv = self.floors.levels[to];
  self.companions.retreatTo(to);
  self.camFeel.addTrauma(0.4);
  const t1 = pixelText(self, GAME_WIDTH / 2, 110, '鐵門被撞開了！', 14, '#ff8a80').setOrigin(0.5);
  const t2 = pixelText(self, GAME_WIDTH / 2, 130, `全員退到${lv.name}，守住樓梯口！`, 9, '#ffe0a0').setOrigin(0.5);
  for (const t of [t1, t2]) {
    t.setScrollFactor(0).setDepth(200).setStroke('#000000', 3);
    self.tweens.add({ targets: t, alpha: 0, delay: 2600, duration: 500, onComplete: () => t.destroy() });
  }
}

/** 退守後：一樓走到樓梯口的霧屍爬上去，出現在樓上的樓梯口 */
export function updateRetreat(self: DefenseScene): void {
  const fl = self.floors!;
  const stair = fl.stairs[0];
  const from = fl.levels.findIndex((l) => l.retreatTo === self.retreated);
  const up = fl.levels[self.retreated];
  for (const z of self.zombies) {
    if (z.dead || z.spec.body === 'crow' || floorOf(z.footY) !== from || z.footX > stair.x1 + 26) continue;
    z.footX = stair.x0 + 12 + Math.random() * 8;
    z.footY = up.y;
    z.laneY = up.y;
    z.side = up.from ?? 1;
    z.setFlipX(z.side > 0);
    self.fx.dust(z.footX, z.footY, 4);
  }
}

/**
 * 透天厝陽台：瞄準樓下按近戰鍵，往下丟雜物（花盆、舊電視、瓦斯爐…）。
 * 落地砸一小圈，霧屍被砸倒、硬直。丟完就變回一般近戰。回傳這一下有沒有丟。
 */
export function tryThrowJunk(self: DefenseScene, aimX: number, aimY: number, pressed: boolean): boolean {
  const fl = self.floors;
  if (!fl || self.climb) return false;
  const p = self.player;
  const here = floorOf(p.footY);
  const lv = fl.levels[here];
  if (!lv.junk || aimY < p.footY + 20) return false;
  if (self.junkLeft <= 0) {
    if (pressed) self.fx.popText(p.footX, p.footY - 64, '雜物丟完了', '#b0bec5');
    return false;
  }
  if (self.junkCd > 0) return true;
  const below = Math.max(0, fl.levels.findIndex((l) => l.band));
  const band = floorBand(below) ?? [LANE_TOP, LANE_BOTTOM];
  const tx = Phaser.Math.Clamp(aimX, p.footX - 40, p.footX + 260);
  // 準星指的是畫面上的點：丟到那一點正下方的地面（地面帶內）
  const ty = Phaser.Math.Clamp(aimY, band[0], band[1]);
  self.junkLeft--;
  self.junkCd = 0.45;
  const kinds = [
    { w: 10, h: 9, c: 0xa0522d, t: '花盆' },
    { w: 14, h: 11, c: 0x4a4e54, t: '舊電視' },
    { w: 12, h: 6, c: 0xb8bcc0, t: '瓦斯爐' },
    { w: 8, h: 12, c: 0x2a6ac8, t: '水桶' },
  ];
  const k = Phaser.Utils.Array.GetRandom(kinds);
  const obj = self.add.rectangle(p.footX + p.facing * 8, p.footY - 34, k.w, k.h, k.c).setStrokeStyle(1, 0x120d0a).setDepth(90);
  const x0 = obj.x;
  const y0 = obj.y;
  const dur = 420 + Math.abs(ty - y0) * 1.2;
  self.tweens.addCounter({
    from: 0,
    to: 1,
    duration: dur,
    onUpdate: (tw) => {
      const t = tw.getValue() ?? 0;
      obj.setPosition(Phaser.Math.Linear(x0, tx, t), Phaser.Math.Linear(y0, ty - 4, t) - Math.sin(t * Math.PI) * 30);
      obj.setAngle(t * 540 * (tx >= x0 ? 1 : -1));
    },
    onComplete: () => {
      obj.destroy();
      junkLand(self, tx, ty, k.t);
    },
  });
  self.fx.popText(p.footX, p.footY - 64, `${k.t}！×${self.junkLeft}`, '#ffe0a0');
  return true;
}

export function junkLand(self: DefenseScene, x: number, y: number, name: string): void {
  void name;
  const R = 38;
  self.fx.dust(x, y, 10);
  self.camFeel.addTrauma(0.18);
  for (const z of self.zombies) {
    if (z.dead || z.spec.body === 'crow' || Math.hypot(z.footX - x, (z.footY - y) * 1.6) > R) continue;
    if (z.takeDamage(55, 10, { dirX: Math.sign(z.footX - x) || 1, type: 'blunt' })) self.kills++;
  }
}

/** 多樓層據點：這一層的路障（沒有路障的樓層回傳 undefined） */
export function floorBarricade(self: DefenseScene, floor: number): Barricade | undefined {
  return self.fronts.find((f) => f.floor === floor)?.barricade;
}

/** 第一次遇到某個職業時，畫面上方介紹一下牠的特性 */
export function introduce(self: DefenseScene, id: string): void {
  const st = GameState.data;
  st.seenZombies ??= [];
  if (st.seenZombies.includes(id)) return;
  st.seenZombies.push(id);
  if (id === 'basic') return;
  const p = self.zombies[self.zombies.length - 1].spec.profession;
  const t1 = pixelText(self, GAME_WIDTH / 2, 62, `新威脅：${p.name}`, 10, '#ff8a6a').setOrigin(0.5);
  const t2 = pixelText(self, GAME_WIDTH / 2, 78, p.blurb, 8, '#e0e0e0').setOrigin(0.5);
  for (const t of [t1, t2]) {
    t.setScrollFactor(0).setDepth(200).setStroke('#000000', 3).setAlpha(0);
    self.tweens.add({ targets: t, alpha: 1, duration: 200, hold: 3200, yoyo: true, onComplete: () => t.destroy() });
  }
}

/** 腫脹霧屍與「爆裂」變異爆開：波及主角、夥伴、擋路線與其他霧屍（可以連鎖引爆） */
export function onBurst(self: DefenseScene, e: { x: number; y: number; radius: number; damage: number }): void {
  const inRange = (x: number, y: number) => Math.hypot(x - e.x, (y - e.y) * 1.6) <= e.radius;
  if (self.player.alive && inRange(self.player.footX, self.player.footY)) self.player.takeDamage(e.damage, e.x, e.y);
  for (const t of self.companions.targets()) if (t.alive && inRange(t.x, t.y)) t.hit(e.damage, e.x, e.y);
  for (const f of self.fronts) {
    if (f.floor !== undefined && floorOf(e.y) !== f.floor) continue;
    const ctx = zombieContext(self, f);
    if (Math.abs(e.x - ctx.blockX) <= e.radius) ctx.hitBlock(e.damage, e.y);
  }
  self.camFeel.addTrauma(0.3);
  // 連鎖引爆稍微錯開，看得出一顆接一顆
  const victims = self.zombies.filter((z) => !z.dead && inRange(z.footX, z.footY));
  self.time.delayedCall(90, () => {
    for (const z of victims) {
      if (z.dead || !z.active) continue;
      const killed = z.takeDamage(e.damage * BURST.zombieMul, 6, { dirX: Math.sign(z.footX - e.x) || 1, type: 'blast' });
      if (killed) self.kills++;
    }
  });
}
