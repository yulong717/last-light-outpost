import Phaser from 'phaser';
import { createLuckyAnims, loadLuckySheets } from '../art/LuckyArt';
import { ILLUS_ASSETS } from '../art/illusAssets';
import { STAGE_ART } from '../data/route';
import { facModuleFiles } from '../scenery/FacadeModules';
import { HIRES, applyHiResAssets, loadHiRes, shrinkTexture } from './HiResAssets';
import { showLoading } from './loadingUi';
import { packOfKey, type AssetPack } from './packPolicy';
import { GameState } from '../state/GameState';
import { actionKey } from '../art/HeroActionArt';

export { packOfKey, type AssetPack } from './packPolicy';

/**
 * 資產分包延遲載入。
 *
 * 開機（BootScene）只載核心包：選單、序章、阿凱前期與第一夜防守要用的圖。
 * 後期章節資產拆成下面的包，各場景在 preload() 呼叫 preloadAssetPacks，
 * 進場前才載並顯示進度；已經載過的包直接跳過（Loader 會略過已存在的 key）。
 *
 * 每個包同時排 128 版（hires manifest，HIRES 開啟時）與 64 版備用圖：
 * 先排 128、同 key 的 64 版被 Loader 當重複略過，?hires=0 時只排 64 版，
 * 兩條路徑都齊全。載完呼叫 finalizeAssetPacks 做縮圖與動畫註冊。
 */


/** 軍械庫展示圖涵蓋的武器（BootScene 的槍枝／近戰清單同源） */
export const GUN_IDS = ['m1911', 'python', 'mp5', 'm4a1', 'ak47', 'coach', 'm1014', 'barrett', 'm249', 'crossbow'];
export const MELEE_IDS = ['knife', 'machete', 'bat', 'axe', 'katana'];

/** 好運姐篇室內房間背景的房間名（彩券行、夜市、地下賭場），每間開燈／沒電兩張 */
const LT_ROOMS = ['shop', 'back', 'living', 'bath', 'bedroom', 'stall', 'food', 'gate', 'kiosk', 'cage', 'slots', 'hall', 'office', 'cctv', 'kitchen'];
/** 好運姐篇彩券行互動物件：[id, 每格寬, 每格高]（同 BootScene NEW_PROPS；lt_* 不在 PropArt，尺寸維持室內第 2 批原規格） */
const LT_PROPS: [string, number, number][] = [
  ['lt_wardrobe', 35, 66], ['lt_counter', 47, 40], ['lt_safe', 23, 32], ['lt_fusebox', 21, 29], ['lt_radio', 13, 22],
  ['lt_calendar', 18, 20], ['lt_switch', 5, 9],
];
const INTERIOR_NAMES = [
  ...['store', 'ward', 'precinct', 'house', 'garage', 'bunker', 'warehouse', 'lobby', 'classroom'].map((n) => `int_${n}`),
  ...['tile', 'linoleum', 'wood', 'checker'].map((n) => `floor_${n}`),
];
const OUTPOST_NAMES = ['far_hills', 'far_industrial', 'mid_suburb', 'ground_dirt', 'ground_concrete', 'ground_court', 'ground_asphalt'];
const SIEGE_NAMES = ['siege_street', 'siege_bus', 'siege_store'];

