import Phaser from 'phaser';
import type { CompanionRole, CrewMember } from '../data/companions';
import { generateCrewProfile } from '../data/crewGen';
import { CREW_BASE_INDEX } from '../data/crewBases';
import { cropFrame, paintCrewSheet, type PaintOptions, type PaintedCrew, type Pixels } from './crewPaint';
import type { CrewLook } from '../data/crewLooks';
import { CREW_BASE_ANCHORS } from '../data/crewBaseAnchors';
import { isArmless, markArmless } from './WeaponArt';
import { addHiResCanvas, canvasOf, downK, liftK, nativePixels, texK } from '../render/HiResPixels';
import { CREW_FRAMES, CREW_MELEE_POSES } from './frameAnim';
import { PALETTE } from './palette';

/** 新風格隊員底圖（無手臂）：WeaponRig 前肩離腳底的高度，同新風格阿凱 */
export const CREW_SHOULDER = 40; // 168px 細緻版底圖肩高約邏輯39–42，取40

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
  if (ok && scene.textures.get(key).frameTotal - 1 >= CREW_FRAMES.total) {
    const fr = (start: number, count: number) => Array.from({ length: count }, (_, i) => ({ key, frame: start + i }));
    if (!scene.anims.exists(`${key}_walk`)) scene.anims.create({ key: `${key}_walk`, frames: fr(CREW_FRAMES.walkStart, CREW_FRAMES.walkCount), frameRate: 18, repeat: -1 });
    if (!scene.anims.exists(`${key}_death`)) scene.anims.create({ key: `${key}_death`, frames: fr(CREW_FRAMES.deathStart, CREW_FRAMES.deathCount), frameRate: 14 });
    if (!scene.anims.exists(crewShootAnim(m))) scene.anims.create({ key: crewShootAnim(m), frames: fr(CREW_FRAMES.shootStart, CREW_FRAMES.shootCount), frameRate: 20 });
  } else if (ok && !scene.anims.exists(crewShootAnim(m)) && scene.textures.get(key).frameTotal > 3) {
    scene.anims.create({ key: crewShootAnim(m), frames: scene.anims.generateFrameNumbers(key, { frames: [1, 2, 0] }), frameRate: 20 });
  }
  return ok ? key : null;
}

/**
 * 路人倖存者（不入隊的平民：探索的保護目標、圍困救援的人質）：用隊員生成器隨機出一個人，畫成新風格隊員貼圖。
 * 回傳貼圖 key（隊員底圖沒手臂，和隊員同一套圖）；底圖不存在時回傳 null，呼叫端退回染色的主角圖。
 */
export function civilianTexture(scene: Phaser.Scene, tag: string, role: CompanionRole = 'medic', seed = (Math.random() * 1e9) >>> 0, base?: string): string | null {
  const key = `civ_${tag}_${seed}`;
  if (scene.textures.exists(key)) return key;
  const look = generateCrewProfile(role, seed).look;
  // 具名倖存者固定形象（林醫師白袍、阿哲運動外套）：換底圖且不換色，認得出來
  if (base && CREW_BASE_INDEX[base] !== undefined) {
    look.base = base;
    look.recolor = { hair: false, top: false, bottom: false };
    look.belly = 0;
    look.hunch = 0;
  }
  if (!paintLookTexture(scene, key, look)) return null;
  const colors = armColors.get(key);
  if (colors && isArmless(key)) paintHangingArms(scene, key, colors);
  return key;
}

const ARM_OUTLINE = PALETTE.ink_warm; // 對齊主調色盤 ink 系（同 ArmPaint）
const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
const shade = (c: number, k: number): number => {
  const ch = (v: number) => Math.min(255, Math.round(v * k));
  return (ch((c >> 16) & 255) << 16) | (ch((c >> 8) & 255) << 8) | ch(c & 255);
};

