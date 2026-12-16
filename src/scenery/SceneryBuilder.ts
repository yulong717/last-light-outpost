import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, GROUND_Y, LANE_BOTTOM, LANE_TOP, depthForY } from '../config';
import { canvasTexture, desat, mix, tone } from '../art/Painter';
import { LAMP_HEAD, PROPS, propKey } from '../art/PropArt';
import {
  PROP_KIND,
  type FacadeStyle,
  type FarStyle,
  type FloorStyle,
  type InteractKind,
  type InteriorStyle,
  type LocationTheme,
  type Piece,
  type PropWeights,
  type Setting,
} from '../data/scenery';
import type { NightLight } from '../fx/Atmosphere';
import { pixelText } from '../utils/text';
import { type Sign, layer, sceneryImg, tileLayer } from './sceneryCommon';
import { drawFacade } from './sceneryFacades';
import { ceilingY, drawFloor, drawInterior } from './sceneryInterior';

/**
 * 場景生成：依地點主題畫出天空、遠景、中景、主建築（或室內牆面）、地板，
 * 再把場景佈置（事件寫到的東西）與隨機道具擺到地面帶上。
 *
 * 背景層全部畫成 Canvas 貼圖（一層一張），不是幾百個方塊物件，捲動很便宜。
 * 室外有 3 層視差：遠景 0.2、中景 0.5、建築 1.0；天空固定。
 */

export interface PlacedProp {
  id: string;
  x: number;
  y: number;
  kind: InteractKind | null;
  flip: boolean;
  frame: number;
  role?: Piece['role'];
  /** 貼牆的道具（不擋路、繪製在角色後面） */
  wall: boolean;
  scale: number;
}

export interface SceneryOptions {
  theme: LocationTheme;
  setting: Setting;
  facade?: FacadeStyle;
  interior?: InteriorStyle;
  mood?: 'normal' | 'dim' | 'dark';
  worldW: number;
  seed: string;
  /** 事件指定的擺件 */
  pieces?: Piece[];
  /** 隨機裝飾的數量倍率（0 = 不放） */
  decor?: number;
  /** 隨機互動道具的數量 */
  extras?: number;
  /** 比例座標（0..1）對應的世界 x 範圍；預設整個世界 */
  span?: [number, number];
  /** 這些 x 範圍不要放隨機道具（出生點、出口、據點建築） */
  keepClear?: [number, number][];
  /** 室內是否自動在天花板掛燈 */
  ceilingLights?: boolean;
}

export interface SceneryResult {
  setting: Setting;
  props: PlacedProp[];
  /** 室內燈光暗度 0..1（PropSystem 斷電時會再加深） */
  darkness: number;
  /** 室內燈光顏色 */
  light: number;
  /** 亮著的招牌：入夜時加回一圈光（DefenseScene 交給 nightGrade） */
  glows: NightLight[];
  /** 亮著的招牌面（加色混合、白天透明）：入夜時調亮，讓燈箱壓得過夜色 */
  neon: Phaser.GameObjects.Image[];
}

const WALL_Y = GROUND_Y + 1;

export function laneY(lane: Piece['lane'], rnd: Phaser.Math.RandomDataGenerator): number {
  if (typeof lane === 'number') return lane;
  switch (lane) {
    case 'wall':
      return WALL_Y;
    case 'front':
      return LANE_BOTTOM - rnd.between(2, 10);
    case 'mid':
      return Math.round((LANE_TOP + LANE_BOTTOM) / 2) + rnd.between(-10, 10);
    case 'back':
    default:
      return LANE_TOP + rnd.between(2, 12);
  }
}

/** 道具是不是貼牆的（門、窗、貨架、置物櫃…） */
const WALL_PROPS = new Set(['door', 'glasswin', 'shelf', 'fridge', 'locker', 'gunlocker', 'filecab', 'fusebox', 'wardrobe', 'shrine', 'tv', 'cellbars', 'noticeboard', 'redcross', 'shutter', 'lamppost', 'watchtower', 'billboard', 'hoop', 'flagpole', 'barricadedoor']);

