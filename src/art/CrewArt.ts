import Phaser from 'phaser';
import type { CompanionRole, CrewMember } from '../data/companions';
import { generateCrewProfile } from '../data/crewGen';
import { CREW_BASE_INDEX } from '../data/crewBases';
import { cropFrame, paintCrewSheet, type PaintOptions, type PaintedCrew, type Pixels } from './crewPaint';
import type { CrewLook } from '../data/crewLooks';
import { CREW_BASE_ANCHORS } from '../data/crewBaseAnchors';
import { isArmless, markArmless } from './WeaponArt';
import { addHiResCanvas, canvasOf, downK, liftK, nativePixels, texK } from '../render/HiResPixels';

/** 新風格隊員底圖（無手臂）：WeaponRig 前肩離腳底的高度，同新風格阿凱 */
export const CREW_SHOULDER = 44;

/**
 * 把隊員的外觀畫成專屬精靈圖（Phaser 貼圖 crew_<id>）。
 * 有底圖（look.base）：從 'crew_bases' 取那個人的那一格，依 'crew_bases_regions' 換色、疊配件。
 * 沒有底圖（極舊的存檔還沒升級時）：用主角射擊圖 'player' + 'player_regions' 換裝。
 * 同一位隊員只畫一次，之後重複使用。
 */
const FRAME = 64;
interface Pair {
  src: Pixels;
  mask: Pixels;
  /** 2 倍底圖（128 試做）：K = 2，hi = 2 倍原圖像素；src／mask 是縮回 64 的複本 */
  K: number;
  hi?: Pixels;
}
interface Sources {
  player: Pair | null;
  bases: Pair | null;
}
const cache = new WeakMap<Phaser.Textures.TextureManager, Sources>();
const armColors = new Map<string, PaintedCrew['colors']>();

function readPixels(tex: Phaser.Textures.Texture): Pixels | null {
  const img = tex.getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  if (!img || !img.width) return null;
  const cv = document.createElement('canvas');
  cv.width = img.width;
  cv.height = img.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, cv.width, cv.height);
  return { width: d.width, height: d.height, data: d.data };
}

function pair(scene: Phaser.Scene, srcKey: string, maskKey: string): Pair | null {
  const tm = scene.textures;
  if (!tm.exists(srcKey) || !tm.exists(maskKey)) return null;
  const K = texK(scene, srcKey);
  if (K !== 1) {
    // 2 倍底圖：換裝邏輯在 64 座標的複本上跑，畫完再升回 2 倍
    if (texK(scene, maskKey) !== K) return null;
    const hi = nativePixels(scene, srcKey);
    const src = downK(hi, K);
    const mask = downK(nativePixels(scene, maskKey), K);
    if (src.width !== mask.width || src.height !== mask.height || src.width < FRAME) return null;
    return { src, mask, K, hi };
  }
  const src = readPixels(tm.get(srcKey));
  const mask = readPixels(tm.get(maskKey));
  if (!src || !mask || src.width !== mask.width || src.height !== mask.height || src.width < FRAME) return null;
  return { src, mask, K: 1 };
}

function sources(scene: Phaser.Scene): Sources {
  const tm = scene.textures;
  const hit = cache.get(tm);
  if (hit) return hit;
  const playerOk = tm.exists('player') && tm.get('player').frameTotal > 2; // 只有色塊佔位圖時不用
  const s: Sources = {
    player: playerOk ? pair(scene, 'player', 'player_regions') : null,
    bases: pair(scene, 'crew_bases', 'crew_bases_regions'),
  };
  cache.set(tm, s);
  return s;
}

export const crewTextureKey = (m: CrewMember): string => `crew_${m.id}`;
export const crewShootAnim = (m: CrewMember): string => `${crewTextureKey(m)}_shoot`;

/** 隊員手臂（WeaponRig）用的袖子與膚色；要先 ensureCrewTexture */
export function crewArmColors(m: CrewMember): PaintedCrew['colors'] | undefined {
  return armColors.get(crewTextureKey(m));
}

/** 產生（或取用已產生的）隊員貼圖；原圖不存在時回傳 null，呼叫端改用染色的主角圖 */
export function ensureCrewTexture(scene: Phaser.Scene, m: CrewMember): string | null {
  const key = crewTextureKey(m);
  if (scene.textures.exists(key)) return key;
  if (!m.look) return null;
  const ok = paintLookTexture(scene, key, m.look);
  if (ok && !scene.anims.exists(crewShootAnim(m)) && scene.textures.get(key).frameTotal > 3) {
    scene.anims.create({ key: crewShootAnim(m), frames: scene.anims.generateFrameNumbers(key, { frames: [1, 2, 0] }), frameRate: 20 });
  }
  return ok ? key : null;
}

