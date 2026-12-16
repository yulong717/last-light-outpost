// 探索關卡 HUD、觸控按鈕、手電筒光照、醫療包與射擊回饋。
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../../config';
import { INTEL } from '../../data/explore';
import type { FirearmDef } from '../../data/weapons';
import { FEEL } from '../../feel/FeelConfig';
import { rumble } from '../../feel/Haptics';
import { AimReadout } from '../../ui/AimReadout';
import { HeroStatus } from '../../ui/HeroStatus';
import { holdAction, queueAction, registerUIRect } from '../../input/InputManager';
import { GameState } from '../../state/GameState';
import { GameEvents } from '../../systems/GameEvents';
import { heroTouch } from '../../systems/HeroSystem';
import { pixelText } from '../../utils/text';
import { Announcer } from '../../ui/Announcer';
import { ensureUiTextures, iconKey, type IconName } from '../../ui/theme';
import { LightField } from '../../explore/LightField';
import { LIGHT } from '../../data/light';
import { itemsLine, roundsLeft } from './room';
import type { ExploreFieldScene } from '../ExploreFieldScene';
import { shellKey } from './shared';

export function buildHud(self: ExploreFieldScene): void {
  const fix = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T): T => {
    o.setScrollFactor(0);
    o.setDepth(200);
    return o;
  };
  // 不鋪頂端黑條：生命是主角腳下的光、噪音是主角身上的聲波圈（src/ui/HeroStatus.ts），
  // 上方只留一行標題（序章是樓層）與一條細細的路程線
  const title = self.stage || self.room
    ? self.spec.title
    : self.spec.mode === 'stealth' ? `潛入：${self.spec.title}` : self.spec.meleeOnly ? `${self.spec.title}（禁止開槍）` : self.spec.title;
  self.goalText = fix(pixelText(self, GAME_WIDTH / 2, 6, title, 8, '#ffd24a').setOrigin(0.5, 0).setStroke('#000000', 3));
  // 右上角留給暫停按鈕（PauseScene.installPause）
  self.infoText = fix(pixelText(self, GAME_WIDTH - 56, 6, '', 7).setOrigin(1, 0).setStroke('#000000', 3));
  if (self.spec.walk) {
    // 路程線：畫面最上緣一條細線，起點 → 下一站
    const x0 = GAME_WIDTH / 2 - 90;
    fix(self.add.rectangle(x0, 2, 180, 2, 0x000000, 0.5).setOrigin(0, 0));
    fix(self.add.rectangle(x0 + 180, 3, 4, 4, 0xffd24a).setStrokeStyle(1, 0x000000));
    self.walkDot = fix(self.add.rectangle(x0, 3, 4, 4, 0x9ad17a).setStrokeStyle(1, 0x000000));
  }
  const touch = self.sys.game.device.input.touch;
  // 彈藥改到準星旁邊（src/ui/AimReadout.ts）
  self.aim = new AimReadout(self);
  self.status = new HeroStatus(self, self.player.sprite);
  // 序章／好運姐序章（夜市）由教學佇列一次教一件事，底部不再疊一整行操作說明（全表在暫停的操作一覽）
  const help = self.stage || self.room?.run.b.id === 'market'
    ? ''
    : self.room
    ? touch
      ? '靠近東西點頭上的圖示互動'
      : 'A／D 移動・F 互動（開門、躲藏、開燈）・背後按 E 暗殺・L 手電筒・H 醫療包'
    : self.single
    ? touch
      ? '只能左右移動・路邊的箱子可以打開'
      : self.spec.walk
        ? 'A／D 左右移動・往右走到下一站・F 互動（翻箱、開門）・H 醫療包'
        : 'A／D 左右移動・前後都會有霧屍・H 醫療包'
    : self.spec.mode === 'stealth'
      ? touch
        ? '躲進陰影・從背後按近戰暗殺'
        : 'WASD 移動・躲進陰影或掩體後・從背後按 E 暗殺・F 互動・H 醫療包'
      : touch
        ? ''
        : 'F 互動（封門・斷電）・射擊油桶引爆・H 醫療包';
  // 操作說明：開場看幾秒就淡出，不一直壓在地面上
  const helpText = fix(pixelText(self, GAME_WIDTH / 2, GAME_HEIGHT - 14, help, 7, '#90a4ae').setOrigin(0.5).setStroke('#000000', 3));
  self.tweens.add({ targets: helpText, alpha: 0, delay: 8000, duration: 800 });
  buildInteractButton(self);
  self.hiddenHint = pixelText(self, 0, 0, '', 7, '#9ad17a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3).setVisible(false);
  const kill = self.melee.def.id === 'fists' ? '撞昏' : '暗殺';
  self.takedownHint = pixelText(self, 0, 0, touch ? `近戰：${kill}` : `E ${kill}`, 8, '#c8e6c9').setOrigin(0.5).setDepth(70).setStroke('#000000', 3).setVisible(false);
  self.tweens.add({ targets: self.takedownHint, alpha: 0.5, duration: 400, yoyo: true, repeat: -1 });

  if (touch) {
    touchButton(self, GAME_WIDTH - 38, GAME_HEIGHT - 38, '換彈', () => queueAction('reload'));
    touchButton(self, GAME_WIDTH - 76, GAME_HEIGHT - 38, '換槍', () => queueAction('next'));
    touchButton(self, GAME_WIDTH - 38, GAME_HEIGHT - 76, '近戰', () => {
      queueAction('melee');
      holdAction('melee', true);
    }, () => holdAction('melee', false));
    if (!self.spec.meleeOnly) self.stanceLabel = touchButton(self, GAME_WIDTH - 76, GAME_HEIGHT - 114, '持刀', () => queueAction('stance'));
    touchButton(self, GAME_WIDTH - 76, GAME_HEIGHT - 76, '醫療', () => self.medkit());
    if (self.light?.indoor) touchButton(self, GAME_WIDTH - 114, GAME_HEIGHT - 114, '手電', () => self.flashlight());
    if (GameState.data.hero === 'soldier') touchButton(self, GAME_WIDTH - 114, GAME_HEIGHT - 76, '擊倒', () => (heroTouch.skill = true));
  }
}