export function buildScenery(scene: Phaser.Scene, o: SceneryOptions): SceneryResult {
  const rnd = new Phaser.Math.RandomDataGenerator([o.seed]);
  const t = o.theme;
  const W = o.worldW;
  const uid = `${o.seed}-${Math.floor(Math.random() * 1e9)}`;
  const signs: Sign[] = [];
  const glows: NightLight[] = [];
  const neon: Phaser.GameObjects.Image[] = [];
  let darkness = 0;
  if (o.setting === 'ext') {
    const fac = o.facade ?? t.facade;
    drawSky(scene, t, uid);
    drawFar(scene, t.far, t, W, uid, rnd);
    drawMid(scene, t, W, uid, rnd, fac);
    drawFacade(scene, o.facade ?? t.facade, t, W, uid, rnd, signs, { glows, neon });
    // 頂樓：腳下是水泥樓板，不是操場
    drawGround(scene, o.facade === 'rooftop' ? 'concrete' : t.floorExt, t, W, uid, rnd, o.facade ?? t.facade);
    darkness = o.mood === 'dark' ? 0.4 : o.mood === 'dim' ? 0.2 : 0.08;
  } else {
    drawInterior(scene, o.interior ?? t.interior, t, W, uid, rnd, signs);
    drawFloor(scene, t.floorInt, t, W, uid, rnd);
    darkness = o.mood === 'dark' ? 0.5 : o.mood === 'dim' ? 0.32 : 0.18;
  }
  for (const s of signs) {
    pixelText(scene, s.x, s.y, s.text, s.size ?? 9, s.color).setOrigin(0.5).setDepth(-64).setStroke('#000000', 2).setAngle(s.angle ?? 0);
  }

  // ── 擺件 ──
  const span = o.span ?? [0, W];
  const props: PlacedProp[] = [];
  const toX = (x: number) => (x <= 1 ? span[0] + (span[1] - span[0]) * x : x);
  for (const pc of o.pieces ?? []) {
    const wall = pc.lane === 'wall' || (pc.lane === undefined && WALL_PROPS.has(pc.prop));
    props.push({
      id: pc.prop,
      x: Math.round(toX(pc.x)),
      y: laneY(wall ? 'wall' : pc.lane, rnd),
      kind: pc.kind === undefined ? PROP_KIND[pc.prop] ?? null : pc.kind,
      flip: !!pc.flip,
      frame: pc.frame ?? 0,
      role: pc.role,
      wall,
      scale: pc.scale ?? 1,
    });
  }
  const taken = (x: number, w: number, y: number, wall: boolean) =>
    props.some((p) => p.wall === wall && Math.abs(p.x - x) < (w + PROPS[p.id].w) / 2 + 6 && (wall || Math.abs(p.y - y) < 22)) ||
    (o.keepClear ?? []).some(([a, b]) => x + w / 2 > a && x - w / 2 < b);

  const scatter = (weights: PropWeights, n: number, laneFor: (id: string) => Piece['lane'], interactive: boolean) => {
    const ids = Object.keys(weights);
    if (!ids.length) return;
    for (let i = 0, tries = 0; i < n && tries < n * 8; tries++) {
      const id = weighted(rnd, ids, (k) => weights[k]);
      if (!id || !PROPS[id]) continue;
      const wall = WALL_PROPS.has(id);
      const lane = wall ? 'wall' : laneFor(id);
      const x = rnd.between(Math.max(span[0], 40), Math.min(span[1], W - 40));
      const y = laneY(lane, rnd);
      if (taken(x, PROPS[id].w, y, wall)) continue;
      const kind = interactive ? PROP_KIND[id] ?? null : null;
      props.push({ id, x, y, kind, flip: rnd.frac() < 0.5, frame: 0, wall, scale: 1 });
      i++;
    }
  };
  const density = (span[1] - span[0]) / 640;
  const ext = o.setting === 'ext';
  // 室內貼牆道具（貨架、置物櫃、門）
  if (!ext && o.decor !== 0) scatter(t.wallInt, Math.round(6 * density), () => 'wall', true);
  // 隨機互動道具（油桶、車、木箱）
  if (o.extras) scatter(ext ? t.extrasExt : t.extrasInt, Math.round(o.extras), (id) => (id.startsWith('car') || id === 'truck' || id === 'ambulance' || id === 'policecar' ? (rnd.frac() < 0.5 ? 'back' : 'front') : rnd.pick(['back', 'mid', 'front'])), true);
  // 純裝飾
  const decorN = Math.round((o.decor ?? 1) * 7 * density);
  if (decorN > 0) scatter(ext ? t.decorExt : t.decorInt, decorN, () => (rnd.frac() < 0.6 ? 'back' : rnd.pick(['mid', 'front'])), false);

  // 室內天花板燈：每 130px 一盞（可以射掉）
  if (!ext && o.ceilingLights !== false) {
    for (let x = span[0] + 90; x < span[1] - 20; x += 210 + rnd.between(-20, 20)) {
      props.push({ id: 'tubelight', x, y: Math.max(4, ceilingY(o.interior ?? t.interior)), kind: 'light', flip: false, frame: 0, wall: true, scale: 1 });
    }
  }
  return { setting: o.setting, props, darkness, light: t.light, glows, neon };
}

