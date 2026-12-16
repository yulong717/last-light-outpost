import Phaser from 'phaser';
import { GRIP_SHEETS, gripDataKey, gripKey } from '../art/MeleeGrip';
import { PAD, createWeaponTextures, setGunArt, setWeaponGrip, stripArms, type GunArtData } from '../art/WeaponArt';
import { PLACEHOLDER_COLORS } from '../config';
import { ENEMIES } from '../data/enemies';
import { createBarricadeStyles, createBarricadeTexture, registerHeadFrames } from '../art/ProceduralArt';
import { createBuildingTextures } from '../art/BuildingArt';
import { createGearTexture, registerProneDeath, zombieBaseOf } from '../art/ZombieComposer';
import { ZOMBIE_SHEETS } from '../art/sprites';
import { createFxTextures } from '../fx/FxTextures';
import { createPropTextures } from '../art/PropArt';
import { createHeroTextures } from '../art/HeroArt';
import { createLuckyAnims } from '../art/LuckyArt';
import { facModuleFiles } from '../scenery/FacadeModules';
import { ILLUS_ASSETS } from '../art/illusAssets';
import { applyHiResAssets, hasChar168, loadHiRes, shrinkTexture } from '../render/HiResAssets';
import { GUN_IDS, MELEE_IDS, packOfKey } from '../render/assetPacks';
import { showLoading, type LoadingUi } from '../render/loadingUi';
import { installTextureBudget } from '../render/installTextureBudget';
import { AKAI_DEATH_SEQ, AKAI_HIT_SEQ, AKAI_IDLE_SEQ, AKAI_WALK_SEQ, PLAYER_RELOAD_SEQ, PLAYER_SHOOT_SEQ, zombieSeqs } from '../art/frameAnim';

/** 新風格物件：[id, 每格寬, 每格高]（尺寸同 PropArt） */
const NEW_PROPS: [string, number, number][] = [
  // 32px/m 新規格（同 PropArt PROPS，PNG 已逐格 NN 縮放同步）
  ['barrel', 19, 28], ['crate', 21, 19], ['ammobox', 23, 13], ['gascan', 12, 12], ['jersey', 64, 26],
  ['sandbags', 62, 28], ['tires', 23, 21], ['dumpster', 58, 41], ['trashbags', 28, 19], ['cone', 13, 23],
  ['boxes', 38, 34], ['pallet', 40, 41], ['debris', 34, 11], ['hydrant', 15, 24], ['lamppost', 49, 190],
  ['car_white', 147, 46], ['car_red', 147, 46], ['car_blue', 147, 46], ['car_green', 147, 46], ['car_taxi', 147, 46],
  ['policecar', 147, 46], ['scooter', 58, 36], ['ambulance', 192, 85], ['truck', 224, 98], ['bus', 335, 102],
  // 好運姐篇室內第 2 批（tools/art/ai/build_interior02.py）：彩券行的互動物件
  ['lt_wardrobe', 35, 66], ['lt_counter', 47, 40], ['lt_safe', 23, 32], ['lt_fusebox', 21, 29], ['lt_radio', 13, 22],
  ['lt_calendar', 18, 20], ['lt_switch', 5, 9],
];
/** 新風格街道背景（art/ai/out/batch04/scenery），key = scenery_<name>；SceneryBuilder 有圖就用圖 */
const SCENERY_IMAGES = ['sky_night', 'far_city', 'mid_street', 'ground_street', ...[1, 2, 3, 4, 5, 6].map((i) => `shopfront_${i}`)];
/** 新風格背景第 2 批（art/ai/out/bg02）：其他遠景、中景、地面、各據點建築模組（見 FacadeModules.ts） */
const SCENERY_IMAGES_2: string[] = ['far_hills', 'far_industrial', 'mid_suburb', 'ground_dirt', 'ground_concrete', 'ground_court', 'ground_asphalt', 'siege_street', 'siege_bus', 'siege_store', ...facModuleFiles()];
/** 新風格在地化路障（28×56、3 格，程式版同尺寸未縮）：載入後 createBarricadeStyles 就不再畫那幾種 */
const NEW_BARRICADES = ['bins', 'shelves', 'desks', 'tires', 'crates', 'scaffold', 'furniture'];
/** 街道招牌底板樣式 */
const INTERIOR_IMAGES = [
  ...['store', 'ward', 'precinct', 'house', 'garage', 'bunker', 'warehouse', 'lobby', 'classroom'].map((n) => `int_${n}`),
  ...['tile', 'linoleum', 'wood', 'checker'].map((n) => `floor_${n}`),
  // 好運姐篇彩券行的房間背景（開燈／沒電），room.ts 有圖就蓋掉借用的室內牆
  ...['shop', 'back', 'living', 'bath', 'bedroom'].flatMap((r) => [`lt_${r}_lit`, `lt_${r}_dark`]),
  // 好運姐篇序章夜市攤棚（tools/art/ai/build_market.py）
  ...['stall', 'food', 'gate'].flatMap((r) => [`lt_${r}_lit`, `lt_${r}_dark`]),
  // 好運姐篇第二章地下賭場（tools/art/ai/build_casino.py）
  ...['kiosk', 'cage', 'slots', 'hall', 'office', 'cctv', 'kitchen'].flatMap((r) => [`lt_${r}_lit`, `lt_${r}_dark`]),
];
const SIGN_STYLES = ['box', 'tin', 'faded', 'cracked', 'wood'];
/** 新風格近戰武器圖 */
const NEW_MELEE = MELEE_IDS;
/** 新風格槍枝（tools/art/ai/build_guns.py）：gun_<id>.json 列出有哪些部件，部件 PNG 載成 wpn_<id>_<part> */
const DISPLAY_VARIANTS = ['disp', 'big'];
const NEW_GUNS = GUN_IDS;

