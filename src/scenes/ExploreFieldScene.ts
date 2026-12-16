import { ScopeView } from '../systems/ScopeView';
import { preloadAssetPacks } from '../render/assetPacks';
import { BoltPickups } from '../systems/BoltPickups';
import { heroRigColors } from '../art/HeroArt';
import Phaser from 'phaser';
import {
  GAME_HEIGHT,
  GROUND_Y,
  LANE_BOTTOM,
  LANE_TOP,
  SINGLE_LANE_Y,
  clampLaneY,
  setSingleLane,
} from '../config';
import { attachAudio } from '../audio/AudioBridge';
import { AudioManager } from '../audio/AudioManager';
import { WALK, type FieldSpec } from '../data/explore';
import { Player } from '../entities/Player';
import { WeaponRig } from '../entities/WeaponRig';
import { Zombie } from '../entities/Zombie';
import { Expedition } from '../explore/Expedition';
import { useMedkit } from '../explore/Supplies';
import { CameraFeel } from '../feel/CameraFeel';
import { Crosshair } from '../feel/Crosshair';
import { ScreenFeedback } from '../feel/ScreenFeedback';
import { AimReadout } from '../ui/AimReadout';
import { HeroStatus } from '../ui/HeroStatus';
import { createAtmosphere } from '../fx/Atmosphere';
import { Fx } from '../fx/Fx';
import { InputManager } from '../input/InputManager';
import { GameState, carriedGuns } from '../state/GameState';
import { HeroSystem } from '../systems/HeroSystem';
import { LUCK } from '../data/heroes';
import { MeleeSystem } from '../systems/MeleeSystem';
import { WeaponSystem } from '../systems/WeaponSystem';
import { prewarmLooks } from '../systems/ZombieFactory';
import { Rng, randomSeed } from '../utils/rng';
import { describeLoot, mergeLoot } from '../explore/Expedition';
import { PropSystem, type Interaction } from '../scenery/PropSystem';
import { LightField } from '../explore/LightField';
import { TouchAim } from '../input/TouchAim';
import type { SceneryResult } from '../scenery/SceneryBuilder';
import type { PrologueStage, StageHint } from '../data/prologue';
import { addUiCamera, setViewZoom } from '../render/RenderScale';
import { buildHud, makeLight, wireFeedback, wireRig } from './exploreField/hud';
import {
  drawBackdrop,
  fireHints,
  setupFight,
  setupStage,
  spawnFollowers,
} from './exploreField/setup';
import {
  FIELD_W,
  type Follower,
  SINGLE_DEPTH_SHIFT,
  SINGLE_VIEW_CY,
  SINGLE_ZOOM,
  type Sleeper,
} from './exploreField/shared';
import { raiseAlarm, setupStealth } from './exploreField/stealth';
import { context, splitCameras, update } from './exploreField/update';
import { type RoomAct, type RoomCtx, type RoomRuntime, setupRoom } from './exploreField/room';
import { installPause } from './PauseScene';
import { TutorialQueue, maybeFirstGunHint } from '../ui/TutorialQueue';

export interface FieldResult {
  /** clean：潛入全程沒被發現；win：達成目標；failed：保護目標陣亡；down：主角倒下；door／exit：室內房間走出入口 */
  result: 'clean' | 'win' | 'failed' | 'down' | 'door' | 'exit';
  kills: number;
  /** door／exit：走的是哪個出入口（src/data/interiors.ts 的 Passage.id） */
  via?: string;
}

export interface ExploreFieldData {
  spec: FieldSpec;
  /** 哪個事件：決定場景佈置（停車場、公車、倉庫…） */
  eventId?: string;
  onDone: (r: FieldResult) => void;
  /** 序章的一層樓：擺好位置的霧屍、陰影、教學提示（src/data/prologue.ts） */
  stage?: PrologueStage;
  /** 好運姐篇的室內房間（src/data/interiors.ts，流程由 InteriorScene 串） */
  room?: RoomCtx;
}