/** 只當背景用：把擺件全部畫成靜態圖片（事件卡背景） */
export function placeStaticProps(scene: Phaser.Scene, res: SceneryResult): void {
  for (const p of res.props) {
    const img = scene.add.image(p.x, p.y, propKey(p.id), p.frame).setFlipX(p.flip).setScale(p.scale);
    img.setOrigin(0.5, p.id === 'tubelight' ? 0 : 1);
    img.setDepth(p.wall ? 5 + p.x / 10000 : depthForY(p.y));
    img.setTint(0xe2e7de); // 靜態背景道具壓一層灰綠，讓可互動物件跳出來
    if (p.id === 'tubelight' || p.id === 'lamppost') addLightGlow(scene, p, res.light);
  }
}

/** 燈的光暈與地上的光圈；回傳兩個物件好讓互動系統控制開關 */
export function addLightGlow(scene: Phaser.Scene, p: PlacedProp, color: number): Phaser.GameObjects.GameObject[] {
  const tube = p.id === 'tubelight';
  const hx = p.x + (tube ? 0 : p.flip ? -LAMP_HEAD.dx : LAMP_HEAD.dx);
  const hy = tube ? p.y + 8 : p.y + LAMP_HEAD.dy;
  const cone = scene.add.image(hx, hy, coneKey(scene, tube ? 70 : 90, (tube ? LANE_TOP + 30 : p.y + 20) - hy, color)).setOrigin(0.5, 0);
  cone.setBlendMode(Phaser.BlendModes.ADD).setDepth(42).setAlpha(tube ? 0.55 : 0.6);
  const pool = scene.add.ellipse(hx, tube ? LANE_TOP + 40 : p.y + 6, tube ? 110 : 120, tube ? 40 : 30, color, 0.1).setBlendMode(Phaser.BlendModes.ADD).setDepth(3);
  return [cone, pool];
}

/** 由上往下打的光錐（抖色漸層） */
function coneKey(scene: Phaser.Scene, w: number, h: number, color: number): string {
  const key = `cone_${w}_${Math.round(h)}_${color}`;
  if (scene.textures.exists(key)) return key;
  canvasTexture(scene, key, w, Math.max(4, h), (p) => {
    const H = Math.max(4, h);
    for (let y = 0; y < H; y++) {
      const t = y / H;
      const hw = 3 + (w / 2 - 3) * t;
      const a = 0.22 * (1 - t) + 0.03;
      for (let x = Math.round(w / 2 - hw); x < w / 2 + hw; x++) {
        if ((x + y) % 2 === 0 || t < 0.3) p.px(x, y, color, a);
      }
    }
  });
  return key;
}

