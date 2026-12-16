// 室外主建築層：drawFacade 總入口、貼圖店面與招牌。
import Phaser from 'phaser';
import { hiResTile } from '../render/HiResAssets';
import { GROUND_Y } from '../config';
import { canvasTexture, mix, tone } from '../art/Painter';
import type { FacadeStyle, LocationTheme } from '../data/scenery';
import { FAC_MODULES, type FacModule } from './FacadeModules';
import {
  facadeAlley,
  facadeGas,
  facadeHomes,
  facadeHospital,
  facadeIslandShop,
  facadeMarket,
  facadeMilitary,
  facadeParking,
  facadePolice,
  facadeRooftop,
  facadeSchool,
  facadeSite,
  facadeStreet,
} from './facadePainters';
import { B, FLOOR_H, M, type Sign, type SignLights, layer, sidewalkTrim } from './sceneryCommon';

export function drawFacade(
  scene: Phaser.Scene,
  style: FacadeStyle,
  t: LocationTheme,
  W: number,
  uid: string,
  rnd: Phaser.Math.RandomDataGenerator,
  signs: Sign[],
  lit: SignLights,
): void {
  if (style === 'street' && shopfrontImages(scene, W, t, uid, rnd, signs, lit)) return;
  if (style !== 'street' && facadeImages(scene, style, W, uid, rnd, signs)) return;
  layer(scene, `fac-${uid}`, W, GROUND_Y + 2, 0, 1, -70, (p) => {
    switch (style) {
      case 'gas':
        facadeGas(p, W, t, rnd, signs);
        break;
      case 'gascenter':
        // 雙向公路加油站：便利商店正好在戰場中間（店的中心在 x0 + 440）
        facadeGas(p, W, t, rnd, signs, Math.round(W / 2) - 440 - 760);
        break;
      case 'market':
        facadeMarket(p, W, t, rnd, signs);
        break;
      case 'homes':
        facadeHomes(p, W, t, rnd, signs);
        break;
      case 'hospital':
        facadeHospital(p, W, t, rnd, signs);
        break;
      case 'police':
        facadePolice(p, W, t, rnd, signs);
        break;
      case 'military':
        facadeMilitary(p, W, t, rnd);
        break;
      case 'school':
        facadeSchool(p, W, t, rnd, signs);
        break;
      case 'parking':
        facadeParking(p, W, t, rnd, signs);
        break;
      case 'rooftop':
        facadeRooftop(p, W, rnd, signs);
        break;
      case 'alley':
        facadeAlley(p, W, rnd, signs);
        break;
      case 'islandshop':
        facadeIslandShop(p, W, t, rnd, signs);
        break;
      case 'site':
        facadeSite(p, W, rnd, signs);
        break;
      case 'street':
      default:
        facadeStreet(p, W, t, rnd, signs);
    }
  }, { sat: 0.88 }); // 近景立面：描邊＋左上光（Painter.box），顏色收進灰綠色票
}

