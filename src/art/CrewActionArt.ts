import Phaser from 'phaser';
import { getFirearm, getMelee } from '../data/weapons';
import { addHiResCanvas, texK } from '../render/HiResPixels';
import { solveElbow, shade, type ArmColors } from './ArmPaint';
import { CREW_FRAMES } from './frameAnim';
import { PAD, weaponArt, type PartName } from './WeaponArt';
import {
  CREW_ACTION_FRAME_H,
  CREW_ACTION_FRAME_W,
  CREW_ACTION_FOOT,
  GUN_FRAME,
  MELEE_FRAME,
  crewGunClassOk,
  crewGunMuzzle,
  crewMeleeOk,
  crewMeleeTwoHand,
  protectCrewActionTextures,
} from './crewActionPose';

/**
 * 隊員／持武器 NPC 動作影格表烘焙（批次2）。
 *
 * 共用人台姿勢（crewActionPose.ts）＋這個人自己的身體圖（18 種底圖經
 * crewPaint 換色／配件後的 crew_<id> 貼圖）＋實際武器圖，烘成一張
 * 「整個人連武器、雙手真握持、槍托抵肩」的影格表。播放時只換格，
 * 不再用 WeaponRig 每幀拼接手臂／武器（消除拼接怪姿勢）。
 *
 * 載入量控制：只在隊員上場（Companion 建立／換武器）時烘該人該武器一張，
 * 槍械 7 格、近戰 4 格；key 以 crew_ 開頭，進貼圖預算淘汰（textureBudget）。
 * 密度跟身體走：168 版 K=3，降級模式（?hires=0）K=1，姿勢與時機不變。
 * 商人／倖存者等 NPC 目前都不持武器（舉手／平民垂手），不烘、不動；
 * 之後若有持武器 NPC，傳它的身體圖與武器 id 進來即可共用同一套標準。
 */

export interface CrewActionSheet {
  key: string;
  kind: 'gun' | 'melee';
  /** 瞄準格槍口（相對腳底，面向右）；近戰為 null */
  muzzle: [number, number] | null;
}

const meta = new Map<string, CrewActionSheet>();
const OUTLINE = 0x2a1c14;
const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

interface Pt {
  x: number;
  y: number;
}
const FOOT = CREW_ACTION_FOOT;
/** 後肩（扳機手／槍托抵肩側）與前肩（護木手），邏輯座標（肩高 40，同 WeaponRig 幾何） */
const SHOULDER_BACK: Pt = { x: FOOT.x - 6.4, y: FOOT.y - 40 };
const SHOULDER_FRONT: Pt = { x: FOOT.x + 4.5, y: FOOT.y - 39 };

function rotAround(p: Pt, c: Pt, rad: number): Pt {
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * Math.cos(rad) - dy * Math.sin(rad), y: c.y + dx * Math.sin(rad) + dy * Math.cos(rad) };
}

