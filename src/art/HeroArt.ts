import Phaser from 'phaser';
import type { HeroId } from '../data/heroes';
import type { CrewLook, Ramp } from '../data/crewLooks';
import { MARK_RIG_COLORS, ensureMarkTexture, paintLookTexture, paintedArmColors } from './CrewArt';
import { Part, type Decorator } from './crewPaint';
import { stripArms } from './WeaponArt';
import type { RigColors } from '../entities/WeaponRig';
import { rotatedWeapon, rotFrame, type GripSheet } from './MeleeGrip';
import { addHiResCanvas, texK } from '../render/HiResPixels';
import { cleanPortraitSpecks, ensureLuckyPortrait } from './LuckyArt';

/**
 * 三位主角各自的像素形象（不再共用同一張圖染色）。
 * 用隊員底圖（PixelLab 重畫的不同人）當身體，固定外觀，再加上只有主角才有的細節：
 * - 阿凱：紅上衣、卡其短褲、球棒（720 人台標準）
 * - 馬克：迷彩軍裝、戰術背心、夜視鏡座、無線電天線、臂章
 * - 好運姐：酒紅大波浪長髮、豹紋外套、金耳環金項鍊、紅唇
 * 圖在開場（BootScene）畫一次，key 是 hero_<id>，擦掉手臂的身體是 hero_<id>_body。
 */

interface HeroLook {
  look: CrewLook;
  extraHair?: boolean;
  decorate?: (d: Decorator) => void;
}

const base = (o: Partial<CrewLook>): CrewLook => ({
  skin: 0,
  hair: 0,
  hairStyle: 'short',
  band: null,
  jacket: 0,
  pattern: 'plain',
  pants: 2,
  boots: 0,
  kneePads: true,
  head: null,
  headColor: 2,
  face: [],
  body: [],
  gearColor: 3,
  build: { w: 1, h: 1 },
  ...o,
});

const RED: Ramp = [0x4a0a0e, 0x8e1a1e, 0xc8302e, 0xee5a4a];
const GOLD: Ramp = [0x5a3a08, 0xa07418, 0xe0b22e, 0xfff0a0];
const WINE: Ramp = [0x3a0a12, 0x6e1626, 0xa02a3a, 0xd05060];
const LEOPARD: Ramp = [0x6a4214, 0xa06a24, 0xd09a3a, 0xf0c66a];
const OD: Ramp = [0x101408, 0x22280e, 0x3a4220, 0x5a6236];

