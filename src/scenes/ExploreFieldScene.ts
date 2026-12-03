import { ScopeView } from '../systems/ScopeView';
import { BoltPickups } from '../systems/BoltPickups';
import { heroRigColors } from '../art/HeroArt';
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, GROUND_Y, LANE_BOTTOM, LANE_TOP, SINGLE_LANE_Y, clampLaneY, depthForY, setSingleLane } from '../config';
import { attachAudio } from '../audio/AudioBridge';
import { AudioManager } from '../audio/AudioManager';
import { ensureCrewTexture } from '../art/CrewArt';
import { COMPANION_ROLES, type CrewMember } from '../data/companions';
import { crewStats } from '../data/crewLoadout';
import { INTEL, NOISE, WALK, type FieldSpec } from '../data/explore';
import type { FirearmDef } from '../data/weapons';
import { Player } from '../entities/Player';
import { WeaponRig } from '../entities/WeaponRig';
import { Zombie, type ZombieContext, type ZombieTarget } from '../entities/Zombie';
import { Expedition } from '../explore/Expedition';
import { useMedkit } from '../explore/Supplies';
import { CameraFeel } from '../feel/CameraFeel';
import { Crosshair } from '../feel/Crosshair';
import { FEEL } from '../feel/FeelConfig';
import { rumble } from '../feel/Haptics';
import { ScreenFeedback } from '../feel/ScreenFeedback';
import { AimReadout } from '../ui/AimReadout';
import { HeroStatus } from '../ui/HeroStatus';
import { createAtmosphere } from '../fx/Atmosphere';
import { Fx } from '../fx/Fx';
import { InputManager, holdAction, queueAction, registerUIRect } from '../input/InputManager';
import { GameState } from '../state/GameState';
import { GameEvents } from '../systems/GameEvents';
import { HeroSystem, heroTouch } from '../systems/HeroSystem';
import { LUCK } from '../data/heroes';
import { MeleeSystem } from '../systems/MeleeSystem';
import { WeaponSystem } from '../systems/WeaponSystem';
import { prewarmLooks, spawnEnemy } from '../systems/ZombieFactory';
import { PROFESSIONS } from '../data/zombies';
import { Rng, randomSeed } from '../utils/rng';
import { pixelText } from '../utils/text';
import { ensureUiTextures, iconKey, type IconName } from '../ui/theme';
import { propKey } from '../art/PropArt';
import { PROP_TUNING } from '../data/scenery';
import { describeLoot, mergeLoot } from '../explore/Expedition';
import { PropSystem, type Interaction } from '../scenery/PropSystem';
import { LightField } from '../explore/LightField';
import { LIGHT } from '../data/light';
import { TouchAim } from '../input/TouchAim';
import { fieldScenery } from '../scenery/locations';
import type { PlacedProp, SceneryResult } from '../scenery/SceneryBuilder';
import type { PrologueStage, StageHint } from '../data/prologue';
import { addUiCamera, setViewZoom, splitUiObjects } from '../render/RenderScale';

export interface FieldResult {
  /** clean：潛入全程沒被發現；win：達成目標；failed：保護目標陣亡；down：主角倒下 */
  result: 'clean' | 'win' | 'failed' | 'down';
  kills: number;
}

export interface ExploreFieldData {
  spec: FieldSpec;
  /** 哪個事件：決定場景佈置（停車場、公車、倉庫…） */
  eventId?: string;
  onDone: (r: FieldResult) => void;
  /** 序章的一層樓：擺好位置的霧屍、陰影、教學提示（src/data/prologue.ts） */
  stage?: PrologueStage;
}

const FIELD_W = 960;
/** 單軸模式鏡頭拉近的倍率：上下不留大片空白，人和場景放大 */
const SINGLE_ZOOM = 1.5;
/** 單軸模式畫面中心的 y（世界座標）：上緣切在天花板下、下緣留一點地板 */
const SINGLE_VIEW_CY = 226;
/**
 * 單軸模式的縱深壓縮：整片背景（牆、立面、天空）往下推，後牆貼近走道，
 * 前面再加一排近景剪影——像窄走廊、窄巷，和 2.5D 的寬闊場地分得出來。
 */
const SINGLE_DEPTH_SHIFT = 46;

/** 潛入：霧屍基本視野 */
const VISION = 120;
const VISION_DY = 30;
/** 背後多近可以暗殺 */
const TAKEDOWN_X = 28;
const TAKEDOWN_Y = 12;

/** 潛入關卡裡還沒被驚動的霧屍：來回巡邏、停下、轉頭 */
interface Sleeper {
  z: Zombie;
  minX: number;
  maxX: number;
  dir: 1 | -1;
  pause: number;
  /** 警覺 0..1，滿了就發現主角 */
  alert: number;
  icon: Phaser.GameObjects.Text;
  cone: Phaser.GameObjects.Graphics;
}

interface Follower {
  m: CrewMember;
  img: Phaser.GameObjects.Image;
  ox: number;
  oy: number;
  x: number;
  y: number;
  cd: number;
  down: boolean;
}

/**
 * 探索裡的小關卡：沿用夜晚的主角、槍械、近戰、霧屍系統，換一套目標。
 * - 潛入（stealth）：霧屍在巡邏，有視野範圍；躲在陰影裡比較難被發現，從背後按 E 暗殺。
 *   被發現就全員驚醒，變成戰鬥（還是可以衝到出口）。
 * - 條件戰鬥（fight）：消滅全部／撐過時間／保護倖存者，可能禁止開槍。
 * 彈藥直接從據點的備彈扣，同行隊員會跟著開槍，也會受傷。
 */
export class ExploreFieldScene extends Phaser.Scene {
  private spec!: FieldSpec;
  private eventId?: string;
  private stage?: PrologueStage;
  /** 序章：已經醒來的霧屍（走近 wakeRange 才醒，醒了就不會再站著） */
  private awake = new Set<Zombie>();
  private hintText?: Phaser.GameObjects.Text;
  private hintBg?: Phaser.GameObjects.Rectangle;
  private hintsShown = new Set<StageHint>();
  /** 單軸模式：主鏡頭拉近，HUD 改由這個不縮放的鏡頭畫 */
  private uiCam?: Phaser.Cameras.Scene2D.Camera;
  private hintTimer = 0;
  /** 關卡寬度與出口位置（沿街前進比較長） */
  private worldW = FIELD_W;
  private exitX = FIELD_W - 34;
  /** 單軸：所有人都在同一條線上 */
  private single = false;
  /** 牆腳（背景地平線）的 y：單軸模式往下推 SINGLE_DEPTH_SHIFT */
  private groundY = GROUND_Y;
  private walkDot?: Phaser.GameObjects.Rectangle;
  private scenery!: SceneryResult;
  private props!: PropSystem;
  private interaction: Interaction | null = null;
  /** 靠近可互動的東西時浮在它上方的圖示；點圖示或點那個東西本身就互動（電腦也能按 F） */
  private interactBtn!: Phaser.GameObjects.Container;
  private interactIcon!: Phaser.GameObjects.Image;
  private interactLabel!: Phaser.GameObjects.Text;
  /** 蓋在道具本體上的點擊範圍 */
  private interactZone!: Phaser.GameObjects.Zone;
  private hiddenHint!: Phaser.GameObjects.Text;
  private onDone!: (r: FieldResult) => void;
  private exp!: Expedition;
  private player!: Player;
  private weapons!: WeaponSystem;
  private melee!: MeleeSystem;
  /** 觸控「持刀／持槍」切換鍵的字 */
  private stanceLabel?: Phaser.GameObjects.Text;
  private heroSys!: HeroSystem;
  /** 主角手上的武器（和夜晚一樣會換彈、拉栓、揮砍） */
  private rig!: WeaponRig;
  private input2!: InputManager;
  private touchAim!: TouchAim;
  private fx!: Fx;
  private camFeel!: CameraFeel;
  private crosshair!: Crosshair;
  /** 巴雷特的狙擊鏡、十字弓射出去的箭 */
  private scope!: ScopeView;
  private bolts!: BoltPickups;
  private screenFx!: ScreenFeedback;
  private zombies: Zombie[] = [];
  private sleepers: Sleeper[] = [];
  private followers: Follower[] = [];
  private shadows: Phaser.Geom.Rectangle[] = [];
  /** 光照（霧屍怕光）；序章不用 */
  private light?: LightField;
  private alerted = false;
  private ended = false;
  private kills = 0;
  private elapsed = 0;
  private toSpawn = 0;
  private spawnTimer = 0;
  private spawnEvery = 2;
  private rng = new Rng(randomSeed());
  private survivor?: { img: Phaser.GameObjects.Image; hp: number; maxHp: number; x: number; y: number; bar: (r: number) => void };
  private goalText!: Phaser.GameObjects.Text;
  private infoText!: Phaser.GameObjects.Text;
  /** 準星旁的彈匣格、換彈圈 */
  private aim!: AimReadout;
  /** 主角腳下的生命光圈、體力弧、噪音聲波 */
  private status!: HeroStatus;
  private takedownHint!: Phaser.GameObjects.Text;
  private noGunCooldown = 0;
  private unregister: (() => void)[] = [];