/**
 * 互動圖示：靠近電箱、門、車時浮在它頭上，點圖示或點那個東西本身就互動，不用另外找互動鍵。
 * 點到的不會被當成開火（stopPropagation 擋掉場景的 pointerdown）。
 */
export function buildInteractButton(self: ExploreFieldScene): void {
  ensureUiTextures(self);
  const ring = self.add.circle(0, 0, 10, 0x0d1216, 0.85).setStrokeStyle(1, 0x90caf9, 0.95);
  self.interactIcon = self.add.image(0, 0, iconKey('bolt'));
  self.interactLabel = pixelText(self, 0, 13, '', 7, '#90caf9').setOrigin(0.5, 0).setStroke('#000000', 3);
  self.interactBtn = self.add.container(0, 0, [ring, self.interactIcon, self.interactLabel]).setDepth(70).setVisible(false);
  const press = (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation();
    self.interact();
  };
  // 點擊範圍比圖示大，手指才按得到
  self.interactBtn.setInteractive({ hitArea: new Phaser.Geom.Rectangle(-16, -16, 32, 40), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
  self.interactBtn.on('pointerdown', press);
  self.interactZone = self.add.zone(0, 0, 10, 10).setOrigin(0.5, 1).setDepth(69);
  self.interactZone.setInteractive({ useHandCursor: true });
  self.interactZone.on('pointerdown', press);
  self.interactZone.disableInteractive();
}

export function refreshInteractButton(self: ExploreFieldScene): void {
  const it = self.interaction;
  const btn = self.interactBtn;
  const ra = self.roomAct;
  if (ra) {
    // 室內房間的動作（開門、躲藏、開燈…）
    if (!btn.visible) {
      btn.setVisible(true).setScale(0.4);
      self.tweens.add({ targets: btn, scale: 1, duration: 140, ease: 'Back.Out' });
      self.interactZone.setInteractive();
    }
    self.interactIcon.setTexture(iconKey(ra.icon));
    self.interactLabel.setText(self.input2.state.touch ? ra.label : `F ${ra.label}`);
    const bob = Math.round(Math.sin(self.time.now / 220) * 1.5);
    btn.setPosition(ra.x, ra.y - ra.h - 14 + bob);
    self.interactZone.setPosition(ra.x, ra.y).setSize(ra.w, ra.h);
    (self.interactZone.input?.hitArea as Phaser.Geom.Rectangle | undefined)?.setTo(0, 0, ra.w, ra.h);
    return;
  }
  if (!it) {
    if (btn.visible) {
      btn.setVisible(false);
      self.interactZone.disableInteractive();
    }
    return;
  }
  const o = it.prop;
  const ic: IconName = o.kind === 'fusebox' ? 'bolt' : o.kind === 'door' ? 'barricade' : 'sound';
  if (!btn.visible) {
    btn.setVisible(true).setScale(0.4);
    self.tweens.add({ targets: btn, scale: 1, duration: 140, ease: 'Back.Out' });
    self.interactZone.setInteractive();
  }
  self.interactIcon.setTexture(iconKey(ic));
  const touch = self.input2.state.touch;
  self.interactLabel.setText(touch ? it.label : `F ${it.label}`);
  const bob = Math.round(Math.sin(self.time.now / 220) * 1.5);
  btn.setPosition(o.x, o.y - o.h - 14 + bob);
  // 道具本體：牆上的東西（門、電箱）高度照圖，地上的車照寬高
  self.interactZone.setPosition(o.x, o.y).setSize(o.w, o.h);
  const hit = self.interactZone.input?.hitArea as Phaser.Geom.Rectangle | undefined;
  hit?.setTo(0, 0, o.w, o.h);
}

export function touchButton(self: ExploreFieldScene, x: number, y: number, label: string, fn: () => void, onRelease?: () => void): Phaser.GameObjects.Text {
  const b = self.add.circle(x + 16, y + 16, 16, 0x000000, 0.45).setStrokeStyle(1, 0xffffff, 0.5).setScrollFactor(0).setDepth(200);
  const text = pixelText(self, x + 16, y + 16, label, 7).setOrigin(0.5).setScrollFactor(0).setDepth(201).setAlpha(0.8);
  b.setAlpha(0.75);
  b.setInteractive().on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation();
    fn();
  });
  if (onRelease) b.on('pointerup', onRelease).on('pointerout', onRelease);
  self.unregister.push(registerUIRect({ x, y, w: 32, h: 32 }));
  return text;
}