/** 新風格店面圖（scenery_shopfront_1..6，高 208、招牌板在第 101–125 列）依序排滿；招牌字照舊由 signs 畫 */
export function shopfrontImages(scene: Phaser.Scene, W: number, t: LocationTheme, uid: string, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[], lit: SignLights): boolean {
  const keys = [1, 2, 3, 4, 5, 6].map((i) => `scenery_shopfront_${i}`).filter((k) => scene.textures.exists(k));
  if (!keys.length) return false;
  const names = ['五金行', '小吃', '藥局', '當舖', '網咖', '早餐', '機車行', '眼鏡', '自助餐', '理髮'];
  rnd.shuffle(names);
  // 招牌模組（public/assets/sprites/scenery/signs）：有圖就照店家目錄疊招牌，沒有就照舊只寫店名
  const useSigns = scene.textures.exists('sign_box_112') && scene.textures.exists('sign_icons');
  const shops = rnd.shuffle([...SHOPS]);
  rnd.shuffle(keys);
  let last = '';
  let shop = 0;
  // 固定留空地（倒塌的店面，看得到後面的中景、遠景、天空）：每 640 寬一塊，位置隨機
  const gapAt: number[] = [];
  for (let s = 0; s < W - 200; s += 640) gapAt.push(s + rnd.between(180, 420));
  for (let x = 0, i = 0; x < W; i++) {
    if (i > 0 && last !== 'gap' && gapAt.length && x >= gapAt[0]) {
      gapAt.shift();
      const gw = rnd.between(4, 6) * M;
      const gkey = `fac-gap-${uid}-${i}`;
      canvasTexture(scene, gkey, gw, GROUND_Y + 2, (p) => {
        for (let n = 0; n < 30; n++) p.rect(rnd.between(0, gw - 16), B - rnd.between(4, 40), rnd.between(8, 22), rnd.between(4, 12), tone(t.wall, rnd.frac() * 0.2 - 0.1));
        for (let n = 0; n < 4; n++) p.line(20 + n * 30, B - 30, 26 + n * 30, B - 90 - n * 10, 0x5a3a22);
        sidewalkTrim(p, gw);
      }, gkey, { detail: true });
      scene.add.image(x, 0, gkey).setOrigin(0).setScrollFactor(1, 1).setDepth(-70);
      x += gw;
      last = 'gap';
      continue;
    }
    let key = keys[i % keys.length];
    if (key === last && keys.length > 1) key = keys[(i + 1) % keys.length];
    last = key;
    const w = scene.textures.getFrame(key).width;
    scene.add.image(x, 0, key).setOrigin(0).setScrollFactor(1, 1).setDepth(-70);
    if (useSigns) shopSign(scene, x, w, key, shops[shop++ % shops.length], rnd, signs, lit);
    else signs.push({ x: x + w / 2, y: B - FLOOR_H + 16, text: names[shop++ % names.length], color: '#f4ecd8', size: 11 });
    x += w;
  }
  return true;
}

/**
 * 新風格建築模組（FacadeModules.ts、scenery_fac_<name>）：依風格排版，空白牌面上的字照舊由 signs 畫。
 * 該風格有任何一張模組沒載入就回傳 false（整個退回程式畫法）。
 */