function weighted(rnd: Phaser.Math.RandomDataGenerator, ids: string[], w: (k: string) => number): string | undefined {
  let total = 0;
  for (const id of ids) total += Math.max(0, w(id));
  if (total <= 0) return undefined;
  let r = rnd.frac() * total;
  for (const id of ids) {
    r -= Math.max(0, w(id));
    if (r < 0) return id;
  }
  return ids[ids.length - 1];
}

// ───────────────────── 室外 ─────────────────────

function drawSky(scene: Phaser.Scene, t: LocationTheme, uid: string): void {
  const img = sceneryImg(scene, true, 'sky_night');
  if (img) {
    tileLayer(scene, img, GAME_WIDTH, 0, 0, -100);
    return;
  }
  layer(scene, `sky-${uid}`, GAME_WIDTH, GROUND_Y, 0, 0, -100, (p) => {
    p.gradient(0, 0, GAME_WIDTH, GROUND_Y, t.sky[0], t.sky[1], 8);
    // 月亮被霧遮住一半
    p.circle(500, 40, 13, tone(t.sky[1], 0.35), 0.5);
    p.circle(500, 40, 10, tone(t.sky[1], 0.55), 0.6);
    // 雲層：抖色長條
    for (let i = 0; i < 6; i++) {
      const y = 20 + i * 22 + p.rnd.between(-6, 6);
      const x = p.rnd.between(-60, GAME_WIDTH - 100);
      p.dither(x, y, p.rnd.between(120, 260), p.rnd.between(3, 7), tone(t.sky[0], -0.3), 0.35);
    }
    // 地平線霧
    p.dither(0, GROUND_Y - 40, GAME_WIDTH, 40, tone(t.sky[1], 0.15), 0.3);
  });
}

function drawFar(scene: Phaser.Scene, style: FarStyle, t: LocationTheme, W: number, uid: string, rnd: Phaser.Math.RandomDataGenerator): void {
  const fw = Math.ceil(GAME_WIDTH + (W - GAME_WIDTH) * 0.2) + 20;
  const img = sceneryImg(scene, true, `far_${style}`);
  if (img) {
    tileLayer(scene, img, fw, GROUND_Y - scene.textures.getFrame(img).height, 0.2, -90);
    return;
  }
  const col = desat(mix(t.sky[1], 0x141a16, 0.55), 0.55); // 遠景：低飽和、低對比、不描邊
  layer(scene, `far-${uid}`, fw, GROUND_Y, 0, 0.2, -90, (p) => {
    if (style === 'hills') {
      for (let x = 0; x < fw; x++) {
        const h = 34 + Math.sin(x * 0.013 + 1) * 14 + Math.sin(x * 0.041) * 6;
        p.rect(x, GROUND_Y - h, 1, h, col);
      }
      // 高壓電塔
      for (let x = 60; x < fw; x += 180 + rnd.between(0, 60)) {
        const top = GROUND_Y - 110;
        p.line(x, GROUND_Y - 30, x + 8, top, tone(col, -0.2));
        p.line(x + 16, GROUND_Y - 30, x + 8, top, tone(col, -0.2));
        p.rect(x - 4, top + 14, 24, 1, tone(col, -0.2));
        p.rect(x - 2, top + 26, 20, 1, tone(col, -0.2));
        p.wire(x + 8, top + 14, x + 188, top + 14, 10, tone(col, -0.1), 0.6);
      }
    } else {
      // 城市天際線：高低不一的大樓，零星亮燈
      for (let x = -10; x < fw; ) {
        const w = rnd.between(18, 44);
        const h = rnd.between(style === 'industrial' ? 30 : 50, style === 'industrial' ? 80 : 130);
        p.rect(x, GROUND_Y - h, w, h, tone(col, rnd.frac() * 0.06));
        if (rnd.frac() < 0.3) p.rect(x + Math.floor(w / 2), GROUND_Y - h - 10, 1, 10, col);
        for (let wy = GROUND_Y - h + 5; wy < GROUND_Y - 6; wy += 6) {
          for (let wx = x + 3; wx < x + w - 3; wx += 5) {
            if (rnd.frac() < 0.03) p.rect(wx, wy, 2, 2, 0xc8a860, 0.5);
          }
        }
        x += w + rnd.between(-4, 6);
      }
    }
  });
}