/** 新風格阿凱的影格表：'grip' 表示有同名 .json 握把資料 */
const AKAI_NEW_SHEETS: [string, 'grip' | ''][] = [
  ['akai_ready_idle', 'grip'],
  ['akai_ready_walk', 'grip'],
  ['akai_walk', ''],
  ['akai_run', ''],
  ['akai_hit', ''],
  ['akai_death', ''],
];

/**
 * 載入資源。目前沒有美術素材，所以用程式產生「色塊佔位圖」。
 * 之後把真正的像素圖放進 public/assets/，在 preload() 用同一個 key 載入，
 * 下面的佔位圖就會自動略過，遊戲程式不用改。
 */
/** 已經做好 AI 影格的近戰武器與招式（交一把加一行） */
const AKAI_WEAPON_SHEETS: [string, string[]][] = [
  ['knife', ['1', '2', '3', '4', 'dash']],
  ['machete', ['1', '2', '3:80', 'dash']],
];

export class BootScene extends Phaser.Scene {
  private loadingUi: LoadingUi | null = null;
  private loadErrors: string[] = [];

  constructor() {
    super('Boot');
  }

  preload(): void {
    // 執行期合成貼圖（zb_／civ_／crew_）的記憶體預算與 LRU 淘汰（src/render/textureBudget.ts）
    installTextureBudget(this);
    // 載入進度條＋提示文字，不再黑畫面等（src/render/loadingUi.ts）
    this.loadErrors = [];
    this.loadingUi = showLoading(this, '載入中…');
    this.load.on('progress', (v: number) => this.loadingUi?.setProgress(v));
    this.load.on('loaderror', (file: Phaser.Loader.File) => this.loadErrors.push(file.key));
    // 只載核心包（選單／序章／阿凱前期／第一夜）：後期章節資產分包延遲載入，
    // 各場景進場前用 preloadAssetPacks 載（src/render/assetPacks.ts）。
    // 128 版先排，同 key 的 64 版會被 Loader 當重複略過（src/render/HiResAssets.ts）
    loadHiRes(this.load, (key) => packOfKey(key) === null);
    // PixelLab 產生的像素圖；之後有動畫時改用 this.load.aseprite(...)
    // 主角：3 格 64×64（0 待機瞄準、1 開火火光、2 後座力上揚）
    this.load.spritesheet('player', 'assets/sprites/player_shoot.png', { frameWidth: 64, frameHeight: 64 });
    // 主角換彈：9 格（PixelLab PixMiniMax 以射擊第 0 格為起始影格生成）
    // 主角射擊圖的部位遮罩（tools/art/make_player_regions.py 產生）：NPC 隊員換裝用
    this.load.image('player_regions', 'assets/sprites/player_shoot_regions.png');
    // 隊員底圖：PixelLab 依主角姿勢重畫的 18 個不同的人＋部位遮罩（tools/art/make_crew_bases.py）
    this.load.image('crew_bases', 'assets/sprites/crew_bases.png');
    this.load.image('crew_bases_regions', 'assets/sprites/crew_bases_regions.png');
    // 馬克專屬 168 素材的 64 備用版（char168 版已先排入時同 key 被 Loader 略過；
    // ?hires=0 降級仍是同一形象，不再退回隊員 soldier 底圖）
    this.load.image('mark_base', 'assets/sprites/mark_base.png');
    this.load.image('mark_portrait', 'assets/sprites/mark_portrait.png');
    this.load.spritesheet('mark_idle', 'assets/sprites/mark_idle.png', { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('mark_walk', 'assets/sprites/mark_walk.png', { frameWidth: 64, frameHeight: 64 });
    // 阿凱（H3 生成，舊版形象）：無手臂 idle 4 格、walk 8 格（持槍時手與槍由 WeaponRig 畫）；
    // 持棒 idle_bat 4 格、walk_bat 8 格、揮擊 melee 6 格為 64×72，手與球棒畫在影格裡。來源 art/ai/out/akai_v4/
    this.load.spritesheet('akai_ai_idle', 'assets/sprites/akai_ai_idle.png', { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('akai_ai_walk', 'assets/sprites/akai_ai_walk.png', { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('akai_ai_melee', 'assets/sprites/akai_ai_melee.png', { frameWidth: 64, frameHeight: 72 });
    this.load.spritesheet('akai_ai_melee2', 'assets/sprites/akai_ai_melee2.png', { frameWidth: 64, frameHeight: 72 });
    this.load.spritesheet('akai_ai_melee3', 'assets/sprites/akai_ai_melee3.png', { frameWidth: 64, frameHeight: 72 });
    this.load.spritesheet('akai_ai_idle_bat', 'assets/sprites/akai_ai_idle_bat.png', { frameWidth: 64, frameHeight: 72 });
    this.load.spritesheet('akai_ai_walk_bat', 'assets/sprites/akai_ai_walk_bat.png', { frameWidth: 64, frameHeight: 72 });
    // 其他近戰武器（刀／開山刀）是延遲包 akaiWeapons，進防守／探索前才載（首屏控量）
    for (const [id, steps] of AKAI_WEAPON_SHEETS) {
      if (packOfKey(`akai_ai_idle_${id}`)) continue;
      this.load.spritesheet(`akai_ai_idle_${id}`, `assets/sprites/akai_ai_idle_${id}.png`, { frameWidth: 64, frameHeight: 72 });
      this.load.spritesheet(`akai_ai_walk_${id}`, `assets/sprites/akai_ai_walk_${id}.png`, { frameWidth: 64, frameHeight: 72 });
      // 'n:80' 表示這一招用 64×80（高舉、跳起的招）
      for (const spec of steps) {
        const [st, h] = spec.split(':');
        this.load.spritesheet(`akai_ai_melee_${id}_${st}`, `assets/sprites/akai_ai_melee_${id}_${st}.png`, { frameWidth: 64, frameHeight: Number(h ?? 72) });
      }
    }
    // 新風格近戰：空手握姿影格＋握把資料（src/art/MeleeGrip.ts），武器圖在遊戲裡疊上去
    for (const { hero, archetypes } of GRIP_SHEETS) {
      for (const a of archetypes) {
        this.load.spritesheet(gripKey(hero, a), `assets/sprites/grip/${gripKey(hero, a)}.png`, { frameWidth: 64, frameHeight: 64 });
        this.load.json(gripDataKey(hero, a), `assets/sprites/grip/${gripKey(hero, a)}.json`);
      }
    }
    // 新風格阿凱（art/ai/out/akai_new）：近戰備戰待機 4、走路 8（空拳＋握把資料，武器由 WeaponRig 疊上）；
    // 一般走路 8、跑步 8、受擊 3、倒地 6。拿槍用的無手臂身體直接取代 akai_ai_idle／akai_ai_walk。
    for (const [k, n] of AKAI_NEW_SHEETS) {
      this.load.spritesheet(k, `assets/sprites/akai/${k}.png`, { frameWidth: 64, frameHeight: 64 });
      if (n === 'grip') this.load.json(`${k}_data`, `assets/sprites/akai/${k}.json`);
    }
    // 好運姐待機影格是核心包（選角立繪用，見 packPolicy）；64 備用版在這裡排，
    // char168／128 版已先排入時同 key 會被 Loader 略過。其餘動作與室內圖是延遲包，進好運姐篇前才載
    this.load.spritesheet('lucky_idle', 'assets/sprites/lucky/lucky_idle.png', { frameWidth: 64, frameHeight: 64 });
    // 新風格物件與路障（art/ai/out/props）：尺寸與格數同 PropArt，載入後程式就不再畫那幾個
    for (const [id, w, h] of NEW_PROPS)
      if (!packOfKey(`prop_${id}`)) this.load.spritesheet(`prop_${id}`, `assets/sprites/props/prop_${id}.png`, { frameWidth: w, frameHeight: h });
    this.load.spritesheet('barricade', 'assets/sprites/props/barricade.png', { frameWidth: 28, frameHeight: 56 });
    // 新風格靜態插圖（首頁、序章、章節、事件分鏡、QTE 漫畫）：同名 key 優先於程式畫的占位圖
    // 插圖只載核心（選單、序章劇情格、章節插圖）；事件分鏡／QTE 漫畫（exploreArt）與大地圖章節圖（stageArt）延遲
    for (const k of ILLUS_ASSETS) if (!packOfKey(k)) this.load.image(k, `assets/sprites/illus/${k}.png`);
    for (const n of SCENERY_IMAGES) this.load.image(`scenery_${n}`, `assets/sprites/scenery/${n}.png`);
    // 後期據點建築模組／替代背景（outpostArt）與圍困背景（siegeArt）延遲
    for (const n of SCENERY_IMAGES_2) if (!packOfKey(`scenery_${n}`)) this.load.image(`scenery_${n}`, `assets/sprites/scenery/${n}.png`);
    // 新風格室內牆（9 種）與室內地板（4 種）
    // 一般室內牆（interiorArt）與好運姐室內背景（luckyInterior）延遲
    for (const n of INTERIOR_IMAGES) if (!packOfKey(`scenery_${n}`)) this.load.image(`scenery_${n}`, `assets/sprites/scenery/${n}.png`);
    for (const st of NEW_BARRICADES) this.load.spritesheet(`barricade_${st}`, `assets/sprites/props/barricade_${st}.png`, { frameWidth: 28, frameHeight: 56 });
    // 街道招牌模組（tools/art/ai/build_signs.py）：每張 2×2 格（上排框、下排灰階面；左亮／右熄燈或破損）
    for (const st of SIGN_STYLES) for (const w of [112, 140, 176]) this.load.spritesheet(`sign_${st}_${w}`, `assets/sprites/scenery/signs/sign_${st}_${w}.png`, { frameWidth: w, frameHeight: 24 });
    for (const st of ['box', 'tin', 'cracked']) for (const [w, h] of [[18, 64], [22, 88]]) this.load.spritesheet(`vsign_${st}_${w}`, `assets/sprites/scenery/signs/vsign_${st}_${w}.png`, { frameWidth: w, frameHeight: h });
    this.load.spritesheet('sign_icons', 'assets/sprites/scenery/signs/sign_icons.png', { frameWidth: 16, frameHeight: 16 });
    for (const c of ['red', 'green', 'blue']) for (const w of [136, 170, 204]) this.load.image(`awning_${c}_${w}`, `assets/sprites/scenery/signs/awning_${c}_${w}.png`);
    // 新風格近戰武器圖（art/ai/out/weapons）：wpn_<id>_body 與圖示共用同一張，握把點在 json
    for (const id of NEW_GUNS) {
      const key = `gun_${id}_data`;
      const queueParts = (d: GunArtData | undefined) => {
        for (const p of Object.keys(d?.parts ?? {})) this.load.image(`wpn_${id}_${p}`, `assets/sprites/weapons/gun_${id}_${p}.png`);
      };
      // json 載完才知道有哪些部件，再把部件圖排進同一輪載入；
      // 重試載入時 json 已在快取、filecomplete 不會再觸發，直接用快取排部件
      const cached = this.cache.json.get(key) as GunArtData | undefined;
      if (cached) queueParts(cached);
      else this.load.once(`filecomplete-json-${key}`, (_k: string, _t: string, d: GunArtData) => queueParts(d));
      this.load.json(key, `assets/sprites/weapons/gun_${id}.json`);
    }
    for (const id of NEW_MELEE) {
      this.load.image(`wpn_${id}_body`, `assets/sprites/weapons/wpn_${id}_body.png`);
      this.load.image(`wpn_${id}_icon`, `assets/sprites/weapons/wpn_${id}_body.png`);
      this.load.json(`wpn_${id}_body_data`, `assets/sprites/weapons/wpn_${id}_body.json`);
    }
    // 軍械庫展示圖（牆上 _disp、詳細頁 _big）是延遲包（armoryDisplay），進軍械庫前才載
    this.load.spritesheet('player_reload', 'assets/sprites/player_reload.png', { frameWidth: 64, frameHeight: 64 });
    // 霧屍底圖：一般霧屍 64×64、巨屍 72×72（H3 生成的 26 格，見 ZOMBIE_BASES）；跑屍是舊的 15 格
    for (const key of ZOMBIE_SHEETS) {
      if (hasChar168(key)) continue; // 168 格狀 atlas 已由 loadHiRes 排入
      const size = zombieBaseOf(key).key === key ? zombieBaseOf(key).size : 64;
      this.load.spritesheet(key, `assets/sprites/${key}.png`, { frameWidth: size, frameHeight: size });
    }
  }

  create(): void {
    applyHiResAssets(this);
    for (const id of [...NEW_GUNS, ...NEW_MELEE]) {
      for (const v of DISPLAY_VARIANTS) {
        const key = `wpn_${id}_${v}`;
        if (this.textures.exists(key) && !(this.textures.get(key) as unknown as { __hires?: true }).__hires)
          shrinkTexture(this.textures.get(key), 2);
      }
    }
    createFxTextures(this);
    // 有新風格路障圖就不再用程式畫
    if (!this.textures.exists('barricade')) createBarricadeTexture(this);
    // 各據點的在地化路障（垃圾桶、課桌椅、輪胎堆…）
    createBarricadeStyles(this);
    createBuildingTextures(this);
    // 場景道具（車、油桶、貨架、門、燈…），見 src/art/PropArt.ts
    createPropTextures(this);
    // 霧屍頭飾與變異標記（身體外觀在出怪時才依職業合成，見 ZombieComposer）
    createGearTexture(this);
    // 武器像素圖（手持部件、圖示、彈殼、槍口火光），見 src/art/weaponMaps.ts
    // 新風格近戰武器圖的握把點（含外框座標）蓋過像素圖的設定
    for (const id of NEW_MELEE) {
      const d = this.cache.json.get(`wpn_${id}_body_data`) as { grip?: [number, number] } | undefined;
      if (d?.grip) setWeaponGrip(id, [d.grip[0] - PAD, d.grip[1] - PAD]);
    }
    // 新風格槍枝：部件圖載到了才用它的錨點，否則照舊畫字元圖
    for (const id of NEW_GUNS) {
      const d = this.cache.json.get(`gun_${id}_data`) as GunArtData | undefined;
      if (d?.parts && this.textures.exists(`wpn_${id}_body`)) setGunArt(id, d);
    }
    createWeaponTextures(this);
    this.placeholder('player', 20, 44, PLACEHOLDER_COLORS.player, true);
    this.placeholder('barricade', 16, 56, PLACEHOLDER_COLORS.barricade);
    for (const e of Object.values(ENEMIES)) {
      this.placeholder(e.texture, e.width, e.height, e.color, true);
    }
    if (this.textures.get('player').frameTotal > 2 && !this.anims.exists('player_shoot')) {
      this.anims.create({
        key: 'player_shoot',
        frames: PLAYER_SHOOT_SEQ.filter((f) => f < this.textures.get('player').frameTotal - 1).map((frame) => ({ key: 'player', frame })),
        frameRate: 32,
      });
    }
    if (this.textures.get('player_reload').frameTotal > 2 && !this.anims.exists('player_reload')) {
      this.anims.create({
        key: 'player_reload',
        frames: PLAYER_RELOAD_SEQ.filter((f) => f < this.textures.get('player_reload').frameTotal - 1).map((frame) => ({ key: 'player_reload', frame })),
        frameRate: 17,
      });
    }
    // 主角身體：擦掉手臂和槍，手與武器改由 WeaponRig 即時畫
    if (this.textures.get('player').frameTotal > 2) stripArms(this, 'player');
    // 三位主角各自的形象（src/art/HeroArt.ts）
    createHeroTextures(this);
    createLuckyAnims(this);
    if (this.textures.exists('akai_ai_idle') && this.textures.get('akai_ai_idle').frameTotal > 2) {
      // 逐格補幀序列（src/art/frameAnim.ts）：幀數加倍、frameRate 等比，總時長不變
      const seqOf = (k: string): number[] =>
        k.endsWith('_idle') ? AKAI_IDLE_SEQ : k === 'akai_hit' ? AKAI_HIT_SEQ : k === 'akai_death' ? AKAI_DEATH_SEQ : AKAI_WALK_SEQ;
      const rates: Record<string, [number, number]> = { akai_ready_idle: [12, -1], akai_ready_walk: [16, -1], akai_walk: [16, -1], akai_run: [28, -1], akai_hit: [24, 0], akai_death: [18, 0] };
      const mk = (k: string, rate: number, repeat: number) => {
        if (!this.textures.exists(k) || this.anims.exists(k)) return;
        const total = this.textures.get(k).frameTotal - 1; // frameTotal 含 __BASE
        const frames = seqOf(k).filter((f) => f < total).map((frame) => ({ key: k, frame }));
        if (frames.length) this.anims.create({ key: k, frames, frameRate: rate, repeat });
      };
      for (const [k] of AKAI_NEW_SHEETS) mk(k, ...(rates[k] ?? [20, -1]));
      mk('akai_ai_idle', 12, -1);
      mk('akai_ai_walk', 16, -1);
      mk('akai_ai_idle_bat', 12, -1);
      mk('akai_ai_walk_bat', 16, -1);
      for (const [id] of AKAI_WEAPON_SHEETS) {
        mk(`akai_ai_idle_${id}`, 12, -1);
        mk(`akai_ai_walk_${id}`, 16, -1);
      }
    }
    for (const key of ZOMBIE_SHEETS) {
      if (this.textures.get(key).frameTotal < 7) continue; // 沒載到圖時用色塊
      // 原始影格數（補幀追加在尾端）：一般 36、巨屍 26、跑屍 15
      const original = key === 'zombie_basic' ? 36 : key === 'zombie_brute' ? 26 : 15;
      const seqs = zombieSeqs(original);
      const total = this.textures.get(key).frameTotal - 1;
      const fr = (list: number[]) => list.filter((f) => f < total).map((frame) => ({ key, frame }));
      if (!this.anims.exists(`${key}_walk`)) this.anims.create({ key: `${key}_walk`, frames: fr(seqs.walk), frameRate: 18, repeat: -1 });
      // 攻擊：蓄力停一下 → 前撲 → 回到站姿（命中格仍是原第 5 格）
      if (!this.anims.exists(`${key}_attack`)) this.anims.create({ key: `${key}_attack`, frames: fr(seqs.attack), frameRate: 25 });
      // 倒地：原 9 格 + 補幀 8 格（中槍後退、膝蓋一軟、倒地）
      if (total > 14 && !this.anims.exists(`${key}_death`)) this.anims.create({ key: `${key}_death`, frames: fr(seqs.death), frameRate: 30 });
      // 往前撲倒的死亡（有趴姿格 26–35 的底圖）
      if (total > 35) registerProneDeath(this, key);
      const base = zombieBaseOf(key);
      if (base.key === key) registerHeadFrames(this, key, base.neck, base.size);
      else registerHeadFrames(this, key, 22);
    }
    // 有檔案載入失敗：顯示錯誤與重試，不卡死黑畫面；重試會重跑 preload（已載好的會被略過，只補失敗的）
    if (this.loadErrors.length && this.loadingUi) {
      const errors = this.loadErrors;
      this.loadingUi.showError(
        errors,
        () => this.scene.restart(),
        () => this.scene.start('Menu'),
      );
      return;
    }
    this.loadingUi?.destroy();
    this.loadingUi = null;
    this.scene.start('Menu');
  }

  /** 產生一張純色矩形貼圖；withHead 會畫出較亮的頭部區塊，方便看爆頭位置 */
  private placeholder(key: string, w: number, h: number, color: number, withHead = false): void {
    if (this.textures.exists(key)) return;
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x000000, 1).fillRect(0, 0, w, h);
    g.fillStyle(color, 1).fillRect(1, 1, w - 2, h - 2);
    if (withHead) {
      const head = Phaser.Display.Color.IntegerToColor(color).lighten(25).color;
      g.fillStyle(head, 1).fillRect(1, 1, w - 2, Math.round(h * 0.3) - 1);
    }
    g.generateTexture(key, w, h);
    g.destroy();
  }
}