/** 簡單雜湊：豹紋斑點、迷彩用 */
const hash = (x: number, y: number, s: number): number => {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

export const HERO_LOOKS: Record<HeroId, HeroLook> = {
  // ── 阿凱：高中棒球隊 ─────────────────────────
  student: {
    look: base({
      base: 'teen',
      recolor: { hair: true, top: true, bottom: true },
      hair: 0,
      skin: 0,
      jacket: 6, // 紅上衣（720 人台標準）
      pants: 7, // 卡其短褲
      head: null,
      headColor: 2,
      widen: -1,
      // 等比縮放：原生高 61 → M 56（見 HERO_DISPLAY_H）
      build: { w: 1, h: 1 },
    }),
    decorate: (d) => {
      // 球衣深藍細條紋
      d.eachPart(Part.Jacket, (x, _y, lum) => (x % 3 === 0 && lum > 70 ? 0x7a8cc0 : null));
      const A = d.anchors;
      // 胸前背號 7（紅字白底）；新風格底圖胸口小，縮成 3×4
      if (A) d.draw({ x: A.cx, y: A.neckY + 3, rows: ['444', '..4', '.4.', '.4.'] }, RED);
      else d.draw({ x: 25, y: 31, rows: ['44444', '....4', '...4.', '..4..', '..4..'] }, RED);
      // 紅色腰帶
      const belt = A ? A.waistY : 45;
      d.eachPart(Part.Pants, (_x, y, lum) => (y === belt ? (lum > 60 ? RED[2] : RED[1]) : null));
      // 帽子上的白色隊徽
      if (A) d.dot(Math.round((A.headX0 + A.headX1) / 2) + 1, A.top + 1, 0xffffff);
      else d.draw({ x: 30, y: 7, rows: ['44', '44'] }, [0xffffff, 0xffffff, 0xffffff, 0xf4f4f4]);
    },
  },
  // ── 馬克：特種兵 ────────────────────────────
  soldier: {
    look: base({
      base: 'soldier',
      recolor: { hair: false, top: false, bottom: false },
      skin: 1,
      body: ['vest', 'bandolier'],
      gearColor: 5,
      face: ['stubble'],
      widen: 1,
      // 等比縮放：原生高 61 → L 60（見 HERO_DISPLAY_H）
      build: { w: 1, h: 1 },
    }),
    decorate: (d) => {
      const A = d.anchors;
      if (A) {
        // 新風格底圖：頭盔正面的夜視鏡座、背後天線、後肩臂章都依錨點擺
        d.draw({ x: A.faceX - 3, y: A.top, rows: ['ooo', 'o12', 'ooo'] }, OD);
        d.draw({ x: A.torsoX0 - 1, y: A.neckY - 9, rows: ['o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'oo'] }, OD, 'behind');
        d.draw({ x: A.torsoX0 + 1, y: A.neckY + 2, rows: ['34', '43'] }, RED);
      } else {
        // 夜視鏡座（頭盔正面）
        d.draw({ x: 33, y: 6, rows: ['oooo.', 'o12oo', 'o1221', 'oooo.'] }, OD);
        // 背後的無線電天線
        d.draw({ x: 17, y: 12, rows: ['o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'oo', 'oo'] }, OD, 'behind');
        // 臂章（肩膀）
        d.draw({ x: 21, y: 29, rows: ['oooo', 'o34o', 'o43o', 'oooo'] }, RED);
      }
    },
  },
  // ── 好運姐：夜市彩券行老闆娘 ──────────────────
  lucky: {
    look: base({
      base: 'punk',
      recolor: { hair: true, top: true, bottom: true },
      hair: 3, // 之後在 decorate 裡把挑染也改成酒紅
      hairStyle: 'long',
      skin: 4,
      jacket: 11, // 芥末黃，再印豹紋
      pants: 5,
      widen: -1,
      // 等比縮放：原生高 58 → M 56（見 HERO_DISPLAY_H）
      build: { w: 1, h: 1 },
    }),
    extraHair: true,
    decorate: (d) => {
      const A = d.anchors;
      // 皮衣上原本的桃紅挑染、粉紅眼影改成酒紅髮色／深棕
      d.eachPart(Part.Detail, (x, y, lum) => {
        if (A ? y < A.eyeY || x < A.faceX - 6 : y < 17 || x < 26) return WINE[Math.min(3, Math.floor(lum / 64))];
        return 0x3a1a10;
      });
      // 豹紋外套：先把皮衣提亮成金棕色，再印深色斑點
      d.eachPart(Part.Jacket, (x, y, lum) => {
        const cx = x >> 2;
        const cy = y >> 2;
        const ox = (cx << 2) + Math.floor(hash(cx, cy, 3) * 2);
        const oy = (cy << 2) + Math.floor(hash(cx, cy, 5) * 2);
        const dx = x - ox;
        const dy = y - oy;
        const spot = hash(cx, cy, 7) > 0.2 && dx >= 0 && dx <= 1 && dy >= 0 && dy <= 1;
        if (spot) return (dx + dy) % 2 === 0 ? 0x2a1606 : 0x4a2a0c;
        return LEOPARD[Math.min(3, Math.floor(lum / 30))];
      });
      if (A) {
        // 新風格底圖：金項鍊、耳環、紅唇、髮夾依錨點擺
        for (let x = A.cx - 2; x <= A.cx + 3; x++) d.dot(x, A.neckY + 1 + (x === A.cx ? 1 : 0), x % 2 ? GOLD[2] : GOLD[3]);
        d.dot(A.headX0 + 4, A.eyeY + 2, GOLD[3]);
        d.dot(A.faceX - 1, A.eyeY + 3, 0xd0283a);
        d.draw({ x: Math.round((A.headX0 + A.headX1) / 2), y: A.top + 1, rows: ['34'] }, RED);
      } else {
        // 金項鍊
        for (let x = 26; x <= 32; x++) d.dot(x, 27 + (x === 29 ? 1 : 0), x % 2 ? GOLD[2] : GOLD[3]);
        d.dot(29, 29, GOLD[2]);
        // 金耳環（大圈）
        d.draw({ x: 22, y: 21, rows: ['.3.', '3.3', '.3.'] }, GOLD);
        // 紅唇
        d.dot(33, 25, 0xd0283a);
        d.dot(34, 25, 0xb01c2e);
        // 髮上的紅色髮夾（招財）
        d.draw({ x: 30, y: 7, rows: ['oo', '34', 'oo'] }, RED);
      }
    },
  },
};

export const heroTextureKey = (id: HeroId): string => `hero_${id}`;

/** 畫好三位主角（BootScene 呼叫一次） */
export function createHeroTextures(scene: Phaser.Scene): void {
  for (const id of Object.keys(HERO_LOOKS) as HeroId[]) ensurePaintedHero(scene, id);
  ensureMarkTexture(scene); // 馬克專屬 168 身體影格表先烘好
}

/** 舊版程式畫的主角圖（隊員底圖＋主角細節）：新風格素材缺的時候才用 */
function ensurePaintedHero(scene: Phaser.Scene, id: HeroId): string | null {
  const key = heroTextureKey(id);
  const h = HERO_LOOKS[id];
  if (!h) return null;
  return paintLookTexture(scene, key, h.look, { extraHair: h.extraHair, decorate: h.decorate }) ? key : null;
}

/** 主角顯示高（邏輯 px，腳底到頭頂）：原生高量自影格第 0 格，目標依體型表 S48／M56／L60／XL62 */
export const HERO_DISPLAY_H: Record<HeroId, { native: number; target: number }> = {
  student: { native: 56, target: 56 }, // 阿凱 M
  soldier: { native: 60, target: 60 }, // 馬克 L
  lucky: { native: 56, target: 56 }, // 好運姐 M
};

/**
 * 阿凱的新風格立繪：遊戲內實際用的 128 備戰待機第 1 格＋手上的球棒（和圍困、夜晚畫面同一套圖）。
 * 選角卡、劇情漫畫的登場格都用這張，舊的棒球衣版本（ensurePaintedHero）只在素材缺的時候退回。
 * 貼圖保持 64 邏輯格的腳底位置（底邊對齊原影格），球棒超出影格的部分往上、往左右加寬。
 */
function ensureAkaiPortrait(scene: Phaser.Scene): string | null {
  const key = 'hero_student_new';
  if (scene.textures.exists(key)) return key;
  const base = 'akai_ready_idle';
  const data = scene.cache.json.get(`${base}_data`) as GripSheet | undefined;
  if (!scene.textures.exists(base) || !data?.frames?.length) return null;
  const K = texK(scene, base);
  const fw = data.frameWidth;
  const fh = data.frameHeight;
  const src = scene.textures.get(base);
  const f0 = src.get(0);
  // 先畫在留白的大畫布上，再依實際內容裁掉多餘的上緣與左右
  const pad = 24;
  const cw = (fw + pad * 2) * K;
  const ch = (fh + pad) * K;
  const tmp = document.createElement('canvas');
  tmp.width = cw;
  tmp.height = ch;
  const ctx = tmp.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src.getSourceImage() as CanvasImageSource, f0.cutX, f0.cutY, fw * K, fh * K, pad * K, pad * K, fw * K, fh * K);
  const bat = rotatedWeapon(scene, 'bat');
  const g = data.frames[0];
  if (bat && g?.hand) {
    const rt = scene.textures.get(bat.key);
    const rf = rt.get(rotFrame(g.angle));
    const rk = texK(scene, bat.key);
    const cx = (pad + g.hand[0] + 0.5) * K;
    const cy = (pad + g.hand[1] + 0.5) * K;
    const d = bat.size * K;
    ctx.drawImage(rt.getSourceImage() as CanvasImageSource, rf.cutX, rf.cutY, bat.size * rk, bat.size * rk, Math.round(cx - d / 2), Math.round(cy - d / 2), d, d);
  }
  // 裁切：上緣到第一個不透明像素、左右對稱留到最寬處（水平置中才和原影格對齊）
  const px = ctx.getImageData(0, 0, cw, ch).data;
  let top = ch;
  let ext = 0;
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++) {
      if (px[(y * cw + x) * 4 + 3] === 0) continue;
      if (y < top) top = y;
      ext = Math.max(ext, Math.abs(x + 0.5 - cw / 2));
    }
  const half = Math.max(fw / 2, Math.ceil(ext / K));
  const ty = Math.min(pad, Math.floor(top / K));
  const w = half * 2;
  const h = fh + pad - ty;
  const cv = document.createElement('canvas');
  cv.width = w * K;
  cv.height = h * K;
  const out = cv.getContext('2d')!;
  out.imageSmoothingEnabled = false;
  out.drawImage(tmp, cw / 2 - half * K, ty * K, w * K, h * K, 0, 0, w * K, h * K);
  addHiResCanvas(scene, key, cv, K, [[0, 0, 0, w, h]]);
  return key;
}

/** 主角的完整圖（含手，選角畫面、劇情登場格用）；畫不出來時回傳 null */
export function ensureHeroTexture(scene: Phaser.Scene, id: HeroId): string | null {
  if (id === 'student') {
    const key = ensureAkaiPortrait(scene);
    if (key) return key;
  }
  if (id === 'soldier') {
    const key = ensureSoldierPortrait(scene);
    if (key) return key;
  }
  if (id === 'lucky') {
    const key = ensureLuckyPortrait(scene);
    if (key) return key;
  }
  return ensurePaintedHero(scene, id);
}

/**
 * 馬克的立繪：專屬 168 完整形象 mark_portrait（含步槍、本體 180px），
 * 選角卡、主選單、劇情登場格與遊戲內同一世代。素材缺時才退回舊隊員底圖裁切。
 */
function ensureSoldierPortrait(scene: Phaser.Scene): string | null {
  if (scene.textures.exists('mark_portrait')) return 'mark_portrait';
  const key = 'hero_soldier_new';
  if (scene.textures.exists(key)) return key;
  const base = ensurePaintedHero(scene, 'soldier');
  if (!base || !scene.textures.exists(base)) return null;
  const K = texK(scene, base);
  const f0 = scene.textures.get(base).get(0);
  const S = 64 * K;
  const tmp = document.createElement('canvas');
  tmp.width = S;
  tmp.height = S;
  const ctx = tmp.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scene.textures.get(base).getSourceImage() as CanvasImageSource, f0.cutX, f0.cutY, S, S, 0, 0, S, S);
  const img = ctx.getImageData(0, 0, S, S);
  cleanPortraitSpecks(img.data, S, S);
  ctx.putImageData(img, 0, 0);
  const px = img.data;
  let top = S;
  let ext = 0;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      if (px[(y * S + x) * 4 + 3] === 0) continue;
      if (y < top) top = y;
      ext = Math.max(ext, Math.abs(x + 0.5 - S / 2));
    }
  if (top >= S) return null;
  const half = Math.min(32, Math.ceil(ext / K) + 1);
  const ty = Math.max(0, Math.floor(top / K) - 1);
  const w = half * 2;
  const h = 64 - ty;
  const cv = document.createElement('canvas');
  cv.width = w * K;
  cv.height = h * K;
  const out = cv.getContext('2d')!;
  out.imageSmoothingEnabled = false;
  out.drawImage(tmp, S / 2 - half * K, ty * K, w * K, h * K, 0, 0, w * K, h * K);
  addHiResCanvas(scene, key, cv, K, [[0, 0, 0, w, h]]);
  return key;
}

/** 主角的身體圖（新風格底圖本來就沒手臂；舊圖擦掉手臂），手與武器由 WeaponRig 畫 */
export function heroBodyTexture(scene: Phaser.Scene, id: HeroId): string | null {
  // 馬克：專屬 168 身體影格表（不再共用隊員 soldier 底圖）
  if (id === 'soldier') {
    const mark = ensureMarkTexture(scene);
    if (mark) return mark;
  }
  const key = ensurePaintedHero(scene, id);
  return key ? stripArms(scene, key) : null;
}

/** 主角手臂的袖子與膚色 */
export function heroRigColors(id: HeroId): RigColors | undefined {
  if (id === 'soldier') return MARK_RIG_COLORS;
  return paintedArmColors(heroTextureKey(id));
}

/**
 * 主角的顯示縮放：一律等比（w = h），把原生高縮到體型表目標高。
 * 遊戲內、選角卡、主選單、劇情登場格共用同一個倍率，立繪與遊戲內同高。
 */
export function heroBuild(id: HeroId): { w: number; h: number } {
  const d = HERO_DISPLAY_H[id];
  if (!d) return { w: 1, h: 1 };
  const s = d.target / d.native;
  return { w: s, h: s };
}