  constructor() {
    super('ExploreField');
  }

  init(data: ExploreFieldData): void {
    this.spec = data.spec;
    this.stage = data.stage;
    this.eventId = data.stage?.set ?? data.eventId;
    this.onDone = data.onDone;
  }

  create(): void {
    const exp = Expedition.current!;
    this.exp = exp;
    this.zombies = [];
    this.sleepers = [];
    this.followers = [];
    this.shadows = [];
    this.alerted = this.spec.mode === 'fight';
    this.ended = false;
    this.kills = 0;
    this.elapsed = 0;
    this.survivor = undefined;
    this.unregister = [];
    this.walkDot = undefined;
    this.awake = new Set();
    this.hintsShown = new Set();
    this.hintTimer = 0;
    // 場景物件每次重開都是新的，舊的提示框已經被銷毀
    this.hintText = undefined;
    this.hintBg = undefined;
    this.worldW = this.stage?.worldW ?? (this.spec.walk ? WALK.worldW : FIELD_W);
    this.exitX = this.worldW - 34;
    this.single = this.spec.axis === 'single' || !!this.spec.walk;
    this.groundY = GROUND_Y + (this.single ? SINGLE_DEPTH_SHIFT : 0);
    setSingleLane(this.single);
    // 單軸只在這個場景有效：結束就還原，夜晚防守照舊是 2.5D
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setSingleLane(false));
    AudioManager.setMood('night');

    this.cameras.main.setBounds(0, 0, this.worldW, GAME_HEIGHT);
    this.drawBackdrop();
    this.fx = Fx.attach(this);
    this.camFeel = CameraFeel.attach(this);
    createAtmosphere(this, { groundY: LANE_TOP + 14 });

    this.player = new Player(this, this.stage?.startX ?? 60, this.single ? SINGLE_LANE_Y : (LANE_TOP + LANE_BOTTOM) / 2, GameState.hero.maxHp);
    // 序章每一層都從滿血開始（樓梯間喘口氣）
    this.player.hp = this.stage ? this.player.maxHp : Math.max(1, exp.hp);
    this.fx.attachShadow(this.player.sprite, 22);
    this.rig = new WeaponRig(this, this.player.rigColors ?? heroRigColors(GameState.data.hero ?? 'soldier'));
    this.rig.setWeapon(GameState.data.armory.loadout[0] ?? 'm1911');
    const cam = this.cameras.main;
    this.uiCam = undefined;
    if (this.single) {
      // 單軸：大家都在同一條線上，上下的空間用不到，鏡頭拉近讓人和場景放大
      setViewZoom(cam, SINGLE_ZOOM);
      cam.startFollow(this.player.sprite, true, 0.12, 1, 0, SINGLE_LANE_Y - SINGLE_VIEW_CY);
      cam.setDeadzone(100, 0);
      this.uiCam = addUiCamera(this);
      this.uiCam.fadeIn(250, 0, 0, 0);
    } else {
      cam.startFollow(this.player.sprite, true, 0.12, 0);
      cam.setDeadzone(140, GAME_HEIGHT);
    }
    cam.fadeIn(250, 0, 0, 0);

    const armory = GameState.data.armory;
    this.weapons = new WeaponSystem(this, armory.loadout, armory.ammo, !!armory.finitePistol, GameState.data.hero === 'lucky' ? LUCK.critChance : 0);
    this.melee = new MeleeSystem(this, armory.melee);
    // 禁止開槍的關卡：一進場就拿著近戰武器，點畫面就是揮
    if (this.spec.meleeOnly) this.melee.lockStance();
    // 沒帶任何槍（純近戰主角）：整場都是近戰模式
    if (GameState.data.armory.loadout.length === 0) this.melee.lockStance();
    this.heroSys = new HeroSystem(this, this.player, this.melee, () => this.zombies);
    this.heroSys.onKill = () => this.kills++;
    this.input2 = new InputManager(this, { x: this.player.footX + 200, y: this.player.footY - 30 });
    this.touchAim = new TouchAim();
    this.crosshair = new Crosshair(this);
    this.scope = new ScopeView(this, this.weapons);
    this.bolts = new BoltPickups(this, this.weapons, armory.ammo, () => this.player.footY - this.rig.muzzle.y, clampLaneY);
    this.screenFx = new ScreenFeedback(this);
    attachAudio(this);
    this.wireFeedback();
    this.wireRig();

    this.spawnFollowers();
    this.props = new PropSystem(this, {
      player: this.player,
      zombies: () => this.zombies,
      others: () => this.context().others ?? [],
      onKill: (n) => (this.kills += n),
      onNoise: (n) => {
        exp.addNoise(n);
        if (n >= 20) this.raiseAlarm();
      },
      onLoot: (loot, x, y) => {
        mergeLoot(exp.bag, loot);
        this.fx.popText(x, y - 10, describeLoot(loot)[0] ?? '物資', '#f5d76e');
      },
      rollLoot: () => exp.rollLoot('small'),
      stealth: () => !this.alerted,
      onWindowLight: (o) => this.light?.openWindow(o, this.zombies),
    }, this.scenery);
    this.light = this.stage ? undefined : this.makeLight();
    const zone = exp.zone;
    prewarmLooks(this, Object.keys(zone.zombies));
    if (this.stage) this.setupStage(this.stage);
    else {
      const count = exp.zombieCount(this.spec);
      if (this.spec.mode === 'stealth') this.setupStealth(count);
      else this.setupFight(count);
    }
    this.buildHud();
    this.fireHints((w) => w === 'start');
    this.splitCameras();