/**
 * 探索裡的小關卡：沿用夜晚的主角、槍械、近戰、霧屍系統，換一套目標。
 * - 潛入（stealth）：霧屍在巡邏，有視野範圍；躲在陰影裡比較難被發現，從背後按 E 暗殺。
 *   被發現就全員驚醒，變成戰鬥（還是可以衝到出口）。
 * - 條件戰鬥（fight）：消滅全部／撐過時間／保護倖存者，可能禁止開槍。
 * 彈藥直接從據點的備彈扣，同行隊員會跟著開槍，也會受傷。
 */
export class ExploreFieldScene extends Phaser.Scene {
  spec!: FieldSpec;
  eventId?: string;
  stage?: PrologueStage;
  /** 室內房間：出入口、躲藏點、可互動物件（見 exploreField/room.ts） */
  room?: RoomCtx;
  roomRt?: RoomRuntime;
  /** 靠近房間物件時的「按 F」動作（優先於 PropSystem 的互動） */
  roomAct: RoomAct | null = null;
  /** 開著密碼鍵盤等覆蓋畫面：主迴圈暫停 */
  paused = false;
  /** 序章：已經醒來的霧屍（走近 wakeRange 才醒，醒了就不會再站著） */
  awake = new Set<Zombie>();
  hintsShown = new Set<StageHint>();
  /** 單軸模式：主鏡頭拉近，HUD 改由這個不縮放的鏡頭畫 */
  uiCam?: Phaser.Cameras.Scene2D.Camera;
  /** 關卡寬度與出口位置（沿街前進比較長） */
  worldW = FIELD_W;
  exitX = FIELD_W - 34;
  /** 單軸：所有人都在同一條線上 */
  single = false;
  /** 牆腳（背景地平線）的 y：單軸模式往下推 SINGLE_DEPTH_SHIFT */
  groundY = GROUND_Y;
  walkDot?: Phaser.GameObjects.Rectangle;
  scenery!: SceneryResult;
  props!: PropSystem;
  interaction: Interaction | null = null;
  /** 靠近可互動的東西時浮在它上方的圖示；點圖示或點那個東西本身就互動（電腦也能按 F） */
  interactBtn!: Phaser.GameObjects.Container;
  interactIcon!: Phaser.GameObjects.Image;
  interactLabel!: Phaser.GameObjects.Text;
  /** 蓋在道具本體上的點擊範圍 */
  interactZone!: Phaser.GameObjects.Zone;
  hiddenHint!: Phaser.GameObjects.Text;
  onDone!: (r: FieldResult) => void;
  exp!: Expedition;
  player!: Player;
  weapons!: WeaponSystem;
  melee!: MeleeSystem;
  /** 觸控「持刀／持槍」切換鍵的字 */
  stanceLabel?: Phaser.GameObjects.Text;
  heroSys!: HeroSystem;
  /** 主角手上的武器（和夜晚一樣會換彈、拉栓、揮砍） */
  rig!: WeaponRig;
  input2!: InputManager;
  touchAim!: TouchAim;
  fx!: Fx;
  camFeel!: CameraFeel;
  crosshair!: Crosshair;
  /** 巴雷特的狙擊鏡、十字弓射出去的箭 */
  scope!: ScopeView;
  bolts!: BoltPickups;
  screenFx!: ScreenFeedback;
  zombies: Zombie[] = [];
  sleepers: Sleeper[] = [];
  followers: Follower[] = [];
  /** 小隊指令（馬克篇進攻，G 鍵）：true＝隊員守在原地，false＝跟上 */
  squadHold = false;
  shadows: Phaser.Geom.Rectangle[] = [];
  /** 光照（霧屍怕光）；序章不用 */
  light?: LightField;
  alerted = false;
  ended = false;
  kills = 0;
  elapsed = 0;
  toSpawn = 0;
  spawnTimer = 0;
  spawnEvery = 2;
  rng = new Rng(randomSeed());
  survivor?: { img: Phaser.GameObjects.Image; hp: number; maxHp: number; x: number; y: number; bar: (r: number) => void };
  goalText!: Phaser.GameObjects.Text;
  infoText!: Phaser.GameObjects.Text;
  /** 準星旁的彈匣格、換彈圈 */
  aim!: AimReadout;
  /** 主角腳下的生命光圈、體力弧、噪音聲波 */
  status!: HeroStatus;
  takedownHint!: Phaser.GameObjects.Text;
  noGunCooldown = 0;
  unregister: (() => void)[] = [];