/**
 * 路人倖存者（不入隊的平民：探索的保護目標、圍困救援的人質）：用隊員生成器隨機出一個人，畫成新風格隊員貼圖。
 * 回傳貼圖 key（隊員底圖沒手臂，和隊員同一套圖）；底圖不存在時回傳 null，呼叫端退回染色的主角圖。
 */
export function civilianTexture(scene: Phaser.Scene, tag: string, role: CompanionRole = 'medic', seed = (Math.random() * 1e9) >>> 0): string | null {
  const key = `civ_${tag}_${seed}`;
  if (scene.textures.exists(key)) return key;
  const look = generateCrewProfile(role, seed).look;
  if (!paintLookTexture(scene, key, look)) return null;
  const colors = armColors.get(key);
  if (colors && isArmless(key)) paintHangingArms(scene, key, colors);
  return key;
}

const ARM_OUTLINE = 0x1b1512;
const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
const shade = (c: number, k: number): number => {
  const ch = (v: number) => Math.min(255, Math.round(v * k));
  return (ch((c >> 16) & 255) << 16) | (ch((c >> 8) & 255) << 8) | ch(c & 255);
};

/**
 * 平民（不拿武器）的手臂：直接畫進無手臂底圖，兩手自然垂在身側，後手在身體後面、暗一階。
 * 粗細、配色與外框照 WeaponRig 的手臂畫法（3 邏輯像素寬的袖子＋1 像素外框、3×3 皮膚色的手），
 * 肩膀位置也同 WeaponRig（前肩腳底中線 +3、後肩 −1，離腳底 CREW_SHOULDER）；WeaponRig 本身沒有改動。
 * 只用在不入隊、不持武器的路人；隊員與主角的手照舊由 WeaponRig 即時畫。
 */
function paintHangingArms(scene: Phaser.Scene, key: string, colors: PaintedCrew['colors']): void {
  const tex = scene.textures.get(key);
  const cv = tex.getSourceImage();
  if (!(cv instanceof HTMLCanvasElement)) return;
  const K = texK(scene, key);
  const frames = Math.floor(cv.width / (FRAME * K));
  const ctx = cv.getContext('2d')!;
  const foot = FRAME - 1;
  const cx = FRAME / 2;
  // 一隻手：關節點連成線，每點畫 5×5 外框、3×3 袖子、上緣一列反光，末端是 3×3 的手
  const arm = (ox: number, pts: [number, number][], dim: number, behind: boolean) => {
    const tmp = document.createElement('canvas');
    tmp.width = FRAME * K;
    tmp.height = FRAME * K;
    const t = tmp.getContext('2d')!;
    const rect = (c: number, x: number, y: number, w: number, h: number) => {
      t.fillStyle = css(c);
      t.fillRect(x * K, y * K, w * K, h * K);
    };
    const line: [number, number][] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const n = Math.max(1, Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)));
      for (let j = 0; j <= n; j++) line.push([Math.round(x1 + ((x2 - x1) * j) / n), Math.round(y1 + ((y2 - y1) * j) / n)]);
    }
    const [hx, hy] = pts[pts.length - 1];
    for (const [x, y] of line) rect(ARM_OUTLINE, x - 2, y - 2, 5, 5);
    rect(ARM_OUTLINE, hx - 2, hy - 2, 5, 5);
    for (const [x, y] of line) rect(shade(colors.sleeve, dim), x - 1, y - 1, 3, 3);
    for (const [x, y] of line) rect(shade(colors.sleeveHi, dim), x - 1, y - 1, 1, 3);
    rect(shade(colors.skin, dim), hx - 1, hy - 1, 3, 3);
    ctx.save();
    ctx.globalCompositeOperation = behind ? 'destination-over' : 'source-over';
    ctx.drawImage(tmp, ox, 0);
    ctx.restore();
  };
  const sy = foot - CREW_SHOULDER;
  for (let f = 0; f < frames; f++) {
    const ox = f * FRAME * K;
    arm(ox, [[cx - 1, sy + 1], [cx - 3, sy + 8], [cx - 3, sy + 14]], 0.7, true);
    arm(ox, [[cx + 3, sy], [cx + 4, sy + 7], [cx + 5, sy + 13]], 1, false);
  }
  (tex as Phaser.Textures.CanvasTexture).refresh();
}

