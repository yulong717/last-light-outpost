// 防守場景背景、手持武器骨架與射擊回饋。
import Phaser from 'phaser';
import { GAME_HEIGHT, GROUND_Y, LANE_BOTTOM, LANE_TOP, WORLD_WIDTH } from '../../config';
import { drawFloorsStructure, drawHouseStructure } from '../../scenery/FloorsStructure';
import { DUAL } from '../../data/buildings';
import type { FirearmDef } from '../../data/weapons';
import { FEEL } from '../../feel/FeelConfig';
import { rumble } from '../../feel/Haptics';
import { GameEvents } from '../../systems/GameEvents';
import { GameState, carriedGuns } from '../../state/GameState';
import { outpostScenery } from '../../scenery/locations';
import type { DefenseScene } from '../DefenseScene';
import { onBurst } from './field';
import { BASE_X } from './shared';
import { pixelText } from '../../utils/text';

/** 戰場：依選擇的據點地圖畫出街口／加油站／校園，再擺上油桶、車、木箱 */
export function drawBackdrop(self: DefenseScene): void {
  self.scenery = outpostScenery(self, GameState.data.outpostMap, WORLD_WIDTH, GameState.data.day);
  // 多樓層據點：三層樓的剖面、樓梯、鷹架（樓梯間就是據點本體）
  if (self.floors) {
    if (self.floors.look === 'house') drawHouseStructure(self, self.floors, BASE_X);
    else drawFloorsStructure(self, self.floors, BASE_X, WORLD_WIDTH);
    return;
  }
  // 雙面據點：小店畫在背景立面上（SceneryBuilder 的 islandshop），門口鋪一塊地墊標出「據點」範圍
  if (self.dual) {
    const c = DUAL.center;
    const h = DUAL.storeHalf;
    self.add.rectangle(c - h, LANE_TOP - 8, h * 2, LANE_BOTTOM - LANE_TOP + 16, 0xf0e8a0, 0.06).setOrigin(0).setDepth(1);
    for (const x of [c - h, c + h - 2]) self.add.rectangle(x, LANE_TOP - 8, 2, LANE_BOTTOM - LANE_TOP + 16, 0xe0d890, 0.25).setOrigin(0).setDepth(1);
    return;
  }
  // 據點外牆與射擊平台（整條地面帶都被外牆擋住）
  // P1-7：補材質與招牌——磚紋、鐵捲門、直式「據點」招牌、塗鴉與污漬，不是一整片灰
  const wall = self.add.graphics().setDepth(2);
  const top = GROUND_Y - 84;
  wall.fillStyle(0x454c58, 1).fillRect(0, top, BASE_X, GAME_HEIGHT - top);
  // 磚紋：橫縫＋錯開的直縫，右側壓暗（左上光）
  for (let y = top + 8; y < GAME_HEIGHT; y += 8) {
    wall.fillStyle(0x333a44, 0.9).fillRect(0, y, BASE_X, 1);
    const off = ((y - top) / 8) % 2 ? 6 : 14;
    for (let x = off; x < BASE_X; x += 16) wall.fillStyle(0x333a44, 0.7).fillRect(x, y - 7, 1, 7);
  }
  wall.fillStyle(0x59626f, 1).fillRect(0, top, BASE_X, 3); // 牆頂壓條
  wall.fillStyle(0x7d8794, 1).fillRect(0, top, BASE_X, 1);
  wall.fillStyle(0x2c323c, 0.85).fillRect(BASE_X - 7, top, 7, GAME_HEIGHT - top); // 右側陰影欄
  // 鐵捲門（下半）：橫條紋＋門框＋把手
  const doorY = GROUND_Y + 34;
  wall.fillStyle(0x22262e, 1).fillRect(3, doorY - 2, BASE_X - 13, GAME_HEIGHT - doorY + 2);
  for (let y = doorY; y < GAME_HEIGHT - 4; y += 5) {
    wall.fillStyle(0x4c545f, 1).fillRect(5, y, BASE_X - 17, 3);
    wall.fillStyle(0x646e7a, 1).fillRect(5, y, BASE_X - 17, 1);
  }
  wall.fillStyle(0x191d24, 1).fillRect(12, GAME_HEIGHT - 26, 10, 3); // 門把
  // 塗鴉與污漬
  wall.fillStyle(0xb8402e, 0.75).fillRect(4, top + 52, 16, 3).fillRect(4, top + 57, 10, 3);
  wall.fillStyle(0x2c323c, 0.5).fillRect(26, top + 30, 5, 34).fillRect(8, top + 96, 4, 26);
  // 直式招牌：紅底白字「據點」
  wall.fillStyle(0x1c1c1c, 1).fillRect(6, top + 8, 20, 40);
  wall.fillStyle(0xa02824, 1).fillRect(7, top + 9, 18, 38);
  wall.fillStyle(0xd84a3a, 1).fillRect(7, top + 9, 18, 2);
  pixelText(self, 16, top + 28, '據\n點', 11, '#f4ecd8').setOrigin(0.5).setDepth(3).setLineSpacing(2);
  self.add.rectangle(BASE_X, GROUND_Y, 6, GAME_HEIGHT - GROUND_Y, 0x555d6b).setOrigin(0).setDepth(2);
  self.add.rectangle(BASE_X, GROUND_Y, 2, GAME_HEIGHT - GROUND_Y, 0x78828e).setOrigin(0).setDepth(2);
}

