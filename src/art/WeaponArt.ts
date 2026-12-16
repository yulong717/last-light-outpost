import Phaser from 'phaser';
import { PALETTE, WEAPON_MAPS, type PartMap, type WeaponMap } from './weaponMaps';
import { addHiResCanvas, texK } from '../render/HiResPixels';
import { HIRES, HIRES_K } from '../render/HiResAssets';

/**
 * 把 weaponMaps.ts 的像素圖畫成 Phaser 貼圖：
 * - wpn_<id>_<part>：每個部件一張，全部同尺寸、同座標系（方便以握把為原點一起旋轉）
 * - wpn_<id>_icon：全部件合成的圖示（軍械庫、HUD）
 * - 掉落物：wpn_<id>_magdrop（換彈掉出去的彈匣）、殼（shell_pistol / shell_rifle / shell_12ga）
 * - 槍口火光：flash_s / flash_m / flash_l / flash_wide
 * 另外提供 stripArms()：把角色圖（主角／隊員）第 0 格的手臂與槍擦掉，給 WeaponRig 換成可動的手。
 */

export const PAD = 1;
export type PartName = 'body' | 'action' | 'mag' | 'hinge';

export interface WeaponArtInfo {
  map: WeaponMap;
  /** 貼圖寬高（含外框） */
  w: number;
  h: number;
  /** 有哪些部件 */
  parts: PartName[];
}

const info = new Map<string, WeaponArtInfo>();

function hex(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}

/**
 * 在畫布上畫一個部件（先外框再填色），座標已含 PAD。
 * K=2（1280x720）時每格畫 2x2 子像素：左上受光、右下背光、金屬刮痕與木紋在子像素上，
 * 外框厚 2px（顯示仍 1 邏輯像素）且斜角只填靠內側子像素，輪廓斜邊更順。
 */
function paint(ctx: CanvasRenderingContext2D, m: string[], ox: number, oy: number, K = 1): void {
  const pts: [number, number, number][] = [];
  const has = new Set<string>();
  m.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const c = PALETTE[ch];
      if (c === undefined) return;
      pts.push([x + ox, y + oy, c]);
      has.add(`${x + ox},${y + oy}`);
    }),
  );
  // selout 外框：取鄰近填色的最暗階，右下背光側更深（不用純黑）
  for (const [x, y, c] of pts) {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (has.has(`${x + dx},${y + dy}`)) continue;
        const deep = dx > 0 || dy > 0;
        ctx.fillStyle = hex(shade(c, deep ? -0.8 : -0.66));
        if (K === 1 || dx === 0 || dy === 0) {
          ctx.fillRect((x + dx) * K, (y + dy) * K, K, K);
        } else {
          // 斜角外框只填靠填色的一半，斜邊不變鈍
          ctx.fillRect((x + dx) * K + (dx > 0 ? 0 : K / 2), (y + dy) * K + (dy > 0 ? 0 : K / 2), K / 2, K / 2);
          ctx.fillRect((x + dx) * K + (dx > 0 ? K / 2 : 0), (y + dy) * K + (dy > 0 ? 0 : K / 2), K / 2, K / 2);
        }
      }
  }
  // 左上 45° 光：上緣/左緣亮、右緣/下緣暗（只有一列厚的細桿保持原色），金屬上緣再點反光
  const metal = new Set([PALETTE.k, PALETTE.g, PALETTE.l, PALETTE.s, PALETTE.m, PALETTE.o, PALETTE.t]);
  for (const [x, y, c] of pts) {
    const up = has.has(`${x},${y - 1}`);
    const down = has.has(`${x},${y + 1}`);
    const left = has.has(`${x - 1},${y}`);
    const right = has.has(`${x + 1},${y}`);
    let col = c;
    if (!up && down) col = shade(c, (x + y) % 5 === 0 && metal.has(c) ? 0.42 : 0.22);
    else if (!left && right) col = shade(c, 0.14);
    else if (up && !down) col = shade(c, -0.3);
    else if (left && !right) col = shade(c, -0.2);
    if (K === 1) {
      ctx.fillStyle = hex(col);
      ctx.fillRect(x, y, 1, 1);
      continue;
    }
    // 2x2 子像素：左上亮、右下暗；金屬偶有刮痕亮點、木色偶有深紋
    const hash = ((x * 374761393 + y * 668265263) ^ ((x * 374761393 + y * 668265263) >> 13)) >>> 0;
    const sub = [shade(col, 0.09), col, col, shade(col, -0.11)];
    if (metal.has(c) && hash % 23 === 0) sub[1] = shade(col, 0.4);
    if (!metal.has(c) && hash % 17 === 0) sub[2] = shade(col, -0.24);
    if (!metal.has(c) && hash % 29 === 0) sub[0] = shade(col, 0.22);
    ctx.fillStyle = hex(sub[0]);
    ctx.fillRect(x * K, y * K, K / 2, K / 2);
    ctx.fillStyle = hex(sub[1]);
    ctx.fillRect(x * K + K / 2, y * K, K / 2, K / 2);
    ctx.fillStyle = hex(sub[2]);
    ctx.fillRect(x * K, y * K + K / 2, K / 2, K / 2);
    ctx.fillStyle = hex(sub[3]);
    ctx.fillRect(x * K + K / 2, y * K + K / 2, K / 2, K / 2);
  }
}