export function refreshHud(self: ExploreFieldScene): void {
  const p = self.player;
  if (self.walkDot) self.walkDot.x = GAME_WIDTH / 2 - 90 + 180 * Phaser.Math.Clamp((p.footX - 60) / (self.exitX - 70), 0, 1);
  self.stanceLabel?.setText(self.melee.stance ? '持槍' : self.melee.def.id === 'fists' ? '空手' : '持刀');
  const s = GameState.data.supplies;
  const parts = [`醫療 ${s.medkit}`];
  // 室內關卡：子彈極少，剩幾發一直寫在上面（空手時寫空手）
  if (self.room) {
    const left = roundsLeft(self);
    parts.unshift(left < 0 ? '空手' : `${self.weapons.active.def.name} 剩 ${left} 發`);
  }
  const lf = self.light;
  if (lf && (lf.indoor || lf.flashOn)) parts.push(`手電筒 ${Math.ceil(lf.battery)}s${lf.flashOn ? '・開' : ''}`);
  if (self.spec.seconds && self.spec.mode === 'fight') parts.unshift(`剩 ${Math.max(0, Math.ceil(self.spec.seconds - self.elapsed))} 秒`);
  else if (self.alerted) parts.unshift(`剩 ${self.zombies.length + self.toSpawn} 隻`);
  const hh = self.heroSys?.hud();
  if (hh?.sprinting) parts.unshift('衝刺中');
  if (hh?.skill) parts.push(`${hh.skill} ${hh.skillReady ? '就緒' : '…'}`);
  const items = itemsLine(self);
  self.infoText.setText(parts.join('　') + (items ? `\n${items}` : ''));
}

/**
 * 光照：戶外看陽光（傍晚、起霧較弱），室內越深越暗。
 * 開場跳一行說明，讓玩家知道這一場光對霧屍的影響。
 */
export function makeLight(self: ExploreFieldScene): LightField {
  const exp = self.exp;
  const hours = GameState.data.route?.hours;
  const sun = exp.intel === INTEL.quiet ? LIGHT.sunFog : hours !== undefined && hours <= LIGHT.duskHours ? LIGHT.sunDusk : LIGHT.sunDay;
  const indoor = self.scenery.setting === 'int';
  const lf = new LightField(self, {
    indoor,
    worldW: self.worldW,
    sun,
    props: self.props,
    shadows: () => self.shadows,
    player: self.player,
    battery: { get: () => exp.flashlight, set: (v) => (exp.flashlight = v) },
  });
  const touch = self.sys.game.device.input.touch;
  const msg = indoor
    ? `室內越深越暗，霧屍越兇・${touch ? '「手電」' : 'L '}手電筒照牠會僵住・拉開窗簾讓陽光進來`
    : sun >= LIGHT.strong
      ? '大白天：陽光下的霧屍動作遲緩，牠們會躲在陰影裡'
      : sun === LIGHT.sunFog
        ? '起霧了：陽光被擋住，霧屍不再遲緩'
        : '傍晚：陽光變弱，霧屍快要不怕了';
  Announcer.of(self).show([{ text: msg, size: 7, color: '#ffe9a0' }], { key: 'light', hold: 6000 });
  return lf;
}