/** 一隻手臂：肩→肘（IK）→手，膠囊描邊＋袖子明暗＋握持的手（手指壓在握把上） */
function drawArm(ctx: CanvasRenderingContext2D, colors: ArmColors, s: Pt, h: Pt, dim: number, gripDir: number): void {
  const e = solveElbow(s.x, s.y, h.x, h.y, 6.5, 6);
  const pts: Pt[] = [s, e, h];
  const path = (w: number, c: number, dx = 0, dy = 0) => {
    ctx.strokeStyle = css(c);
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x + dx, p.y + dy) : ctx.lineTo(p.x + dx, p.y + dy)));
    ctx.stroke();
  };
  path(4.8, OUTLINE);
  path(3.1, shade(colors.sleeve, dim > 0 ? -0.25 : 0));
  path(1.1, shade(colors.sleeveHi, dim > 0 ? -0.25 : 0), -0.8, -0.8);
  // 手：拳頭包住握把，兩道指節線沿握把方向
  ctx.fillStyle = css(OUTLINE);
  ctx.beginPath();
  ctx.arc(h.x, h.y, 2.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = css(shade(colors.skin, dim > 0 ? -0.2 : 0));
  ctx.beginPath();
  ctx.arc(h.x, h.y, 1.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = css(shade(colors.skin, -0.35));
  ctx.lineWidth = 0.55;
  for (const o of [-0.7, 0.35]) {
    const px = h.x + Math.cos(gripDir) * o;
    const py = h.y + Math.sin(gripDir) * o;
    const nx = Math.cos(gripDir + Math.PI / 2);
    const ny = Math.sin(gripDir + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(px - nx * 1.3, py - ny * 1.3);
    ctx.lineTo(px + nx * 1.3, py + ny * 1.3);
    ctx.stroke();
  }
}

interface BakeCtx {
  scene: Phaser.Scene;
  ctx: CanvasRenderingContext2D;
  bodyKey: string;
  colors: ArmColors;
  weaponId: string;
}

/** 身體格：64×64 隊員圖放進 96×72 動作格（腳底對齊），lean 是繞腳底的前傾角（度，正=往前） */
function drawBody(b: BakeCtx, frame: number, leanDeg: number): void {
  const tex = b.scene.textures.get(b.bodyKey);
  const fr = tex.get(frame) ?? tex.get(0);
  if (!fr) return;
  const src = tex.getSourceImage() as CanvasImageSource;
  const { ctx } = b;
  ctx.save();
  ctx.translate(FOOT.x, FOOT.y);
  ctx.rotate((leanDeg * Math.PI) / 180);
  ctx.translate(-FOOT.x, -FOOT.y);
  // cutX/cutY 是原生像素，cutWidth/cutHeight 已被 shrinkTexture 除成邏輯尺寸
  const K = texK(b.scene, b.bodyKey);
  ctx.drawImage(src, fr.cutX, fr.cutY, fr.cutWidth * K, fr.cutHeight * K, FOOT.x - 32, FOOT.y - 63, 64, 64);
  ctx.restore();
}

function bodyFrameCount(b: BakeCtx): number {
  return b.scene.textures.get(b.bodyKey).frameTotal - 1;
}

/**
 * 武器部件畫進影格：以握把為軸旋轉 angle（弧度，負=槍口上揚）。
 * 回傳局部座標（weaponMaps 座標）換算到影格座標的函式，給手的位置用。
 */
function drawWeapon(
  b: BakeCtx,
  gripPt: Pt,
  angle: number,
  opt: { hideMag?: boolean; magDy?: number; actionK?: number; hingeDeg?: number } = {},
): (lx: number, ly: number) => Pt {
  const art = weaponArt(b.weaponId)!;
  const map = art.map;
  const { ctx } = b;
  const toFrame = (lx: number, ly: number): Pt => {
    const dx = lx - map.grip[0];
    const dy = ly - map.grip[1];
    return {
      x: gripPt.x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: gripPt.y + dx * Math.sin(angle) + dy * Math.cos(angle),
    };
  };
  for (const name of ['hinge', 'mag', 'body', 'action'] as PartName[]) {
    if (!art.parts.includes(name)) continue;
    if (name === 'mag' && opt.hideMag) continue;
    const key = `wpn_${b.weaponId}_${name}`;
    if (!b.scene.textures.exists(key)) continue;
    const src = b.scene.textures.get(key).getSourceImage() as CanvasImageSource;
    ctx.save();
    ctx.translate(gripPt.x, gripPt.y);
    ctx.rotate(angle);
    if (name === 'hinge' && map.hinge && opt.hingeDeg) {
      const px = map.hinge.pivot[0] - map.grip[0];
      const py = map.hinge.pivot[1] - map.grip[1];
      ctx.translate(px, py);
      ctx.rotate((opt.hingeDeg * Math.PI) / 180);
      ctx.translate(-px, -py);
    }
    let dx = 0;
    let dy = 0;
    if (name === 'action' && map.action) {
      dx = map.action.travel[0] * (opt.actionK ?? 0);
      dy = map.action.travel[1] * (opt.actionK ?? 0);
    }
    if (name === 'mag') dy += opt.magDy ?? 0;
    ctx.drawImage(src, -(map.grip[0] + PAD + 0.5) + dx, -(map.grip[1] + PAD + 0.5) + dy, art.w, art.h);
    ctx.restore();
  }
  return toFrame;
}

type ReloadKind = 'magazine' | 'single' | 'revolver' | 'break' | 'belt' | 'bow';

function reloadKindOf(weaponId: string): ReloadKind {
  const d = getFirearm(weaponId)!;
  if (d.cls === 'lmg') return 'belt';
  if (d.reload === 'magazine') return 'magazine';
  if (d.reload === 'single') return 'single';
  if (d.cls === 'revolver') return 'revolver';
  if (d.cls === 'bow') return 'bow';
  return 'break';
}

/** 槍械 7 格 */
function bakeGun(b: BakeCtx): [number, number] {
  const d = getFirearm(b.weaponId)!;
  const art = weaponArt(b.weaponId)!;
  const map = art.map;
  const handgun = d.cls === 'pistol' || d.cls === 'revolver';
  const reach = handgun ? map.reach : Math.max(map.reach, map.grip[0] - 3);
  const gripAim: Pt = { x: SHOULDER_BACK.x + reach, y: SHOULDER_BACK.y + map.drop };
  const heavy = d.cls === 'shotgun' || d.cls === 'sniper' || d.cls === 'revolver';
  const kick = heavy ? 4 : d.cls === 'pistol' ? 2.5 : 1.6;
  const climbDeg = heavy ? 7 : d.cls === 'pistol' ? 5 : d.cls === 'smg' ? 3 : 4;
  const framed = bodyFrameCount(b) >= CREW_FRAMES.total;
  const rk = reloadKindOf(b.weaponId);

  const pose = (
    frameIdx: number,
    o: {
      body: number;
      lean: number;
      grip: Pt;
      angleDeg: number;
      support: 'fore' | 'belt' | 'mag' | 'port';
      hideMag?: boolean;
      magDy?: number;
      actionK?: number;
      hingeDeg?: number;
    },
  ) => {
    b.ctx.save();
    b.ctx.translate(frameIdx * CREW_ACTION_FRAME_W, 0);
    const leanRad = (o.lean * Math.PI) / 180;
    const sb = rotAround(SHOULDER_BACK, FOOT, leanRad);
    const sf = rotAround(SHOULDER_FRONT, FOOT, leanRad);
    const angle = (o.angleDeg * Math.PI) / 180;
    // 護木手先算位置（武器局部座標），畫序：後臂 → 身體 → 武器 → 前臂（手包住握把）
    const local = (lx: number, ly: number): Pt => {
      const dx = lx - map.grip[0];
      const dy = ly - map.grip[1];
      return { x: o.grip.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: o.grip.y + dx * Math.sin(angle) + dy * Math.cos(angle) };
    };
    let supportPt: Pt;
    if (o.support === 'belt') supportPt = { x: FOOT.x - 5, y: FOOT.y - 21 };
    else if (o.support === 'mag' && map.mag) supportPt = local(map.mag.x + 1, map.mag.y + map.mag.map.length);
    else if (o.support === 'port') supportPt = local(map.eject[0], map.eject[1] + 1);
    else if (map.fore) supportPt = local(map.fore[0], map.fore[1]);
    else supportPt = { x: o.grip.x + 0.5, y: o.grip.y + 1.5 }; // 手槍雙手握持，輔助手包在扳機手下
    drawArm(b.ctx, b.colors, sf, supportPt, 1, angle);
    drawBody(b, o.body, o.lean);
    drawWeapon(b, o.grip, angle, o);
    drawArm(b.ctx, b.colors, sb, o.grip, 0, angle + Math.PI / 2.4);
    b.ctx.restore();
  };

  const idle = 0;
  const shootBody = framed ? CREW_FRAMES.shootStart : 0;
  const walkA = framed ? CREW_FRAMES.walkStart : 0;
  const walkB = framed ? CREW_FRAMES.walkStart + CREW_FRAMES.walkCount / 2 : 0;
  pose(GUN_FRAME.aim, { body: idle, lean: 3, grip: gripAim, angleDeg: 0, support: 'fore' });
  pose(GUN_FRAME.fire, {
    body: shootBody,
    lean: -2,
    grip: { x: gripAim.x - kick, y: gripAim.y - 0.5 },
    angleDeg: -climbDeg,
    support: 'fore',
    actionK: d.cycleSound ? 0 : 1,
  });
  // 換彈 A（卸彈匣/取彈，輔助手去腰間）→ B（裝上/塞彈/上膛，輔助手回武器）
  const rl: Record<ReloadKind, [{ angleDeg: number; hideMag?: boolean; magDy?: number; hingeDeg?: number; actionK?: number }, { angleDeg: number; magDy?: number; hingeDeg?: number; actionK?: number; support: 'mag' | 'port' }]> = {
    magazine: [{ angleDeg: -20, hideMag: true }, { angleDeg: -12, magDy: 2, support: 'mag' }],
    belt: [{ angleDeg: -12, hideMag: true, hingeDeg: 30 }, { angleDeg: -8, magDy: 2, support: 'mag' }],
    single: [{ angleDeg: -12 }, { angleDeg: -8, actionK: 1, support: 'port' }],
    revolver: [{ angleDeg: -50, magDy: 3 }, { angleDeg: -35, magDy: 3, support: 'mag' }],
    break: [{ angleDeg: 12, hingeDeg: 35 }, { angleDeg: 8, hingeDeg: 35, support: 'port' }],
    bow: [{ angleDeg: 16, actionK: 1 }, { angleDeg: 10, actionK: 1, support: 'port' }],
  };
  const [ra, rb] = rl[rk];
  pose(GUN_FRAME.reloadA, { body: idle, lean: 1, grip: { x: gripAim.x - 1, y: gripAim.y + 2 }, support: 'belt', ...ra });
  pose(GUN_FRAME.reloadB, { body: idle, lean: 1, grip: { x: gripAim.x - 1, y: gripAim.y + 2 }, ...rb });
  pose(GUN_FRAME.walkA, { body: walkA, lean: 2, grip: { x: gripAim.x, y: gripAim.y + 1 }, angleDeg: 4, support: 'fore' });
  pose(GUN_FRAME.walkB, { body: walkB, lean: 2, grip: { x: gripAim.x, y: gripAim.y + 1 }, angleDeg: 4, support: 'fore' });
  pose(GUN_FRAME.ready, { body: idle, lean: 0, grip: { x: gripAim.x - 2, y: gripAim.y + 7 }, angleDeg: 24, support: 'fore' });
  return crewGunMuzzle(d.cls, map);
}

/** 近戰 4 格：備戰 → 蓄力 → 命中（弧光）→ 跟隨過衝 */
function bakeMelee(b: BakeCtx): void {
  const d = getMelee(b.weaponId)!;
  const heavy = d.swing === 'heavy';
  const thrust = b.weaponId === 'knife';
  const twoHand = crewMeleeTwoHand(b.weaponId);
  const framed = bodyFrameCount(b) >= CREW_FRAMES.total;
  const bodyOf = (rel: number) => (framed ? CREW_FRAMES.meleeStart + rel : 0);
  const poses: { frame: number; body: number; grip: Pt; upDeg: number; shoulderShift: Pt; arc?: boolean }[] = [
    { frame: MELEE_FRAME.ready, body: bodyOf(0), grip: { x: 46, y: 37 }, upDeg: thrust ? 8 : heavy ? 55 : 28, shoulderShift: { x: 0, y: 0 } },
    { frame: MELEE_FRAME.windup, body: bodyOf(2), grip: thrust ? { x: 41, y: 33 } : { x: 37, y: 25 }, upDeg: thrust ? 0 : heavy ? 115 : 82, shoulderShift: { x: -2, y: 1.5 } },
    { frame: MELEE_FRAME.contact, body: bodyOf(4), grip: thrust ? { x: 55, y: 33 } : { x: 48, y: 35 }, upDeg: thrust ? 0 : heavy ? -50 : -40, shoulderShift: { x: 2, y: 1 }, arc: !thrust },
    { frame: MELEE_FRAME.follow, body: bodyOf(5), grip: thrust ? { x: 50, y: 34 } : { x: 50, y: 39 }, upDeg: thrust ? -6 : heavy ? -65 : -55, shoulderShift: { x: 2.5, y: 1.5 }, arc: !thrust },
  ];
  for (const p of poses) {
    b.ctx.save();
    b.ctx.translate(p.frame * CREW_ACTION_FRAME_W, 0);
    const angle = (-p.upDeg * Math.PI) / 180;
    const sb: Pt = { x: SHOULDER_BACK.x + p.shoulderShift.x, y: SHOULDER_BACK.y + p.shoulderShift.y };
    const sf: Pt = { x: SHOULDER_FRONT.x + p.shoulderShift.x, y: SHOULDER_FRONT.y + p.shoulderShift.y };
    const second: Pt = twoHand
      ? { x: p.grip.x - Math.cos(angle) * 3.5, y: p.grip.y - Math.sin(angle) * 3.5 }
      : { x: FOOT.x - 8, y: FOOT.y - 24 }; // 單手武器：另一手垂在身側平衡
    drawArm(b.ctx, b.colors, sf, second, 1, angle + Math.PI / 2);
    drawBody(b, p.body, 0);
    if (p.arc) {
      b.ctx.strokeStyle = 'rgba(255,244,214,0.55)';
      b.ctx.lineWidth = 2.4;
      b.ctx.lineCap = 'round';
      b.ctx.beginPath();
      b.ctx.arc(42, 36, 27, -1.25, 0.75);
      b.ctx.stroke();
    }
    drawWeapon(b, p.grip, angle);
    drawArm(b.ctx, b.colors, sb, p.grip, 0, angle + Math.PI / 2);
    b.ctx.restore();
  }
}

/**
 * 烘（或取用已烘的）動作影格表。bodyKey 是這個人換裝後的身體圖，
 * cacheKey 由呼叫端給（隊員用 crew_<id>_act_<weaponId>，進貼圖預算）。
 * 武器沒有美術或身體圖不存在回傳 null，呼叫端退回 WeaponRig（降級）。
 */
export function ensureCrewActionSheet(
  scene: Phaser.Scene,
  cacheKey: string,
  bodyKey: string,
  colors: ArmColors,
  weaponId: string,
): CrewActionSheet | null {
  const hit = meta.get(cacheKey);
  if (hit && scene.textures.exists(cacheKey)) {
    protectCrewActionTextures(cacheKey, bodyKey);
    return hit;
  }
  if (!scene.textures.exists(bodyKey) || !weaponArt(weaponId)) return null;
  const fire = getFirearm(weaponId);
  const melee = getMelee(weaponId);
  const kind = fire && crewGunClassOk(fire.cls) ? 'gun' : melee && crewMeleeOk(weaponId) ? 'melee' : null;
  if (!kind) return null;
  const total = kind === 'gun' ? GUN_FRAME.total : MELEE_FRAME.total;
  const K = texK(scene, bodyKey);
  const cv = document.createElement('canvas');
  cv.width = total * CREW_ACTION_FRAME_W * K;
  cv.height = CREW_ACTION_FRAME_H * K;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.scale(K, K);
  const b: BakeCtx = { scene, ctx, bodyKey, colors, weaponId };
  const muzzle = kind === 'gun' ? bakeGun(b) : (bakeMelee(b), null);
  if (scene.textures.exists(cacheKey)) scene.textures.remove(cacheKey);
  addHiResCanvas(
    scene,
    cacheKey,
    cv,
    K,
    Array.from({ length: total }, (_, i) => [i, i * CREW_ACTION_FRAME_W, 0, CREW_ACTION_FRAME_W, CREW_ACTION_FRAME_H] as [number, number, number, number, number]),
  );
  const sheet: CrewActionSheet = { key: cacheKey, kind, muzzle };
  meta.set(cacheKey, sheet);
  protectCrewActionTextures(cacheKey, bodyKey);
  return sheet;
}
