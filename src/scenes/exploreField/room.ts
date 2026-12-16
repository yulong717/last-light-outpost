// 好運姐篇的室內房間：出入口、躲藏點、可互動物件、關卡道具、房間燈光（資料在 src/data/interiors.ts）。
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SINGLE_LANE_Y } from '../../config';
import { AudioManager } from '../../audio/AudioManager';
import { propKey } from '../../art/PropArt';
import { LIGHT } from '../../data/light';
import { INTERIOR_ITEMS, type Fixture, type InteriorRoom, type Passage } from '../../data/interiors';
import { drawLuckWreck, updateLuck } from './luck';
import { applySlotLights, drawSlot, pullSlot, updateSlots } from './slots';
import { LightField } from '../../explore/LightField';
import type { InteriorRun } from '../../explore/InteriorRun';
import { mergeLoot, describeLoot } from '../../explore/Expedition';
import { getFirearm, getMelee, gunSlot, type AmmoType } from '../../data/weapons';
import { GameState } from '../../state/GameState';
import { Announcer } from '../../ui/Announcer';
import { TutorialQueue, maybeFirstGunHint } from '../../ui/TutorialQueue';
import type { IconName } from '../../ui/theme';
import { pixelText } from '../../utils/text';
import type { ExploreFieldScene } from '../ExploreFieldScene';
import { placeZombie } from './setup';
import { finish, splitCameras } from './update';

/** InteriorScene 傳進來的房間 */
export interface RoomCtx {
  run: InteriorRun;
  room: InteriorRoom;
}

/** 頭上浮出來的「按 F」動作（取代 PropSystem 的互動） */
export interface RoomAct {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  icon: IconName;
  run: () => void;
}

/** 房間在場景上的東西 */
export interface RoomRuntime {
  /** sleepers 的索引 → 霧屍（離開時記住死活和位置） */
  zombies: { i: number; z: import('../../entities/Zombie').Zombie }[];
  fixtures: { f: Fixture; img?: Phaser.GameObjects.Image; mark?: Phaser.GameObjects.GameObject }[];
  passages: { p: Passage; img?: Phaser.GameObjects.GameObject }[];
  /** 正在響的收音機（剩幾秒） */
  radio: { x: number; t: number } | null;
  /** 躲在哪個躲藏點 */
  hiding: Fixture | null;
  /** 躲著時被追：再過幾秒霧屍放棄 */
  calm: number;
  keypad?: Phaser.GameObjects.Container;
  /** 房間背景（好運姐篇室內第 2 批）：開燈／沒電兩張，跟著燈切換 */
  bg?: { lit: Phaser.GameObjects.Image; dark: Phaser.GameObjects.Image };
  /** 好運巧合演出中（停住房間） */
  luckBusy?: boolean;
}

const NEAR = 26;
/** 收音機響幾秒 */
const RADIO_SECS = 10;
/** 被追時躲進去，霧屍多久放棄 */
const CALM_SECS = 4;
/** 躲進去時旁邊多近有霧屍就躲不了（被看著躲沒用） */
const HIDE_BLOCK = 60;
/** 推倒的貨架：倒下去砸到多遠（比架子高一點）、砸多重 */
const TOPPLE = { extra: 14, damage: 80, knock: 10, stagger: 2.5, noise: 0.5 };

function wallY(self: ExploreFieldScene): number {
  return self.groundY + 1;
}