/** 郊區風格的中景（樹、矮房、電線桿）；其他用街道中景 */
const MID_SUBURB = new Set<FacadeStyle>(['homes', 'school', 'military', 'gas', 'gascenter', 'islandshop', 'site']);

function drawMid(scene: Phaser.Scene, t: LocationTheme, W: number, uid: string, rnd: Phaser.Math.RandomDataGenerator, facade: FacadeStyle): void {
  const mw = Math.ceil(GAME_WIDTH + (W - GAME_WIDTH) * 0.5) + 20;
  const img = sceneryImg(scene, true, MID_SUBURB.has(facade) ? 'mid_suburb' : 'mid_street');
  if (img) {
    tileLayer(scene, img, mw, GROUND_Y - scene.textures.getFrame(img).height, 0.5, -80);
    return;
  }
  const col = desat(mix(t.sky[1], 0x141a16, 0.72), 0.45); // 中景：低飽和、低對比、不描邊
  layer(scene, `mid-${uid}`, mw, GROUND_Y, 0, 0.5, -80, (p) => {
    let last = -1;
    for (let x = 20; x < mw; x += rnd.between(90, 150)) {
      // 枯樹或電線桿
      if (rnd.frac() < 0.5) {
        p.rect(x, GROUND_Y - 90, 3, 90, col);
        p.rect(x - 8, GROUND_Y - 84, 19, 2, col);
        if (last >= 0) {
          p.wire(last, GROUND_Y - 83, x, GROUND_Y - 83, 8, tone(col, 0.05), 0.8);
          p.wire(last, GROUND_Y - 78, x, GROUND_Y - 78, 9, tone(col, 0.05), 0.6);
        }
        last = x;
      } else {
        const h = rnd.between(40, 70);
        p.rect(x, GROUND_Y - h, 3, h, col);
        for (let i = 0; i < 6; i++) p.line(x + 1, GROUND_Y - h + 10 + i * 4, x + 1 + rnd.between(-16, 16), GROUND_Y - h - rnd.between(0, 14) + i * 3, col);
      }
    }
    // 低矮建築剪影
    for (let x = 0; x < mw; x += rnd.between(60, 140)) {
      const h = rnd.between(24, 50);
      const w = rnd.between(40, 80);
      p.rect(x, GROUND_Y - h, w, h, tone(col, 0.04));
      p.rect(x - 2, GROUND_Y - h, w + 4, 2, tone(col, -0.2));
    }
    p.dither(0, GROUND_Y - 30, mw, 30, tone(t.sky[1], 0.05), 0.22);
  });
}

