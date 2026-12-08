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
import { createLuckyAnims, loadLuckySheets } from '../art/LuckyArt';
import { facModuleFiles } from '../scenery/FacadeModules';
import { ILLUS_ASSETS } from '../art/illusAssets';
import { STAGE_ART } from '../data/route';
import { applyHiResAssets, loadHiRes, shrinkTexture } from '../render/HiResAssets';

/** 新風格物件：[id, 每格寬, 每格高]（尺寸同 PropArt） */
const NEW_PROPS: [string, number, number][] = [
  ['barrel', 20, 30], ['crate', 22, 20], ['ammobox', 24, 14], ['gascan', 13, 13], ['jersey', 68, 28],
  ['sandbags', 66, 30], ['tires', 24, 22], ['dumpster', 62, 44], ['trashbags', 30, 20], ['cone', 14, 24],
  ['boxes', 40, 36], ['pallet', 42, 44], ['debris', 36, 12], ['hydrant', 16, 26], ['lamppost', 52, 202],
  ['car_white', 156, 50], ['car_red', 156, 50], ['car_blue', 156, 50], ['car_green', 156, 50], ['car_taxi', 156, 50],
  ['policecar', 156, 50], ['scooter', 62, 38], ['ambulance', 204, 90], ['truck', 238, 104], ['bus', 356, 108],
  // 好運姐篇室內第 2 批（tools/art/ai/build_interior02.py）：彩券行的互動物件
  ['lt_wardrobe', 35, 66], ['lt_counter', 47, 40], ['lt_safe', 23, 32], ['lt_fusebox', 21, 29], ['lt_radio', 13, 22],
  ['lt_calendar', 18, 20], ['lt_switch', 5, 9],
];
/** 新風格街道背景（art/ai/out/batch04/scenery），key = scenery_<name>；SceneryBuilder 有圖就用圖 */
const SCENERY_IMAGES = ['sky_night', 'far_city', 'mid_street', 'ground_street', ...[1, 2, 3, 4, 5, 6].map((i) => `shopfront_${i}`)];
/** 新風格背景第 2 批（art/ai/out/bg02）：其他遠景、中景、地面、各據點建築模組（見 FacadeModules.ts） */
const SCENERY_IMAGES_2: string[] = ['far_hills', 'far_industrial', 'mid_suburb', 'ground_dirt', 'ground_concrete', 'ground_court', 'ground_asphalt', 'siege_street', 'siege_bus', 'siege_store', ...facModuleFiles()];
/** 新風格在地化路障（28×56、3 格）：載入後 createBarricadeStyles 就不再畫那幾種 */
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
const NEW_MELEE = ['knife', 'machete', 'bat', 'axe', 'katana'];
/** 新風格槍枝（tools/art/ai/build_guns.py）：gun_<id>.json 列出有哪些部件，部件 PNG 載成 wpn_<id>_<part> */
const DISPLAY_VARIANTS = ['disp', 'big'];
const NEW_GUNS = ['m1911', 'python', 'mp5', 'm4a1', 'ak47', 'coach', 'm1014', 'barrett', 'm249', 'crossbow'];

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
  constructor() {
    super('Boot');
  }

  preload(): void {
    // 128 試做：HIRES 打開時先排 2 倍素材，同 key 的 64 版會被略過（src/render/HiResAssets.ts）
    loadHiRes(this.load);
    // PixelLab 產生的像素圖；之後有動畫時改用 this.load.aseprite(...)
    // 主角：3 格 64×64（0 待機瞄準、1 開火火光、2 後座力上揚）
    this.load.spritesheet('player', 'assets/sprites/player_shoot.png', { frameWidth: 64, frameHeight: 64 });
    // 主角換彈：9 格（PixelLab PixMiniMax 以射擊第 0 格為起始影格生成）
    // 主角射擊圖的部位遮罩（tools/art/make_player_regions.py 產生）：NPC 隊員換裝用
    this.load.image('player_regions', 'assets/sprites/player_shoot_regions.png');
    // 隊員底圖：PixelLab 依主角姿勢重畫的 18 個不同的人＋部位遮罩（tools/art/make_crew_bases.py）
    this.load.image('crew_bases', 'assets/sprites/crew_bases.png');
    this.load.image('crew_bases_regions', 'assets/sprites/crew_bases_regions.png');
    // 阿凱（H3 生成，舊版形象）：無手臂 idle 4 格、walk 8 格（持槍時手與槍由 WeaponRig 畫）；
    // 持棒 idle_bat 4 格、walk_bat 8 格、揮擊 melee 6 格為 64×72，手與球棒畫在影格裡。來源 art/ai/out/akai_v4/
    this.load.spritesheet('akai_ai_idle', 'assets/sprites/akai_ai_idle.png', { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('akai_ai_walk', 'assets/sprites/akai_ai_walk.png', { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('akai_ai_melee', 'assets/sprites/akai_ai_melee.png', { frameWidth: 64, frameHeight: 72 });
    this.load.spritesheet('akai_ai_melee2', 'assets/sprites/akai_ai_melee2.png', { frameWidth: 64, frameHeight: 72 });
    this.load.spritesheet('akai_ai_melee3', 'assets/sprites/akai_ai_melee3.png', { frameWidth: 64, frameHeight: 72 });
    this.load.spritesheet('akai_ai_idle_bat', 'assets/sprites/akai_ai_idle_bat.png', { frameWidth: 64, frameHeight: 72 });
    this.load.spritesheet('akai_ai_walk_bat', 'assets/sprites/akai_ai_walk_bat.png', { frameWidth: 64, frameHeight: 72 });
    // 其他近戰武器（docs/ai-art/MELEE_WEAPONS.md）：持武器待機 4 格、走路 8 格、每招 6 格
    for (const [id, steps] of AKAI_WEAPON_SHEETS) {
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
    loadLuckySheets(this.load);
    // 新風格物件與路障（art/ai/out/props）：尺寸與格數同 PropArt，載入後程式就不再畫那幾個
    for (const [id, w, h] of NEW_PROPS) this.load.spritesheet(`prop_${id}`, `assets/sprites/props/prop_${id}.png`, { frameWidth: w, frameHeight: h });
    this.load.spritesheet('barricade', 'assets/sprites/props/barricade.png', { frameWidth: 28, frameHeight: 56 });
    // 新風格靜態插圖（首頁、序章、章節、事件分鏡、QTE 漫畫）：同名 key 優先於程式畫的占位圖
    for (const k of ILLUS_ASSETS) this.load.image(k, `assets/sprites/illus/${k}.png`);
    for (const a of STAGE_ART) {
      this.load.image(`stage_${a}`, `assets/sprites/stage/stage_${a}.png`);
      this.load.image(`stagebn_${a}`, `assets/sprites/stage/stagebn_${a}.png`);
    }
    for (const n of SCENERY_IMAGES) this.load.image(`scenery_${n}`, `assets/sprites/scenery/${n}.png`);
    for (const n of SCENERY_IMAGES_2) this.load.image(`scenery_${n}`, `assets/sprites/scenery/${n}.png`);
    // 新風格室內牆（9 種）與室內地板（4 種）
    for (const n of INTERIOR_IMAGES) this.load.image(`scenery_${n}`, `assets/sprites/scenery/${n}.png`);
    for (const st of NEW_BARRICADES) this.load.spritesheet(`barricade_${st}`, `assets/sprites/props/barricade_${st}.png`, { frameWidth: 28, frameHeight: 56 });
    // 街道招牌模組（tools/art/ai/build_signs.py）：每張 2×2 格（上排框、下排灰階面；左亮／右熄燈或破損）
    for (const st of SIGN_STYLES) for (const w of [112, 140, 176]) this.load.spritesheet(`sign_${st}_${w}`, `assets/sprites/scenery/signs/sign_${st}_${w}.png`, { frameWidth: w, frameHeight: 24 });
    for (const st of ['box', 'tin', 'cracked']) for (const [w, h] of [[18, 64], [22, 88]]) this.load.spritesheet(`vsign_${st}_${w}`, `assets/sprites/scenery/signs/vsign_${st}_${w}.png`, { frameWidth: w, frameHeight: h });
    this.load.spritesheet('sign_icons', 'assets/sprites/scenery/signs/sign_icons.png', { frameWidth: 16, frameHeight: 16 });
    for (const c of ['red', 'green', 'blue']) for (const w of [136, 170, 204]) this.load.image(`awning_${c}_${w}`, `assets/sprites/scenery/signs/awning_${c}_${w}.png`);
    // 新風格近戰武器圖（art/ai/out/weapons）：wpn_<id>_body 與圖示共用同一張，握把點在 json
    for (const id of NEW_GUNS) {
      const key = `gun_${id}_data`;
      // json 載完才知道有哪些部件，再把部件圖排進同一輪載入
      this.load.once(`filecomplete-json-${key}`, (_k: string, _t: string, d: GunArtData) => {
        for (const p of Object.keys(d?.parts ?? {})) this.load.image(`wpn_${id}_${p}`, `assets/sprites/weapons/gun_${id}_${p}.png`);
      });
      this.load.json(key, `assets/sprites/weapons/gun_${id}.json`);
    }
    for (const id of NEW_MELEE) {
      this.load.image(`wpn_${id}_body`, `assets/sprites/weapons/wpn_${id}_body.png`);
      this.load.image(`wpn_${id}_icon`, `assets/sprites/weapons/wpn_${id}_body.png`);
      this.load.json(`wpn_${id}_body_data`, `assets/sprites/weapons/wpn_${id}_body.json`);
    }
    // 軍械庫展示圖（tools/art/ai/build_weapon_display.py）：牆上 _disp、詳細頁 _big，都是 2 倍密度，create 時顯示尺寸減半
    for (const id of [...NEW_GUNS, ...NEW_MELEE]) for (const v of DISPLAY_VARIANTS) this.load.image(`wpn_${id}_${v}`, `assets/sprites/weapons/display/wpn_${id}_${v}.png`);
    this.load.spritesheet('player_reload', 'assets/sprites/player_reload.png', { frameWidth: 64, frameHeight: 64 });
    // 霧屍底圖：一般霧屍 64×64、巨屍 72×72（H3 生成的 26 格，見 ZOMBIE_BASES）；跑屍是舊的 15 格
    for (const key of ZOMBIE_SHEETS) {
      const size = zombieBaseOf(key).key === key ? zombieBaseOf(key).size : 64;
      this.load.spritesheet(key, `assets/sprites/${key}.png`, { frameWidth: size, frameHeight: size });
    }
  }

  create(): void {
    applyHiResAssets(this);
    for (const id of [...NEW_GUNS, ...NEW_MELEE]) {
      for (const v of DISPLAY_VARIANTS) if (this.textures.exists(`wpn_${id}_${v}`)) shrinkTexture(this.textures.get(`wpn_${id}_${v}`), 2);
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
    if (this.textures.get('player').frameTotal > 2) {
      this.anims.create({
        key: 'player_shoot',
        frames: this.anims.generateFrameNumbers('player', { frames: [1, 2, 0] }),
        frameRate: 20,
      });
    }
    if (this.textures.get('player_reload').frameTotal > 2) {
      this.anims.create({
        key: 'player_reload',
        frames: this.anims.generateFrameNumbers('player_reload', { start: 0, end: 8 }),
        frameRate: 9,
      });
    }
    // 主角身體：擦掉手臂和槍，手與武器改由 WeaponRig 即時畫
    if (this.textures.get('player').frameTotal > 2) stripArms(this, 'player');
    // 三位主角各自的形象（src/art/HeroArt.ts）
    createHeroTextures(this);
    createLuckyAnims(this);
    if (this.textures.exists('akai_ai_idle') && this.textures.get('akai_ai_idle').frameTotal > 2) {
      const rates: Record<string, [number, number]> = { akai_ready_idle: [6, -1], akai_ready_walk: [10, -1], akai_walk: [10, -1], akai_run: [14, -1], akai_hit: [12, 0], akai_death: [10, 0] };
      for (const [k] of AKAI_NEW_SHEETS) {
        if (!this.textures.exists(k)) continue;
        const [rate, repeat] = rates[k] ?? [10, -1];
        this.anims.create({ key: k, frames: this.anims.generateFrameNumbers(k, {}), frameRate: rate, repeat });
      }
      this.anims.create({ key: 'akai_ai_idle', frames: this.anims.generateFrameNumbers('akai_ai_idle', { start: 0, end: 3 }), frameRate: 6, repeat: -1 });
      this.anims.create({ key: 'akai_ai_walk', frames: this.anims.generateFrameNumbers('akai_ai_walk', { start: 0, end: 7 }), frameRate: 10, repeat: -1 });
      this.anims.create({ key: 'akai_ai_idle_bat', frames: this.anims.generateFrameNumbers('akai_ai_idle_bat', { start: 0, end: 3 }), frameRate: 6, repeat: -1 });
      this.anims.create({ key: 'akai_ai_walk_bat', frames: this.anims.generateFrameNumbers('akai_ai_walk_bat', { start: 0, end: 7 }), frameRate: 10, repeat: -1 });
      for (const [id] of AKAI_WEAPON_SHEETS) {
        if (!this.textures.exists(`akai_ai_idle_${id}`)) continue;
        this.anims.create({ key: `akai_ai_idle_${id}`, frames: this.anims.generateFrameNumbers(`akai_ai_idle_${id}`, { start: 0, end: 3 }), frameRate: 6, repeat: -1 });
        this.anims.create({ key: `akai_ai_walk_${id}`, frames: this.anims.generateFrameNumbers(`akai_ai_walk_${id}`, { start: 0, end: 7 }), frameRate: 10, repeat: -1 });
      }
    }
    for (const key of ZOMBIE_SHEETS) {
      if (this.textures.get(key).frameTotal < 7) continue; // 沒載到圖時用色塊
      this.anims.create({
        key: `${key}_walk`,
        frames: this.anims.generateFrameNumbers(key, { start: 0, end: 3 }),
        frameRate: 6,
        repeat: -1,
      });
      // 攻擊：蓄力停一下 → 前撲 → 回到站姿
      this.anims.create({
        key: `${key}_attack`,
        frames: this.anims.generateFrameNumbers(key, { frames: [4, 4, 5, 5, 0] }),
        frameRate: 14,
      });
      // 倒地：PixelLab 生成的 9 格（中槍後退、膝蓋一軟、倒地）
      if (this.textures.get(key).frameTotal > 15) {
        this.anims.create({
          key: `${key}_death`,
          frames: this.anims.generateFrameNumbers(key, { start: 6, end: 14 }),
          frameRate: 16,
        });
      }
      // 往前撲倒的死亡（有趴姿格 26–35 的底圖）
      if (this.textures.get(key).frameTotal > 36) registerProneDeath(this, key);
      const base = zombieBaseOf(key);
      if (base.key === key) registerHeadFrames(this, key, base.neck, base.size);
      else registerHeadFrames(this, key, 22);
    }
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
