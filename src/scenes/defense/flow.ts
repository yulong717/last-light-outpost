// 防守流程：教學、白天、劇情開場、出發探索、夜晚開始與夜間補給。
import { ScopeView } from '../../systems/ScopeView';
import { BoltPickups } from '../../systems/BoltPickups';
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, GROUND_Y, LANE_TOP, WORLD_WIDTH, clampLaneY } from '../../config';
import { DUAL } from '../../data/buildings';
import { pixelText } from '../../utils/text';
import { MeleeSystem } from '../../systems/MeleeSystem';
import { dayGrade, nightGrade } from '../../fx/Atmosphere';
import { Crosshair } from '../../feel/Crosshair';
import { HeroStatus } from '../../ui/HeroStatus';
import { AimReadout } from '../../ui/AimReadout';
import { GameEvents } from '../../systems/GameEvents';
import { InputManager } from '../../input/InputManager';
import { TouchAim } from '../../input/TouchAim';
import { GameState, carriedGuns } from '../../state/GameState';
import { WeaponSystem } from '../../systems/WeaponSystem';
import type { BuildUIData } from '../BuildUIScene';
import { EXPLORE_TIME, getZone } from '../../data/explore';
import { HeroSystem } from '../../systems/HeroSystem';
import { LUCK } from '../../data/heroes';
import { OPENINGS, PROLOGUES } from '../../data/story';
import { playComic } from '../ComicScene';
import { storyComic } from '../../comic/storyComic';
import { RescueEvent } from '../../systems/RescueEvent';
import { Tutorial } from '../../systems/Tutorial';
import type { DefenseScene, DefenseSceneData } from '../DefenseScene';
import { showSideTags, spawnZombie } from './field';
import { AudioManager } from '../../audio/AudioManager';
import { BASE_X } from './shared';

/**
 * 開局教學：先播序章，接著直接入夜，在據點前一步一步練移動、射擊、換彈、近戰，
 * 最後清掉一小波霧屍。打完回到正常的第一天白天（第一章開場在那時才播）。
 */
export function startTutorial(self: DefenseScene): void {
  self.dusk = self.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0xff9a4a, 0.1).setOrigin(0).setScrollFactor(0).setDepth(89);
  const begin = () => self.time.delayedCall(200, () => startNight(self, true));
  if (GameState.pendingIntro() !== 'prologue') {
    begin();
    return;
  }
  const hero = GameState.data.hero;
  playComic(self, {
    script: storyComic({ id: `prologue_${hero}`, ...PROLOGUES[hero], zone: OPENINGS[hero]?.zone, hero, objective: '先熟悉操作：據點外的霧屍已經聞到你了' }),
    onDone: () => {
      GameState.markIntroSeen();
      GameState.save();
      begin();
    },
  });
}

/** 教學打完（或跳過）：還原快照，進入第一天白天 */
export function finishTutorial(self: DefenseScene, skipped = false): void {
  if (self.ended) return;
  self.ended = true;
  self.weapons?.unloadAll();
  const st = GameState.data;
  const snap = self.tutorialSnap;
  if (snap) {
    st.armory.ammo = snap.ammo;
    st.supplies = snap.supplies;
    st.barricadeHp = snap.barricadeHp;
    st.baseHp = snap.baseHp;
    for (const b of st.buildings) b.hp = snap.buildings.find((s) => s.slot === b.slot)?.hp ?? b.hp;
  }
  st.tutorialDone = true;
  GameState.setResume({ scene: 'defenseDay' });
  GameState.save();
  self.fogFront.recede();
  GameEvents.of(self).emit('game:over', { survived: true });
  const banner = pixelText(self, GAME_WIDTH / 2, 130, skipped ? '跳過教學' : '教學完成！', 16, '#9ad17a').setOrigin(0.5);
  const sub = pixelText(self, GAME_WIDTH / 2, 152, skipped ? '' : `擊殺 ${self.kills}・廢料 +${self.scrapEarned}　天亮了，開始布置據點`, 8, '#e0e0e0').setOrigin(0.5);
  for (const t of [banner, sub]) t.setScrollFactor(0).setDepth(400).setStroke('#000000', 3);
  self.time.delayedCall(skipped ? 400 : 1800, () => {
    self.cameras.main.fadeOut(400, 0, 0, 0);
    self.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => self.scene.start('Defense', {} as DefenseSceneData));
  });
}