/**
 * 平民（不拿武器）的手臂：直接畫進無手臂底圖，兩手自然垂在身側，後手在身體後面、暗一階。
 * 粗細、配色照 WeaponRig 的手臂（3 邏輯像素寬的袖子＋外框、皮膚色的手），但以原生解析度平滑描邊畫（168 密度），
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
    // 168 密度平滑手臂：原生解析度描邊（圓頭關節、袖子漸細），不再是方塊拼貼；
    // 寬度同舊版（外框約 4.6 邏輯像素、袖子 3 邏輯像素），位置與擺動不變
    const path = (w: number, c: number, dx = 0) => {
      t.strokeStyle = css(c);
      t.lineWidth = w * K;
      t.lineCap = 'round';
      t.lineJoin = 'round';
      t.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? t.moveTo((x + dx) * K, y * K) : t.lineTo((x + dx) * K, y * K)));
      t.stroke();
    };
    path(4.6, ARM_OUTLINE);
    path(3, shade(colors.sleeve, dim));
    path(1.1, shade(colors.sleeveHi, dim), -0.9);
    const [hx, hy] = pts[pts.length - 1];
    t.fillStyle = css(ARM_OUTLINE);
    t.beginPath(); t.arc(hx * K, hy * K, 2.1 * K, 0, Math.PI * 2); t.fill();
    t.fillStyle = css(shade(colors.skin, dim));
    t.beginPath(); t.arc(hx * K, hy * K, 1.5 * K, 0, Math.PI * 2); t.fill();
    ctx.save();
    ctx.globalCompositeOperation = behind ? 'destination-over' : 'source-over';
    ctx.drawImage(tmp, ox, 0);
    ctx.restore();
  };
  const sy = foot - CREW_SHOULDER;
  for (let f = 0; f < frames; f++) {
    if ((f >= CREW_FRAMES.deathStart && f < CREW_FRAMES.shootStart) || f >= CREW_FRAMES.meleeStart) continue; // 倒地／近戰格不畫站姿手臂
    const ox = f * FRAME * K;
    const swing = f >= CREW_FRAMES.walkStart && f < CREW_FRAMES.walkStart + CREW_FRAMES.walkCount
      ? Math.sin(((f - CREW_FRAMES.walkStart) / CREW_FRAMES.walkCount) * Math.PI * 2) * 2
      : 0;
    arm(ox, [[cx - 1, sy + 1], [cx - 3 - swing, sy + 8], [cx - 3 - swing * 1.4, sy + 14]], 0.7, true);
    arm(ox, [[cx + 3, sy], [cx + 4 + swing, sy + 7], [cx + 5 + swing * 1.4, sy + 13]], 1, false);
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
    const expanded = anc && n === 1;
    if (expanded) img = expandCrewFrames(img, FRAME * K, anc!, K);
    const total = expanded ? CREW_FRAMES.total : n;
    const cv = canvasOf(img);
    addHiResCanvas(scene, key, cv, K, Array.from({ length: total }, (_, i) => [i, i * FRAME, 0, FRAME, FRAME] as [number, number, number, number, number]));
    if (expanded) breathKeys.add(key);
    return true;
  }
  const anc64 = look.base ? CREW_BASE_ANCHORS[look.base] : undefined;
  const img64 = anc64 && out.width === FRAME
    ? expandCrewFrames(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), FRAME, anc64, 1)
    : new ImageData(new Uint8ClampedArray(out.data), out.width, out.height);
  const tex = scene.textures.createCanvas(key, img64.width, img64.height);
  if (!tex) return false;
  const ctx = tex.getContext();
  ctx.putImageData(img64, 0, 0);
  const frames = Math.floor(img64.width / FRAME);
  if (frames >= CREW_FRAMES.total) breathKeys.add(key);
  for (let i = 0; i < frames; i++) tex.add(i, 0, i * FRAME, 0, FRAME, FRAME);
  tex.refresh();
  return true;
}

/**
 * 馬克專屬身體影格表（168 細緻版，tools/art/make_mark168.py）。
 * 根源修正：馬克過去共用隊員底圖 crew_bases 的 soldier 格（瘦版舊像素圖），
 * 與阿凱／好運姐的 168 版不同世代。現在用專屬 mark_base（無手臂、本體 180px）
 * 烘焙同一套 CREW_FRAMES（走路／受擊／倒地／射擊／近戰，幀數時機不變），
 * 走路下半身換成 mark_walk 的真步態腿（上半身仍無手臂，武器由 WeaponRig 畫，
 * 換槍／近戰都不衝突）。隊員 soldier 底圖保持隊員形象，不再兼任馬克。
 */