function drawGround(scene: Phaser.Scene, style: FloorStyle, t: LocationTheme, W: number, uid: string, rnd: Phaser.Math.RandomDataGenerator, facade: FacadeStyle): void {
  const H = GAME_HEIGHT - GROUND_Y;
  const name = style === 'asphalt' ? (facade === 'parking' ? 'ground_asphalt' : 'ground_street') : `ground_${style}`;
  const img = sceneryImg(scene, true, name);
  if (img) {
    tileLayer(scene, img, W, GROUND_Y, 1, -60);
    // 停車場的斜線標線照舊程式畫，疊在地面圖上
    if (facade === 'parking') {
      layer(scene, `gnd-park-${uid}`, W, H, GROUND_Y, 1, -59, (p) => {
        const top = LANE_TOP - GROUND_Y - 2;
        for (let x = 30; x < W; x += 76) p.line(x, top + 6, x - 14, H - 4, 0xd8d8c8, 0.4);
      });
    }
    return;
  }
  layer(scene, `gnd-${uid}`, W, H, GROUND_Y, 1, -60, (p) => {
    const base = style === 'dirt' ? 0x3a362c : style === 'court' ? 0x3a4a44 : style === 'concrete' ? 0x3a3c40 : 0x2b2e34;
    // 人行道（第一帶）
    const walkH = LANE_TOP - GROUND_Y - 6;
    const walk = style === 'dirt' ? 0x4a4436 : 0x55565a;
    p.rect(0, 0, W, walkH, walk);
    if (style !== 'dirt') for (let x = 0; x < W; x += 16) p.rect(x, 0, 1, walkH, tone(walk, -0.15));
    p.rect(0, walkH, W, 2, tone(walk, 0.15));
    p.rect(0, walkH + 2, W, 2, 0x1a1c20);
    // 地面：越近越亮
    for (let i = 0; i < 6; i++) {
      const y0 = walkH + 4 + Math.floor(((H - walkH - 4) * i) / 6);
      p.rect(0, y0, W, Math.ceil((H - walkH - 4) / 6) + 1, tone(base, i * 0.025));
    }
    const top = walkH + 4;
    if (style === 'asphalt') {
      // 道路標線
      if (facade === 'parking') {
        for (let x = 30; x < W; x += 76) {
          p.line(x, top + 6, x - 14, H - 4, 0xd8d8c8, 0.5);
        }
      } else {
        const my = top + Math.floor((H - top) * 0.55);
        for (let x = 0; x < W; x += 40) p.rect(x, my, 22, 2, 0xd8c860, 0.55);
      }
      // 人孔蓋
      for (let x = rnd.between(80, 200); x < W; x += rnd.between(260, 420)) {
        p.ellipse(x, top + rnd.between(30, 90), 10, 3, 0x1a1a1e);
        p.ellipse(x, top + 50, 8, 2, 0x3a3c40, 0);
      }
    } else if (style === 'court') {
      // 操場跑道線
      p.rect(0, top + 20, W, 1, 0xe8e8e0, 0.4);
      p.rect(0, top + 70, W, 1, 0xe8e8e0, 0.4);
      for (let x = 120; x < W; x += 420) p.ellipse(x, top + 45, 40, 12, 0xe8e8e0, 0.15);
    } else if (style === 'dirt') {
      // 前景路面不放細雜點：只用大塊色斑分層，讓角色剪影清楚
      for (let n = 0; n < W / 90; n++) p.ellipse(rnd.between(0, W), rnd.between(top + 6, H - 6), rnd.between(18, 42), rnd.between(3, 6), rnd.pick([0x332f26, 0x423c30]), 0.55);
      // 車轍
      p.rect(0, top + 30, W, 2, tone(base, -0.2));
      p.rect(0, top + 46, W, 2, tone(base, -0.2));
    }
    // 裂縫（少量大形狀，不放細雜點）、油漬、水窪
    for (let n = 0; n < W / 140; n++) {
      const x = rnd.between(0, W);
      const y = rnd.between(top + 8, H - 8);
      p.line(x, y, x + rnd.between(14, 34), y + rnd.between(-3, 3), tone(base, -0.3), 0.55);
    }
    for (let n = 0; n < W / 160; n++) p.ellipse(rnd.between(20, W - 20), rnd.between(top + 10, H - 10), rnd.between(8, 18), rnd.between(2, 4), 0x0e1014, 0.5);
    for (let n = 0; n < W / 240; n++) {
      const x = rnd.between(20, W - 20);
      const y = rnd.between(top + 14, H - 14);
      p.ellipse(x, y, rnd.between(12, 22), 3, mix(t.sky[1], base, 0.6), 0.6);
      p.rect(x - 4, y - 1, 6, 1, tone(t.sky[1], 0.3), 0.5);
    }
  });
}

// ───────────────────── 室內 ─────────────────────