export function facadeImages(scene: Phaser.Scene, style: FacadeStyle, W: number, uid: string, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[]): boolean {
  const base: FacadeStyle = style === 'gascenter' ? 'gas' : style;
  const mods = FAC_MODULES[base];
  if (!mods || !mods.every((m) => scene.textures.exists(`scenery_fac_${m.name}`))) return false;
  const by = (n: string): FacModule => mods.find((m) => m.name === n)!;
  // 重複模組做變化：翻面（有招牌牌面的不翻，字會反）＋色調輪替，避免整排同圖
  const TINTS = [0xffffff, 0xf2ece2, 0xe6edf2, 0xe8ece4, 0xf0e6e8];
  let putCount = 0;
  const put = (m: FacModule, x: number): void => {
    const i = putCount++;
    const img = scene.add.image(x, 0, `scenery_fac_${m.name}`).setOrigin(0).setScrollFactor(1, 1).setDepth(-70);
    if (i % 2 === 1 && !m.plates?.length) img.setFlipX(true);
    img.setTint(TINTS[i % TINTS.length]);
    for (const pl of m.plates ?? []) {
      let text = pl.text;
      if (text === 'class') text = `${rnd.between(1, 6)}年${rnd.between(1, 5)}班`;
      else if (text === 'vert') text = rnd.pick(['診所', '補習', '小吃', '奉茶']).split('').join('\n');
      signs.push({ x: x + pl.x + pl.w / 2, y: pl.y + pl.h / 2, text, color: pl.color, size: pl.size });
    }
  };
  /** 依序排滿 */
  const row = (seq: string[]): void => {
    for (let x = 0, i = 0; x < W; i++) {
      const m = by(seq[i % seq.length]);
      put(m, x);
      x += m.w;
    }
  };
  /** 隨機排滿、不連續重複同一張 */
  const shuffled = (names: string[]): void => {
    let last = '';
    for (let x = 0; x < W; ) {
      let n = rnd.pick(names);
      if (n === last) n = names[(names.indexOf(n) + 1) % names.length];
      last = n;
      put(by(n), x);
      x += by(n).w;
    }
  };
  switch (base) {
    case 'gas': {
      // 每 760 一組：雨棚、價目牌、便利商店、修車間（雙向公路版讓便利商店落在戰場中間）
      const start = style === 'gascenter' ? Math.round(W / 2) - 458 - 760 : 0;
      for (let x0 = start; x0 < W; x0 += 760) {
        put(by('gas_canopy'), x0 + 20);
        put(by('gas_pole'), x0 + 314);
        put(by('gas_store'), x0 + 368);
        put(by('gas_garage'), x0 + 556);
      }
      break;
    }
    case 'homes':
      shuffled(mods.map((m) => m.name));
      break;
    case 'hospital':
      row(['hospital_win', 'hospital_er', 'hospital_win', 'hospital_cross', 'hospital_win', 'hospital_win']);
      break;
    case 'police':
      row(['police_win', 'police_win', 'police_door', 'police_win', 'police_win', 'police_win']);
      break;
    case 'school':
      row(['school_room1', 'school_room2', 'school_room1']);
      // 前面 1.8m 的圍牆與鐵欄（可平鋪）
      const wt = hiResTile(scene, 'scenery_fac_school_wall');
      scene.add.tileSprite(0, 0, W, 208, wt.key).setOrigin(0).setDepth(-69).setTileScale(wt.scale, wt.scale);
      break;
    case 'market':
      row(['market_front']);
      break;
    case 'alley':
      shuffled(['alley_1', 'alley_2', 'alley_3']);
      // 頭上的電線照舊程式畫
      layer(scene, `fac-wire-${uid}`, W, 60, 0, 1, -69, (p) => {
        for (let k = 0; k < 3; k++) {
          const y0 = 34 + k * 9;
          for (let x = 0; x < W; x += 2) p.rect(x, y0 + Math.round(Math.sin(x / 90 + k) * 4), 2, 1, 0x101114);
        }
      });
      break;
    case 'parking':
      row(['parking_1', 'parking_1', 'parking_2']);
      break;
    case 'military':
      row(['mil_wall_a', 'mil_wall_b', 'mil_bunker', 'mil_wall_c', 'mil_tower', 'mil_wall_b', 'mil_wall_a', 'mil_wall_c']);
      break;
    case 'rooftop': {
      // 女兒牆一路排過去，水塔、冷氣主機穿插；最右邊是樓梯間
      const hut = by('roof_hut');
      // 間距不規則：冷氣機組之間隔 2~3 段欄杆，避免等距複製感
      const seq = ['roof_tank', 'roof_rail', 'roof_ac', 'roof_rail', 'roof_rail', 'roof_rail', 'roof_ac', 'roof_rail', 'roof_rail', 'roof_ac', 'roof_rail'];
      let x = 0;
      for (let i = 0; x < W - hut.w; i++) {
        const m = by(seq[i % seq.length]);
        put(m, x);
        x += m.w;
      }
      put(hut, W - hut.w);
      break;
    }
    case 'islandshop': {
      // 便利商店在正中間（DUAL.center），兩側是空地與倒掉的圍籬
      const store = by('island_store');
      const sx = Math.round(W / 2 - store.w / 2);
      const l = by('island_lot_l');
      const r = by('island_lot_r');
      for (let x = sx - l.w; x > -l.w; x -= l.w) put(l, x);
      for (let x = sx + store.w; x < W; x += r.w) put(r, x);
      put(store, sx);
      break;
    }
    case 'site':
      row(['site_frame', 'site_crane', 'site_frame', 'site_frame', 'site_crane']);
      break;
    default:
      return false;
  }
  return true;
}

export type SignStyle = 'box' | 'tin' | 'faded' | 'cracked' | 'wood';

export type VSignStyle = 'box' | 'tin' | 'cracked';

export interface ShopDef {
  name: string;
  style: SignStyle;
  /** 招牌主色（灰階底板染色） */
  color: number;
  /** 字色 */
  ink: string;
  /** sign_icons 的格號，見 SIGN_ICON */
  icon: SignIcon;
  /** 直招文字（一字一行）；沒有就不掛直招 */
  vert?: string;
  vstyle?: VSignStyle;
}

/** sign_icons.png 的順序（tools/art/ai/build_signs.py ICONS） */
export const SIGN_ICON = ['cross', 'wrench', 'scissors', 'bowl', 'cup', 'glasses', 'coin', 'pc', 'betel', 'rice', 'hammer', 'gourd', 'mic', 'book', 'bed', 'clover'] as const;