export function setupRoom(self: ExploreFieldScene): void {
  const { run, room } = self.room!;
  self.player.speedMul = 0.75;
  const rt: RoomRuntime = { zombies: [], fixtures: [], passages: [], radio: null, hiding: null, calm: 0 };
  self.roomRt = rt;
  const mem = run.mem();
  const y = SINGLE_LANE_Y;
  room.sleepers.forEach((s, i) => {
    if (mem.dead.includes(i)) return;
    const x = mem.lured?.[i] ?? s.x;
    const z = placeZombie(self, s.id, x, y);
    const dir = s.facing ?? 1;
    z.setFlipX(dir < 0);
    const range = mem.lured?.[i] !== undefined ? 24 : s.patrol ?? 0;
    const icon = pixelText(self, x, y - 70, '', 10, '#ffd24a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
    const cone = self.add.graphics().setDepth(8);
    self.sleepers.push({ z, minX: x - range, maxX: x + range, dir, pause: range ? self.rng.float(0.5, 2) : self.rng.float(2.5, 4), alert: 0, icon, cone });
    rt.zombies.push({ i, z });
  });
  for (const p of room.passages) rt.passages.push({ p, img: drawPassage(self, p) });
  for (const f of room.fixtures) rt.fixtures.push(drawFixture(self, f));
  rt.bg = drawRoomBg(self, room);
  // 發生過的好運巧合：撞進攤位的車子還停在那
  for (const l of room.luck ?? []) if (run.isUsed(`luck:${l.id}`)) drawLuckWreck(self, l, run.mem().wrecks?.[l.id] ?? l.stopX);
  self.light = roomLight(self);
  applyLights(self);
  // 房名漆在牆上（抬高到牆面中段：不與主角頭上的「燈光下！／隱蔽中」提示重疊）
  pixelText(self, 30, self.groundY - 64, room.name, 10, '#d8d0b8').setOrigin(0, 0.5).setDepth(-50).setAlpha(0.65).setStroke('#000000', 3);
  if (room.enterText && !run.isUsed('_enter')) {
    run.use('_enter');
    Announcer.of(self).show([{ text: room.enterText, size: 8, color: '#e8e0c8' }], { key: 'room', hold: 4500 });
  }
}

/** 房間背景圖：牆底對齊 wallY，蓋住借用的室內牆與地板上緣（tools/art/ai/build_interior02.py） */
function drawRoomBg(self: ExploreFieldScene, room: InteriorRoom): RoomRuntime['bg'] {
  const lit = `scenery_lt_${room.id}_lit`;
  const dark = `scenery_lt_${room.id}_dark`;
  if (!self.textures.exists(lit) || !self.textures.exists(dark)) return undefined;
  const mk = (k: string) => self.add.image(0, wallY(self) + ROOM_BG_FLOOR, k).setOrigin(0, 1).setDepth(-58);
  return { lit: mk(lit), dark: mk(dark) };
}

/** 背景圖牆底以下還畫了幾 px 地板 */
const ROOM_BG_FLOOR = 14;

/** 燈、電力有變：道具燈、背景亮暗、電箱的樣子 */
function applyLights(self: ExploreFieldScene): void {
  const rt = self.roomRt!;
  const { run } = self.room!;
  const on = run.lit();
  self.props.setLights(on);
  rt.bg?.lit.setVisible(on);
  rt.bg?.dark.setVisible(!on);
  for (const { f, img } of rt.fixtures) {
    if (f.kind === 'fusebox' && img && img.texture.frameTotal > 2) img.setFrame(run.power ? 1 : 0);
  }
  applySlotLights(self);
}

/** 房間的燈：開燈／有電就亮，沒有就照 darkLevel（窗外透光） */
function roomLight(self: ExploreFieldScene): LightField {
  const { run, room } = self.room!;
  return new LightField(self, {
    indoor: true,
    worldW: self.worldW,
    sun: 1,
    props: self.props,
    shadows: () => self.shadows,
    player: self.player,
    battery: { get: () => self.exp.flashlight, set: (v) => (self.exp.flashlight = v) },
    ambient: () => (run.fogged(room.floor) ? Math.min(room.darkLevel ?? LIGHT.indoorDeep, 0.22) : run.lit() ? LIGHT.roomLit : room.darkLevel ?? LIGHT.indoorDeep),
  });
}

/** 有電而且燈開著：整間都算強光（霧屍慢，但你也被看得很清楚） */
export function roomBright(self: ExploreFieldScene): boolean {
  return !!self.room && self.room.run.lit();
}

// ── 畫出入口與物件 ──

function drawPassage(self: ExploreFieldScene, p: Passage): Phaser.GameObjects.GameObject | undefined {
  const y = wallY(self);
  let img: Phaser.GameObjects.GameObject | undefined;
  if (p.kind === 'path') {
    // 露天通道（夜市攤位之間）：不畫門，只有往那邊走的箭頭
    const dir = p.x < self.worldW / 2 ? '◀' : '▶';
    pixelText(self, p.x, y - 52, `${dir} ${p.label}`, 7, '#c8d0d8').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
    return undefined;
  }
  if (p.bare) {
    // 背景圖已經畫了門：不另外畫
  } else if (p.kind === 'door' || p.kind === 'exit') {
    img = self.add.image(p.x, y, propKey(p.kind === 'exit' && p.id === 'front' ? 'shutter' : 'door'), 0).setOrigin(0.5, 1).setDepth(5);
  } else if (p.kind === 'stairs') {
    // 樓梯口：一個暗暗的開口＋幾階台階
    const g = self.add.graphics().setDepth(5);
    g.fillStyle(0x07080a, 1).fillRect(p.x - 20, y - 58, 40, 58);
    g.fillStyle(0x2a2622, 1);
    for (let i = 0; i < 5; i++) g.fillRect(p.x - 18 + i * 4, y - 10 - i * 10, 36 - i * 4, 3);
    img = g;
  } else if (p.kind === 'vent') {
    const g = self.add.graphics().setDepth(5);
    const top = y - 64;
    g.fillStyle(0x1a1c1f, 1).fillRect(p.x - 14, top, 28, 18);
    g.fillStyle(0x5a5e64, 1);
    for (let i = 0; i < 4; i++) g.fillRect(p.x - 12, top + 2 + i * 4, 24, 2);
    img = g;
  }
  const color = p.kind === 'exit' ? '#9ad17a' : '#c8d0d8';
  pixelText(self, p.x, y - (p.kind === 'vent' ? 76 : 66), p.label, 7, color).setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
  return img;
}

function drawFixture(self: ExploreFieldScene, f: Fixture): RoomRuntime['fixtures'][number] {
  const { run } = self.room!;
  const y = wallY(self);
  const used = run.isUsed(f.id);
  let img: Phaser.GameObjects.Image | undefined;
  if (f.prop && self.textures.exists(propKey(f.prop))) {
    img = self.add.image(f.x, y - (f.mount ?? 0), propKey(f.prop), 0).setOrigin(0.5, 1).setDepth(f.mount ? 3 : 4);
    if (used && (f.kind === 'safe' || f.kind === 'loot') && img.texture.frameTotal > 2) img.setFrame(1);
    // 推倒過的架子：躺在地上
    if (used && f.kind === 'topple') layDown(img, run.isUsed(`${f.id}@-1`) ? -1 : 1);
  }
  let mark: Phaser.GameObjects.GameObject | undefined;
  if (f.kind === 'slot') {
    mark = drawSlot(self, f);
  } else if (f.kind === 'switch' && !img) {
    mark = self.add.rectangle(f.x, y - 40, 6, 9, 0xd8d0b8).setStrokeStyle(1, 0x2a2622).setDepth(4);
  } else if (f.kind === 'lamp') {
    // 神明燈：一小簇火光；照順序點亮的會變亮（進度記在 used 的 lamp:<seq>）
    const on = used || run.isUsed(`lamp:${f.seq}`);
    const flame = self.add.rectangle(f.x, y - 46, 7, 11, on ? 0xffd24a : 0x6a4a3a).setDepth(6);
    if (on) self.tweens.add({ targets: flame, alpha: 0.55, duration: 420, yoyo: true, repeat: -1 });
    mark = flame;
  } else if ((f.kind === 'item' || f.kind === 'gun' || f.kind === 'melee') && !used) {
    // 地上／桌上閃一下的小東西
    const s = self.add.star(f.x, y - 22, 4, 1.5, 4, 0xfff3a0).setDepth(6);
    self.tweens.add({ targets: s, alpha: 0.2, scale: 0.6, duration: 600, yoyo: true, repeat: -1 });
    mark = s;
  }
  return { f, img, mark };
}

// ── 互動 ──

export function nearestRoomAct(self: ExploreFieldScene): RoomAct | null {
  const rt = self.roomRt;
  if (!rt || !self.room) return null;
  const p = self.player;
  const y = wallY(self);
  if (rt.hiding) {
    const f = rt.hiding;
    return { x: f.x, y, w: 40, h: 50, label: '出來', icon: 'moon', run: () => unhide(self) };
  }
  let best: RoomAct | null = null;
  let bestD = NEAR;
  const consider = (x: number, act: Omit<RoomAct, 'x' | 'y'>) => {
    const d = Math.abs(p.footX - x);
    if (d < bestD) {
      bestD = d;
      best = { x, y, ...act };
    }
  };
  for (const { p: ps } of rt.passages) consider(ps.x, { w: 34, h: 58, label: passageLabel(self, ps), icon: 'base', run: () => usePassage(self, ps) });
  for (const { f } of rt.fixtures) {
    const label = fixtureLabel(self, f);
    if (!label) continue;
    consider(f.x, { w: 36, h: 44, label, icon: fixtureIcon(f), run: () => useFixture(self, f) });
  }
  return best;
}

function passageLabel(self: ExploreFieldScene, ps: Passage): string {
  const { run } = self.room!;
  if (ps.blockedAfterGoal && run.hasGoal) return `${ps.label}（被堵住了）`;
  if (ps.lock && !run.isUsed(ps.id)) return `${ps.label}（鎖著）`;
  return ps.kind === 'stairs' ? ps.label : ps.kind === 'vent' ? `爬進${ps.label}` : `往${ps.label}`;
}

function fixtureLabel(self: ExploreFieldScene, f: Fixture): string {
  const { run } = self.room!;
  const used = run.isUsed(f.id);
  switch (f.kind) {
    case 'hide':
      return f.label;
    case 'switch':
      return run.lit() ? '關燈' : '開燈';
    case 'fusebox':
      return run.power ? '' : f.label + (run.items.has(f.item ?? '') ? '（裝保險絲）' : '（跳電了）');
    case 'radio':
    case 'slot':
      return self.roomRt?.radio ? '' : f.label;
    case 'note':
    case 'divine':
      return f.label;
    case 'lamp':
      return used ? '' : f.label;
    default:
      return used ? '' : f.label;
  }
}

function fixtureIcon(f: Fixture): IconName {
  if (f.kind === 'hide') return 'moon';
  if (f.kind === 'switch' || f.kind === 'fusebox') return 'bolt';
  if (f.kind === 'radio' || f.kind === 'slot') return 'sound';
  if (f.kind === 'note' || f.kind === 'divine') return 'scope';
  if (f.kind === 'lamp') return 'bolt';
  if (f.kind === 'gun' || f.kind === 'melee') return 'gun';
  if (f.kind === 'topple') return 'fist';
  return 'scrap';
}

export function say(self: ExploreFieldScene, text: string, color = '#fff3c4', hold = 2600): void {
  Announcer.of(self).show([{ text, size: 9, color }], { key: 'room-act', panel: 'box', hold });
}

function usePassage(self: ExploreFieldScene, ps: Passage): void {
  const { run } = self.room!;
  if (ps.blockedAfterGoal && run.hasGoal) {
    AudioManager.play('barricade_hit', { volume: 0.4 });
    return say(self, ps.blockedAfterGoal, '#ff8a80');
  }
  if (ps.lock && !run.isUsed(ps.id)) {
    if (ps.lock.item && run.items.has(ps.lock.item)) {
      run.use(ps.id);
      AudioManager.play('reload_in', { semitones: 4, volume: 0.6 });
      say(self, `用${INTERIOR_ITEMS[ps.lock.item]?.name ?? '鑰匙'}打開了`, '#9ad17a');
    } else if (ps.lock.pick) {
      return pickLock(self, ps);
    } else {
      return say(self, ps.lock.text, '#ffd24a');
    }
  }
  if (ps.needGoal && !run.hasGoal) return say(self, `還不能走：${run.b.goalText}`, '#ffd24a');
  leaveVia(self, ps);
}

/** 沒有鑰匙：撬鎖（開鎖小遊戲），失敗會吵醒房間裡的霧屍 */
function pickLock(self: ExploreFieldScene, ps: Passage): void {
  const lock = ps.lock!;
  say(self, `${lock.text}・試著撬開？`, '#ffd24a', 1200);
  self.scene.pause();
  self.scene.launch('Lock', {
    spec: { model: 'door', tier: lock.pick!, prompt: `撬開「${ps.label}」的門鎖` },
    zone: self.room!.run.b.zone,
    ease: 1,
    onDone: (ok: boolean) => {
      self.scene.resume();
      if (ok) {
        self.room!.run.use(ps.id);
        say(self, '撬開了', '#9ad17a');
      } else {
        say(self, '撥片斷了……聲音太大！', '#ff8a80');
        for (const s of self.sleepers) s.alert = Math.min(1, s.alert + 0.6);
      }
    },
  });
  // Lock 在 main.ts 的場景清單排在 ExploreField 前面，不拉到最上層會被房間畫面整個蓋住（只聽得到聲音）
  self.scene.bringToTop('Lock');
}

function leaveVia(self: ExploreFieldScene, ps: Passage): void {
  AudioManager.play(ps.kind === 'vent' ? 'barricade_hit' : 'reload_in', { semitones: -4, volume: 0.4 });
  finish(self, ps.kind === 'exit' ? 'exit' : 'door', ps.id);
}

function useFixture(self: ExploreFieldScene, f: Fixture): void {
  const { run } = self.room!;
  const rt = self.roomRt!;
  switch (f.kind) {
    case 'hide':
      return hide(self, f);
    case 'switch': {
      if (!run.power) {
        AudioManager.play('reload_in', { semitones: -6, volume: 0.3 });
        return say(self, '按了沒反應：沒有電', '#90caf9');
      }
      run.mem().lightOn = !run.lit();
      TutorialQueue.of(self).notify('light');
      AudioManager.play('reload_in', { semitones: 9, volume: 0.4 });
      self.light?.refresh();
      applyLights(self);
      return say(self, run.lit() ? '燈亮了：霧屍變慢，但你也很顯眼' : '關燈了：暗處好躲，霧屍更兇', '#ffe9a0');
    }
    case 'fusebox': {
      if (!f.item || !run.items.has(f.item)) return say(self, '電箱跳電了，保險絲燒掉。找一個新的保險絲。', '#ffd24a');
      run.power = true;
      run.use(f.id);
      AudioManager.play('reload_in', { semitones: -12, volume: 0.8 });
      self.camFeel.addTrauma(0.12);
      self.light?.refresh();
      applyLights(self);
      // 機器一啟動的聲音：房間裡的霧屍警覺一下
      for (const s of self.sleepers) s.alert = Math.min(0.9, s.alert + 0.45);
      return say(self, '恢復電力！有燈的房間都亮了（機器聲吵到東西了）', '#9ad17a');
    }
    case 'radio': {
      rt.radio = { x: f.x, t: RADIO_SECS };
      AudioManager.play('reload_in', { semitones: 14, volume: 0.5 });
      self.fx.popText(f.x, wallY(self) - 50, '♪ 沙沙……', '#90caf9');
      return say(self, '收音機響了：霧屍會被聲音吸過去', '#90caf9');
    }
    case 'note':
      AudioManager.ui('confirm');
      return say(self, f.text ?? '', '#fff3c4', 7000);
    case 'item': {
      run.use(f.id);
      if (f.item) run.items.add(f.item);
      const it = f.item ? INTERIOR_ITEMS[f.item] : undefined;
      AudioManager.ui('confirm');
      rt.fixtures.find((x) => x.f === f)?.mark?.destroy();
      self.fx.popText(f.x, wallY(self) - 40, `得到 ${it?.name ?? '道具'}`, '#f5d76e');
      if (f.item === run.b.goal) goalReached(self, it?.name);
      else if (it) say(self, `${it.name}：${it.desc}`);
      return;
    }
    case 'loot': {
      run.use(f.id);
      grantLoot(self, f);
      // 打開過的樣子（有第二格的道具）
      const img = rt.fixtures.find((x) => x.f === f)?.img;
      if (img && img.texture.frameTotal > 2) img.setFrame(1);
      return;
    }
    case 'safe':
      return openKeypad(self, f);
    case 'gun':
      run.use(f.id);
      rt.fixtures.find((x) => x.f === f)?.mark?.destroy();
      return pickUpGun(self, f);
    case 'topple':
      return topple(self, f);
    case 'slot':
      return pullSlot(self, f);
    case 'melee': {
      run.use(f.id);
      rt.fixtures.find((x) => x.f === f)?.mark?.destroy();
      return pickUpMelee(self, f);
    }
    case 'divine':
      return divine(self, f);
    case 'lamp':
      return lamp(self, f);
  }
}

/** 拿到大獎：目標換成逃出去（item／melee／safe 共用） */
function goalReached(self: ExploreFieldScene, name?: string): void {
  const { run } = self.room!;
  self.goalText.setText(run.b.escapeText).setColor('#ffd24a');
  say(self, `拿到${name ?? '大獎'}了！${run.b.escapeText}`, '#f5d76e', 4200);
}

/** 撿到近戰武器（第三章武士刀）：換掉手上這把，之後章節照帶 */
function pickUpMelee(self: ExploreFieldScene, f: Fixture): void {
  const { run } = self.room!;
  const def = getMelee(f.melee ?? 'knife');
  if (!def) return;
  const a = GameState.data.armory;
  if (!a.owned.includes(def.id)) a.owned.push(def.id);
  a.melee = def.id;
  self.melee.equip(def.id);
  self.rig.setWeapon(def.id);
  if (f.give) run.items.add(f.give);
  AudioManager.play('reload_in', { semitones: 6, volume: 0.7 });
  self.fx.popText(f.x, wallY(self) - 44, `得到 ${def.name}`, '#f5d76e');
  if (f.give === run.b.goal) goalReached(self, def.name);
  else say(self, `${def.name}：按住攻擊鍵蓄力，放開一閃。子彈留給真的躲不掉的時候`, '#f5d76e', 4200);
}

/**
 * 擲筊問路（CAMPAIGNS §2.3 宮廟關）：結果照次序輪——笑筊什麼都沒有、
 * 聖筊給提示（fixture.text）並讓房裡霧屍放鬆警覺、陰筊的聲音吵到牠們。
 */
function divine(self: ExploreFieldScene, f: Fixture): void {
  const { run } = self.room!;
  const n = run.mem().used.filter((u) => u.startsWith('_divine')).length;
  run.use(`_divine${n}`);
  AudioManager.play('barricade_hit', { volume: 0.35, semitones: 8 });
  const outcome = n % 3;
  if (outcome === 0) return say(self, '笑筊。筊杯在地上轉了兩圈，神明好像在笑。', '#c8d0d8', 3200);
  if (outcome === 1) {
    for (const s of self.sleepers) s.alert = Math.max(0, s.alert - 0.5);
    return say(self, f.text ?? '聖筊！', '#f5d76e', 6500);
  }
  for (const s of self.sleepers) if (!s.z.dead) s.alert = Math.min(0.95, s.alert + 0.4);
  return say(self, '陰筊！筊杯砸在磚地上，聲音好大——有什麼被吵到了。', '#ff8a80', 3600);
}

/**
 * 順序機關（神明燈）：照 seq 點，進度記在房間 used 的 lamp:<seq>。
 * 點錯全部熄掉、出聲引警覺；全對給最後一盞的 give（後殿鑰匙）。
 */
function lamp(self: ExploreFieldScene, f: Fixture): void {
  const { run, room } = self.room!;
  const lamps = room.fixtures.filter((x) => x.kind === 'lamp');
  const litCount = lamps.filter((x) => run.isUsed(`lamp:${x.seq}`)).length;
  const refreshMarks = () => {
    for (const { f: lf, mark } of self.roomRt!.fixtures) {
      if (lf.kind !== 'lamp' || !mark) continue;
      const on = run.isUsed(lf.id) || run.isUsed(`lamp:${lf.seq}`);
      (mark as Phaser.GameObjects.Rectangle).setFillStyle(on ? 0xffd24a : 0x6a4a3a);
    }
  };
  if ((f.seq ?? 0) !== litCount + 1) {
    for (const x of lamps) run.unuse(`lamp:${x.seq}`);
    AudioManager.play('barricade_hit', { volume: 0.5, semitones: -4 });
    for (const s of self.sleepers) if (!s.z.dead) s.alert = Math.min(0.9, s.alert + 0.3);
    refreshMarks();
    return say(self, '順序錯了，神明燈全熄了……聲音還吵到了東西。', '#ff8a80', 3200);
  }
  run.use(`lamp:${f.seq}`);
  AudioManager.play('reload_in', { semitones: 10 + (f.seq ?? 0) * 2, volume: 0.5 });
  refreshMarks();
  if (litCount + 1 < lamps.length) return say(self, `${f.label.replace('點', '')}亮了（${litCount + 1}／${lamps.length}）`, '#ffe9a0', 2200);
  for (const x of lamps) run.use(x.id);
  refreshMarks();
  AudioManager.play('stinger_win', { volume: 0.6 });
  if (f.give) {
    run.items.add(f.give);
    const it = INTERIOR_ITEMS[f.give];
    self.fx.popText(f.x, wallY(self) - 64, `得到 ${it?.name ?? '道具'}！`, '#f5d76e');
    say(self, `神明燈全亮，神桌下彈出一把${it?.name ?? '鑰匙'}！`, '#f5d76e', 4200);
  }
}

/** 剩下的子彈總數（彈匣＋備彈）；空手回傳 -1 */
export function roundsLeft(self: ExploreFieldScene): number {
  const w = self.weapons;
  if (!w || w.unarmed) return -1;
  return w.active.ammo + w.reserve();
}

/** 撿到藏起來的槍：放進槍位、子彈算進備彈，馬上換成持槍（好運姐篇開局空手） */
function pickUpGun(self: ExploreFieldScene, f: Fixture): void {
  const def = getFirearm(f.gun ?? 'python');
  if (!def) return;
  const a = GameState.data.armory;
  if (!a.owned.includes(def.id)) a.owned.push(def.id);
  a[gunSlot(def)] = def.id;
  a.ammo[def.ammo] = (a.ammo[def.ammo] ?? 0) + (f.rounds ?? 0);
  self.weapons.arm(def.id);
  self.melee.unlockStance();
  self.rig.setWeapon(def.id);
  AudioManager.play('reload_in', { semitones: 0, volume: 0.7 });
  self.fx.popText(f.x, wallY(self) - 40, `得到 ${def.name}`, '#f5d76e');
  say(self, `${def.name}：裡面只剩 ${roundsLeft(self)} 發。槍聲很大，留給真的躲不掉的時候`, '#f5d76e', 4200);
  // 第一次拿槍：瞄準／換彈一次性提示（旗標存 GameState）
  maybeFirstGunHint(self);
}

/** 架子躺下來的樣子：以底邊中點轉 90 度，再往上提半個寬度貼回地面 */
function layDown(img: Phaser.GameObjects.Image, dir: number): void {
  img.setAngle(90 * dir).setY(img.y - img.displayWidth / 2);
}

/** 推倒貨架：往面向的方向倒，砸到的霧屍死或昏，聲音讓其他霧屍警覺 */
function topple(self: ExploreFieldScene, f: Fixture): void {
  const { run } = self.room!;
  const rt = self.roomRt!;
  const dir = self.player.facing >= 0 ? 1 : -1;
  run.use(f.id);
  if (dir < 0) run.use(`${f.id}@-1`);
  const img = rt.fixtures.find((x) => x.f === f)?.img;
  const reach = (img?.displayHeight ?? 64) + TOPPLE.extra;
  const land = () => {
    AudioManager.play('barricade_hit', { volume: 0.9, semitones: -5 });
    self.camFeel.addTrauma(0.25);
    self.fx.dust(f.x + dir * reach * 0.6, wallY(self) - 4, 10);
    const hit = new Set<object>();
    for (const z of self.zombies) {
      if (z.dead) continue;
      const d = (z.footX - f.x) * dir;
      if (d < 6 || d > reach) continue;
      hit.add(z);
      if (z.takeDamage(TOPPLE.damage, TOPPLE.knock, { dirX: dir, type: 'blunt' })) self.kills++;
      else z.stagger(TOPPLE.stagger);
    }
    // 巨響：沒被砸到的霧屍警覺，被砸到還活著的直接發現你
    for (const s of self.sleepers) {
      if (s.z.dead) continue;
      s.alert = hit.has(s.z) ? 1 : Math.min(0.95, s.alert + TOPPLE.noise);
    }
    say(self, hit.size ? '架子砸下去了！' : '架子倒了……什麼都沒砸到，聲音好大', hit.size ? '#9ad17a' : '#ffd24a', 1800);
  };
  AudioManager.play('reload_in', { semitones: -9, volume: 0.5 });
  if (!img) return land();
  const y0 = img.y;
  self.tweens.add({
    targets: img,
    angle: 90 * dir,
    y: y0 - img.displayWidth / 2,
    duration: 360,
    ease: 'Quad.easeIn',
    onComplete: land,
  });
}

function grantLoot(self: ExploreFieldScene, f: Fixture): void {
  const loot = f.loot ?? self.exp.rollLoot('small');
  AudioManager.play('reload_in', { semitones: 2, volume: 0.4 });
  self.fx.popText(f.x, wallY(self) - 46, describeLoot(loot)[0] ?? '物資', '#f5d76e');
  // 室內關卡撿到的子彈直接塞進身上（槍的備彈），不是等出去才入庫
  if (loot.ammo) {
    const a = GameState.data.armory.ammo;
    for (const [t, n] of Object.entries(loot.ammo) as [AmmoType, number][]) a[t] = (a[t] ?? 0) + n;
  }
  mergeLoot(self.exp.bag, { ...loot, ammo: undefined });
}

// ── 躲藏 ──

function hide(self: ExploreFieldScene, f: Fixture): void {
  const rt = self.roomRt!;
  const p = self.player;
  if (self.alerted && self.zombies.some((z) => !z.dead && Math.abs(z.footX - p.footX) < HIDE_BLOCK)) {
    return say(self, '牠就在旁邊盯著你，躲不了！', '#ff8a80', 1400);
  }
  rt.hiding = f;
  rt.calm = CALM_SECS;
  p.footX = f.x;
  p.setHidden(true);
  TutorialQueue.of(self).notify('hide');
  self.rig.setVisible(false);
  AudioManager.play('reload_in', { semitones: -2, volume: 0.35 });
  say(self, self.alerted ? '躲起來了……別出聲，等牠們走開' : '躲起來了：霧屍看不到你', '#9ad17a', 1800);
}

export function unhide(self: ExploreFieldScene): void {
  const rt = self.roomRt;
  if (!rt?.hiding) return;
  rt.hiding = null;
  self.player.setHidden(false);
  AudioManager.play('reload_in', { semitones: -2, volume: 0.35 });
}

export function isHiding(self: ExploreFieldScene): boolean {
  return !!self.roomRt?.hiding;
}

/**
 * 每格：收音機倒數、躲著時被追的霧屍慢慢放棄（變回巡邏）。
 * 回傳 true＝這格霧屍不要追主角（主角躲著）。
 */
export function updateRoom(self: ExploreFieldScene, dt: number): boolean {
  const rt = self.roomRt;
  if (!rt) return false;
  updateFog(self, dt);
  updateTips(self);
  updateLuck(self);
  updateSlots(self);
  if (rt.radio) {
    rt.radio.t -= dt;
    if (rt.radio.t <= 0) rt.radio = null;
  }
  if (!rt.hiding || !self.alerted) return false;
  rt.calm -= dt;
  if (rt.calm <= 0) calmDown(self);
  return true;
}

/**
 * 序章的教學提示：主角第一次往右走到 x 就進佇列（記在房間的 used，回存檔點不會再跳）。
 * 一次一件事、做到才進下一條（src/ui/TutorialQueue.ts），觸控顯示觸控版文字。
 */
function updateTips(self: ExploreFieldScene): void {
  const { run, room } = self.room!;
  const touch = self.sys.game.device.input.touch;
  room.tips?.forEach((t, i) => {
    const id = `_tip${i}`;
    if (self.player.footX < t.x || run.isUsed(id)) return;
    run.use(id);
    TutorialQueue.of(self).enqueue({
      id: `${room.id}-tip${i}`,
      text: touch ? t.touch ?? t.text : t.text,
      until: t.until,
    });
  });
}

/** 霧往上漲（第四章百貨）：時間一到霧淹一層，淹到的樓層變暗（roomLight）、房裡霧屍警覺 */
function updateFog(self: ExploreFieldScene, dt: number): void {
  const { run, room } = self.room!;
  const fog = run.b.fogRise;
  if (!fog || run.fogStage >= fog.texts.length) return;
  run.fogT += dt;
  if (run.fogT < fog.every * (run.fogStage + 1)) return;
  run.fogStage++;
  AudioManager.play('barricade_hit', { volume: 0.4, semitones: -10 });
  say(self, fog.texts[run.fogStage - 1], '#90caf9', 5200);
  if (run.fogged(room.floor)) {
    self.light?.refresh();
    for (const s of self.sleepers) if (!s.z.dead) s.alert = Math.min(0.9, s.alert + 0.35);
  }
}

/** 收音機正在響的位置（潛行的霧屍被吸過去，和車子警報一樣） */
export function roomLures(self: ExploreFieldScene): { x: number; y: number }[] {
  // 好運巧合撞爛的車警報也走這裡（luck.ts 設 rt.radio）
  const r = self.roomRt?.radio;
  return r ? [{ x: r.x, y: SINGLE_LANE_Y }] : [];
}

/** 霧屍找不到人：回到巡邏（在現在的位置附近晃） */
function calmDown(self: ExploreFieldScene): void {
  self.alerted = false;
  self.player.speedMul = 0.75;
  for (const z of self.zombies) {
    if (z.dead) continue;
    const icon = pixelText(self, z.footX, z.footY - 70, '', 10, '#ffd24a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
    const cone = self.add.graphics().setDepth(8);
    const dir = self.rng.chance(0.5) ? 1 : -1;
    self.sleepers.push({ z, minX: z.footX - 50, maxX: z.footX + 50, dir, pause: self.rng.float(0.5, 1.5), alert: 0.3, icon, cone });
  }
  self.goalText.setText(self.room!.run.hasGoal ? self.room!.run.b.escapeText : self.room!.run.b.goalText).setColor('#d8d0b8');
  say(self, '牠們找不到你，散開了', '#9ad17a', 1800);
}

/** 離開房間前：記住哪些霧屍死了、活著的站在哪 */
export function saveRoom(self: ExploreFieldScene): void {
  const rt = self.roomRt;
  if (!rt || !self.room) return;
  const mem = self.room.run.mem();
  mem.lured = {};
  for (const { i, z } of rt.zombies) {
    if (z.dead) {
      if (!mem.dead.includes(i)) mem.dead.push(i);
    } else if (Math.abs(z.footX - self.room.room.sleepers[i].x) > 30) mem.lured[i] = Math.round(z.footX);
  }
  self.room.run.hp = Math.max(0, self.player.hp);
  self.room.run.kills += self.kills;
}

// ── 密碼保險箱 ──

function openKeypad(self: ExploreFieldScene, f: Fixture): void {
  const rt = self.roomRt!;
  if (rt.keypad) return;
  const code = f.code ?? '0000';
  const digits = [0, 0, 0, 0];
  let sel = 0;
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;
  const objs: Phaser.GameObjects.GameObject[] = [];
  objs.push(self.add.rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.6).setInteractive());
  objs.push(self.add.rectangle(cx, cy, 240, 150, 0x1c1a1e).setStrokeStyle(2, 0x6a6058));
  objs.push(pixelText(self, cx, cy - 56, '保險箱：轉到正確的 4 位數', 9, '#f5d76e').setOrigin(0.5));
  const cells = digits.map((_, i) => {
    const x = cx - 66 + i * 44;
    const box = self.add.rectangle(x, cy - 6, 34, 40, 0x0c0b0d).setStrokeStyle(2, 0x6a6058);
    const t = pixelText(self, x, cy - 6, '0', 18, '#e8e0c8').setOrigin(0.5);
    const up = pixelText(self, x, cy - 36, '▲', 9, '#9aa3ad').setOrigin(0.5).setInteractive({ useHandCursor: true });
    const dn = pixelText(self, x, cy + 24, '▼', 9, '#9aa3ad').setOrigin(0.5).setInteractive({ useHandCursor: true });
    up.on('pointerdown', () => turn(i, 1));
    dn.on('pointerdown', () => turn(i, -1));
    box.setInteractive().on('pointerdown', () => {
      sel = i;
      refresh();
    });
    objs.push(box, t, up, dn);
    return { box, t };
  });
  const help = self.sys.game.device.input.touch ? '點 ▲▼ 轉動' : '←→ 選位　↑↓ 轉動　Enter 開　Esc 離開';
  objs.push(pixelText(self, cx, cy + 46, help, 7, '#9aa3ad').setOrigin(0.5));
  const okBtn = pixelText(self, cx - 40, cy + 62, '[ 打開 ]', 9, '#9ad17a').setOrigin(0.5).setInteractive({ useHandCursor: true });
  const noBtn = pixelText(self, cx + 40, cy + 62, '[ 離開 ]', 9, '#ff8a80').setOrigin(0.5).setInteractive({ useHandCursor: true });
  okBtn.on('pointerdown', () => tryOpen());
  noBtn.on('pointerdown', () => close());
  objs.push(okBtn, noBtn);
  const pad = self.add.container(0, 0, objs).setScrollFactor(0).setDepth(300);
  rt.keypad = pad;
  // 單軸模式 HUD 用另一個鏡頭畫（主迴圈暫停中，這裡自己分一次）
  splitCameras(self);
  function refresh(): void {
    cells.forEach((c, i) => {
      c.t.setText(String(digits[i]));
      c.box.setStrokeStyle(2, i === sel ? 0xf5d76e : 0x6a6058);
    });
  }
  function turn(i: number, d: number): void {
    sel = i;
    digits[i] = (digits[i] + d + 10) % 10;
    AudioManager.play('reload_in', { semitones: 16, volume: 0.2 });
    refresh();
  }
  const kb = self.input.keyboard;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') sel = (sel + 3) % 4;
    else if (e.key === 'ArrowRight') sel = (sel + 1) % 4;
    else if (e.key === 'ArrowUp') return turn(sel, 1);
    else if (e.key === 'ArrowDown') return turn(sel, -1);
    else if (/^[0-9]$/.test(e.key)) {
      digits[sel] = Number(e.key);
      sel = Math.min(3, sel + 1);
    } else if (e.key === 'Enter') return tryOpen();
    else if (e.key === 'Escape') return close();
    refresh();
  };
  kb?.on('keydown', onKey);
  self.paused = true;
  refresh();
  function close(): void {
    kb?.off('keydown', onKey);
    pad.destroy();
    rt.keypad = undefined;
    self.time.delayedCall(50, () => (self.paused = false));
  }
  function tryOpen(): void {
    if (digits.join('') !== code) {
      AudioManager.play('reload_in', { semitones: -8, volume: 0.5 });
      self.cameras.main.shake(80, 0.002);
      cells.forEach((c) => c.box.setStrokeStyle(2, 0xff6b6b));
      return;
    }
    close();
    const { run } = self.room!;
    run.use(f.id);
    AudioManager.play('stinger_win', { volume: 0.6 });
    if (f.give) run.items.add(f.give);
    // 槍櫃只有槍，不另外掉隨機物資（子彈總數要控制）
    if (f.loot || !f.gun) grantLoot(self, f);
    // 槍櫃：裡面的槍直接拿起來（第二章地下賭場的 AK-47）
    if (f.gun) pickUpGun(self, f);
    const it = f.give ? INTERIOR_ITEMS[f.give] : undefined;
    if (it) self.fx.popText(f.x, wallY(self) - 64, `得到 ${it.name}！`, '#f5d76e');
    if (f.give === run.b.goal) goalReached(self, it?.name);
  }
}

/** 單軸鏡頭拉近時，房間名和道具欄由 HUD 鏡頭畫；這裡回傳道具欄文字 */
export function itemsLine(self: ExploreFieldScene): string {
  const run = self.room?.run;
  if (!run || run.items.size === 0) return '';
  return '道具：' + [...run.items].map((id) => INTERIOR_ITEMS[id]?.name ?? id).join('、');
}