/** 白天：布置據點（新的一天在夜晚結算時就開好了，見 update.ts finish） */
export function startDay(self: DefenseScene): void {
  self.phase = 'day';
  AudioManager.setMood('day'); // 白天布置：明亮配樂（入夜才切 night）
  // 存檔落點：繼續遊戲回到據點白天布置（建築／路障狀態都在 GameState 裡）
  GameState.setResume({ scene: 'defenseDay' });
  GameState.save();
  // 白天調色：天空換成白天、日光提亮、路燈與據點燈關閉（P1-7）；入夜一起淡掉
  self.dayGradeObjs = dayGrade(self, WORLD_WIDTH);
  self.props.setDaylight(true);
  self.atmosphere?.setLamp(false);
  self.build.enter();
  if (self.dual || self.floors) showSideTags(self);
  const data: BuildUIData = { mode: self.build, onStartNight: () => startNight(self), onExplore: () => goExplore(self) };
  self.scene.launch('BuildUI', data);
  showStoryIntro(self);
}

/** 主線：序章或新章節的開場，還沒看過就跳出來 */
export function showStoryIntro(self: DefenseScene): void {
  const intro = GameState.pendingIntro();
  if (!intro) return;
  const hero = GameState.data.hero;
  // 主線劇情一律用漫畫分格演出（src/comic/storyComic.ts 自動排版）
  if (intro === 'prologue') {
    playComic(self, {
      script: storyComic({ id: `prologue_${hero}`, ...PROLOGUES[hero], zone: OPENINGS[hero]?.zone, hero }),
      onDone: () => {
        GameState.markIntroSeen();
        GameState.save();
        // 序章看完，接著播第一章
        self.time.delayedCall(150, () => showStoryIntro(self));
      },
    });
    return;
  }
  playComic(self, {
    script: storyComic({
      id: `chapter_${intro.id}`,
      title: intro.title,
      lines: intro.intro,
      zone: intro.zone,
      objective: `${intro.objective}（${getZone(intro.zone)?.name ?? ''}・城市地圖上的★）`,
    }),
    onDone: () => {
      GameState.markIntroSeen();
      GameState.save();
    },
  });
}

/** 劇情演出還開著（擋住出門、入夜） */
export function isStoryOpen(self: DefenseScene): boolean {
  return self.scene.isActive('Comic');
}

/** 白天出門探索：先把據點狀態存起來，回來時從 GameState 重建 */
export function goExplore(self: DefenseScene): void {
  if (self.phase !== 'day' || self.ended || isStoryOpen(self)) return;
  self.outpost.persist();
  GameState.setResume({ scene: 'exploreMap' });
  GameState.save();
  self.cameras.main.fadeOut(250, 0, 0, 0);
  self.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => self.scene.start('ExploreMap'));
}

/** 沒用完的探索時段：留守的人修路障、在附近撿東西 */
export function idleBonus(self: DefenseScene): void {
  const st = GameState.data;
  const slots = st.dayTime;
  if (slots <= 0) return;
  st.dayTime = 0;
  let fixed = 0;
  for (const f of self.fronts) {
    const bar = f.barricade;
    if (!bar) continue;
    const before = bar.hp;
    if (bar.alive) bar.repair(Math.round(bar.maxHp * EXPLORE_TIME.idleRepairRatio * slots));
    fixed += bar.hp - before;
  }
  const scrap = EXPLORE_TIME.idleScrap * slots;
  st.scrap += scrap;
  self.fx.popText(self.homeX, LANE_TOP - 50, `留守整備：路障 +${fixed}　廢料 +${scrap}`, '#9ad17a');
}

