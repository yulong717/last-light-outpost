import { ScopeView } from '../systems/ScopeView';
import { preloadAssetPacks } from '../render/assetPacks';
import { BoltPickups } from '../systems/BoltPickups';
import { heroRigColors } from '../art/HeroArt';
import { barricadeKey } from '../art/ProceduralArt';
import Phaser from 'phaser';
import {
  GAME_HEIGHT,
  GROUND_Y,
  LANE_BOTTOM,
  LANE_TOP,
  SINGLE_LANE_Y,
  WORLD_WIDTH,
  setFloors,
  setSingleLane,
} from '../config';
import { barricadeFloors, getOutpostMap, outpostWaveMul, type FloorsDef } from '../data/scenery';
import { FLOORS_PAD } from '../scenery/FloorsStructure';
import { DUAL, setActiveSlots } from '../data/buildings';
import { addUiCamera, setViewZoom } from '../render/RenderScale';
import { BuildMode } from '../build/BuildMode';
import { Outpost } from '../build/Outpost';
import { buildNight } from '../data/waves';
import { prewarmLooks } from '../systems/ZombieFactory';
import { MeleeSystem } from '../systems/MeleeSystem';
import { WeaponRig } from '../entities/WeaponRig';
import { Barricade } from '../entities/Barricade';
import { Player } from '../entities/Player';
import { Zombie } from '../entities/Zombie';
import { attachAudio } from '../audio/AudioBridge';
import { createAtmosphere, type AtmosphereHandle } from '../fx/Atmosphere';
import { FogFront } from '../fx/FogFront';
import { Fx } from '../fx/Fx';
import { CameraFeel } from '../feel/CameraFeel';
import { Crosshair } from '../feel/Crosshair';
import { HeroStatus } from '../ui/HeroStatus';
import { AimReadout } from '../ui/AimReadout';
import { ScreenFeedback } from '../feel/ScreenFeedback';
import { InputManager } from '../input/InputManager';
import { TouchAim } from '../input/TouchAim';
import { GameState, carriedGuns } from '../state/GameState';
import { WaveSpawner } from '../systems/WaveSpawner';
import { WeaponSystem } from '../systems/WeaponSystem';
import {
  CompanionSystem,
  type CompanionHud,
  type CompanionOrder,
} from '../systems/CompanionSystem';
import { deployedCrew } from '../data/companions';
import { HeroSystem, type HeroHud } from '../systems/HeroSystem';
import { useMedkit } from '../explore/Supplies';
import { describeLoot } from '../explore/Expedition';
import { PropSystem } from '../scenery/PropSystem';
import { Terrain } from '../scenery/Terrain';
import type { SceneryResult } from '../scenery/SceneryBuilder';
import { ZombieDrops } from '../systems/ZombieDrops';
import { RescueEvent } from '../systems/RescueEvent';
import { Tutorial } from '../systems/Tutorial';
import { crateLoot, spawnZombie, toggleCrewSide, weakestBarricade } from './defense/field';
import { startDay, startTutorial } from './defense/flow';
import {
  BARRICADE_X,
  BASE_X,
  type Front,
  PLAYER_X,
  type TutorialSnapshot,
  scaleNight,
  singleLaneNight,
} from './defense/shared';
import { update } from './defense/update';
import { drawBackdrop, wireFeedback, wireRig } from './defense/view';

/** 進入據點時帶的資料 */
export interface DefenseSceneData {
  /** 換據點時拆掉舊建築退回的廢料（顯示用） */
  refund?: number;
  /** 新遊戲：看完序章先打一場開局教學，打完才進入第一天白天 */
  tutorial?: boolean;
}