export const MARK_BODY_KEY = 'hero_soldier_body168';
const MARK_ANCHORS = { cx: 32, neckY: 18, waistY: 39 };
export const MARK_RIG_COLORS = { sleeve: 0x5c5c38, sleeveHi: 0x7d7d4e, skin: 0xd9a37c };

export function ensureMarkTexture(scene: Phaser.Scene): string | null {
  if (scene.textures.exists(MARK_BODY_KEY)) return MARK_BODY_KEY;
  if (!scene.textures.exists('mark_base')) return null;
  const src = scene.textures.get('mark_base').getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const K = Math.max(1, Math.round(src.width / FRAME));
  if (src.width !== FRAME * K || src.height !== FRAME * K) return null;
  const base = nativePixels(scene, 'mark_base');
  const img = expandCrewFrames(base, FRAME * K, MARK_ANCHORS, K);
  // 走路腿：mark_walk 每格腰以下（避開步槍尖與手）蓋到烘焙走路格，先清掉剪切腿避免鬼影
  if (scene.textures.exists('mark_walk')) {
    const walk = nativePixels(scene, 'mark_walk');
    const F = FRAME * K;
    const seamY = 36 * K;
    const clearY = 38 * K;
    for (let i = 0; i < CREW_FRAMES.walkCount; i++) {
      const ox = (CREW_FRAMES.walkStart + i) * F;
      const sx = i * F;
      if (sx + F > walk.width) break;
      for (let y = seamY; y < F; y++) {
        for (let x = 0; x < F; x++) {
          const j = (y * img.width + ox + x) * 4;
          if (y >= clearY) img.data[j + 3] = 0;
          if (y < 40 * K && x >= 42 * K) continue; // 步槍尖不進身體圖
          const s = (y * walk.width + sx + x) * 4;
          if (walk.data[s + 3] === 0) continue;
          img.data[j] = walk.data[s];
          img.data[j + 1] = walk.data[s + 1];
          img.data[j + 2] = walk.data[s + 2];
          img.data[j + 3] = walk.data[s + 3];
        }
      }
    }
  }
  const total = CREW_FRAMES.total;
  addHiResCanvas(
    scene,
    MARK_BODY_KEY,
    canvasOf(img),
    K,
    Array.from({ length: total }, (_, i) => [i, i * FRAME, 0, FRAME, FRAME] as [number, number, number, number, number]),
  );
  markArmless(MARK_BODY_KEY);
  breathKeys.add(MARK_BODY_KEY);
  armColors.set(MARK_BODY_KEY, MARK_RIG_COLORS);
  return MARK_BODY_KEY;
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

/**
 * 隊員／馬克逐格影格生成（2026-12-16）：底圖只有一張站姿，依錨點把身體分成
 * 上半身與左右腿，烘焙出走路 12 格（雙腿交替剪切＋抬腳、上身起伏前傾）、
 * 受擊 4 格（後仰下蹲）、倒地 8 格（繞腳底逐格倒下）、開火後座 3 格、
 * 近戰揮擊 8 格（身體扭轉／前傾／重心移動，見 frameAnim.CREW_MELEE_POSES）。
 * 影格佈局見 frameAnim.CREW_FRAMES；每格都是完整像素圖，播放時不再靠
 * 整體浮動／旋轉冒充動作。換裝在這之前完成，所以每個人外觀都跟著走。
 */
interface CrewPose {
  bob: number; // 上半身上下（邏輯像素，負 = 上）
  lean: number; // 上半身前傾剪切量（邏輯像素，頭頂位移）
  swing: number; // 前腿擺幅（邏輯像素，後腿反向）
  liftFront: number;
  liftBack: number;
  crouch: number; // 上半身下壓（邏輯像素）
  rotate: number; // 繞腳底旋轉（度，負 = 往後倒）
  shift?: number; // 重心水平位移（邏輯像素，正 = 往前壓；腳底位移較小）
  twist?: number; // 上半身繞垂直軸扭轉（水平壓縮量 0–0.2，負 = 反扭）
  head?: number; // 頭部相對軀幹的滯後（負）／前探（正，邏輯像素）
}

function expandCrewFrames(img: ImageData, F: number, a: { cx: number; neckY: number; waistY: number }, K: number): ImageData {
  const total = CREW_FRAMES.total;
  const res = new ImageData(F * total, F);
  const src = img.data;
  const waist = a.waistY * K;
  const cx = a.cx * K;
  const foot = F - K;
  const poses: CrewPose[] = [];
  // 0 站姿、1–2 呼吸（沿用 withBreath 的抬升量）
  poses.push({ bob: 0, lean: 0, swing: 0, liftFront: 0, liftBack: 0, crouch: 0, rotate: 0 });
  for (const d of BREATH_LIFT) poses.push({ bob: -d / K, lean: 0, swing: 0, liftFront: 0, liftBack: 0, crouch: 0, rotate: 0 });
  // 走路 12 格：完整步態循環
  for (let i = 0; i < CREW_FRAMES.walkCount; i++) {
    const p = (i / CREW_FRAMES.walkCount) * Math.PI * 2;
    poses.push({
      bob: -Math.abs(Math.sin(p)) * 1,
      lean: 1.5 + Math.sin(p * 2) * 0.4,
      swing: Math.sin(p) * 4.5,
      liftFront: Math.max(0, Math.cos(p)) * 2.5,
      liftBack: Math.max(0, -Math.cos(p)) * 2.5,
      crouch: 0,
      rotate: 0,
    });
  }
  // 受擊 4 格：縮身 → 後仰 → 踉蹌 → 回復
  poses.push(
    { bob: 1, lean: -2, swing: -1, liftFront: 0, liftBack: 0, crouch: 2, rotate: 0 },
    { bob: 0, lean: -4, swing: -2.5, liftFront: 0, liftBack: 1, crouch: 1, rotate: 0 },
    { bob: 0.5, lean: -2.5, swing: -1.5, liftFront: 1, liftBack: 0, crouch: 1.5, rotate: 0 },
    { bob: 0, lean: -1, swing: -0.5, liftFront: 0, liftBack: 0, crouch: 0.5, rotate: 0 },
  );
  // 倒地 8 格：膝軟 → 往後倒 → 平躺（角度逐格加大、最後停留）
  for (const ang of [-6, -16, -30, -47, -63, -76, -84, -86]) {
    poses.push({ bob: 0, lean: 0, swing: 0, liftFront: 0, liftBack: 0, crouch: ang === -6 ? 2 : 0, rotate: ang });
  }
  // 開火身體後座 3 格：頓後 → 最深 → 回復
  poses.push(
    { bob: 0, lean: -2.5, swing: -1, liftFront: 0, liftBack: 0, crouch: 0.5, rotate: 0 },
    { bob: 0.5, lean: -3.5, swing: -1.5, liftFront: 0, liftBack: 0, crouch: 1, rotate: 0 },
    { bob: 0, lean: -1, swing: -0.5, liftFront: 0, liftBack: 0, crouch: 0, rotate: 0 },
  );
  // 近戰揮擊 8 格：備戰 → 蓄力後扭 → 出手 → 打擊幀前壓 → 跟隨 → 收招（參數見 frameAnim）
  for (const m of CREW_MELEE_POSES) poses.push({ ...m, rotate: 0 });

  poses.forEach((pose, frame) => {
    const ox = frame * F;
    const rad = (pose.rotate * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    // 前向映射：後腿 → 前腿 → 上半身，後畫的蓋前面的
    const order: { test: (x: number, y: number) => boolean }[] = [
      { test: (x, y) => y > waist && x < cx },
      { test: (x, y) => y > waist && x >= cx },
      { test: (_x, y) => y <= waist },
    ];
    for (const pass of order) {
      for (let y = 0; y < F; y++) {
        for (let x = 0; x < F; x++) {
          const i = (y * F + x) * 4;
          if (src[i + 3] === 0 || !pass.test(x, y)) continue;
          let dx = x;
          let dy = y;
          if (y <= waist) {
            const k = (waist - y) / Math.max(1, waist);
            dx += (pose.lean * k + (pose.shift ?? 0)) * K;
            // 扭轉：越靠肩膀壓得越窄（繞身體中線），像上半身轉過去
            if (pose.twist) {
              const axis = cx + (pose.shift ?? 0) * K;
              dx = axis + (dx - axis) * (1 - pose.twist * k);
            }
            // 頭部滯後／前探：脖子以上再多移一點
            const neck = a.neckY * K;
            if (pose.head && y < neck) dx += pose.head * K * ((neck - y) / Math.max(1, neck));
            dy += pose.bob * K + pose.crouch * K * k;
          } else {
            const front = x >= cx;
            const k = (y - waist) / Math.max(1, F - waist);
            // 重心位移：髖部跟著移、腳底只移三成（前腳踩住、後腳跟抬）
            dx += ((front ? pose.swing : -pose.swing) * k + (pose.shift ?? 0) * (1 - k * 0.7)) * K;
            dy -= (front ? pose.liftFront : pose.liftBack) * K * k * k;
            dy += pose.bob * K * (1 - k) * 0.4;
          }
          if (pose.rotate !== 0) {
            const rx = dx - cx;
            const ry = dy - foot;
            dx = cx + rx * cos - ry * sin - sin * 27 * K; // 倒下時整體右移，身體留在畫格內
            dy = foot + rx * sin + ry * cos;
          }
          const tx = Math.round(dx);
          const ty = Math.round(dy);
          if (tx < 0 || tx >= F || ty < 0 || ty >= F) continue;
          const j = (ty * res.width + ox + tx) * 4;
          res.data[j] = src[i];
          res.data[j + 1] = src[i + 1];
          res.data[j + 2] = src[i + 2];
          res.data[j + 3] = 255;
        }
      }
    }
    // 補洞：被透明包住的單點用鄰居最暗色填，避免剪切留下缺口
    for (let y = 1; y < F - 1; y++) {
      for (let x = 1; x < F - 1; x++) {
        const j = (y * res.width + ox + x) * 4;
        if (res.data[j + 3] !== 0) continue;
        let filled = 0;
        let dark: number[] | null = null;
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
          const n = (ny * res.width + ox + nx) * 4;
          if (res.data[n + 3] === 0) continue;
          filled++;
          const c = [res.data[n], res.data[n + 1], res.data[n + 2]];
          if (!dark || c[0] + c[1] + c[2] < dark[0] + dark[1] + dark[2]) dark = c;
        }
        if (filled >= 3 && dark) {
          res.data[j] = dark[0];
          res.data[j + 1] = dark[1];
          res.data[j + 2] = dark[2];
          res.data[j + 3] = 255;
        }
      }
    }
  });
  return res;
}

/** 這張隊員貼圖有沒有完整的逐格影格（走路／受擊／倒地） */
export function hasCrewFrames(scene: Phaser.Scene, key: string | null): boolean {
  return !!key && scene.textures.exists(key) && scene.textures.get(key).frameTotal - 1 >= CREW_FRAMES.total;
}
