// 探索關卡布置：背景前景、序章關卡、隊員與霧屍生成、提示、行走／戰鬥關。
import Phaser from 'phaser';
import {
  CHAR_DISPLAY,
  GAME_HEIGHT,
  GAME_WIDTH,
  GROUND_Y,
  LANE_BOTTOM,
  LANE_TOP,
  SINGLE_LANE_Y,
  clampLaneY,
  depthForY,
} from '../../config';
import { AudioManager } from '../../audio/AudioManager';
import { civilianTexture, ensureCrewTexture } from '../../art/CrewArt';
import { stripArms } from '../../art/WeaponArt';
import { COMPANION_ROLES } from '../../data/companions';
import { WALK } from '../../data/explore';
import { Zombie } from '../../entities/Zombie';
import { GameState } from '../../state/GameState';
import { prewarmLooks, spawnEnemy } from '../../systems/ZombieFactory';
import { PROFESSIONS } from '../../data/zombies';
import { pixelText } from '../../utils/text';
import { TutorialQueue } from '../../ui/TutorialQueue';
import { propKey } from '../../art/PropArt';
import { fieldScenery } from '../../scenery/locations';
import type { PlacedProp } from '../../scenery/SceneryBuilder';
import type { PrologueStage, StageHint } from '../../data/prologue';
import type { ExploreFieldScene } from '../ExploreFieldScene';
import { SINGLE_DEPTH_SHIFT } from './shared';