/** 依外觀畫一張橫排 64×64 精靈圖（隊員、主角共用）；成功回傳 true */
export function paintLookTexture(scene: Phaser.Scene, key: string, look: CrewLook, opt: Omit<PaintOptions, 'frameSize'> = {}): boolean {
  if (scene.textures.exists(key)) return true;
  const s = sources(scene);
  const bi = look.base !== undefined ? CREW_BASE_INDEX[look.base] : undefined;
  let out: PaintedCrew;
  let lift: { K: number; lo: Pixels; hi: Pixels } | null = null;
  if (bi !== undefined && s.bases && (bi + 1) * FRAME <= s.bases.src.width) {
    const lo = cropFrame(s.bases.src, bi);
    out = paintCrewSheet(lo, cropFrame(s.bases.mask, bi), look, { ...opt, frameSize: FRAME });
    if (look.base && CREW_BASE_ANCHORS[look.base]) markArmless(key);
    if (s.bases.K !== 1) lift = { K: s.bases.K, lo, hi: cropFrame(s.bases.hi!, bi, FRAME * s.bases.K) };
  } else if (s.player) {
    out = paintCrewSheet(s.player.src, s.player.mask, { ...look, base: undefined }, { ...opt, frameSize: FRAME });
    if (s.player.K !== 1) lift = { K: s.player.K, lo: s.player.src, hi: s.player.hi! };
  } else return false;
  armColors.set(key, out.colors);
  if (lift) {
    const K = lift.K;
    let img = liftK(out, lift.lo, lift.hi, K);
    const n = Math.floor(out.width / FRAME);
    // 2 倍新風格底圖：多畫 2 格呼吸（胸口、肩膀、頭往上 1、2 個 2 倍像素＝半格、1 格邏輯像素）
    const anc = look.base ? CREW_BASE_ANCHORS[look.base] : undefined;
    const breath = anc && n === 1 ? BREATH_LIFT.length : 0;
    if (breath) img = withBreath(img, FRAME * K, anc!, K);
    const cv = canvasOf(img);
    addHiResCanvas(scene, key, cv, K, Array.from({ length: n + breath }, (_, i) => [i, i * FRAME, 0, FRAME, FRAME] as [number, number, number, number, number]));
    if (breath) breathKeys.add(key);
    return true;
  }
  const tex = scene.textures.createCanvas(key, out.width, out.height);
  if (!tex) return false;
  const ctx = tex.getContext();
  ctx.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
  const frames = Math.floor(out.width / FRAME);
  for (let i = 0; i < frames; i++) tex.add(i, 0, i * FRAME, 0, FRAME, FRAME);
  tex.refresh();
  return true;
}

/** 呼吸格：第 1、2 格各往上抬幾個 2 倍像素（第 0 格是原圖） */
const BREATH_LIFT = [1, 2];
/** 呼吸循環（影格、該格肩膀抬高的邏輯像素）：吸 → 停 → 吐 → 停 */
const BREATH_CYCLE: [number, number][] = [
  [0, 0],
  [1, 0.5],
  [2, 1],
  [2, 1],
  [1, 0.5],
  [0, 0],
];
const breathKeys = new Set<string>();

/**
 * 呼吸格：胸口以上（肩膀、頭）整塊往上抬 d 個 2 倍像素，胸口到腰之間逐列遞減、腰以下不動。
 * 錨點、腳底不變；換色是在這之前做完的，所以部位顏色自然跟著走。
 */
function withBreath(img: ImageData, F: number, a: { neckY: number; waistY: number }, K: number): ImageData {
  const n = img.width / F;
  const W = F * (n + BREATH_LIFT.length);
  const res = new ImageData(W, img.height);
  for (let y = 0; y < img.height; y++) res.data.set(img.data.subarray(y * img.width * 4, (y * img.width + F) * 4), y * W * 4);
  const chest = (a.neckY + 4) * K;
  const waist = a.waistY * K;
  BREATH_LIFT.forEach((d, j) => {
    const ox = F * (n + j);
    for (let y = 0; y < img.height; y++) {
      // 目的列 y 取原圖哪一列
      const s = y + d >= chest ? (y >= waist ? 0 : Math.round((d * (waist - y)) / (waist - chest))) : d;
      const sy = Math.min(img.height - 1, y + Math.min(d, s));
      res.data.set(img.data.subarray(sy * img.width * 4, (sy * img.width + F) * 4), (y * W + ox) * 4);
    }
  });
  return res;
}

/** 這位隊員有沒有呼吸格；有的話依時間回傳影格和肩膀抬高量（邏輯像素），沒有回傳 null */
export function crewBreath(key: string, t: number): { frame: number; lift: number } | null {
  if (!breathKeys.has(key)) return null;
  const [frame, lift] = BREATH_CYCLE[Math.floor(t / 0.42) % BREATH_CYCLE.length];
  return { frame, lift };
}

/** paintLookTexture 畫好的圖的袖子與膚色（WeaponRig 用） */
export function paintedArmColors(key: string): PaintedCrew['colors'] | undefined {
  return armColors.get(key);
}