  constructor() {
    super('ExploreField');
  }

  preload(): void {
    // 好運姐室內房間載室內包；一般探索／序章載後期據點與室內牆包（已載過會直接跳過）
    if (this.room) preloadAssetPacks(this, ['lucky', 'luckyInterior', 'interiorArt', 'heroAction'], '進入室內…');
    else preloadAssetPacks(this, ['outpostArt', 'interiorArt', 'animal', 'akaiWeapons', 'heroAction'], '進入探索…');
  }

  init(data: ExploreFieldData): void {
    this.spec = data.spec;
    this.stage = data.stage;
    this.room = data.room;
    this.roomRt = undefined;
    this.roomAct = null;
    this.paused = false;
    this.eventId = data.room?.room.set ?? data.stage?.set ?? data.eventId;
    this.onDone = data.onDone;
  }

  create(): void {
    const exp = Expedition.current!;
    this.exp = exp;
    this.zombies = [];
    this.sleepers = [];
    this.followers = [];
    this.squadHold = false;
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
    // 場景物件每次重開都是新的，舊的提示框已經被銷毀
    this.worldW = this.room?.room.worldW ?? this.stage?.worldW ?? (this.spec.walk ? WALK.worldW : FIELD_W);
    this.exitX = this.worldW - 34;
    this.single = this.spec.axis === 'single' || !!this.spec.walk;
    this.groundY = GROUND_Y + (this.single ? SINGLE_DEPTH_SHIFT : 0);
    setSingleLane(this.single);
    // 單軸只在這個場景有效：結束就還原，夜晚防守照舊是 2.5D
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setSingleLane(false));

    this.cameras.main.setBounds(0, 0, this.worldW, GAME_HEIGHT);
    drawBackdrop(this);
    this.fx = Fx.attach(this);
    this.camFeel = CameraFeel.attach(this);
    createAtmosphere(this, { groundY: LANE_TOP + 14 });

    this.player = new Player(this, this.room?.run.x ?? this.stage?.startX ?? 60, this.single ? SINGLE_LANE_Y : (LANE_TOP + LANE_BOTTOM) / 2, GameState.hero.maxHp);
    // 序章每一層都從滿血開始（樓梯間喘口氣）
    this.player.hp = this.room ? Math.max(1, this.room.run.hp || this.player.maxHp) : this.stage ? this.player.maxHp : Math.max(1, exp.hp);
    this.fx.attachShadow(this.player.sprite, 26) // 角色放大 1.2 倍，影子跟著放寬;
    this.rig = new WeaponRig(this, this.player.rigColors ?? heroRigColors(GameState.data.hero ?? 'soldier'));
    this.rig.setWeapon(carriedGuns(GameState.data.armory)[0] ?? 'm1911');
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
    this.weapons = new WeaponSystem(this, carriedGuns(armory), armory.ammo, !!armory.finitePistol, GameState.data.hero === 'lucky' ? LUCK.critChance : 0);
    this.melee = new MeleeSystem(this, armory.melee);
    // 禁止開槍的關卡：一進場就拿著近戰武器，點畫面就是揮
    if (this.spec.meleeOnly) this.melee.lockStance();
    // 沒帶任何槍（純近戰主角）：整場都是近戰模式
    if (carriedGuns(GameState.data.armory).length === 0) this.melee.lockStance();
    this.heroSys = new HeroSystem(this, this.player, this.melee, () => this.zombies);
    this.heroSys.onKill = () => this.kills++;
    this.input2 = new InputManager(this, { x: this.player.footX + 200, y: this.player.footY - 30 });
    this.touchAim = new TouchAim();
    this.crosshair = new Crosshair(this);
    this.scope = new ScopeView(this, this.weapons);
    this.bolts = new BoltPickups(this, this.weapons, armory.ammo, () => this.player.footY - this.rig.muzzle.y, clampLaneY);
    this.screenFx = new ScreenFeedback(this);
    // 一般探索是白天（explore）；好運姐室內房間與序章維持夜晚氛圍
    attachAudio(this, this.room || this.stage ? 'night' : 'explore');
    wireFeedback(this);
    wireRig(this);