export function wireFeedback(self: ExploreFieldScene): void {
  const bus = GameEvents.of(self);
  bus.on('enemy:hit', (e) => self.crosshair.hit(e.killed ? 'kill' : (e.armored ?? 0) >= 0.25 ? 'armor' : e.headshot ? 'headshot' : 'hit'));
  bus.on('player:hurt', (e) => {
    const h = FEEL.hurt;
    const strength = Math.min(1, e.amount / 15);
    self.camFeel.addTrauma(h.trauma * (0.6 + 0.4 * strength));
    self.screenFx.hurt(strength);
    self.fx.freeze(h.hitStop, [self.player]); // 受擊頓幀只凍玩家，背景／敵人照常
    rumble(90, 0.5 + 0.5 * strength);
  });
  // 腫脹霧屍爆開：波及主角與其他霧屍
  bus.on('enemy:burst', (e) => {
    const inRange = (x: number, y: number) => Math.hypot(x - e.x, (y - e.y) * 1.6) <= e.radius;
    if (self.player.alive && inRange(self.player.footX, self.player.footY)) self.player.takeDamage(e.damage, e.x, e.y);
    self.camFeel.addTrauma(0.3);
    for (const z of self.zombies) if (!z.dead && inRange(z.footX, z.footY)) z.takeDamage(e.damage, 6, { dirX: Math.sign(z.footX - e.x) || 1, type: 'blast' });
  });
}

export function shotFeedback(self: ExploreFieldScene, x: number, y: number, angle: number): void {
  const def: FirearmDef = self.weapons.active.def;
  // 開槍不晃鏡頭（全畫面晃動刺眼又暈）；後座力表現在槍和人身上
  self.crosshair.fired();
  self.fx.muzzleLight(x, y, def.pellets > 1 ? 1.3 : 1);
  if (def.selfKnockback > 0) self.player.push(-Math.cos(angle) * def.selfKnockback);
  if (def.cls !== 'revolver' && def.id !== 'coach' && !def.cycleSound) {
    const ej = self.rig.eject;
    self.fx.ejectShell(ej.x, ej.y, self.player.footY + 2, self.player.facing, shellKey(def));
  }
  self.fx.muzzleSmoke(x, y, angle);
}

/** 主角的武器姿勢：從肩膀指向瞄準點，角度限制在面向的前方 ±70°（同 DefenseScene） */
export function updateRig(self: ExploreFieldScene, dt: number, aimX: number, aimY: number): void {
  const p = self.player;
  const sx = p.footX + 3 * p.facing;
  const sy = p.footY - 35;
  let a = Math.atan2(aimY - sy, aimX - sx);
  const lim = Phaser.Math.DegToRad(70);
  if (p.facing > 0) a = Phaser.Math.Clamp(a, -lim, lim);
  else a = Math.PI + Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(a - Math.PI), -lim, lim);
  self.rig.setVisible(p.alive && !self.weapons?.unarmed && !p.holstered);
  p.syncGun(self.rig, !self.weapons?.unarmed, self.weapons?.active.def.cls, a);
  // 頓幀：攻擊者定格（姿勢＋火光停留），不更新 rig；背景／UI／特效照常
  if (p.frozen) return;
  self.rig.update(dt, { footX: p.footX, footY: p.footY, facing: p.facing, aim: a, bob: p.bob, leanX: p.meleeLeanX, depth: p.sprite.depth, shoulder: p.shoulderLift });
}

/** 換彈、上膛的動作跟著武器系統的事件走 */
export function wireRig(self: ExploreFieldScene): void {
  const bus = GameEvents.of(self);
  bus.on('player:reload-start', (e) => self.rig.startReload(e.duration, !!e.empty));
  bus.on('player:reload-round', (e) => self.rig.roundIn(!!e.clip));
  bus.on('player:reload-cancel', () => self.rig.endReload());
  bus.on('player:reload-end', () => self.rig.endReload());
  bus.on('player:rack', () => self.rig.rack());
  bus.on('player:cycle', (e) => {
    self.rig.cycle(e.delay);
    self.time.delayedCall((e.delay + 0.12) * 1000, () => {
      const ej = self.rig.eject;
      self.fx.ejectShell(ej.x, ej.y, self.player.footY + 2, self.player.facing, shellKey(self.weapons.active.def));
    });
  });
}