/** 場景：依區域與事件擺出對應的環境（停車場有車、倉庫有貨架、公車頂有倖存者…） */
export function drawBackdrop(self: ExploreFieldScene): void {
  const keep: [number, number][] = [[0, 110]];
  if (self.spec.goal === 'reach' && !self.room) keep.push([self.exitX - 50, self.worldW]);
  const before = self.children.list.length;
  self.scenery = fieldScenery(self, self.exp.zone.id, self.eventId, self.worldW, keep, self.spec.walk ? WALK.extras : 4, self.room ? 0 : 1);
  if (self.single) {
    compressDepth(self, before);
    clearLane(self);
    drawForeground(self);
  }
  if (self.spec.walk) drawWalkSign(self);
  // 出口（潛入目標）：一扇亮著綠光的門。室內關卡（self.room）的出入口由房間自己畫（room.ts drawPassage），
  // 這裡再畫就會在房間最右邊多一扇走不出去的假出口
  else if (self.spec.goal === 'reach' && !self.room) {
    const y = self.groundY + 1;
    // 頂樓的樓梯間小屋本身就有門
    if (self.stage?.id !== 'roof') self.add.image(self.exitX, y, propKey('door'), 1).setOrigin(0.5, 1).setDepth(5);
    const glow = self.add.rectangle(self.exitX, y - 24, 30, 52, 0x9ad17a, 0.14).setDepth(6);
    self.tweens.add({ targets: glow, alpha: 0.03, duration: 700, yoyo: true, repeat: -1 });
    pixelText(self, self.exitX, y - 58, self.stage?.exitLabel ?? '出口', 8, '#9ad17a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
  }
  // 序章：牆上漆著樓層的大字
  if (self.stage && self.stage.id !== 'roof') {
    // 漆在綠色牆裙上（鏡頭拉近後上方會被 HUD 擋住）
    pixelText(self, 30, self.groundY - 17, self.stage.floor, 14, '#d8d0b8').setOrigin(0.5).setDepth(-50).setAlpha(0.6);
  }
}

/** 單軸：背景整片往下推，擺件跟著移（貼牆的跟牆走、地上的排到走道正後方） */
export function compressDepth(self: ExploreFieldScene, from: number): void {
  const dy = SINGLE_DEPTH_SHIFT;
  const list = self.children.list;
  for (let i = from; i < list.length; i++) {
    const o = list[i] as Phaser.GameObjects.GameObject & { y?: number };
    if (typeof o.y === 'number') o.y += dy;
  }
  for (const pr of self.scenery.props) {
    if (pr.wall) pr.y += dy;
    // 地上的擺件：排在牆腳和走道之間那一窄條
    else pr.y = Math.min(SINGLE_LANE_Y - 8, Math.max(self.groundY + 14, pr.y + dy));
  }
}

/**
 * 單軸的近景：走道前方一排暗色剪影（課桌椅、欄杆、雜物），比走道捲得快一點，
 * 畫在角色腳下方，不擋身體。
 */
export function drawForeground(self: ExploreFieldScene): void {
  const key = `fg-${self.eventId ?? self.exp.zone.id}-${Math.floor(Math.random() * 1e9)}`;
  const sf = 1.18;
  const w = Math.ceil(self.worldW * sf + GAME_WIDTH);
  const top = SINGLE_LANE_Y + 22;
  const h = GAME_HEIGHT - top;
  const g = self.make.graphics({}, false);
  g.fillStyle(0x07080a, 1).fillRect(0, 14, w, h);
  g.fillStyle(0x07080a, 0.6).fillRect(0, 10, w, 4);
  const indoor = self.scenery.setting === 'int';
  for (let x = self.rng.int(0, 60); x < w; x += self.rng.int(70, 150)) {
    const kind = self.rng.int(0, 2);
    if (indoor) {
      if (kind === 0) {
        // 課桌（桌面＋桌腳）
        g.fillStyle(0x0c0e11, 1).fillRect(x, 0, 46, 5).fillRect(x + 4, 5, 4, 14).fillRect(x + 38, 5, 4, 14);
      } else if (kind === 1) {
        // 椅背
        g.fillStyle(0x0c0e11, 1).fillRect(x, 2, 22, 4).fillRect(x + 2, 6, 3, 12).fillRect(x + 17, 6, 3, 12);
      } else {
        // 倒下的紙箱、書包
        g.fillStyle(0x0b0c0e, 1).fillRect(x, 6, 30, 10);
      }
    } else if (kind === 0) {
      // 欄杆柱
      g.fillStyle(0x0c0e11, 1).fillRect(x, -6, 5, 22).fillRect(x - 30, -4, 70, 3);
    } else if (kind === 1) {
      // 垃圾袋
      g.fillStyle(0x0b0c0e, 1).fillEllipse(x + 14, 12, 34, 20);
    } else {
      // 路緣、碎石
      g.fillStyle(0x0c0e11, 1).fillRect(x, 8, 52, 8);
    }
  }
  g.generateTexture(key, w, h + 6);
  g.destroy();
  self.add.image(0, top - 6, key).setOrigin(0).setScrollFactor(sf, 1).setDepth(depthForY(GAME_HEIGHT) + 5);
  self.events.once(Phaser.Scenes.Events.SHUTDOWN, () => self.textures.exists(key) && self.textures.remove(key));
}

/**
 * 單軸：走道那條線上不能有擋路的東西（不然只能左右走會被卡死）。
 * 擋在線上的道具挪到後排；線本身畫一條淡淡的磨損路面，讓人一眼看出只走這條。
 */
export function clearLane(self: ExploreFieldScene): void {
  for (const pr of self.scenery.props) {
    if (pr.wall) continue;
    if (Math.abs(pr.y - SINGLE_LANE_Y) < 8) pr.y = SINGLE_LANE_Y - 8;
  }
  const g = self.add.graphics().setDepth(2);
  g.fillStyle(0x000000, 0.16).fillRect(0, SINGLE_LANE_Y - 6, self.worldW, 12);
  g.fillStyle(0xffffff, 0.04).fillRect(0, SINGLE_LANE_Y - 6, self.worldW, 1);
}

/** 沿街前進的終點：下一站的路牌，閃著「！」 */
export function drawWalkSign(self: ExploreFieldScene): void {
  const x = self.exitX;
  const y = SINGLE_LANE_Y;
  const g = self.add.graphics().setDepth(depthForY(y) - 1);
  g.fillStyle(0x120f0d).fillRect(x - 2, y - 74, 5, 74);
  g.fillStyle(0x5a5e66).fillRect(x - 1, y - 73, 3, 73);
  g.fillStyle(0x120f0d).fillRect(x - 28, y - 92, 56, 22);
  g.fillStyle(0x2e6b3a).fillRect(x - 27, y - 91, 54, 20);
  g.fillStyle(0x4c9a5a).fillRect(x - 27, y - 91, 54, 1);
  pixelText(self, x, y - 81, self.spec.exitLabel ?? '下一站', 8, '#ffffff').setOrigin(0.5).setDepth(70);
  const bang = pixelText(self, x, y - 106, '！', 12, '#ffd24a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
  self.tweens.add({ targets: bang, y: y - 110, duration: 450, yoyo: true, repeat: -1 });
  const glow = self.add.rectangle(x, y - 40, 40, 80, 0xffd24a, 0.08).setDepth(6);
  self.tweens.add({ targets: glow, alpha: 0.02, duration: 700, yoyo: true, repeat: -1 });
}

/** 場景佈置裡標記成「保護目標」的擺件（公車、避難所的門） */
export function protectPiece(self: ExploreFieldScene): PlacedProp | undefined {
  return self.scenery.props.find((p) => p.role === 'protect');
}

export function spawnFollowers(self: ExploreFieldScene): void {
  // 出生錯開站位（P1-8）：兩名隊員一前一後錯開 36px、上下錯開，不再疊在主角身後同一點。
  // 單軸模式 y 會被夾回同一條線，oy 改當視覺縱深偏移（updateFollowers 處理），
  // 邏輯位置（被打、開槍距離）仍在線上，玩法不變。
  const offsets = [
    { ox: -38, oy: -15 },
    { ox: -74, oy: 13 },
  ];
  self.exp.squad.forEach((m, i) => {
    if ((self.exp.crewHp.get(m.id) ?? 0) <= 0) return;
    const key = ensureCrewTexture(self, m) ?? 'player';
    const o = offsets[i % offsets.length];
    const x = Math.max(32, self.player.footX + o.ox);
    const y = clampLaneY(self.player.footY + o.oy);
    const img = self.add.image(x, y, key, 0).setOrigin(0.5, 63 / 64);
    // 同 Companion 顯示放大（P1-5）：56/61 × 個人高矮 × CHAR_DISPLAY
    const hMul = Math.min(1.12, Math.max(0.9, m.look?.build.h ?? 1));
    img.setScale((56 / 61) * hMul * CHAR_DISPLAY);
    if (key === 'player') img.setTint(COMPANION_ROLES[m.role].tint);
    self.followers.push({ m, img, ox: o.ox, oy: o.oy, x, y, cd: 1 + i * 0.4, down: false });
  });
}

/** 依區域權重挑敵人：還沒解鎖的不出；潛入只挑人形（動物不會乖乖站崗） */
export function pickProfession(self: ExploreFieldScene, humansOnly: boolean): string {
  const z = self.exp.zone.zombies;
  const day = GameState.data.day;
  const ids = Object.keys(z).filter((id) => {
    const p = PROFESSIONS[id];
    return p && p.unlockDay <= day && (!humansOnly || (p.body ?? 'human') === 'human');
  });
  return self.rng.weighted(ids, (k) => z[k]) ?? 'basic';
}

/** 生一隻（屍犬、屍鴉成群出現）；回傳第一隻 */
export function makeZombie(self: ExploreFieldScene, x: number, y: number, humansOnly = false): Zombie {
  const id = pickProfession(self, humansOnly);
  const n = humansOnly ? 1 : (PROFESSIONS[id]?.pack ?? 1);
  const day = GameState.data.day;
  let first: Zombie | null = null;
  for (let i = 0; i < n; i++) {
    const z = spawnEnemy(self, id, x + i * 14 * Math.sign(x - self.player.footX || 1), clampLaneY(y + self.rng.int(-14, 14) * (i ? 1 : 0)), { day });
    self.zombies.push(z);
    first ??= z;
  }
  return first!;
}

/** 指定職業的霧屍（序章的位置、種類都是設計好的） */
export function placeZombie(self: ExploreFieldScene, id: string, x: number, y: number): Zombie {
  const z = spawnEnemy(self, id, x, clampLaneY(y), { day: 1 });
  self.zombies.push(z);
  return z;
}

export function setupStage(self: ExploreFieldScene, st: PrologueStage): void {
  const y = self.single ? SINGLE_LANE_Y : (LANE_TOP + LANE_BOTTOM) / 2;
  prewarmLooks(self, [...new Set([...(st.zombies ?? []), ...(st.sleepers ?? [])].map((z) => z.id).concat(st.reinforce?.ids ?? []))]);
  if (self.spec.mode === 'stealth') {
    self.player.speedMul = 0.75;
    for (const [x, w] of st.shadows ?? []) {
      const r = new Phaser.Geom.Rectangle(x, LANE_TOP - 6, w, LANE_BOTTOM - LANE_TOP + 12);
      self.shadows.push(r);
      self.add.rectangle(r.x, r.y, r.width, r.height, 0x000000, 0.42).setOrigin(0).setDepth(9);
    }
    for (const s of st.sleepers ?? []) {
      const z = placeZombie(self, s.id, s.x, y);
      const dir = s.facing ?? 1;
      z.setFlipX(dir < 0);
      const range = s.patrol ?? 0;
      const icon = pixelText(self, s.x, y - 70, '', 10, '#ffd24a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
      const cone = self.add.graphics().setDepth(8);
      // 站崗不動的：只會停下來轉頭
      self.sleepers.push({ z, minX: s.x - range, maxX: s.x + range, dir, pause: range ? self.rng.float(0.5, 2) : self.rng.float(2.5, 4), alert: 0, icon, cone });
    }
  } else {
    for (const s of st.zombies ?? []) {
      const z = placeZombie(self, s.id, s.x, y);
      z.setFlipX(s.x > self.player.footX);
    }
  }
  if (st.reinforce) {
    self.toSpawn = st.reinforce.count;
    self.spawnEvery = st.reinforce.every;
    self.spawnTimer = st.reinforce.delay ?? st.reinforce.every;
  }
}

/** 教學提示：符合條件的第一次進佇列，一次一件事、做到才進下一條 */
export function fireHints(self: ExploreFieldScene, match: (w: StageHint['when']) => boolean): void {
  const st = self.stage;
  if (!st) return;
  for (const h of st.hints) {
    if (self.hintsShown.has(h) || !match(h.when)) continue;
    self.hintsShown.add(h);
    TutorialQueue.of(self).enqueue({
      id: `${st.id}-${st.hints.indexOf(h)}`,
      text: self.sys.game.device.input.touch ? h.touch ?? h.text : h.text,
      until: h.until,
    });
    AudioManager.ui('confirm');
  }
}

export function updateHints(self: ExploreFieldScene): void {
  if (!self.stage) return;
  const p = self.player;
  const grabbed = !!self.heroSys.hud()?.grabbed;
  fireHints(self, (w) => {
    if (w === 'grab') return grabbed;
    if (w === 'kill') return self.kills > 0;
    if (w === 'alert') return self.alerted && self.spec.mode === 'stealth';
    if (typeof w === 'object' && 'x' in w) return p.footX >= w.x;
    if (typeof w === 'object' && 'seconds' in w) return self.elapsed >= w.seconds;
    return false;
  });
}

/**
 * 沿街前進：霧屍零星站在前方的街上，走近了才撲過來（WALK.wakeRange）。
 * 噪音大的時候，背後還會再跟上來幾隻。
 */
export function setupWalk(self: ExploreFieldScene, count: number): void {
  const from = 360;
  const to = self.exitX - 120;
  for (let i = 0; i < count; i++) {
    const x = from + ((to - from) * (i + 0.5)) / count + self.rng.int(-40, 40);
    makeZombie(self, x, SINGLE_LANE_Y);
  }
  self.toSpawn = Math.floor(self.exp.noise / 40);
  self.spawnEvery = 9;
  self.spawnTimer = 6;
}

export function setupFight(self: ExploreFieldScene, count: number): void {
  const spec = self.spec;
  if (spec.walk) return setupWalk(self, count);
  const first = Math.ceil(count / 2);
  for (let i = 0; i < first; i++) {
    const right = i % 3 !== 2;
    const x = right ? self.rng.int(420, self.worldW - 30) : self.rng.int(-30, 10);
    makeZombie(self, x, self.rng.int(LANE_TOP, LANE_BOTTOM));
  }
  self.toSpawn = count - first;
  if (spec.goal === 'survive' || spec.goal === 'protect') {
    // 限時：源源不絕
    const secs = spec.seconds ?? 25;
    self.toSpawn = Math.round(count * 1.6);
    self.spawnEvery = secs / (self.toSpawn + 2);
  } else self.spawnEvery = 2.2;
  self.spawnTimer = self.spawnEvery;
  if (spec.goal === 'protect') {
    // 保護目標：場景有指定（公車頂上的人、避難所的門）就用它，否則是站在路中間的倖存者
    const piece = protectPiece(self);
    const x = piece?.x ?? 300;
    const y = piece && !piece.wall ? piece.y + 2 : piece ? LANE_TOP + 4 : (LANE_TOP + LANE_BOTTOM) / 2;
    const door = piece?.id === 'barricadedoor';
    // 站在公車頂：畫在車頂上，霧屍圍在車邊抓
    const standY = piece?.id === 'bus' ? piece.y - 104 : y;
    // 倖存者：隨機一位新風格平民（和隊員同一套 128 底圖）；底圖缺的時候才退回染色的舊主角圖
    const civ = door ? null : civilianTexture(self, 'explore', 'medic', (Math.random() * 1e9) >>> 0, spec.npcBase);
    const civKey = civ ? stripArms(self, civ) ?? civ : 'player';
    const img = door
      ? self.add.image(x, GROUND_Y + 1, propKey('barricadedoor')).setOrigin(0.5, 1).setDepth(6)
      : self.add.image(x, standY, civKey, 0).setOrigin(0.5, 63 / 64).setFlipX(true).setDepth(depthForY(y) + 1);
    if (!door && civKey === 'player') img.setTint(0xd8c090);
    if (!door) self.fx.attachShadow(img as unknown as Phaser.GameObjects.Sprite, 20);
    if (piece?.id === 'bus') self.tweens.add({ targets: img, y: standY - 2, duration: 300, yoyo: true, repeat: -1 });
    const top = door ? GROUND_Y - 92 : standY - 70;
    const label = pixelText(self, x, top, door ? '避難所的門' : '倖存者', 8, '#ffd24a').setOrigin(0.5).setDepth(70);
    label.setStroke('#000000', 3);
    self.add.rectangle(x - 16, top + 10, 32, 4, 0x000000).setDepth(70);
    const bar = self.add.rectangle(x - 15, top + 11, 30, 2, 0x9ad17a).setOrigin(0, 0.5).setDepth(71);
    bar.setX(x - 15);
    self.survivor = {
      img,
      hp: 120,
      maxHp: 120,
      x,
      y,
      bar: (r) => {
        bar.width = 30 * Math.max(0, r);
      },
    };
    self.player.footX = piece?.id === 'bus' ? x - 210 : x - 50;
  }
}

export function spawnEdge(self: ExploreFieldScene): void {
  // 室內：有門的話，霧屍有時候破門而出（封住的門不會）
  const doors = self.props.spawnDoors().filter((d) => Math.abs(d.x - self.player.footX) > 90);
  const ids = self.stage?.reinforce?.ids;
  const spawn = (x: number, y: number) => {
    if (ids) self.awake.add(placeZombie(self, self.rng.pick(ids), x, y));
    else makeZombie(self, x, y);
  };
  if (doors.length && self.rng.chance(self.stage ? 0.8 : 0.45)) {
    const at = self.props.burstDoor(self.rng.pick(doors));
    spawn(at.x, at.y);
    return;
  }
  // 序章的走廊：門都封住了，就從身後的樓梯追下來
  if (self.stage && self.stage.spec.goal === 'reach') {
    spawn(Math.max(-30, self.cameras.main.scrollX - 24), self.rng.int(LANE_TOP, LANE_BOTTOM));
    return;
  }
  const cam = self.cameras.main;
  const left = self.rng.chance(self.stage ? 0.5 : 0.35);
  const x = left ? Math.max(-30, cam.scrollX - 24) : Math.min(self.worldW + 30, cam.scrollX + GAME_WIDTH + 24);
  spawn(x, self.rng.int(LANE_TOP, LANE_BOTTOM));
}