    spawnFollowers(this);
    this.props = new PropSystem(this, {
      player: this.player,
      zombies: () => this.zombies,
      others: () => context(this).others ?? [],
      onKill: (n) => (this.kills += n),
      onNoise: (n) => {
        exp.addNoise(n);
        if (n >= 20) raiseAlarm(this);
      },
      onLoot: (loot, x, y) => {
        mergeLoot(exp.bag, loot);
        this.fx.popText(x, y - 10, describeLoot(loot)[0] ?? '物資', '#f5d76e');
      },
      rollLoot: () => exp.rollLoot('small'),
      stealth: () => !this.alerted,
      onWindowLight: (o) => this.light?.openWindow(o, this.zombies),
    }, this.scenery);
    this.light = this.stage || this.room ? undefined : makeLight(this);
    const zone = exp.zone;
    prewarmLooks(this, Object.keys(zone.zombies));
    if (this.room) setupRoom(this);
    else if (this.stage) setupStage(this, this.stage);
    else {
      const count = exp.zombieCount(this.spec);
      if (this.spec.mode === 'stealth') setupStealth(this, count);
      else setupFight(this, count);
    }
    buildHud(this);
    TutorialQueue.of(this).bindPlayerX(() => this.player.footX);
    maybeFirstGunHint(this);
    fireHints(this, (w) => w === 'start');
    splitCameras(this);

    // 共用暫停：Esc／Tab／右上 ❚❚／轉直向（密碼鍵盤、漫畫等覆蓋層開著時不開）
    installPause(this, {
      mode: this.room ? 'room' : this.stage ? 'prologue' : 'explore',
      title: this.spec.title,
      canPause: () => !this.ended && !this.paused,
    });
    this.input.keyboard?.on('keydown-H', this.medkit, this);
    this.input.keyboard?.on('keydown-F', this.interact, this);
    this.input.keyboard?.on('keydown-G', this.squadOrder, this);
    this.input.keyboard?.on('keydown-L', this.flashlight, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown-L', this.flashlight, this);
      this.input.keyboard?.off('keydown-H', this.medkit, this);
      this.input.keyboard?.off('keydown-F', this.interact, this);
      this.input.keyboard?.off('keydown-G', this.squadOrder, this);
      this.unregister.forEach((fn) => fn());
    });
  }

  // ── 場景 ──

  // ── 序章 ──

  // ── 潛入 ──

  // ── 戰鬥 ──

  // ── HUD ──

  // ── 輔助用品 ──

  interact(): void {
    if (this.ended || this.paused) return;
    if (this.roomAct) {
      TutorialQueue.of(this).notify('interact');
      return this.roomAct.run();
    }
    if (!this.interaction) return;
    TutorialQueue.of(this).notify('interact');
    this.props.interact(this.interaction);
  }

  flashlight(): void {
    if (this.ended) return;
    this.light?.toggleFlash();
    if (this.light?.flashOn) TutorialQueue.of(this).notify('flashlight');
  }

  /** 小隊指令（馬克篇）：跟上／守住這裡切換，守住時記下每位隊員現在的位置 */
  squadOrder(): void {
    if (this.ended || this.followers.length === 0) return;
    this.squadHold = !this.squadHold;
    for (const f of this.followers) {
      f.holdX = this.squadHold ? f.x : undefined;
      f.holdY = this.squadHold ? f.y : undefined;
    }
    AudioManager.ui('confirm');
    this.fx.popText(this.player.footX, this.player.footY - 72, this.squadHold ? '指令：守住這裡！' : '指令：跟上！', '#9ad17a');
  }

  medkit(): void {
    if (this.ended) return;
    useMedkit(this, this.player);
  }

  // ── 主迴圈 ──

  update(_t: number, deltaMs: number): void {
    update(this, _t, deltaMs);
  }

}