/** 給 UIScene 讀的 HUD 資料 */
export interface HudData {
  playerHp: number;
  playerMaxHp: number;
  baseHp: number;
  baseMaxHp: number;
  barricadeHp: number;
  barricadeMaxHp: number;
  weaponName: string;
  weaponId: string;
  weaponModel: string;
  ammo: number;
  magazine: number;
  /** 備彈（Infinity = 無限） */
  reserve: number;
  /** 帶上場的槍（1／2 鍵：主武器、副武器）與目前拿的是第幾把 */
  slots: string[];
  slot: number;
  meleeName: string;
  meleeId: string;
  /** 近戰模式中（槍收起來） */
  meleeStance: boolean;
  /** 連段進度：第幾下／一串幾下（0 = 沒有連段）；streak 是連擊數 */
  meleeChain: { idx: number; len: number; streak: number; names?: string[] };
  /** 身上沒有槍（阿凱開局）：鎖在近戰模式，武器欄不列槍 */
  unarmed: boolean;
  /** 體力 0..1 */
  stamina: number;
  meleeBusy: boolean;
  reloading: boolean;
  reloadProgress: number;
  wave: number;
  totalWaves: number;
  kills: number;
  companions: CompanionHud[];
  companionOrder: CompanionOrder;
  /** 主角技能與糾纏狀態 */
  hero?: HeroHud;
  /** 開局教學中（上方改顯示「開局教學」） */
  tutorial?: boolean;
}

/**
 * 一天的流程：先是白天布置（在槽位上蓋建築、修理路障），按「開始夜晚」後進入夜晚防守。
 * 夜晚防守：2.5D 帶狀戰場。主角可在地面帶上前後左右移動，
 * 也能翻出路障外迎擊（風險自負）；鏡頭跟著主角水平捲動。
 */
export class DefenseScene extends Phaser.Scene {
  input2!: InputManager;
  touchAim!: TouchAim;
  weapons!: WeaponSystem;
  melee!: MeleeSystem;
  heroSys?: HeroSystem;
  spawner!: WaveSpawner;
  barricade!: Barricade;
  /** 防線：一般據點只有右邊一道；雙面據點（孤島小店）左右各一道 */
  fronts: Front[] = [];
  /** 雙面據點 */
  dual = false;
  /** 據點中心 x（雙面據點）／主角起始位置 */
  homeX = PLAYER_X;
  /** 下一隻霧屍從哪邊來（雙面據點左右交錯） */
  nextSide: 1 | -1 = 1;
  /** 多樓層據點（爛尾樓）：每層一條路，走樓梯換層 */
  floors?: FloorsDef;
  /** 正在爬樓梯：從哪裡爬到哪裡、進度 0..1 */
  climb: { x0: number; x1: number; y0: number; y1: number; t: number } | null = null;
  /** 上下鍵放開過才能再爬下一層（按住不會一路爬到頂） */
  stairReady = true;
  stairHinted = false;
  /** 今晚第一次有霧屍爬上頂樓時提示一次 */
  climbHinted = false;
  /** 透天厝：今晚還能往下丟幾件雜物、丟東西的冷卻 */
  junkLeft = 0;
  junkCd = 0;
  /** 透天厝：鐵門被撞開、全隊退上二樓了（退到第幾層） */
  retreated = -1;
  /** 雙面據點白天：隊員頭上的「守左／守右」標籤 */
  sideTags: Phaser.GameObjects.Text[] = [];
  player!: Player;
  companions!: CompanionSystem;
  zombies: Zombie[] = [];
  kills = 0;
  headshots = 0;
  ended = false;
  fx!: Fx;
  /** 主角手上的武器（手臂、槍、換彈動作） */
  rig!: WeaponRig;
  phase: 'day' | 'night' = 'day';
  outpost!: Outpost;
  build!: BuildMode;
  dusk?: Phaser.GameObjects.Rectangle;
  /** 白天調色物件（天空洗色＋日光提亮，入夜淡出銷毀，P1-7） */
  dayGradeObjs: Phaser.GameObjects.GameObject[] = [];
  /** 氣氛層控制（據點燈白天關、入夜亮） */
  atmosphere?: AtmosphereHandle;
  /** 遠方濃霧與霧中人影（src/fx/FogFront.ts） */
  fogFront!: FogFront;
  /** 今晚賺到的廢料（擊殺＋撐過的獎勵－維護費），結算畫面顯示 */
  scrapEarned = 0;
  /** 結算明細：擊殺廢料（遞減後） */
  scrapFromKills = 0;
  /** 今晚已結算幾隻擊殺廢料（遞減分段用，見 ECONOMY.killTiers） */
  scrapKillIndex = 0;
  /** 遞減後的小數累積，滿 1 才入帳（不無條件捨去） */
  scrapCarry = 0;
  /** 結算明細：守夜獎勵、路障完整度、維護費 */
  nightBonus = 0;
  barricadeIntegrity = 1;
  upkeepPaid = 0;
  camFeel!: CameraFeel;
  crosshair!: Crosshair;
  /** 主角腳下的生命光圈與體力弧（入夜才建立） */
  heroStatus?: HeroStatus;
  /** 準星旁的彈匣格、換彈圈 */
  aimReadout?: AimReadout;
  /** 巴雷特的狙擊鏡、十字弓射出去的箭（入夜才建立） */
  scope?: ScopeView;
  bolts?: BoltPickups;
  screenFx!: ScreenFeedback;
  scenery!: SceneryResult;
  /** 戰場上的油桶、車、木箱、路燈 */
  props!: PropSystem;
  /** 據點地形：立體障礙物、積水、沙坑、油漬（src/scenery/Terrain.ts） */
  terrain!: Terrain;
  /** 職業霧屍的掉落物（src/systems/ZombieDrops.ts） */
  drops!: ZombieDrops;
  /** 夜裡隨機的拯救倖存者事件（入夜才建立） */
  rescue?: RescueEvent;
  /** 開局教學（只有新遊戲第一場） */
  tutorial?: Tutorial;
  /** 單軸據點：不縮放的 HUD 鏡頭 */
  uiCam?: Phaser.Cameras.Scene2D.Camera;
  tutorialSnap?: TutorialSnapshot;