export type SignIcon = (typeof SIGN_ICON)[number];

export const SHOPS: ShopDef[] = [
  { name: '五金行', style: 'tin', color: 0xd0a838, ink: '#2a1a10', icon: 'hammer', vert: '五金百貨', vstyle: 'tin' },
  { name: '小吃', style: 'box', color: 0xc8402e, ink: '#fff0d0', icon: 'bowl', vert: '古早味', vstyle: 'box' },
  { name: '藥局', style: 'box', color: 0xe8e6da, ink: '#1f6a34', icon: 'cross', vert: '健保藥局', vstyle: 'box' },
  { name: '當舖', style: 'wood', color: 0x8a2a22, ink: '#f0d070', icon: 'coin', vert: '當舖', vstyle: 'tin' },
  { name: '網咖', style: 'cracked', color: 0x2e4c9e, ink: '#b8ecff', icon: 'pc', vert: '網路咖啡', vstyle: 'cracked' },
  { name: '早餐', style: 'faded', color: 0xe0a030, ink: '#5a1a10', icon: 'cup' },
  { name: '機車行', style: 'tin', color: 0x2e5cb0, ink: '#f4ecd8', icon: 'wrench', vert: '機車修理', vstyle: 'tin' },
  { name: '眼鏡', style: 'box', color: 0xe8e6da, ink: '#1a3a7a', icon: 'glasses', vert: '眼鏡', vstyle: 'box' },
  { name: '自助餐', style: 'faded', color: 0xc83a2a, ink: '#fff4d0', icon: 'rice' },
  { name: '理髮', style: 'box', color: 0x3a6ac8, ink: '#ffffff', icon: 'scissors', vert: '家庭理髮', vstyle: 'cracked' },
  { name: '檳榔', style: 'box', color: 0xd82a40, ink: '#fff060', icon: 'betel', vert: '檳榔', vstyle: 'box' },
  { name: '彩券行', style: 'cracked', color: 0xd8b020, ink: '#a01818', icon: 'clover', vert: '彩券', vstyle: 'box' },
  { name: '中醫診所', style: 'wood', color: 0xe4dcc4, ink: '#3a2a18', icon: 'gourd', vert: '中醫', vstyle: 'tin' },
  { name: '補習班', style: 'tin', color: 0xe8e6da, ink: '#2a4a9a', icon: 'book', vert: '數理補習', vstyle: 'box' },
  { name: 'KTV', style: 'cracked', color: 0x7a3ab0, ink: '#ffd0ff', icon: 'mic', vert: 'KTV', vstyle: 'cracked' },
  { name: '旅社', style: 'faded', color: 0x2a6a6a, ink: '#f4ecd8', icon: 'bed', vert: '旅社', vstyle: 'tin' },
];

/** 店面圖自己沒有雨遮的（3、6 已畫了雨遮） */
export const AWNING_OK = new Set(['scenery_shopfront_1', 'scenery_shopfront_2', 'scenery_shopfront_4', 'scenery_shopfront_5']);

export function hexStr(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}

export function dimInk(ink: string, t: number): string {
  return hexStr(mix(parseInt(ink.slice(1), 16), 0x000000, t));
}

/** 招牌底板：先畫染色的面（第 2、3 格），再疊不染色的框（第 0、1 格） */
export function signPlate(scene: Phaser.Scene, key: string, cx: number, cy: number, off: boolean, tint: number, angle: number, depth: number, neon?: Phaser.GameObjects.Image[]): void {
  scene.add.image(cx, cy, key, off ? 3 : 2).setTint(tint).setAngle(angle).setDepth(depth);
  scene.add.image(cx, cy, key, off ? 1 : 0).setAngle(angle).setDepth(depth + 0.5);
  // 夜裡會亮的燈箱：同一張面再疊一份加色、疊在夜色之上（DefenseScene 入夜時調亮）
  if (neon && !off) neon.push(scene.add.image(cx, cy, key, 2).setTint(tint).setAngle(angle).setDepth(56).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0));
}