/** 調亮（amt > 0）或調暗（amt < 0） */
function shade(c: number, amt: number): number {
  const f = (v: number) => Math.round(Math.max(0, Math.min(255, amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return (f((c >> 16) & 255) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
}

function size(map: WeaponMap): { w: number; h: number } {
  let w = Math.max(...map.body.map((r) => r.length));
  let h = map.body.length;
  for (const p of [map.action, map.mag, map.hinge] as (PartMap | undefined)[]) {
    if (!p) continue;
    w = Math.max(w, p.x + Math.max(...p.map.map((r) => r.length)));
    h = Math.max(h, p.y + p.map.length);
  }
  return { w: w + PAD * 2, h: h + PAD * 2 };
}

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, K = 1): void {
  if (scene.textures.exists(key)) return;
  if (K !== 1) {
    // 2 倍部件（128 試做）：畫在 K 倍畫布上，顯示尺寸縮回 w×h；draw 用的是 K 倍座標
    const cv = document.createElement('canvas');
    cv.width = w * K;
    cv.height = h * K;
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    draw(ctx);
    addHiResCanvas(scene, key, cv, K, []);
    return;
  }
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  draw(tex.getContext());
  tex.refresh();
}

/**
 * 新風格槍枝圖（tools/art/ai/build_guns.py 產生的 gun_<id>.json）。座標都是 PNG 像素（含 1 px 外框）；
 * 部件 PNG 由 BootScene 直接載成 wpn_<id>_<part>，全部同一張畫布大小、疊起來就是整把槍。
 */
export interface GunArtData {
  width: number;
  height: number;
  grip: [number, number];
  fore?: [number, number];
  muzzle: [number, number];
  eject: [number, number];
  reach: number;
  drop: number;
  parts: {
    body: { box: number[] };
    action?: { box: number[]; travel: [number, number] };
    mag?: { box: number[] };
    hinge?: { box: number[]; pivot: [number, number]; openDeg: number };
  };
}

const pngGuns = new Map<string, GunArtData>();

/**
 * 用新風格槍枝圖的錨點與部件位置蓋掉字元圖的設定（要在 createWeaponTextures 之前呼叫）。
 * 部件只留位置與大小（WeaponRig 用來算換彈時手要去哪），像素本身來自 PNG。
 */
export function setGunArt(id: string, d: GunArtData): void {
  const map = WEAPON_MAPS[id];
  if (!map) return;
  const pt = (p: [number, number]): [number, number] => [p[0] - PAD, p[1] - PAD];
  // box 含外框：外框左上角的 PNG 座標剛好等於填色區左上角的字元圖座標
  const part = (box: number[]): PartMap => ({
    map: new Array<string>(Math.max(1, box[3] - 2)).fill(' '.repeat(Math.max(1, box[2] - 2))),
    x: box[0],
    y: box[1],
  });
  const { action, mag, hinge } = d.parts;
  WEAPON_MAPS[id] = {
    body: new Array<string>(d.height - PAD * 2).fill(' '.repeat(d.width - PAD * 2)),
    action: action ? { ...part(action.box), travel: action.travel } : undefined,
    mag: mag ? part(mag.box) : undefined,
    hinge: hinge ? { ...part(hinge.box), pivot: pt(hinge.pivot), openDeg: hinge.openDeg } : undefined,
    grip: pt(d.grip),
    fore: d.fore ? pt(d.fore) : undefined,
    muzzle: pt(d.muzzle),
    eject: pt(d.eject),
    reach: d.reach ?? map.reach,
    drop: d.drop ?? map.drop,
  };
  pngGuns.set(id, d);
}

/** 新風格槍：部件已經載好，只補圖示（部件疊起來）和掉落彈匣（從 mag 裁出來） */
function createPngGun(scene: Phaser.Scene, id: string, d: GunArtData): void {
  const map = WEAPON_MAPS[id];
  const order: PartName[] = ['hinge', 'mag', 'body', 'action'];
  const parts = order.filter((p) => d.parts[p] && scene.textures.exists(`wpn_${id}_${p}`));
  const img = (p: PartName) => scene.textures.get(`wpn_${id}_${p}`).getSourceImage() as CanvasImageSource;
  // 部件是 2 倍圖時（128 試做）圖示與掉落彈匣也做成 2 倍；K = 1 時座標不變
  const K = texK(scene, `wpn_${id}_body`);
  canvasTexture(scene, `wpn_${id}_icon`, d.width, d.height, (ctx) => {
    for (const p of parts) ctx.drawImage(img(p), 0, 0);
  }, K);
  const mb = d.parts.mag?.box;
  if (mb && parts.includes('mag')) {
    canvasTexture(scene, `wpn_${id}_magdrop`, mb[2], mb[3], (ctx) => ctx.drawImage(img('mag'), mb[0] * K, mb[1] * K, mb[2] * K, mb[3] * K, 0, 0, mb[2] * K, mb[3] * K), K);
  }
  info.set(id, { map, w: d.width, h: d.height, parts: (['body', 'action', 'mag', 'hinge'] as PartName[]).filter((p) => parts.includes(p)) });
}

/** 產生所有武器貼圖（BootScene 呼叫一次） */
export function createWeaponTextures(scene: Phaser.Scene): void {
  for (const [id, map] of Object.entries(WEAPON_MAPS)) {
    const png = pngGuns.get(id);
    if (png && scene.textures.exists(`wpn_${id}_body`)) {
      createPngGun(scene, id, png);
      continue;
    }
    const { w, h } = size(map);
    const parts: PartName[] = ['body'];
    const FK = HIRES ? HIRES_K : 1; // 字元圖武器也以 2 倍子像素繪製（顯示尺寸不變）
    canvasTexture(scene, `wpn_${id}_body`, w, h, (ctx) => paint(ctx, map.body, PAD, PAD, FK), FK);
    for (const name of ['action', 'mag', 'hinge'] as const) {
      const p = map[name];
      if (!p) continue;
      parts.push(name);
      canvasTexture(scene, `wpn_${id}_${name}`, w, h, (ctx) => paint(ctx, p.map, p.x + PAD, p.y + PAD, FK), FK);
    }
    canvasTexture(scene, `wpn_${id}_icon`, w, h, (ctx) => {
      if (map.hinge) paint(ctx, map.hinge.map, map.hinge.x + PAD, map.hinge.y + PAD, FK);
      if (map.mag) paint(ctx, map.mag.map, map.mag.x + PAD, map.mag.y + PAD, FK);
      paint(ctx, map.body, PAD, PAD, FK);
      if (map.action) paint(ctx, map.action.map, map.action.x + PAD, map.action.y + PAD, FK);
    }, FK);
    // 換彈掉出去的彈匣：只畫彈匣本身（小貼圖）
    if (map.mag) {
      const mw = Math.max(...map.mag.map.map((r) => r.length)) + 2;
      canvasTexture(scene, `wpn_${id}_magdrop`, mw, map.mag.map.length + 2, (ctx) => paint(ctx, map.mag!.map, 1, 1, FK), FK);
    }
    info.set(id, { map, w, h, parts });
  }

  // 2 倍素材模式：小零件照比例放大、槍口火光在 2 倍像素上重畫（K = 1 時和原本一樣）
  const FK = HIRES ? HIRES_K : 1;
  const small = (key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) =>
    canvasTexture(scene, key, w, h, (ctx) => {
      if (FK !== 1) ctx.scale(FK, FK);
      draw(ctx);
    }, FK);
  // 彈殼：手槍短黃銅、步槍長黃銅、霰彈紅殼
  small('shell_pistol', 3, 2, (ctx) => {
    ctx.fillStyle = hex(0xc9a43a);
    ctx.fillRect(0, 0, 2, 2);
    ctx.fillStyle = hex(0x8a6a1e);
    ctx.fillRect(2, 0, 1, 2);
    ctx.fillStyle = hex(0xffe9a8); // 半像素高光（2 倍密度）
    ctx.fillRect(0, 0, 2, 0.5);
    ctx.fillStyle = hex(0x6a5014);
    ctx.fillRect(0, 1.5, 3, 0.5);
  });
  small('shell_rifle', 5, 2, (ctx) => {
    ctx.fillStyle = hex(0xd8b44a);
    ctx.fillRect(0, 0, 4, 2);
    ctx.fillStyle = hex(0x8a6a1e);
    ctx.fillRect(4, 0, 1, 2);
    ctx.fillStyle = hex(0xffe9a8);
    ctx.fillRect(0, 0, 4, 0.5);
    ctx.fillStyle = hex(0x6a5014);
    ctx.fillRect(0, 1.5, 5, 0.5);
    ctx.fillRect(3.5, 0, 0.5, 2); // 彈殼收口
  });
  small('shell_12ga', 5, 3, (ctx) => {
    ctx.fillStyle = hex(0xb02a22);
    ctx.fillRect(0, 0, 4, 3);
    ctx.fillStyle = hex(0xc9a43a);
    ctx.fillRect(4, 0, 1, 3);
    ctx.fillStyle = hex(0xe85a4a);
    ctx.fillRect(0, 0, 4, 0.5);
    ctx.fillStyle = hex(0x701812);
    ctx.fillRect(0, 2.5, 5, 0.5);
    ctx.fillRect(1.5, 0.5, 0.5, 2); // 殼身壓紋
  });
  // 一般彈頭（塞子彈時手上拿的）
  small('round_small', 4, 2, (ctx) => {
    ctx.fillStyle = hex(0xc9a43a);
    ctx.fillRect(0, 0, 3, 2);
    ctx.fillStyle = hex(0x8a5a2a);
    ctx.fillRect(3, 0, 1, 2);
  });
  // 左輪快速裝填器
  small('speedloader', 4, 4, (ctx) => {
    ctx.fillStyle = hex(0x24262c);
    ctx.fillRect(0, 0, 4, 4);
    ctx.fillStyle = hex(0xc9a43a);
    ctx.fillRect(1, 0, 2, 2);
  });

  // 槍口火光：小（手槍、衝鋒槍）、中（步槍）、大（狙擊、左輪）、寬（霰彈）
  // 2 倍時長度、高度、核心、尖刺都以 2 倍像素計算（形狀更細），畫布仍是 (len+2)×(half*2+3) 的 2 倍
  const flash = (key: string, len0: number, half0: number, spikes: number) =>
    canvasTexture(scene, key, len0 + 2, half0 * 2 + 3, (ctx) => {
      const len = len0 * FK;
      const half = half0 * FK;
      const cy = half + FK;
      const core = Math.max(2 * FK, Math.round(len * 0.35));
      for (let x = 0; x < len; x++) {
        const k = 1 - x / len;
        const hh = Math.round(half * Math.sin(Math.PI * Math.min(1, (x + 1) / (len * 0.7))) * (0.6 + 0.4 * k));
        ctx.fillStyle = x < core ? '#fff7d6' : x < core * 2 ? '#ffd35a' : '#ff8a2a';
        ctx.fillRect(x, cy - hh, 1, hh * 2 + 1);
      }
      // 尖刺
      ctx.fillStyle = '#ffd35a';
      for (let i = 0; i < spikes; i++) {
        const a = ((i + 0.5) / spikes) * Math.PI - Math.PI / 2;
        for (let r = 0; r < half + 1; r++) ctx.fillRect(Math.round(core + Math.cos(a) * r * 0.6), Math.round(cy + Math.sin(a) * r), 1, 1);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, cy - FK, core, 3 * FK);
    }, FK);
  flash('flash_s', 6, 2, 2);
  flash('flash_m', 9, 3, 2);
  flash('flash_l', 13, 4, 3);
  flash('flash_wide', 10, 6, 5);
}

/** 換掉某把武器的握把點（新風格武器圖的握把位置和像素圖不同）；要在 createWeaponTextures 之前呼叫 */
export function setWeaponGrip(id: string, grip: [number, number]): void {
  const map = WEAPON_MAPS[id];
  if (map) WEAPON_MAPS[id] = { ...map, grip };
}

export function weaponArt(id: string): WeaponArtInfo | undefined {
  return info.get(id);
}

/** 本來就沒畫手臂的角色圖（新風格隊員底圖畫出來的），stripArms 不用再擦 */
const ARMLESS = new Set<string>();

export function markArmless(key: string): void {
  ARMLESS.add(key);
}

export function isArmless(key: string): boolean {
  return ARMLESS.has(key);
}

/**
 * 擦掉角色圖第 0 格的手臂與槍，另存成 <key>_body（單格 64×64）。
 * 手臂範圍依主角射擊圖量出來（tools/art/make_player_regions.py 的部位圖可對照）：
 * 胸口以前、肩膀以下的那一塊。切口補上深色外框，看起來像肩膀收在身側。
 */
export function stripArms(scene: Phaser.Scene, srcKey: string, frame: string | number = 0): string | null {
  // 新風格隊員底圖本來就沒有手臂：直接用原圖
  if (ARMLESS.has(srcKey)) return scene.textures.exists(srcKey) ? srcKey : null;
  const key = `${srcKey}_body`;
  if (scene.textures.exists(key)) return key;
  if (!scene.textures.exists(srcKey)) return null;
  const src = scene.textures.getFrame(srcKey, frame);
  if (!src || src.width < 64) return null;
  const K = texK(scene, srcKey);
  if (K !== 1) return stripArmsK(scene, key, src, K);
  const tex = scene.textures.createCanvas(key, 64, 64);
  if (!tex) return null;
  const ctx = tex.getContext();
  ctx.drawImage(src.source.image as CanvasImageSource, src.cutX, src.cutY, 64, 64, 0, 0, 64, 64);
  const img = ctx.getImageData(0, 0, 64, 64);
  const d = img.data;
  const erased = new Uint8Array(64 * 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const arm = (y >= 25 && y <= 37 && x >= 37) || (y >= 17 && y <= 24 && x >= 40);
      if (!arm) continue;
      const i = (y * 64 + x) * 4;
      if (d[i + 3] === 0) continue;
      d[i + 3] = 0;
      erased[y * 64 + x] = 1;
    }
  }
  // 切口補外框
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 63; x++) {
      if (!erased[y * 64 + x + 1]) continue;
      const i = (y * 64 + x) * 4;
      if (d[i + 3] === 0) continue;
      d[i] = 20;
      d[i + 1] = 8;
      d[i + 2] = 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  tex.refresh();
  return key;
}

/** stripArms 的 2 倍版：手臂範圍照 64 座標判斷，在 2 倍像素上擦除、切口補 1 px 外框 */
function stripArmsK(scene: Phaser.Scene, key: string, src: Phaser.Textures.Frame, K: number): string | null {
  const S = 64 * K;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src.source.image as CanvasImageSource, src.cutX, src.cutY, S, S, 0, 0, S, S);
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  const erased = new Uint8Array(S * S);
  for (let Y = 0; Y < S; Y++) {
    for (let X = 0; X < S; X++) {
      const x = Math.floor(X / K);
      const y = Math.floor(Y / K);
      const arm = (y >= 25 && y <= 37 && x >= 37) || (y >= 17 && y <= 24 && x >= 40);
      if (!arm) continue;
      const i = (Y * S + X) * 4;
      if (d[i + 3] === 0) continue;
      d[i + 3] = 0;
      erased[Y * S + X] = 1;
    }
  }
  for (let Y = 0; Y < S; Y++) {
    for (let X = 0; X < S - 1; X++) {
      if (!erased[Y * S + X + 1]) continue;
      const i = (Y * S + X) * 4;
      if (d[i + 3] === 0) continue;
      d[i] = 20;
      d[i + 1] = 8;
      d[i + 2] = 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  addHiResCanvas(scene, key, cv, K, []);
  return key;
}