  constructor() {
    super('Defense');
  }

  preload(): void {
    // 後期據點建築模組與動物霧屍延遲載入（街口據點用核心包的街道圖，不必等）
    const map = getOutpostMap(GameState.data.outpostMap);
    preloadAssetPacks(this, map.id === 'street' ? ['animal', 'akaiWeapons', 'heroAction'] : ['outpostArt', 'animal', 'akaiWeapons', 'heroAction'], '前往據點…');
  }

  create(data: DefenseSceneData = {}): void {
    this.zombies = [];
    this.rescue = undefined;
    this.tutorial = undefined;
    this.tutorialSnap = undefined;
    this.kills = 0;
    this.headshots = 0;
    this.ended = false;
    this.phase = 'day';
    this.dayGradeObjs = [];
    this.scrapEarned = 0;
    this.scrapFromKills = 0;
    this.scrapKillIndex = 0;
    this.scrapCarry = 0;
    this.nightBonus = 0;
    this.barricadeIntegrity = 1;
    this.upkeepPaid = 0;

    // 單軸據點（窄巷）：大家都在同一條線上、只開放部分槽位；場景結束還原
    const map = getOutpostMap(GameState.data.outpostMap);
    setSingleLane(!!map.single);
    this.floors = map.floors;
    this.climb = null;
    this.stairReady = true;
    this.stairHinted = false;
    this.climbHinted = false;
    this.retreated = -1;
    this.junkCd = 0;
    this.junkLeft = map.floors?.levels.reduce((a, l) => a + (l.junk ?? 0), 0) ?? 0;
    setFloors(
      map.floors ? map.floors.levels.map((l) => l.y) : null,
      map.floors?.levels.map((l) => l.band),
    );
    setActiveSlots(map.single?.slots ?? map.dual?.slots ?? map.floors?.slots ?? null);
    this.dual = !!map.dual;
    this.homeX = this.dual ? DUAL.center : PLAYER_X;
    this.sideTags = [];
    this.uiCam = undefined;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      setSingleLane(false);
      setFloors(null);
      setActiveSlots(null);
    });
    // 先設好世界範圍：Fx 的地面血跡畫布依鏡頭範圍決定大小
    // 多樓層據點：鏡頭可以往左多捲一點，頂樓的人才不會被左上角的 HUD 擋住
    const pad = map.floors ? FLOORS_PAD : 0;
    this.cameras.main.setBounds(-pad, 0, WORLD_WIDTH + pad, GAME_HEIGHT);
    drawBackdrop(this);
    this.fx = Fx.attach(this);
    this.camFeel = CameraFeel.attach(this);
    // 貼地霧放在地面帶中段，燈掛在據點外牆上
    this.atmosphere = createAtmosphere(this, { groundY: LANE_TOP + 14, lamp: this.dual ? { x: DUAL.center, y: GROUND_Y - 120 } : { x: BASE_X - 6, y: GROUND_Y - 70 } });
    // 霧屍來的那一側：遠方一道濃霧，入夜湧上來，霧裡有人影（多樓層據點只在一樓的街上）
    const groundBand: [number, number] = map.floors
      ? (map.floors.levels[0].band ?? [map.floors.levels[0].y - 2, map.floors.levels[0].y + 2])
      : map.single
        ? [SINGLE_LANE_Y - 2, SINGLE_LANE_Y + 2]
        : [LANE_TOP, LANE_BOTTOM];
    this.fogFront = new FogFront(this, { sides: this.dual ? [1, -1] : [1], lane: groundBand, far: !map.floors && !map.single });

    const st = GameState.data;
    const barXR = this.dual ? DUAL.center + DUAL.barricadeOff : BARRICADE_X;
    const barXL = DUAL.center - DUAL.barricadeOff;
    // 路障用當地的東西堆（巷子是垃圾桶、國小是課桌椅…）
    const barTex = barricadeKey(map.barricade);
    // 多樓層據點：有路障的樓層各堆一道（第一道是主路障，第二道借用雙面據點的「第二道路障」存檔欄位）
    // 2.5D 地面帶那層（透天厝院子）照一般路障堆滿整條帶；單線樓層只堆在那層地板上
    const barFloors = barricadeFloors(map);
    const barLv = (k: number) => (map.floors && barFloors[k] !== undefined ? map.floors.levels[barFloors[k]] : undefined);
    const floorY = (k: number) => (barLv(k)?.band ? undefined : barLv(k)?.y);
    this.barricade = new Barricade(this, barLv(0)?.barricadeX ?? barXR, st.barricadeMaxHp, barLv(0)?.from ?? 1, barTex, floorY(0));
    const barricadeL = this.dual
      ? new Barricade(this, barXL, st.barricadeMaxHp, -1, barTex)
      : barFloors.length > 1
        ? new Barricade(this, barLv(1)?.barricadeX ?? barXR, st.barricadeMaxHp, barLv(1)?.from ?? 1, barTex, floorY(1))
        : undefined;
    if (map.floors) {
      this.fronts = map.floors.levels.map((l, i) => ({
        side: l.from ?? 1,
        floor: i,
        barricade: i === barFloors[0] ? this.barricade : i === barFloors[1] ? barricadeL : undefined,
        barX: l.barricadeX ?? barXR,
        baseX: l.baseX ?? BASE_X,
      }));
    } else {
      this.fronts = [{ side: 1, barricade: this.barricade, barX: barXR, baseX: this.dual ? DUAL.center + DUAL.storeHalf : BASE_X }];
      if (barricadeL) this.fronts.push({ side: -1, barricade: barricadeL, barX: barXL, baseX: DUAL.center - DUAL.storeHalf });
    }
    // 據點建築與路障耐久從 GameState 還原（跨夜保留）
    this.outpost = new Outpost(this, this.barricade, barricadeL);
    this.build = new BuildMode(this, this.outpost, {
      barricadeX: barXR,
      baseX: BASE_X,
      dual: this.dual ? { barricadeXL: barXL, center: DUAL.center, half: 3.5 * 34 } : undefined,
      floors: map.floors ? { second: barFloors[1] ?? -1, secondX: barLv(1)?.barricadeX ?? barXR } : undefined,
      pickExtra: this.dual || map.floors ? (x, y) => toggleCrewSide(this, x, y) : undefined,
    });
    // 多樓層據點：主角從指定的那層開始
    const startY = map.floors ? map.floors.levels[map.floors.startFloor].y : (LANE_TOP + LANE_BOTTOM) / 2;
    // 樓梯口有路障的那層（透天厝二樓）：站到路障內側的陽台上
    const startLv = map.floors?.levels[map.floors.startFloor];
    const startX = startLv?.from === -1 ? (startLv.barricadeX ?? this.homeX) + 40 : this.homeX;
    this.player = new Player(this, startX, startY, GameState.hero.maxHp);
    this.props = new PropSystem(this, {
      player: this.player,
      zombies: () => this.zombies,
      others: () => this.companions?.targets() ?? [],
      onKill: (n) => (this.kills += n),
      onLoot: (loot, x, y) => {
        GameState.addLoot(loot);
        this.fx.popText(x, y - 10, describeLoot(loot).join(' '), '#f5d76e');
      },
      rollLoot: () => crateLoot(this),
    }, this.scenery);

    this.terrain = new Terrain(this, map.terrain ?? []);

    this.drops = new ZombieDrops(this, {
      heal: (a) => this.player.heal(a),
      // 雙面據點：修比較爛的那一道
      repair: (a) => {
        const bar = weakestBarricade(this);
        return bar.alive ? bar.repair(a) : 0;
      },
    });

    // 戰場比畫面寬：鏡頭跟著主角水平捲動，中間留一段不跟的死區
    const cam = this.cameras.main;
    cam.startFollow(this.player.sprite, true, 0.12, 0);
    cam.setDeadzone(160, GAME_HEIGHT);
    cam.setFollowOffset(this.dual ? 0 : -90, 0);
    // 雙面據點：兩邊都要看，鏡頭置中跟著主角，死區縮小（主角站在小店前時左右路障都在畫面裡）
    if (this.dual) cam.setDeadzone(40, GAME_HEIGHT);
    if (map.single) {
      // 單軸：鏡頭拉近，HUD 類物件另用不縮放的鏡頭畫（同探索的單軸關卡）
      setViewZoom(cam, 1.5);
      cam.startFollow(this.player.sprite, true, 0.12, 1, this.dual ? 0 : -60, SINGLE_LANE_Y - 226);
      cam.setDeadzone(110, 0);
      this.uiCam = addUiCamera(this);
    }
    this.fx.attachShadow(this.player.sprite, 26) // 角色放大 1.2 倍，影子跟著放寬;
    this.rig = new WeaponRig(this, this.player.rigColors ?? heroRigColors(GameState.data.hero ?? 'soldier'));
    this.rig.setWeapon(carriedGuns(GameState.data.armory)[0] ?? 'm1911');

    this.screenFx = new ScreenFeedback(this);
    wireFeedback(this);
    wireRig(this);
    // 音效：訂閱 GameEvents，依鏡頭位置做左右聲道（見 src/audio/、docs/AUDIO.md）
    attachAudio(this, null); // 音樂氛圍由 flow.ts 依白天／夜晚階段切（day／night）

    // NPC 夥伴：白天就站在固守位置，入夜才開始行動
    this.companions = new CompanionSystem(this, {
      minX: this.dual ? 16 : BASE_X + 14,
      maxX: WORLD_WIDTH - 16,
      barricadeX: barXR,
      dual: this.dual ? { center: DUAL.center, barricadeXL: barXL } : undefined,
      floors: map.floors ? { ys: map.floors.levels.map((l) => l.y), bands: map.floors.levels.map((l) => !!l.band), holdMinX: map.floors.levels.map((l) => (l.from === -1 ? (l.barricadeX ?? 0) + 24 : 0)), from: map.floors.levels.map((l) => l.from ?? 1), crewFloors: map.floors.crewFloors } : undefined,
    });
    // 夜晚強度依可出戰的隊員人數縮放（單人開局比較溫和）；第一場防守用手調的教學波次（旗標，不看天數）。
    // 據點數量倍率先交給 buildNight 計入整夜預算抵銷（淨威脅只剩平方根倍率，見 waves.ts），
    // 之後 singleLaneNight／scaleNight 再把隻數乘回去。單軸把平民換成跑者的額外威脅用估計值一併計入。
    const base = buildNight(GameState.data.day, Math.random, deployedCrew(GameState.data.crew).length, !GameState.data.flags.firstNightDone, outpostWaveMul(map));
    const lane = singleLaneNight(base, map.single);
    const night = map.dual ? scaleNight(lane, map.dual.waves) : map.floors ? scaleNight(lane, map.floors.waves) : lane;
    prewarmLooks(this, night.flatMap((w) => w.groups.map((g) => g.enemy)));
    this.spawner = new WaveSpawner(this, night, (id) => spawnZombie(this, id));

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scene.stop('UI');
      this.scene.stop('BuildUI');
    });
    if (data.tutorial) startTutorial(this);
    else startDay(this);
    if (data.refund) this.time.delayedCall(500, () => this.fx.popText(this.homeX + 40, LANE_TOP - 40, `換據點：舊建築拆回 +${data.refund} 廢料`, '#f5d76e'));
  }

  nightMedkit(): void {
    if (this.phase !== 'night' || this.ended) return;
    useMedkit(this, this.player);
  }

  update(_time: number, deltaMs: number): void {
    update(this, _time, deltaMs);
  }

}