/** 一間店的招牌：橫招（疊在店面圖的空白招牌板上）＋圖示＋店名，約一半的店在左右邊緣掛直招 */
export function shopSign(scene: Phaser.Scene, x: number, w: number, frontKey: string, s: ShopDef, rnd: Phaser.Math.RandomDataGenerator, signs: Sign[], lit: SignLights): void {
  const sw = w >= 200 ? 176 : w >= 160 ? 140 : 112;
  const key = `sign_${s.style}_${sw}`;
  const lights = s.style === 'box' || s.style === 'cracked';
  const faded = s.style === 'faded';
  // 末日感：約 3 成熄燈／破損，2 成歪掉 1–2 px
  const off = rnd.frac() < 0.3;
  const angle = rnd.frac() < 0.2 ? rnd.pick([-1, 1]) * rnd.realInRange(0.5, 0.9) : 0;
  const cx = x + w / 2;
  const cy = B - FLOOR_H + 4 + 12;
  const tint = faded ? mix(s.color, 0xb0aca0, 0.35) : s.color;
  if (scene.textures.exists(key)) signPlate(scene, key, cx, cy, off, tint, angle, -68, lights ? lit.neon : undefined);
  // 圖示在左、店名在右半部置中
  const left = cx - sw / 2;
  const iconX = left + 15;
  const rad = Phaser.Math.DegToRad(angle);
  scene.add.image(iconX, cy + Math.sin(rad) * (iconX - cx), 'sign_icons', SIGN_ICON.indexOf(s.icon)).setAngle(angle).setDepth(-66).setAlpha(off && lights ? 0.75 : 1);
  const tx = left + 24 + (sw - 30) / 2;
  const size = s.name.length >= 4 ? 10 : 11;
  signs.push({ x: tx, y: cy + Math.sin(rad) * (tx - cx), text: s.name, color: off ? dimInk(s.ink, 0.45) : s.ink, size, angle });
  if (lights && !off) lit.glows.push({ x: cx, y: cy + 4, scale: sw / 260, color: mix(s.color, 0xffffff, 0.4) });

  // 帆布雨遮（店面圖沒畫雨遮的那幾張，約 4 成）
  if (AWNING_OK.has(frontKey) && rnd.frac() < 0.4) {
    const ak = `awning_${rnd.pick(['red', 'green', 'blue'])}_${w}`;
    if (scene.textures.exists(ak)) scene.add.image(x, B - FLOOR_H + 4 + 26, ak).setOrigin(0).setDepth(-68);
  }

  // 直招：約一半的店，掛在店面左或右邊緣，往上延伸到二樓
  if (!s.vert || rnd.frac() >= 0.5) return;
  const tall = s.vert.length > 3 || rnd.frac() < 0.4;
  const vw = tall ? 22 : 18;
  const vh = tall ? 88 : 64;
  const vkey = `vsign_${s.vstyle ?? 'box'}_${vw}`;
  if (!scene.textures.exists(vkey)) return;
  const rightSide = rnd.frac() < 0.5;
  const vx = rightSide ? x + w - vw / 2 - 3 : x + vw / 2 + 3;
  const vBottom = B - FLOOR_H + 1;
  const vy = vBottom - vh / 2;
  const voff = rnd.frac() < 0.3;
  const vlit = s.vstyle !== 'tin';
  signPlate(scene, vkey, vx, vy, voff, s.color, 0, -67, vlit ? lit.neon : undefined);
  // 固定架：兩支鐵件從牆面伸出
  const bx = rightSide ? vx + vw / 2 : vx - vw / 2 - 3;
  for (const by of [vy - vh / 2 + 6, vy + vh / 2 - 8]) scene.add.rectangle(bx, by, 3, 2, 0x3a3c42).setOrigin(0).setDepth(-67);
  const chars = [...s.vert];
  const vsize = tall ? 10 : 9;
  const step = Math.min(fontStep(vsize), (vh - 10) / chars.length);
  const y0 = vy - (step * (chars.length - 1)) / 2;
  chars.forEach((ch, i) => signs.push({ x: vx, y: y0 + i * step, text: ch, color: voff ? dimInk(s.ink, 0.45) : s.ink, size: vsize }));
  if (vlit && !voff) lit.glows.push({ x: vx, y: vy, scale: 0.3, color: mix(s.color, 0xffffff, 0.4) });
}

/** 直書一個字佔的高度（text.ts fontPx + 1） */
export function fontStep(size: number): number {
  return Math.max(9, Math.round((size * 4) / 3)) + 1;
}