/** 把一個包的 128 版＋64 版備用圖排進 Loader；回傳實際排入的檔案數（已載過的會被略過） */
export function queueAssetPacks(scene: Phaser.Scene, packs: AssetPack[]): number {
  const before = scene.load.list.size;
  const want = new Set(packs);
  // 動作影格表只載當前主角那張（每張 GPU 約 6MB，三張全載太吃貼圖預算）
  const heroAct = actionKey(GameState.data.hero);
  loadHiRes(scene.load, (key) => {
    const pack = packOfKey(key);
    if (pack === 'heroAction') return want.has(pack) && key === heroAct;
    return pack !== null && want.has(pack);
  });
  for (const pack of packs) {
    switch (pack) {
      case 'lucky':
        loadLuckySheets(scene.load);
        for (const [id, w, h] of LT_PROPS)
          scene.load.spritesheet(`prop_${id}`, `assets/sprites/props/prop_${id}.png`, { frameWidth: w, frameHeight: h });
        break;
      case 'luckyInterior':
        for (const r of LT_ROOMS)
          for (const v of ['lit', 'dark']) scene.load.image(`scenery_lt_${r}_${v}`, `assets/sprites/scenery/lt_${r}_${v}.png`);
        break;
      case 'exploreArt':
        for (const k of ILLUS_ASSETS) if (packOfKey(k) === 'exploreArt') scene.load.image(k, `assets/sprites/illus/${k}.png`);
        break;
      case 'stageArt':
        for (const a of STAGE_ART) {
          scene.load.image(`stage_${a}`, `assets/sprites/stage/stage_${a}.png`);
          scene.load.image(`stagebn_${a}`, `assets/sprites/stage/stagebn_${a}.png`);
        }
        break;
      case 'outpostArt':
        for (const n of [...OUTPOST_NAMES, ...facModuleFiles()]) scene.load.image(`scenery_${n}`, `assets/sprites/scenery/${n}.png`);
        break;
      case 'interiorArt':
        for (const n of INTERIOR_NAMES) scene.load.image(`scenery_${n}`, `assets/sprites/scenery/${n}.png`);
        break;
      case 'siegeArt':
        for (const n of SIEGE_NAMES) scene.load.image(`scenery_${n}`, `assets/sprites/scenery/${n}.png`);
        break;
      case 'animal':
        break; // 只有 128 版（上面 loadHiRes 已排）；?hires=0 時 AnimalArt 程式畫
      case 'akaiWeapons':
        for (const id of ['knife', 'machete']) {
          scene.load.spritesheet(`akai_ai_idle_${id}`, `assets/sprites/akai_ai_idle_${id}.png`, { frameWidth: 64, frameHeight: 72 });
          scene.load.spritesheet(`akai_ai_walk_${id}`, `assets/sprites/akai_ai_walk_${id}.png`, { frameWidth: 64, frameHeight: 72 });
          const steps = id === 'knife' ? ['1', '2', '3', '4', 'dash'] : ['1', '2', '3', 'dash'];
          for (const st of steps) {
            const h = id === 'machete' && st === '3' ? 80 : 72;
            scene.load.spritesheet(`akai_ai_melee_${id}_${st}`, `assets/sprites/akai_ai_melee_${id}_${st}.png`, { frameWidth: 64, frameHeight: h });
          }
        }
        break;
      case 'heroAction':
        // 168 版由上面 loadHiRes 排入（格狀 atlas 以 image 載入，型別不同不會被 Loader 去重，
        // 所以 HIRES 時不能再排 1 倍表，否則 Texture key already in use）；?hires=0 才走 1 倍單列
        if (!HIRES && heroAct)
          scene.load.spritesheet(heroAct, `assets/sprites/${heroAct}.png`, { frameWidth: 96, frameHeight: 72 });
        break;
      case 'armoryDisplay':
        for (const id of [...GUN_IDS, ...MELEE_IDS])
          for (const v of ['disp', 'big']) scene.load.image(`wpn_${id}_${v}`, `assets/sprites/weapons/display/wpn_${id}_${v}.png`);
        break;
    }
  }
  return scene.load.list.size - before;
}

/** 包載完後的收尾：128 貼圖縮成顯示尺寸、好運姐動畫、軍械庫展示圖縮半。可重複呼叫。 */
export function finalizeAssetPacks(scene: Phaser.Scene, packs: AssetPack[]): void {
  applyHiResAssets(scene);
  if (packs.includes('lucky')) createLuckyAnims(scene);
  if (packs.includes('akaiWeapons')) {
    for (const id of ['knife', 'machete']) {
      for (const [k, rate] of [[`akai_ai_idle_${id}`, 12], [`akai_ai_walk_${id}`, 20]] as [string, number][]) {
        if (!scene.textures.exists(k) || scene.anims.exists(k)) continue;
        const total = scene.textures.get(k).frameTotal - 1;
        const frames = Array.from({ length: total }, (_, frame) => ({ key: k, frame }));
        if (frames.length) scene.anims.create({ key: k, frames, frameRate: rate, repeat: -1 });
      }
    }
  }
  if (packs.includes('armoryDisplay')) {
    for (const id of [...GUN_IDS, ...MELEE_IDS]) {
      for (const v of ['disp', 'big']) {
        const key = `wpn_${id}_${v}`;
        if (!scene.textures.exists(key)) continue;
        const tex = scene.textures.get(key);
        if ((tex as unknown as { __hires?: true }).__hires) continue;
        shrinkTexture(tex, 2);
      }
    }
  }
}

/**
 * 場景 preload() 裡呼叫：排入指定的包並顯示載入進度。
 * 全部已載過就直接收尾、不顯示畫面。載入失敗時顯示錯誤與重試按鈕（覆蓋層留在場景上擋點擊，
 * 重試成功或按「先繼續」才收掉），不會卡死黑畫面。
 */
export function preloadAssetPacks(scene: Phaser.Scene, packs: AssetPack[], label: string): void {
  if (queueAssetPacks(scene, packs) === 0) {
    finalizeAssetPacks(scene, packs);
    return;
  }
  const ui = showLoading(scene, label);
  const attempt = (manualStart: boolean) => {
    const errors: string[] = [];
    const onProgress = (v: number) => ui.setProgress(v);
    const onError = (file: Phaser.Loader.File) => errors.push(file.key);
    scene.load.on('progress', onProgress);
    scene.load.on('loaderror', onError);
    scene.load.once('complete', () => {
      scene.load.off('progress', onProgress);
      scene.load.off('loaderror', onError);
      finalizeAssetPacks(scene, packs);
      if (!errors.length) return ui.destroy();
      ui.showError(
        errors,
        () => {
          if (queueAssetPacks(scene, packs) === 0) return ui.destroy();
          attempt(true);
        },
        () => undefined,
      );
    });
    if (manualStart) scene.load.start();
  };
  attempt(false);
}