/** 主角的武器姿勢：從肩膀指向瞄準點，角度限制在面向的前方 ±70° */
export function updateRig(self: DefenseScene, dt: number, aimX: number, aimY: number): void {
  const p = self.player;
  const sx = p.footX + 3 * p.facing;
  const sy = p.footY - 35;
  let a = Math.atan2(aimY - sy, aimX - sx);
  const lim = Phaser.Math.DegToRad(70);
  if (p.facing > 0) a = Phaser.Math.Clamp(a, -lim, lim);
  else {
    const rel = Phaser.Math.Angle.Wrap(a - Math.PI);
    a = Math.PI + Phaser.Math.Clamp(rel, -lim, lim);
  }
  // 沒有槍（阿凱開局）就不畫槍，近戰武器照樣畫
  const armed = self.weapons ? !self.weapons.unarmed : carriedGuns(GameState.data.armory).length > 0;
  self.rig.setVisible(p.alive && armed && !p.holstered);
  p.syncGun(self.rig, armed, self.weapons?.active.def.cls, a);
  // 頓幀：攻擊者定格（姿勢＋火光停留），不更新 rig；背景／UI／特效照常
  if (p.frozen) return;
  self.rig.update(dt, { footX: p.footX, footY: p.footY, facing: p.facing, aim: a, bob: p.bob, leanX: p.meleeLeanX, depth: p.sprite.depth, shoulder: p.shoulderLift });
}

/** 換彈、上膛的動作跟著武器系統的事件走 */
export function wireRig(self: DefenseScene): void {
  const bus = GameEvents.of(self);
  const shellKey = (id: string) => {
    const a = self.weapons?.active.def;
    if (!a || a.id !== id) return 'shell_pistol';
    return a.ammo === '12ga' ? 'shell_12ga' : a.ammo === '556' || a.ammo === '762' ? 'shell_rifle' : 'shell_pistol';
  };
  bus.on('player:reload-start', (e) => self.rig.startReload(e.duration, !!e.empty));
  bus.on('player:reload-round', (e) => self.rig.roundIn(!!e.clip));
  bus.on('player:reload-cancel', () => self.rig.endReload());
  bus.on('player:reload-end', () => self.rig.endReload());
  bus.on('player:rack', () => self.rig.rack());
  bus.on('player:cycle', (e) => {
    self.rig.cycle(e.delay);
    // 泵動／栓動：拉的時候彈殼才跳出來
    self.time.delayedCall((e.delay + 0.12) * 1000, () => {
      const ej = self.rig.eject;
      self.fx.ejectShell(ej.x, ej.y, self.player.footY + 2, self.player.facing, shellKey(e.weaponId));
    });
  });
}

/**
 * 把遊戲事件接到畫面回饋上。音效、NPC 等其他系統也用同樣方式訂閱 GameEvents。
 */
export function wireFeedback(self: DefenseScene): void {
  const bus = GameEvents.of(self);
  bus.on('enemy:burst', (e) => onBurst(self, e));
  bus.on('enemy:hit', (e) => self.crosshair.hit(e.killed ? 'kill' : (e.armored ?? 0) >= 0.25 ? 'armor' : e.headshot ? 'headshot' : 'hit'));
  bus.on('player:hurt', (e) => {
    const h = FEEL.hurt;
    const strength = Math.min(1, e.amount / 15);
    self.camFeel.addTrauma(h.trauma * (0.6 + 0.4 * strength));
    self.screenFx.hurt(strength);
    self.fx.freeze(h.hitStop, [self.player]); // 受擊頓幀只凍玩家，背景／敵人照常
    rumble(90, 0.5 + 0.5 * strength);
  });
  bus.on('player:death', () => {
    self.camFeel.addTrauma(0.8);
    rumble(300, 1);
  });
  bus.on('base:hit', () => self.camFeel.addTrauma(0.22));
  bus.on('barricade:hit', () => self.camFeel.addTrauma(0.05));
  bus.on('player:heartbeat', () => rumble(30, 0.25));
}

/** 開槍回饋：鏡頭後頓、震動、槍口閃光照亮、拋殼、槍口煙、後座力 */
export function playShotFeedback(self: DefenseScene, x: number, y: number, angle: number): void {
  const def: FirearmDef = self.weapons.active.def;
  // 開槍不晃鏡頭（全畫面晃動刺眼又暈）；後座力表現在槍和人身上
  self.crosshair.fired();
  self.fx.muzzleLight(x, y, def.pellets > 1 ? 1.3 : 1);
  if (def.selfKnockback > 0) self.player.push(-Math.cos(angle) * def.selfKnockback);
  if (def.rumbleMs > 0) rumble(def.rumbleMs, 0.6);
  // 拋殼 + 槍口煙（程式化粒子，見 src/fx/Fx.ts）
  // 左輪、雙管換彈時才退殼；泵動／栓動拉槓時才拋殼
  if (def.cls !== 'revolver' && def.id !== 'coach' && !def.cycleSound) {
    const ej = self.rig.eject;
    const key = def.ammo === '12ga' ? 'shell_12ga' : def.ammo === '556' || def.ammo === '762' ? 'shell_rifle' : 'shell_pistol';
    self.fx.ejectShell(ej.x, ej.y, self.player.footY + 2, self.player.facing, key);
  }
  self.fx.muzzleSmoke(x, y, angle);
}