    this.input.keyboard?.on('keydown-H', this.medkit, this);
    this.input.keyboard?.on('keydown-F', this.interact, this);
    this.input.keyboard?.on('keydown-L', this.flashlight, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown-L', this.flashlight, this);
      this.input.keyboard?.off('keydown-H', this.medkit, this);
      this.input.keyboard?.off('keydown-F', this.interact, this);
      this.unregister.forEach((fn) => fn());
    });
  }

  // ── 場景 ──

  /** 場景：依區域與事件擺出對應的環境（停車場有車、倉庫有貨架、公車頂有倖存者…） */
  private drawBackdrop(): void {
    const keep: [number, number][] = [[0, 110]];
    if (this.spec.goal === 'reach') keep.push([this.exitX - 50, this.worldW]);
    const before = this.children.list.length;
    this.scenery = fieldScenery(this, this.exp.zone.id, this.eventId, this.worldW, keep, this.spec.walk ? WALK.extras : 4);
    if (this.single) {
      this.compressDepth(before);
      this.clearLane();
      this.drawForeground();
    }
    if (this.spec.walk) this.drawWalkSign();
    // 出口（潛入目標）：一扇亮著綠光的門
    else if (this.spec.goal === 'reach') {
      const y = this.groundY + 1;
      // 頂樓的樓梯間小屋本身就有門
      if (this.stage?.id !== 'roof') this.add.image(this.exitX, y, propKey('door'), 1).setOrigin(0.5, 1).setDepth(5);
      const glow = this.add.rectangle(this.exitX, y - 24, 30, 52, 0x9ad17a, 0.14).setDepth(6);
      this.tweens.add({ targets: glow, alpha: 0.03, duration: 700, yoyo: true, repeat: -1 });
      pixelText(this, this.exitX, y - 58, this.stage?.exitLabel ?? '出口', 8, '#9ad17a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
    }
    // 序章：牆上漆著樓層的大字
    if (this.stage && this.stage.id !== 'roof') {
      // 漆在綠色牆裙上（鏡頭拉近後上方會被 HUD 擋住）
      pixelText(this, 30, this.groundY - 17, this.stage.floor, 14, '#d8d0b8').setOrigin(0.5).setDepth(-50).setAlpha(0.6);
    }
  }

  /** 單軸：背景整片往下推，擺件跟著移（貼牆的跟牆走、地上的排到走道正後方） */
  private compressDepth(from: number): void {
    const dy = SINGLE_DEPTH_SHIFT;
    const list = this.children.list;
    for (let i = from; i < list.length; i++) {
      const o = list[i] as Phaser.GameObjects.GameObject & { y?: number };
      if (typeof o.y === 'number') o.y += dy;
    }
    for (const pr of this.scenery.props) {
      if (pr.wall) pr.y += dy;
      // 地上的擺件：排在牆腳和走道之間那一窄條
      else pr.y = Math.min(SINGLE_LANE_Y - 8, Math.max(this.groundY + 14, pr.y + dy));
    }
  }

  /**
   * 單軸的近景：走道前方一排暗色剪影（課桌椅、欄杆、雜物），比走道捲得快一點，
   * 畫在角色腳下方，不擋身體。
   */
  private drawForeground(): void {
    const key = `fg-${this.eventId ?? this.exp.zone.id}-${Math.floor(Math.random() * 1e9)}`;
    const sf = 1.18;
    const w = Math.ceil(this.worldW * sf + GAME_WIDTH);
    const top = SINGLE_LANE_Y + 22;
    const h = GAME_HEIGHT - top;
    const g = this.make.graphics({}, false);
    g.fillStyle(0x07080a, 1).fillRect(0, 14, w, h);
    g.fillStyle(0x07080a, 0.6).fillRect(0, 10, w, 4);
    const indoor = this.scenery.setting === 'int';
    for (let x = this.rng.int(0, 60); x < w; x += this.rng.int(70, 150)) {
      const kind = this.rng.int(0, 2);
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
    this.add.image(0, top - 6, key).setOrigin(0).setScrollFactor(sf, 1).setDepth(depthForY(GAME_HEIGHT) + 5);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.textures.exists(key) && this.textures.remove(key));
  }

  /**
   * 單軸：走道那條線上不能有擋路的東西（不然只能左右走會被卡死）。
   * 擋在線上的道具挪到後排；線本身畫一條淡淡的磨損路面，讓人一眼看出只走這條。
   */
  private clearLane(): void {
    for (const pr of this.scenery.props) {
      if (pr.wall) continue;
      if (Math.abs(pr.y - SINGLE_LANE_Y) < 8) pr.y = SINGLE_LANE_Y - 8;
    }
    const g = this.add.graphics().setDepth(2);
    g.fillStyle(0x000000, 0.16).fillRect(0, SINGLE_LANE_Y - 6, this.worldW, 12);
    g.fillStyle(0xffffff, 0.04).fillRect(0, SINGLE_LANE_Y - 6, this.worldW, 1);
  }

  /** 沿街前進的終點：下一站的路牌，閃著「！」 */
  private drawWalkSign(): void {
    const x = this.exitX;
    const y = SINGLE_LANE_Y;
    const g = this.add.graphics().setDepth(depthForY(y) - 1);
    g.fillStyle(0x120f0d).fillRect(x - 2, y - 74, 5, 74);
    g.fillStyle(0x5a5e66).fillRect(x - 1, y - 73, 3, 73);
    g.fillStyle(0x120f0d).fillRect(x - 28, y - 92, 56, 22);
    g.fillStyle(0x2e6b3a).fillRect(x - 27, y - 91, 54, 20);
    g.fillStyle(0x4c9a5a).fillRect(x - 27, y - 91, 54, 1);
    pixelText(this, x, y - 81, this.spec.exitLabel ?? '下一站', 8, '#ffffff').setOrigin(0.5).setDepth(70);
    const bang = pixelText(this, x, y - 106, '！', 12, '#ffd24a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
    this.tweens.add({ targets: bang, y: y - 110, duration: 450, yoyo: true, repeat: -1 });
    const glow = this.add.rectangle(x, y - 40, 40, 80, 0xffd24a, 0.08).setDepth(6);
    this.tweens.add({ targets: glow, alpha: 0.02, duration: 700, yoyo: true, repeat: -1 });
  }

  /** 場景佈置裡標記成「保護目標」的擺件（公車、避難所的門） */
  private protectPiece(): PlacedProp | undefined {
    return this.scenery.props.find((p) => p.role === 'protect');
  }

  private spawnFollowers(): void {
    const offsets = [
      { ox: -22, oy: -16 },
      { ox: -30, oy: 14 },
    ];
    this.exp.squad.forEach((m, i) => {
      if ((this.exp.crewHp.get(m.id) ?? 0) <= 0) return;
      const key = ensureCrewTexture(this, m) ?? 'player';
      const o = offsets[i % offsets.length];
      const x = this.player.footX + o.ox;
      const y = clampLaneY(this.player.footY + o.oy);
      const img = this.add.image(x, y, key, 0).setOrigin(0.5, 63 / 64);
      if (key === 'player') img.setTint(COMPANION_ROLES[m.role].tint);
      this.followers.push({ m, img, ox: o.ox, oy: o.oy, x, y, cd: 1 + i * 0.4, down: false });
    });
  }

  /** 依區域權重挑敵人：還沒解鎖的不出；潛入只挑人形（動物不會乖乖站崗） */
  private pickProfession(humansOnly: boolean): string {
    const z = this.exp.zone.zombies;
    const day = GameState.data.day;
    const ids = Object.keys(z).filter((id) => {
      const p = PROFESSIONS[id];
      return p && p.unlockDay <= day && (!humansOnly || (p.body ?? 'human') === 'human');
    });
    return this.rng.weighted(ids, (k) => z[k]) ?? 'basic';
  }

  /** 生一隻（屍犬、屍鴉成群出現）；回傳第一隻 */
  private makeZombie(x: number, y: number, humansOnly = false): Zombie {
    const id = this.pickProfession(humansOnly);
    const n = humansOnly ? 1 : (PROFESSIONS[id]?.pack ?? 1);
    const day = GameState.data.day;
    let first: Zombie | null = null;
    for (let i = 0; i < n; i++) {
      const z = spawnEnemy(this, id, x + i * 14 * Math.sign(x - this.player.footX || 1), clampLaneY(y + this.rng.int(-14, 14) * (i ? 1 : 0)), { day });
      this.zombies.push(z);
      first ??= z;
    }
    return first!;
  }

  // ── 序章 ──

  /** 指定職業的霧屍（序章的位置、種類都是設計好的） */
  private placeZombie(id: string, x: number, y: number): Zombie {
    const z = spawnEnemy(this, id, x, clampLaneY(y), { day: 1 });
    this.zombies.push(z);
    return z;
  }

  private setupStage(st: PrologueStage): void {
    const y = this.single ? SINGLE_LANE_Y : (LANE_TOP + LANE_BOTTOM) / 2;
    prewarmLooks(this, [...new Set([...(st.zombies ?? []), ...(st.sleepers ?? [])].map((z) => z.id).concat(st.reinforce?.ids ?? []))]);
    if (this.spec.mode === 'stealth') {
      this.player.speedMul = 0.75;
      for (const [x, w] of st.shadows ?? []) {
        const r = new Phaser.Geom.Rectangle(x, LANE_TOP - 6, w, LANE_BOTTOM - LANE_TOP + 12);
        this.shadows.push(r);
        this.add.rectangle(r.x, r.y, r.width, r.height, 0x000000, 0.42).setOrigin(0).setDepth(9);
      }
      for (const s of st.sleepers ?? []) {
        const z = this.placeZombie(s.id, s.x, y);
        const dir = s.facing ?? 1;
        z.setFlipX(dir < 0);
        const range = s.patrol ?? 0;
        const icon = pixelText(this, s.x, y - 70, '', 10, '#ffd24a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
        const cone = this.add.graphics().setDepth(8);
        // 站崗不動的：只會停下來轉頭
        this.sleepers.push({ z, minX: s.x - range, maxX: s.x + range, dir, pause: range ? this.rng.float(0.5, 2) : this.rng.float(2.5, 4), alert: 0, icon, cone });
      }
    } else {
      for (const s of st.zombies ?? []) {
        const z = this.placeZombie(s.id, s.x, y);
        z.setFlipX(s.x > this.player.footX);
      }
    }
    if (st.reinforce) {
      this.toSpawn = st.reinforce.count;
      this.spawnEvery = st.reinforce.every;
      this.spawnTimer = st.reinforce.delay ?? st.reinforce.every;
    }
  }

  /** 序章：還沒醒的霧屍在原地晃，主角走近才撲過來 */
  private dormant(z: Zombie): boolean {
    const st = this.stage;
    if (!st?.wakeRange || this.awake.has(z)) return false;
    if (Math.abs(z.footX - this.player.footX) <= st.wakeRange || z.hp < z.maxHp) {
      this.awake.add(z);
      return false;
    }
    return true;
  }

  /** 教學提示：符合條件的第一次跳出來，蓋掉上一則 */
  private fireHints(match: (w: StageHint['when']) => boolean): void {
    const st = this.stage;
    if (!st) return;
    for (const h of st.hints) {
      if (this.hintsShown.has(h) || !match(h.when)) continue;
      this.hintsShown.add(h);
      this.showHint(this.sys.game.device.input.touch ? h.touch ?? h.text : h.text);
    }
  }

  private showHint(text: string): void {
    if (!this.hintText) {
      this.hintBg = this.add.rectangle(GAME_WIDTH / 2, 62, 10, 20, 0x000000, 0.62).setStrokeStyle(1, 0xf5d76e, 0.6).setScrollFactor(0).setDepth(205);
      this.hintText = pixelText(this, GAME_WIDTH / 2, 62, '', 9, '#fff3c4').setOrigin(0.5).setScrollFactor(0).setDepth(206);
    }
    const t = this.hintText;
    const bg = this.hintBg!;
    t.setText(text);
    bg.setSize(t.width + 20, t.height + 10);
    bg.setPosition(GAME_WIDTH / 2, 62);
    this.tweens.killTweensOf([t, bg]);
    t.setAlpha(1);
    bg.setAlpha(1);
    t.setScale(0.9);
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.easeOut' });
    AudioManager.ui('confirm');
    this.hintTimer = 8;
  }

  private updateHints(dt: number): void {
    if (!this.stage) return;
    const p = this.player;
    const grabbed = !!this.heroSys.hud()?.grabbed;
    this.fireHints((w) => {
      if (w === 'grab') return grabbed;
      if (w === 'kill') return this.kills > 0;
      if (w === 'alert') return this.alerted && this.spec.mode === 'stealth';
      if (typeof w === 'object' && 'x' in w) return p.footX >= w.x;
      if (typeof w === 'object' && 'seconds' in w) return this.elapsed >= w.seconds;
      return false;
    });
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0 && this.hintText) this.tweens.add({ targets: [this.hintText, this.hintBg], alpha: 0, duration: 500 });
    }
  }

  // ── 潛入 ──

  private setupStealth(count: number): void {
    // 潛行：腳步放輕，走得比較慢
    this.player.speedMul = 0.75;
    // 陰影區：躲在裡面比較不容易被看到
    for (let i = 0; i < 4; i++) {
      const x = 160 + i * 190 + this.rng.int(-30, 30);
      const w = this.rng.int(60, 90);
      const r = new Phaser.Geom.Rectangle(x, LANE_TOP - 6, w, LANE_BOTTOM - LANE_TOP + 12);
      this.shadows.push(r);
      this.add.rectangle(r.x, r.y, r.width, r.height, 0x000000, 0.42).setOrigin(0).setDepth(9);
    }
    const span = (this.exitX - 80 - 220) / Math.max(1, count);
    // 白天戶外：霧屍怕光，一半躲在陰影裡（只在陰影裡來回）
    const sunny = !!this.light && !this.light.indoor && this.light.level(0, LANE_TOP + 40, false) >= LIGHT.strong;
    const shade = sunny ? Phaser.Utils.Array.Shuffle(this.shadows.slice()) : [];
    for (let i = 0; i < count; i++) {
      const hide = i % 2 === 0 ? shade.pop() : undefined;
      const x = hide ? hide.centerX : 220 + span * (i + 0.5) + this.rng.int(-20, 20);
      const y = this.rng.int(LANE_TOP + 6, LANE_BOTTOM - 6);
      const z = this.makeZombie(x, y, true);
      const range = hide ? Math.max(0, hide.width / 2 - 10) : this.rng.int(20, 70);
      const dir = this.rng.chance(0.5) ? 1 : -1;
      z.setFlipX(dir < 0);
      const icon = pixelText(this, x, y - 70, '', 10, '#ffd24a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3);
      const cone = this.add.graphics().setDepth(8);
      this.sleepers.push({ z, minX: x - range, maxX: x + range, dir, pause: this.rng.float(0, 2), alert: 0, icon, cone });
    }
  }

  private inShadow(x: number, y: number): boolean {
    return this.shadows.some((r) => r.contains(x, y));
  }

  private updateSleepers(dt: number): void {
    const p = this.player;
    const range = VISION * this.exp.stealthMul();
    const hidden = this.inShadow(p.footX, p.footY) || this.props.isHidden(p.footX, p.footY);
    const lit = !hidden && (this.props.isLit(p.footX, p.footY) || !!this.light?.flashOn);
    const dark = this.props.powerOff ? PROP_TUNING.stealthDark : 1;
    this.hiddenHint.setVisible(p.alive && (hidden || lit)).setText(hidden ? '隱蔽中' : '燈光下！').setColor(hidden ? '#9ad17a' : '#ffd24a');
    this.hiddenHint.setPosition(p.footX, p.footY - 62);
    const alarms = this.props.alarms();
    let best: Sleeper | null = null;
    for (const s of this.sleepers) {
      const z = s.z;
      if (z.dead) {
        s.icon.destroy();
        s.cone.destroy();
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
        if (s.pause <= 0 && this.rng.chance(0.5)) s.dir = s.dir === 1 ? -1 : 1;
      } else if (this.light?.avoids(z.footX, z.footX + s.dir * 10, z.footY)) {
        // 怕光：不走進強光，回頭
        s.dir = s.dir === 1 ? -1 : 1;
        s.pause = this.rng.float(0.6, 1.4);
      } else {
        z.footX += s.dir * 14 * (this.light?.speedMul(z.footX, z.footY) ?? 1) * dt;
        if (z.footX < s.minX || z.footX > s.maxX) {
          z.footX = Phaser.Math.Clamp(z.footX, s.minX, s.maxX);
          s.dir = s.dir === 1 ? -1 : 1;
          s.pause = this.rng.float(1, 2.6);
        } else if (this.rng.chance(dt * 0.15)) s.pause = this.rng.float(0.8, 2);
      }
      z.setFlipX(s.dir < 0);
      z.idle(s.pause > 0 ? 0 : dt);

      // 視野
      const dx = p.footX - z.footX;
      const dy = Math.abs(p.footY - z.footY);
      const ahead = dx * s.dir > 0;
      // 霧屍在強光裡看不清、在暗處看得遠；主角比牠亮很多（或開手電筒）就很好認
      const zr = range * (this.light?.visionMul(z.footX, z.footY) ?? 1);
      const exposed = !hidden && (lit || !!this.light?.playerExposed(z.footX, z.footY));
      const light = (exposed ? (this.light?.flashOn ? LIGHT.flashlight.detectMul : PROP_TUNING.stealthLit) : 1) * dark;
      let rate = 0;
      if (p.alive && ahead && Math.abs(dx) < zr && dy < VISION_DY) {
        rate = (0.5 + (1 - Math.abs(dx) / zr) * 1.8) * light;
        if (hidden) rate *= 0.3;
        if (p.moveFactor > 0.7) rate *= 1.3;
      } else if (Math.hypot(dx, dy * 1.6) < 26 && p.moveFactor > 0.3) {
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
        this.raiseAlarm(z);
        return;
      }
      // 背後暗殺
      const behind = dx * s.dir < 0 && Math.abs(dx) < TAKEDOWN_X && dy < TAKEDOWN_Y;
      if (behind && p.alive) best = s;
    }
    this.sleepers = this.sleepers.filter((s) => !s.z.dead);
    this.takedownHint.setVisible(!!best);
    if (best) {
      this.takedownHint.setPosition(best.z.footX, best.z.footY - 78);
      const st = this.input2.state;
      // 近戰模式下點畫面（攻擊鍵）也能暗殺
      if (st.meleePressed || (this.melee.stance && st.firePressed)) {
        this.takedown(best);
        st.meleePressed = false;
        st.meleeHeld = false;
        st.firePressed = false;
        st.fireHeld = false;
      }
    }
  }

  private takedown(s: Sleeper): void {
    const z = s.z;
    this.player.facing = z.footX > this.player.footX ? 1 : -1;
    AudioManager.play('melee_slash', { volume: 0.6 });
    // 安靜的一刀：不會吵醒其他霧屍
    if (z.takeDamage(99999, 0, { dirX: this.player.facing, type: 'slash' })) this.kills++;
    this.fx.blood(z.footX, z.footY - 30, this.player.facing, z.footY, 8, 0.6);
    this.fx.popText(z.footX, z.footY - 60, '暗殺', '#c8e6c9');
    this.camFeel.addTrauma(0.1);
  }

  /** 被發現了：所有霧屍醒來，變成戰鬥 */
  private raiseAlarm(by?: Zombie): void {
    if (this.alerted) return;
    this.alerted = true;
    this.player.speedMul = 1;
    for (const s of this.sleepers) {
      s.icon.destroy();
      s.cone.destroy();
    }
    this.sleepers = [];
    this.takedownHint.setVisible(false);
    if (by) {
      this.fx.popText(by.footX, by.footY - 70, '！', '#ff6b6b');
      GameEvents.of(this).emit('enemy:groan', { enemyId: by.def.id, x: by.footX, y: by.footY });
    }
    AudioManager.play('wave_horn', { volume: 0.6 });
    this.exp.addNoise(15);
    this.goalText.setText(this.stage ? '被發現了！衝到樓梯口' : '被發現了！殺光牠們，或衝到出口').setColor('#ff8a80');
    this.fireHints((w) => w === 'alert');
  }

  // ── 戰鬥 ──

  /**
   * 沿街前進：霧屍零星站在前方的街上，走近了才撲過來（WALK.wakeRange）。
   * 噪音大的時候，背後還會再跟上來幾隻。
   */
  private setupWalk(count: number): void {
    const from = 360;
    const to = this.exitX - 120;
    for (let i = 0; i < count; i++) {
      const x = from + ((to - from) * (i + 0.5)) / count + this.rng.int(-40, 40);
      this.makeZombie(x, SINGLE_LANE_Y);
    }
    this.toSpawn = Math.floor(this.exp.noise / 40);
    this.spawnEvery = 9;
    this.spawnTimer = 6;
  }

  private setupFight(count: number): void {
    const spec = this.spec;
    if (spec.walk) return this.setupWalk(count);
    const first = Math.ceil(count / 2);
    for (let i = 0; i < first; i++) {
      const right = i % 3 !== 2;
      const x = right ? this.rng.int(420, this.worldW - 30) : this.rng.int(-30, 10);
      this.makeZombie(x, this.rng.int(LANE_TOP, LANE_BOTTOM));
    }
    this.toSpawn = count - first;
    if (spec.goal === 'survive' || spec.goal === 'protect') {
      // 限時：源源不絕
      const secs = spec.seconds ?? 25;
      this.toSpawn = Math.round(count * 1.6);
      this.spawnEvery = secs / (this.toSpawn + 2);
    } else this.spawnEvery = 2.2;
    this.spawnTimer = this.spawnEvery;
    if (spec.goal === 'protect') {
      // 保護目標：場景有指定（公車頂上的人、避難所的門）就用它，否則是站在路中間的倖存者
      const piece = this.protectPiece();
      const x = piece?.x ?? 300;
      const y = piece && !piece.wall ? piece.y + 2 : piece ? LANE_TOP + 4 : (LANE_TOP + LANE_BOTTOM) / 2;
      const door = piece?.id === 'barricadedoor';
      // 站在公車頂：畫在車頂上，霧屍圍在車邊抓
      const standY = piece?.id === 'bus' ? piece.y - 104 : y;
      const img = door
        ? this.add.image(x, GROUND_Y + 1, propKey('barricadedoor')).setOrigin(0.5, 1).setDepth(6)
        : this.add.image(x, standY, 'player', 0).setOrigin(0.5, 63 / 64).setTint(0xd8c090).setFlipX(true).setDepth(depthForY(y) + 1);
      if (!door) this.fx.attachShadow(img as unknown as Phaser.GameObjects.Sprite, 20);
      if (piece?.id === 'bus') this.tweens.add({ targets: img, y: standY - 2, duration: 300, yoyo: true, repeat: -1 });
      const top = door ? GROUND_Y - 92 : standY - 70;
      const label = pixelText(this, x, top, door ? '避難所的門' : '倖存者', 8, '#ffd24a').setOrigin(0.5).setDepth(70);
      label.setStroke('#000000', 3);
      this.add.rectangle(x - 16, top + 10, 32, 4, 0x000000).setDepth(70);
      const bar = this.add.rectangle(x - 15, top + 11, 30, 2, 0x9ad17a).setOrigin(0, 0.5).setDepth(71);
      bar.setX(x - 15);
      this.survivor = {
        img,
        hp: 120,
        maxHp: 120,
        x,
        y,
        bar: (r) => {
          bar.width = 30 * Math.max(0, r);
        },
      };
      this.player.footX = piece?.id === 'bus' ? x - 210 : x - 50;
    }
  }

  private spawnEdge(): void {
    // 室內：有門的話，霧屍有時候破門而出（封住的門不會）
    const doors = this.props.spawnDoors().filter((d) => Math.abs(d.x - this.player.footX) > 90);
    const ids = this.stage?.reinforce?.ids;
    const spawn = (x: number, y: number) => {
      if (ids) this.awake.add(this.placeZombie(this.rng.pick(ids), x, y));
      else this.makeZombie(x, y);
    };
    if (doors.length && this.rng.chance(this.stage ? 0.8 : 0.45)) {
      const at = this.props.burstDoor(this.rng.pick(doors));
      spawn(at.x, at.y);
      return;
    }
    // 序章的走廊：門都封住了，就從身後的樓梯追下來
    if (this.stage && this.stage.spec.goal === 'reach') {
      spawn(Math.max(-30, this.cameras.main.scrollX - 24), this.rng.int(LANE_TOP, LANE_BOTTOM));
      return;
    }
    const cam = this.cameras.main;
    const left = this.rng.chance(this.stage ? 0.5 : 0.35);
    const x = left ? Math.max(-30, cam.scrollX - 24) : Math.min(this.worldW + 30, cam.scrollX + GAME_WIDTH + 24);
    spawn(x, this.rng.int(LANE_TOP, LANE_BOTTOM));
  }

  // ── HUD ──

  private buildHud(): void {
    const fix = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T): T => {
      o.setScrollFactor(0);
      o.setDepth(200);
      return o;
    };
    // 不鋪頂端黑條：生命是主角腳下的光、噪音是主角身上的聲波圈（src/ui/HeroStatus.ts），
    // 上方只留一行標題（序章是樓層）與一條細細的路程線
    const title = this.stage
      ? this.spec.title
      : this.spec.mode === 'stealth' ? `潛入：${this.spec.title}` : this.spec.meleeOnly ? `${this.spec.title}（禁止開槍）` : this.spec.title;
    this.goalText = fix(pixelText(this, GAME_WIDTH / 2, 6, title, 8, '#ffd24a').setOrigin(0.5, 0).setStroke('#000000', 3));
    this.infoText = fix(pixelText(this, GAME_WIDTH - 6, 6, '', 7).setOrigin(1, 0).setStroke('#000000', 3));
    if (this.spec.walk) {
      // 路程線：畫面最上緣一條細線，起點 → 下一站
      const x0 = GAME_WIDTH / 2 - 90;
      fix(this.add.rectangle(x0, 2, 180, 2, 0x000000, 0.5).setOrigin(0, 0));
      fix(this.add.rectangle(x0 + 180, 3, 4, 4, 0xffd24a).setStrokeStyle(1, 0x000000));
      this.walkDot = fix(this.add.rectangle(x0, 3, 4, 4, 0x9ad17a).setStrokeStyle(1, 0x000000));
    }
    const touch = this.sys.game.device.input.touch;
    // 彈藥改到準星旁邊（src/ui/AimReadout.ts）
    this.aim = new AimReadout(this);
    this.status = new HeroStatus(this, this.player.sprite);
    const help = this.stage
      ? touch
        ? ''
        : this.spec.mode === 'stealth'
          ? 'A／D 左右移動・躲進陰影・從背後按 E 暗殺・H 醫療包'
          : 'A／D 左右移動・左鍵揮棒（按住連揮）・F 互動・H 醫療包'
      : this.single
      ? touch
        ? '只能左右移動・路邊的箱子可以打開'
        : this.spec.walk
          ? 'A／D 左右移動・往右走到下一站・F 互動（翻箱、開門）・H 醫療包'
          : 'A／D 左右移動・前後都會有霧屍・H 醫療包'
      : this.spec.mode === 'stealth'
        ? touch
          ? '躲進陰影・從背後按近戰暗殺'
          : 'WASD 移動・躲進陰影或掩體後・從背後按 E 暗殺・F 互動・H 醫療包'
        : touch
          ? ''
          : 'F 互動（封門・斷電）・射擊油桶引爆・H 醫療包';
    // 操作說明：開場看幾秒就淡出，不一直壓在地面上
    const helpText = fix(pixelText(this, GAME_WIDTH / 2, GAME_HEIGHT - 14, help, 7, '#90a4ae').setOrigin(0.5).setStroke('#000000', 3));
    this.tweens.add({ targets: helpText, alpha: 0, delay: 8000, duration: 800 });
    this.buildInteractButton();
    this.hiddenHint = pixelText(this, 0, 0, '', 7, '#9ad17a').setOrigin(0.5).setDepth(70).setStroke('#000000', 3).setVisible(false);
    this.takedownHint = pixelText(this, 0, 0, touch ? '近戰：暗殺' : 'E 暗殺', 8, '#c8e6c9').setOrigin(0.5).setDepth(70).setStroke('#000000', 3).setVisible(false);
    this.tweens.add({ targets: this.takedownHint, alpha: 0.5, duration: 400, yoyo: true, repeat: -1 });

    if (touch) {
      this.touchButton(GAME_WIDTH - 38, GAME_HEIGHT - 38, '換彈', () => queueAction('reload'));
      this.touchButton(GAME_WIDTH - 76, GAME_HEIGHT - 38, '換槍', () => queueAction('next'));
      this.touchButton(GAME_WIDTH - 38, GAME_HEIGHT - 76, '近戰', () => {
        queueAction('melee');
        holdAction('melee', true);
      }, () => holdAction('melee', false));
      if (!this.spec.meleeOnly) this.stanceLabel = this.touchButton(GAME_WIDTH - 76, GAME_HEIGHT - 114, '持刀', () => queueAction('stance'));
      this.touchButton(GAME_WIDTH - 76, GAME_HEIGHT - 76, '醫療', () => this.medkit());
      if (this.light?.indoor) this.touchButton(GAME_WIDTH - 114, GAME_HEIGHT - 114, '手電', () => this.flashlight());
      if (GameState.data.hero === 'soldier') this.touchButton(GAME_WIDTH - 114, GAME_HEIGHT - 76, '擊倒', () => (heroTouch.skill = true));
    }
  }

  /**
   * 互動圖示：靠近電箱、門、車時浮在它頭上，點圖示或點那個東西本身就互動，不用另外找互動鍵。
   * 點到的不會被當成開火（stopPropagation 擋掉場景的 pointerdown）。
   */
  private buildInteractButton(): void {
    ensureUiTextures(this);
    const ring = this.add.circle(0, 0, 10, 0x0d1216, 0.85).setStrokeStyle(1, 0x90caf9, 0.95);
    this.interactIcon = this.add.image(0, 0, iconKey('bolt'));
    this.interactLabel = pixelText(this, 0, 13, '', 7, '#90caf9').setOrigin(0.5, 0).setStroke('#000000', 3);
    this.interactBtn = this.add.container(0, 0, [ring, this.interactIcon, this.interactLabel]).setDepth(70).setVisible(false);
    const press = (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      this.interact();
    };
    // 點擊範圍比圖示大，手指才按得到
    this.interactBtn.setInteractive({ hitArea: new Phaser.Geom.Rectangle(-16, -16, 32, 40), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
    this.interactBtn.on('pointerdown', press);
    this.interactZone = this.add.zone(0, 0, 10, 10).setOrigin(0.5, 1).setDepth(69);
    this.interactZone.setInteractive({ useHandCursor: true });
    this.interactZone.on('pointerdown', press);
    this.interactZone.disableInteractive();
  }

  private refreshInteractButton(): void {
    const it = this.interaction;
    const btn = this.interactBtn;
    if (!it) {
      if (btn.visible) {
        btn.setVisible(false);
        this.interactZone.disableInteractive();
      }
      return;
    }
    const o = it.prop;
    const ic: IconName = o.kind === 'fusebox' ? 'bolt' : o.kind === 'door' ? 'barricade' : 'sound';
    if (!btn.visible) {
      btn.setVisible(true).setScale(0.4);
      this.tweens.add({ targets: btn, scale: 1, duration: 140, ease: 'Back.Out' });
      this.interactZone.setInteractive();
    }
    this.interactIcon.setTexture(iconKey(ic));
    const touch = this.input2.state.touch;
    this.interactLabel.setText(touch ? it.label : `F ${it.label}`);
    const bob = Math.round(Math.sin(this.time.now / 220) * 1.5);
    btn.setPosition(o.x, o.y - o.h - 14 + bob);
    // 道具本體：牆上的東西（門、電箱）高度照圖，地上的車照寬高
    this.interactZone.setPosition(o.x, o.y).setSize(o.w, o.h);
    const hit = this.interactZone.input?.hitArea as Phaser.Geom.Rectangle | undefined;
    hit?.setTo(0, 0, o.w, o.h);
  }

  private touchButton(x: number, y: number, label: string, fn: () => void, onRelease?: () => void): Phaser.GameObjects.Text {
    const b = this.add.circle(x + 16, y + 16, 16, 0x000000, 0.45).setStrokeStyle(1, 0xffffff, 0.5).setScrollFactor(0).setDepth(200);
    const text = pixelText(this, x + 16, y + 16, label, 7).setOrigin(0.5).setScrollFactor(0).setDepth(201).setAlpha(0.8);
    b.setAlpha(0.75);
    b.setInteractive().on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      fn();
    });
    if (onRelease) b.on('pointerup', onRelease).on('pointerout', onRelease);
    this.unregister.push(registerUIRect({ x, y, w: 32, h: 32 }));
    return text;
  }

  private refreshHud(): void {
    const p = this.player;
    if (this.walkDot) this.walkDot.x = GAME_WIDTH / 2 - 90 + 180 * Phaser.Math.Clamp((p.footX - 60) / (this.exitX - 70), 0, 1);
    this.stanceLabel?.setText(this.melee.stance ? '持槍' : '持刀');
    const s = GameState.data.supplies;
    const parts = [`醫療 ${s.medkit}`];
    const lf = this.light;
    if (lf && (lf.indoor || lf.flashOn)) parts.push(`手電筒 ${Math.ceil(lf.battery)}s${lf.flashOn ? '・開' : ''}`);
    if (this.spec.seconds && this.spec.mode === 'fight') parts.unshift(`剩 ${Math.max(0, Math.ceil(this.spec.seconds - this.elapsed))} 秒`);
    else if (this.alerted) parts.unshift(`剩 ${this.zombies.length + this.toSpawn} 隻`);
    const hh = this.heroSys?.hud();
    if (hh?.sprinting) parts.unshift('衝刺中');
    if (hh?.skill) parts.push(`${hh.skill} ${hh.skillReady ? '就緒' : '…'}`);
    this.infoText.setText(parts.join('　'));
  }

  // ── 輔助用品 ──

  private interact(): void {
    if (this.ended || !this.interaction) return;
    this.props.interact(this.interaction);
  }

  private flashlight(): void {
    if (this.ended) return;
    this.light?.toggleFlash();
  }

  /**
   * 光照：戶外看陽光（傍晚、起霧較弱），室內越深越暗。
   * 開場跳一行說明，讓玩家知道這一場光對霧屍的影響。
   */
  private makeLight(): LightField {
    const exp = this.exp;
    const hours = GameState.data.route?.hours;
    const sun = exp.intel === INTEL.quiet ? LIGHT.sunFog : hours !== undefined && hours <= LIGHT.duskHours ? LIGHT.sunDusk : LIGHT.sunDay;
    const indoor = this.scenery.setting === 'int';
    const lf = new LightField(this, {
      indoor,
      worldW: this.worldW,
      sun,
      props: this.props,
      shadows: () => this.shadows,
      player: this.player,
      battery: { get: () => exp.flashlight, set: (v) => (exp.flashlight = v) },
    });
    const touch = this.sys.game.device.input.touch;
    const msg = indoor
      ? `室內越深越暗，霧屍越兇・${touch ? '「手電」' : 'L '}手電筒照牠會僵住・拉開窗簾讓陽光進來`
      : sun >= LIGHT.strong
        ? '大白天：陽光下的霧屍動作遲緩，牠們會躲在陰影裡'
        : sun === LIGHT.sunFog
          ? '起霧了：陽光被擋住，霧屍不再遲緩'
          : '傍晚：陽光變弱，霧屍快要不怕了';
    const t = pixelText(this, GAME_WIDTH / 2, 22, msg, 7, '#ffe9a0').setOrigin(0.5, 0).setScrollFactor(0).setDepth(200).setStroke('#000000', 3);
    this.tweens.add({ targets: t, alpha: 0, delay: 6000, duration: 800, onComplete: () => t.destroy() });
    return lf;
  }

  private medkit(): void {
    if (this.ended) return;
    useMedkit(this, this.player);
  }

  // ── 主迴圈 ──

  update(_t: number, deltaMs: number): void {
    if (this.ended) {
      this.crosshair?.release();
      return;
    }
    const dt = Math.min(deltaMs / 1000, 0.05) * this.fx.timeScale;
    const realDt = Math.min(deltaMs / 1000, 0.05);
    this.elapsed += dt;
    const inp = this.input2.update();
    const p = this.player;
    // 觸控：移動和面向分開（攻擊中鎖住面向，可以倒退打）；自動瞄準開著時改寫瞄準點
    const aimRes = this.touchAim.update(realDt, inp, p, this.zombies, {
      stance: this.melee.stance,
      meleeBusy: this.melee.busy,
      meleeReach: this.melee.def.reach,
      gunRange: this.weapons.active.def.range,
    });
    // 單軸：大家都在同一條線上，瞄準高度鎖在身體的高度（手機點哪裡都打得到前方）
    if (this.single) inp.aimY = Phaser.Math.Clamp(inp.aimY, p.footY - 60, p.footY - 16);

    // 潛入中：近戰鍵先拿來暗殺
    if (!this.alerted) this.updateSleepers(dt);

    // 近戰模式切換先處理：近戰模式中按換槍是回到槍
    const melee = this.melee.handleInput(inp);
    if (inp.selectWeapon >= 0) this.weapons.select(inp.selectWeapon);
    if (inp.nextWeapon) this.weapons.next();
    // 揮擊中按換彈不吃鍵：收招後自動開始換
    if (this.melee.reloadNow(inp.reloadPressed, realDt)) this.weapons.reload();
    // 槍的冷卻、換彈用真實時間：卡肉不會拖慢射速
    this.weapons.update(realDt);
    // 近戰方向：滑鼠照游標；觸控看 TouchAim（面向／自動鎖定），不是按鈕所在的右下角
    const meleeAim = aimRes.meleeX;
    if (melee.swing && p.alive) {
      this.weapons.cancelReload();
      this.melee.trySwing(p, meleeAim, melee.pressed);
    }
    const meleeRes = this.melee.update(dt, p, this.zombies);
    this.kills += meleeRes.kills;
    // 潛行時腳步放輕；衝刺變快、被抓住變超慢
    const heroMul = this.heroSys.update(dt, inp.moveX !== 0 || inp.moveY !== 0);
    p.speedMul = (this.alerted ? this.melee.moveMul(this.weapons.active.def.moveMul) : 0.75) * heroMul;
    p.update(dt, inp.moveX, inp.moveY, this.melee.aimX(p, aimRes.faceX), { minX: 20, maxX: this.worldW - 16 });

    // 手上的武器先擺好姿勢，子彈從真正的槍口射出
    this.rig.setWeapon(this.weapons.active.def.id);
    const mp = this.melee.pose;
    this.rig.setMelee(mp ? { id: this.melee.def.id, ...mp } : null);
    this.rig.bodyDrawsArms = this.player.setMeleePose(mp ?? null);
    this.rig.grip = this.player.grip;
    this.updateRig(dt, inp.aimX, inp.aimY);
    const muzzleX = this.rig.muzzle.x;
    const muzzleY = this.rig.muzzle.y;
    this.noGunCooldown = Math.max(0, this.noGunCooldown - realDt);
    if (this.spec.meleeOnly) {
      if (inp.firePressed && !this.melee.stance && this.noGunCooldown <= 0) {
        this.noGunCooldown = 1.2;
        const warn = pixelText(this, GAME_WIDTH / 2, 52, this.sys.game.device.input.touch ? '不能開槍！按「近戰」' : '不能開槍！用近戰（E／右鍵）', 9, '#ff8a80')
          .setOrigin(0.5, 0)
          .setScrollFactor(0)
          .setDepth(210)
          .setStroke('#000000', 3);
        this.tweens.add({ targets: warn, alpha: 0, delay: 700, duration: 400, onComplete: () => warn.destroy() });
      }
    } else {
      this.scope.update(realDt, inp.scopeToggle, p.alive && melee.gunAllowed && !this.weapons.unarmed, p.footX, inp.aimX, inp.aimY);
      const def = this.weapons.active.def;
      const shot = p.alive && melee.gunAllowed
        ? this.weapons.tryFire(muzzleX, muzzleY, inp.aimX, inp.aimY, inp.fireHeld, inp.firePressed, this.zombies, p.moveFactor)
        : null;
      if (shot) {
        this.rig.fire();
        this.shotFeedback(muzzleX, muzzleY, shot.angle);
        this.kills += shot.kills;
        if (def.silent) {
          // 十字弓：不加噪音、巡邏的霧屍聽不到；只有中箭沒死的那隻會叫起來
          if (shot.hits > shot.kills) this.raiseAlarm();
        } else {
          this.exp.addNoise(NOISE.perShot);
          // 潛入中開槍：全部驚醒
          this.raiseAlarm();
        }
      }
    }
    this.bolts.update(p.footX, p.footY);
    const aimDist = Phaser.Math.Distance.Between(muzzleX, muzzleY, inp.aimX, inp.aimY);
    const climbY = Math.tan(Phaser.Math.DegToRad(this.weapons.climbDeg)) * Math.abs(inp.aimX - muzzleX);
    this.crosshair.update(realDt, inp.aimX, inp.aimY - climbY, this.weapons.spreadNow(p.moveFactor), aimDist, p.alive && !this.melee.stance);
    this.screenFx.update(realDt, p.hp, p.maxHp);
    // 狀態畫在主角身上（src/ui/）：生命＝腳下的光、體力＝藍弧、噪音＝聲波圈、彈藥跟著準星
    this.status.update(realDt, { footX: p.footX, footY: p.footY, hp: p.hp, maxHp: p.maxHp, alive: p.alive, stamina: this.melee.staminaRatio, noise: this.stage ? undefined : this.exp.noise / NOISE.max });
    const wa = this.weapons.active;
    this.aim.update(realDt, {
      aimX: inp.aimX,
      aimY: inp.aimY - climbY,
      gun: p.alive && !this.melee.stance && !this.weapons.unarmed,
      ammo: wa.ammo,
      magazine: wa.def.magazine,
      reserve: this.weapons.reserve(),
      reloading: this.weapons.reloading,
      reloadProgress: this.weapons.reloadProgress,
      weaponId: wa.def.id,
      weaponName: wa.def.name,
      meleeStance: this.melee.stance,
      meleeName: this.melee.def.name,
      chain: this.melee.chain,
      headX: p.footX,
      headY: p.footY - 62,
      grabbed: this.heroSys?.hud()?.grabbed,
    });

    this.updateFollowers(dt);
    this.props.update(dt);
    this.light?.update(dt, this.zombies);
    if (!this.single) {
      this.props.collide(p);
      for (const z of this.zombies) if (!z.dead && z.spec.body !== 'crow') this.props.collide(z);
    }
    this.interaction = p.alive ? this.props.nearestInteraction() : null;
    this.refreshInteractButton();

    if (this.alerted) {
      const ctx = this.context();
      for (const z of this.zombies) {
        // 沿街前進：前方遠處的霧屍先站著晃，走近了才醒
        if ((this.spec.walk && z.footX - p.footX > WALK.wakeRange) || this.dormant(z)) z.idle(dt);
        else z.update(dt, ctx);
      }
      if (this.toSpawn > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnTimer = this.spawnEvery;
          this.toSpawn--;
          this.spawnEdge();
        }
      }
    }
    this.zombies = this.zombies.filter((z) => z.active && !z.dead);
    for (let i = 0; i < this.zombies.length; i++) {
      for (let j = i + 1; j < this.zombies.length; j++) Zombie.separate(this.zombies[i], this.zombies[j]);
    }
    this.refreshHud();
    this.updateHints(realDt);
    this.splitCameras();
    this.checkEnd();
  }

  /** 單軸模式：HUD 類物件只給不縮放的鏡頭畫，其他（世界、背景、霧）只給拉近的主鏡頭畫 */
  private splitCameras(): void {
    if (this.uiCam) splitUiObjects(this, this.uiCam);
  }

  private context(): ZombieContext {
    const others: ZombieTarget[] = [];
    for (const f of this.followers) {
      if (f.down) continue;
      others.push({ x: f.x, y: f.y, alive: true, hit: (d) => this.hurtFollower(f, d) });
    }
    const sv = this.survivor;
    if (sv && sv.hp > 0) {
      others.push({
        x: sv.x,
        y: sv.y,
        alive: true,
        hit: (d) => {
          sv.hp = Math.max(0, sv.hp - d);
          sv.bar(sv.hp / sv.maxHp);
          sv.img.setTintFill(0xffffff);
          this.time.delayedCall(60, () => (sv.img.texture.key === 'player' ? sv.img.setTint(0xd8c090) : sv.img.clearTint()));
        },
      });
    }
    others.push(...this.props.lureTargets());
    return {
      blockX: -100000,
      hitBlock: () => {},
      player: { x: this.player.footX, y: this.player.footY, alive: this.player.alive },
      hitPlayer: (d, fx, fy, src) => this.heroSys.hitPlayer(d, fx, fy, src),
      others,
      zombies: this.zombies,
      aggroRange: 4000,
      speedMul: this.light ? (x, y) => this.light!.speedMul(x, y) : undefined,
    };
  }

  /** 隊員跟在主角身後；戰鬥中定時開槍援護 */
  private updateFollowers(dt: number): void {
    const p = this.player;
    for (const f of this.followers) {
      if (f.down) continue;
      const tx = p.footX + f.ox * p.facing;
      const ty = clampLaneY(p.footY + f.oy);
      f.x += (tx - f.x) * Math.min(1, dt * 3);
      f.y += (ty - f.y) * Math.min(1, dt * 3);
      const bob = Math.abs(Math.sin(this.elapsed * 8 + f.ox)) * Math.min(1, Math.abs(tx - f.x) / 10) * 1.5;
      f.img.setPosition(Math.round(f.x), Math.round(f.y - bob)).setDepth(depthForY(f.y));
      if (!this.alerted || this.spec.meleeOnly) {
        f.img.setFlipX(p.facing < 0);
        continue;
      }
      f.cd -= dt;
      const st = crewStats(f.m);
      // 近戰型：衝上去砍附近的霧屍
      if (st.melee) {
        const ms = st.melee;
        let near: Zombie | null = null;
        let nd = 70;
        for (const z of this.zombies) {
          if (z.dead) continue;
          const d = Math.hypot(z.footX - f.x, (z.footY - f.y) * 2);
          if (d < nd) {
            nd = d;
            near = z;
          }
        }
        if (!near) continue;
        const dir = near.footX < f.x ? -1 : 1;
        f.img.setFlipX(dir < 0);
        // 往目標靠近（覆蓋跟隨位置）
        f.x += (near.footX - dir * ms.reach * 0.7 - f.x) * Math.min(1, dt * 5);
        f.y += (near.footY - f.y) * Math.min(1, dt * 4);
        if (nd <= ms.reach + 12 && f.cd <= 0) {
          f.cd = ms.windup + ms.active + ms.recovery + 0.1;
          const killed = near.takeHit({
            amount: ms.damage,
            type: ms.damageType,
            penetration: ms.penetration,
            knockback: ms.knockback,
            stagger: ms.stagger,
            headshot: false,
            dirX: dir,
            source: 'ally',
            weaponId: ms.id,
          });
          this.fx.blood(near.footX - 4 * dir, near.footY - 30, dir, near.footY, 4, 0.9);
          GameEvents.of(this).emit('ally:shoot', { role: f.m.role, x: f.x, y: f.y - 30, angle: dir > 0 ? 0 : Math.PI, weaponId: ms.id });
          if (killed) this.kills++;
          this.exp.addNoise(0.3);
        }
        continue;
      }
      const gun = st.gun;
      let target: Zombie | null = null;
      let bestD = gun.range;
      for (const z of this.zombies) {
        if (z.dead) continue;
        const d = Math.hypot(z.footX - f.x, (z.footY - f.y) * 1.4);
        if (d < bestD) {
          bestD = d;
          target = z;
        }
      }
      if (target) f.img.setFlipX(target.footX < f.x);
      if (target && f.cd <= 0) {
        f.cd = 1 / gun.fireRate + 0.3;
        const head = this.rng.chance(gun.headChance);
        const sx = f.x + (target.footX < f.x ? -12 : 12);
        const sy = f.y - 40;
        const ty2 = target.footY - (head ? 52 : 34) * (target.def.scale ?? 1);
        this.fx.bulletTracer(sx, sy, target.footX, ty2);
        this.fx.muzzleLight(sx, sy, 0.6);
        GameEvents.of(this).emit('ally:shoot', { role: f.m.role, x: sx, y: sy, angle: Math.atan2(ty2 - sy, target.footX - sx), weaponId: gun.weaponId });
        const killed = target.takeDamage(gun.damage * 1.6, gun.knockback, { headshot: head, dirX: Math.sign(target.footX - f.x) || 1 });
        if (killed) this.kills++;
        this.exp.addNoise(1);
      }
    }
  }

  private hurtFollower(f: Follower, d: number): void {
    // 閃避：瘦小、身手矯健的人比較難被打中
    if (this.rng.chance(crewStats(f.m).dodge)) {
      this.fx.popText(f.x, f.y - 60, '閃開！', '#b3e5fc');
      return;
    }
    const hp = Math.max(0, (this.exp.crewHp.get(f.m.id) ?? 0) - d);
    this.exp.crewHp.set(f.m.id, hp);
    f.img.setTintFill(0xffffff);
    this.time.delayedCall(60, () => (f.img.texture.key === 'player' ? f.img.setTint(COMPANION_ROLES[f.m.role].tint) : f.img.clearTint()));
    if (hp <= 0 && !f.down) {
      f.down = true;
      this.fx.popText(f.x, f.y - 60, `${f.m.name} 倒下了！`, '#ff8a80');
      this.tweens.add({ targets: f.img, angle: f.img.flipX ? 90 : -90, alpha: 0.6, duration: 300 });
      GameEvents.of(this).emit('ally:hurt', { name: f.m.name, role: f.m.role, amount: d, hp: 0, maxHp: crewStats(f.m).maxHp, x: f.x, y: f.y });
    }
  }

  private checkEnd(): void {
    const p = this.player;
    if (!p.alive) return this.finish('down');
    const s = this.spec;
    if (this.survivor && this.survivor.hp <= 0) return this.finish('failed');
    if (s.goal === 'reach' && p.footX >= this.exitX - 10) return this.finish(this.alerted ? 'win' : 'clean');
    if (s.walk) return;
    // 序章一定要走到樓梯口才算過關
    if (!this.stage && this.alerted && (s.goal === 'clear' || s.goal === 'reach') && this.zombies.length === 0 && this.toSpawn === 0) {
      return this.finish(s.mode === 'stealth' ? 'win' : 'win');
    }
    if ((s.goal === 'survive' || s.goal === 'protect') && this.elapsed >= (s.seconds ?? 25)) return this.finish('win');
  }

  private finish(result: FieldResult['result']): void {
    if (this.ended) return;
    this.ended = true;
    this.exp.hp = Math.max(0, this.player.hp);
    this.exp.kills += this.kills;
    this.weapons.unloadAll();
    const msg = this.spec.walk && result !== 'down'
      ? `抵達${this.spec.exitLabel ?? '下一站'}`
      : this.stage && result !== 'down' && result !== 'failed'
        ? result === 'clean' && this.spec.mode === 'stealth' ? '神不知鬼不覺' : this.stage.doneText
        : { clean: '神不知鬼不覺', win: '任務完成', failed: '倖存者沒能撐住……', down: '你倒下了' }[result];
    const ok = result === 'clean' || result === 'win';
    const t = pixelText(this, GAME_WIDTH / 2, 140, msg, 16, ok ? '#9ad17a' : '#ff6b6b').setOrigin(0.5).setScrollFactor(0).setDepth(250).setStroke('#000000', 4);
    t.setScale(0.6);
    this.tweens.add({ targets: t, scale: 1, duration: 200, ease: 'Back.easeOut' });
    AudioManager.play(ok ? 'stinger_win' : 'stinger_lose');
    // 限時目標達成時，場上的霧屍退回霧裡
    for (const z of this.zombies) this.tweens.add({ targets: z, alpha: 0, duration: 600 });
    this.time.delayedCall(1300, () => {
      this.uiCam?.fadeOut(250, 0, 0, 0);
      this.cameras.main.fadeOut(250, 0, 0, 0);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        const cb = this.onDone;
        const kills = this.kills;
        this.scene.stop();
        cb({ result, kills });
      });
    });
  }

  private wireFeedback(): void {
    const bus = GameEvents.of(this);
    bus.on('enemy:hit', (e) => this.crosshair.hit(e.headshot ? 'headshot' : e.killed ? 'kill' : 'hit'));
    bus.on('player:hurt', (e) => {
      const h = FEEL.hurt;
      const strength = Math.min(1, e.amount / 15);
      this.camFeel.addTrauma(h.trauma * (0.6 + 0.4 * strength));
      this.screenFx.hurt(strength);
      this.fx.freeze(h.hitStop);
      rumble(90, 0.5 + 0.5 * strength);
    });
    // 腫脹霧屍爆開：波及主角與其他霧屍
    bus.on('enemy:burst', (e) => {
      const inRange = (x: number, y: number) => Math.hypot(x - e.x, (y - e.y) * 1.6) <= e.radius;
      if (this.player.alive && inRange(this.player.footX, this.player.footY)) this.player.takeDamage(e.damage, e.x, e.y);
      this.camFeel.addTrauma(0.3);
      for (const z of this.zombies) if (!z.dead && inRange(z.footX, z.footY)) z.takeDamage(e.damage, 6, { dirX: Math.sign(z.footX - e.x) || 1, type: 'blast' });
    });
  }

  private shotFeedback(x: number, y: number, angle: number): void {
    const def: FirearmDef = this.weapons.active.def;
    // 開槍不晃鏡頭（全畫面晃動刺眼又暈）；後座力表現在槍和人身上
    this.crosshair.fired();
    this.fx.muzzleLight(x, y, def.pellets > 1 ? 1.3 : 1);
    if (def.selfKnockback > 0) this.player.push(-Math.cos(angle) * def.selfKnockback);
    if (def.cls !== 'revolver' && def.id !== 'coach' && !def.cycleSound) {
      const ej = this.rig.eject;
      this.fx.ejectShell(ej.x, ej.y, this.player.footY + 2, this.player.facing, shellKey(def));
    }
    this.fx.muzzleSmoke(x, y, angle);
  }

  /** 主角的武器姿勢：從肩膀指向瞄準點，角度限制在面向的前方 ±70°（同 DefenseScene） */
  private updateRig(dt: number, aimX: number, aimY: number): void {
    const p = this.player;
    const sx = p.footX + 3 * p.facing;
    const sy = p.footY - 35;
    let a = Math.atan2(aimY - sy, aimX - sx);
    const lim = Phaser.Math.DegToRad(70);
    if (p.facing > 0) a = Phaser.Math.Clamp(a, -lim, lim);
    else a = Math.PI + Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(a - Math.PI), -lim, lim);
    this.rig.setVisible(p.alive && !this.weapons?.unarmed);
    this.rig.update(dt, { footX: p.footX, footY: p.footY, facing: p.facing, aim: a, bob: p.bob, depth: p.sprite.depth, shoulder: p.shoulderLift });
  }

  /** 換彈、上膛的動作跟著武器系統的事件走 */
  private wireRig(): void {
    const bus = GameEvents.of(this);
    bus.on('player:reload-start', (e) => this.rig.startReload(e.duration, !!e.empty));
    bus.on('player:reload-round', (e) => this.rig.roundIn(!!e.clip));
    bus.on('player:reload-cancel', () => this.rig.endReload());
    bus.on('player:reload-end', () => this.rig.endReload());
    bus.on('player:rack', () => this.rig.rack());
    bus.on('player:cycle', (e) => {
      this.rig.cycle(e.delay);
      this.time.delayedCall((e.delay + 0.12) * 1000, () => {
        const ej = this.rig.eject;
        this.fx.ejectShell(ej.x, ej.y, this.player.footY + 2, this.player.facing, shellKey(this.weapons.active.def));
      });
    });
  }
}

function shellKey(def: FirearmDef): string {
  return def.ammo === '12ga' ? 'shell_12ga' : def.ammo === '556' || def.ammo === '762' ? 'shell_rifle' : 'shell_pistol';
}