/** 入夜：收起布置介面，開始出怪 */
export function startNight(self: DefenseScene, tutorial = false): void {
  if (self.phase === 'night' || self.ended || isStoryOpen(self)) return;
  self.phase = 'night';
  AudioManager.setIntensity(0);
  AudioManager.setMood('night');
  self.build.exit();
  for (const t of self.sideTags) t.destroy();
  self.sideTags = [];
  if (tutorial) {
    const st = GameState.data;
    self.tutorialSnap = {
      ammo: { ...st.armory.ammo },
      supplies: { ...st.supplies },
      barricadeHp: self.barricade.hp,
      baseHp: st.baseHp,
      buildings: st.buildings.map((b) => ({ slot: b.slot, hp: b.hp })),
    };
  } else {
    idleBonus(self);
    self.outpost.persist();
    // 入夜前快照：死亡重打今晚／中途關掉遊戲都回到入夜前的布置狀態
    GameState.captureNightSnapshot();
    GameState.save();
  }
  self.scene.stop('BuildUI');
  self.scene.stop('Armory');
  if (self.dusk) self.tweens.add({ targets: self.dusk, alpha: 0, duration: 800, onComplete: () => self.dusk?.destroy() });
  // 白天調色淡掉、路燈與據點燈亮起來（P1-7）
  if (self.dayGradeObjs.length) {
    const objs = self.dayGradeObjs;
    self.dayGradeObjs = [];
    self.tweens.add({ targets: objs, alpha: 0, duration: 1600, onComplete: () => objs.forEach((o) => o.destroy()) });
  }
  self.props.setDaylight(false);
  self.atmosphere?.setLamp(true);
  // 入夜調色：壓暗偏藍，據點燈與主角身邊留光（src/fx/Atmosphere.ts）
  const lights = self.floors
    ? self.floors.levels.map((l) => ({ x: BASE_X + 40, y: l.y - 30, scale: 1.1 }))
    : [self.dual ? { x: DUAL.center, y: GROUND_Y - 40, scale: 1.6 } : { x: BASE_X - 6, y: GROUND_Y - 40, scale: 1.3 }];
  // 亮著的街道招牌也留一圈光
  nightGrade(self, [...lights, ...self.scenery.glows], self.player.sprite);
  // 夜晚起霧就是攻勢：濃霧湧上來，霧裡的人影怕光，碰到這些燈會退回霧裡
  self.fogFront.night([...lights, ...self.scenery.glows]);
  if (self.scenery.neon.length) self.tweens.add({ targets: self.scenery.neon, alpha: 0.45, duration: 1800 });
  // 武器在入夜才上膛：白天在軍械庫換的配置、買的子彈都算進去
  const armory = GameState.data.armory;
  self.weapons = new WeaponSystem(self, carriedGuns(armory), armory.ammo, !!armory.finitePistol, GameState.data.hero === 'lucky' ? LUCK.critChance : 0);
  self.melee = new MeleeSystem(self, armory.melee);
  // 沒帶任何槍（純近戰主角）：整場都是近戰模式
  if (carriedGuns(GameState.data.armory).length === 0) self.melee.lockStance();
  // 主角技能、被抓住的狀態（見 src/systems/HeroSystem.ts）
  self.heroSys = new HeroSystem(self, self.player, self.melee, () => self.zombies);
  self.heroSys.onKill = () => self.kills++;
  // 輸入在入夜時才接上，白天點槽位不會變成第一發子彈
  self.input2 = new InputManager(self, { x: self.player.footX + 200, y: self.player.footY - 30 });
  self.touchAim = new TouchAim();
  // 準星（和戰鬥用的滑鼠游標）入夜才建立
  self.crosshair = new Crosshair(self);
  self.heroStatus = new HeroStatus(self, self.player.sprite);
  self.aimReadout = new AimReadout(self);
  self.scope = new ScopeView(self, self.weapons);
  self.bolts = new BoltPickups(self, self.weapons, armory.ammo, () => self.player.footY - self.rig.muzzle.y, clampLaneY);
  self.companions.active = true;
  if (tutorial) {
    // 教學中不會倒下：任何傷害最多打到剩 1 血
    self.player.minHp = 1;
    self.tutorial = new Tutorial({
      scene: self,
      player: self.player,
      weapons: () => self.weapons,
      zombies: () => self.zombies,
      spawn: (id, x) => spawnZombie(self, id, x),
      barricadeX: self.fronts[0].barX,
      touch: self.sys.game.device.input.touch,
      unarmed: carriedGuns(GameState.data.armory).length === 0,
      onDone: () => finishTutorial(self),
    });
    self.events.once('tutorial-skip', () => finishTutorial(self, true));
    // 電腦：Esc 打開暫停畫面，從那裡跳過教學（UIScene）
    self.scene.launch('UI', { tutorial: true });
    // UIScene 要先建好才收得到第一則提示
    self.time.delayedCall(50, () => self.tutorial?.start());
    wireNightSupplies(self);
    return;
  }
  self.spawner.start();
  // 拯救倖存者：今晚會不會發生、什麼時候發生，建立時就擲好
  self.rescue = new RescueEvent(self, {
    // 倖存者從右邊跑來（雙面據點也是右側）
    blockX: () => (self.barricade.alive ? self.barricade.frontX : self.fronts[0].baseX),
    safeX: () => (self.barricade.alive ? self.fronts[0].barX - 22 : self.fronts[0].baseX + 20),
    zombies: () => self.zombies,
    addZombie: (z) => self.zombies.push(z),
    canStart: () => !self.spawner.done && !self.ended,
    onJoin: (m, x, y) => {
      if (self.companions.join(m, x, y)) m.standby = false;
      else self.fx.popText(x, y - 54, '出戰人數已滿，先待命', '#b0bec5');
    },
  });
  // 開發測試：網址加 ?rescue 會在入夜 3 秒後觸發
  if (new URLSearchParams(location.search).has('rescue')) self.rescue.forceSoon(3);
  self.scene.launch('UI');
  wireNightSupplies(self);
}

export function wireNightSupplies(self: DefenseScene): void {
  // 輔助用品：H 醫療包（觸控在 UIScene 的按鈕）
  self.input.keyboard?.on('keydown-H', self.nightMedkit, self);
  self.events.on('use-medkit', self.nightMedkit, self);
  self.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    self.input.keyboard?.off('keydown-H', self.nightMedkit, self);
    self.events.off('use-medkit', self.nightMedkit, self);
  });
}
