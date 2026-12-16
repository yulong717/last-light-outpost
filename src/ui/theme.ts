import Phaser from 'phaser';
import { PAINT_K, iconGrid, renderIcon } from '../art/Painter';
import { shrinkTexture } from '../render/HiResAssets';

/**
 * 末日像素 UI 的共用外觀：鏽鐵框面板、像素圖示、分格血條。
 * 所有介面（夜晚 HUD、白天布置、探索、劇情對話框）都從這裡畫，風格才會一致。
 * 座標都是邏輯像素（640×360），1 邏輯像素 = 一格像素，畫出來就是硬邊像素風。
 */
export const PAL = {
  ink: 0x0a0a0c,
  /** 面板底色（壓暗的焦油黑） */
  fill: 0x141311,
  /** 鏽鐵框 */
  frame: 0x4a4038,
  frameHi: 0x7a6a58,
  frameLo: 0x26201c,
  rivet: 0xa89478,
  /** 按鈕底 */
  plate: 0x2b2622,
  plateHover: 0x3d352d,
  platePress: 0x56493b,
  plateOff: 0x1a1816,
  /** 強調色：警示黃 */
  amber: 0xf2c14e,
  blood: 0xd8402f,
  hp: 0xe0483e,
  hpLo: 0x7a1d17,
  base: 0x7cbf4f,
  baseLo: 0x2f5a1f,
  wood: 0xc08a52,
  woodLo: 0x5c3b1f,
  stamina: 0x58c4e8,
  staminaLo: 0x1d4a5c,
  brass: 0xd4a347,
} as const;

export type PanelTone = 'default' | 'amber' | 'danger' | 'ok';

const TONE_ACCENT: Record<PanelTone, number> = {
  default: PAL.frameHi,
  amber: PAL.amber,
  danger: PAL.blood,
  ok: PAL.base,
};

export interface PanelOpts {
  fill?: number;
  alpha?: number;
  /** 上緣的油漆標記色（區分面板用途） */
  tone?: PanelTone;
  /** 四角鉚釘（小面板可以關掉） */
  rivets?: boolean;
  /** 左上角黃黑警示條 */
  hazard?: boolean;
}

/**
 * 鏽鐵框面板：外黑線、2 像素斜面鐵框、內黑線、半透明底，四角鉚釘。
 * 框本身佔 4 像素，內容請從 x+5、y+5 開始放。
 */
export function drawPanel(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, o: PanelOpts = {}): void {
  x = Math.round(x);
  y = Math.round(y);
  w = Math.round(w);
  h = Math.round(h);
  g.fillStyle(PAL.ink, 1).fillRect(x, y, w, h);
  g.fillStyle(PAL.frame, 1).fillRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle(PAL.frameHi, 1).fillRect(x + 1, y + 1, w - 2, 1).fillRect(x + 1, y + 1, 1, h - 2);
  g.fillStyle(PAL.frameLo, 1).fillRect(x + 1, y + h - 2, w - 2, 1).fillRect(x + w - 2, y + 2, 1, h - 3);
  g.fillStyle(PAL.ink, 1).fillRect(x + 3, y + 3, w - 6, h - 6);
  const fillC = o.fill ?? PAL.fill;
  const fillA = o.alpha ?? 0.9;
  g.fillStyle(fillC, fillA).fillRect(x + 4, y + 4, w - 8, h - 8);
  // 材質（168 密度）：底色垂直漸層（上受光、下沉暗）＋內陰影，不改版面
  if (h >= 24) {
    const ih = h - 8;
    g.fillStyle(lighten(fillC, 0.16), fillA * 0.55).fillRect(x + 4, y + 4, w - 8, Math.max(2, ih * 0.22));
    g.fillStyle(lighten(fillC, 0.07), fillA * 0.4).fillRect(x + 4, y + 4 + ih * 0.22, w - 8, ih * 0.2);
    g.fillStyle(darken(fillC, 0.35), fillA * 0.5).fillRect(x + 4, y + h - 4 - ih * 0.18, w - 8, ih * 0.18);
    g.fillStyle(0x000000, 0.28).fillRect(x + 4, y + 4, w - 8, 1); // 上內陰影
    g.fillStyle(0x000000, 0.2).fillRect(x + 4, y + 4, 1, h - 8); // 左內陰影
    g.fillStyle(lighten(fillC, 0.28), 0.35).fillRect(x + 4, y + h - 5, w - 8, 0.5); // 下緣反光
  }
  // 鐵框材質：上框刷紋亮帶＋四角斜切高光
  g.fillStyle(lighten(PAL.frame, 0.22), 0.65).fillRect(x + 2, y + 2, w - 4, 0.5);
  g.fillStyle(darken(PAL.frame, 0.3), 0.7).fillRect(x + 2, y + h - 2.5, w - 4, 0.5);
  // 1280x720 半像素細節：內框倒角（上/左亮、下/右暗）與鐵框刮痕，顯示尺寸不變
  g.fillStyle(lighten(PAL.frameHi, 0.25), 0.8).fillRect(x + 1, y + 1, w - 2, 0.5).fillRect(x + 1, y + 1, 0.5, h - 2);
  g.fillStyle(darken(PAL.frameLo, 0.3), 0.9).fillRect(x + 1, y + h - 1.5, w - 2, 0.5).fillRect(x + w - 1.5, y + 1, 0.5, h - 2);
  g.fillStyle(lighten(o.fill ?? PAL.fill, 0.18), 0.55).fillRect(x + 4, y + 4, w - 8, 0.5).fillRect(x + 4, y + 4, 0.5, h - 8);
  if (w >= 60) {
    g.fillStyle(darken(PAL.frame, 0.35), 0.7);
    for (let sx = x + 14; sx < x + w - 14; sx += 26) g.fillRect(sx, y + 2, 5, 0.5); // 上框刮痕
    for (let sx = x + 20; sx < x + w - 14; sx += 34) g.fillRect(sx, y + h - 2.5, 4, 0.5); // 下框刮痕
  }
  const accent = TONE_ACCENT[o.tone ?? 'default'];
  if (o.tone && o.tone !== 'default') g.fillStyle(accent, 0.9).fillRect(x + 4, y + 4, w - 8, 1);
  if (o.hazard) hazardStripe(g, x + 6, y - 2, Math.min(36, w - 12), 4);
  if (o.rivets ?? (w >= 24 && h >= 20)) {
    for (const [rx, ry] of [
      [x + 1, y + 1],
      [x + w - 3, y + 1],
      [x + 1, y + h - 3],
      [x + w - 3, y + h - 3],
    ]) {
      g.fillStyle(PAL.rivet, 1).fillRect(rx, ry, 2, 2);
      g.fillStyle(lighten(PAL.rivet, 0.45), 1).fillRect(rx, ry, 1, 0.5).fillRect(rx, ry, 0.5, 1); // 鉚釘左上高光
      g.fillStyle(PAL.frameLo, 1).fillRect(rx + 0.5, ry + 1, 1, 0.5); // 螺絲槽
      g.fillStyle(darken(PAL.rivet, 0.4), 1).fillRect(rx + 1.5, ry + 1, 0.5, 1);
    }
  }
}

/** 黃黑斜紋警示條 */
export function hazardStripe(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
  g.fillStyle(PAL.ink, 1).fillRect(x - 1, y - 1, w + 2, h + 2);
  // 半像素斜紋（2 倍密度）：斜邊不再是整格階梯
  for (let i = 0; i < w * 2; i++) {
    for (let j = 0; j < h * 2; j++) {
      g.fillStyle(((i + j) >> 2) % 2 === 0 ? PAL.amber : 0x1a1714, 1).fillRect(x + i / 2, y + j / 2, 0.5, 0.5);
    }
  }
  g.fillStyle(lighten(PAL.amber, 0.3), 0.5).fillRect(x, y, w, 0.5);
}

export interface PlateOpts {
  fill?: number;
  /** 0 一般、1 滑過、2 按下 */
  state?: 0 | 1 | 2;
  enabled?: boolean;
  /** 邊框強調（選中、可用） */
  accent?: number;
  /** 切角（觸控按鈕用八角形） */
  chamfer?: number;
}

/** 按鈕底板：鐵片斜面，按下時往下沉 1 像素 */
export function drawPlate(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, o: PlateOpts = {}): void {
  x = Math.round(x);
  y = Math.round(y);
  const enabled = o.enabled ?? true;
  const st = enabled ? o.state ?? 0 : 0;
  const base = !enabled ? PAL.plateOff : st === 2 ? PAL.platePress : st === 1 ? lighten(o.fill ?? PAL.plate, 0.12) : o.fill ?? PAL.plate;
  const c = o.chamfer ?? 1;
  const sink = st === 2 ? 1 : 0;
  // 外框（切角）
  chamferRect(g, x, y, w, h, c, PAL.ink, 1);
  // 底部厚度（按下時消失）
  if (!sink) chamferRect(g, x + 1, y + 1, w - 2, h - 2, c, darken(base, 0.45), 1);
  chamferRect(g, x + 1, y + 1 + sink, w - 2, h - 3, c, base, enabled ? 0.96 : 0.85);
  // 材質（168 密度）：鐵片垂直漸層＋斜向光澤帶，尺寸不變
  if (enabled && h >= 14) {
    const ih = h - 3;
    g.fillStyle(lighten(base, 0.13), 0.5).fillRect(x + 1 + c, y + 1 + sink, w - 2 - 2 * c, ih * 0.34);
    g.fillStyle(darken(base, 0.22), 0.45).fillRect(x + 1 + c, y + 1 + sink + ih * 0.72, w - 2 - 2 * c, ih * 0.28);
    if (st === 1 && w >= 44) {
      // hover 斜光澤：三條半像素斜帶
      g.fillStyle(0xffffff, 0.1);
      for (let i = 0; i < 3; i++) {
        const sx = x + w * 0.62 + i * 5;
        for (let j = 0; j < ih - 2; j += 2) g.fillRect(sx - j * 0.5, y + 2 + sink + j, 2.5, 1);
      }
    }
  }
  // 頂部高光（半像素兩階）＋左緣亮、右/下緣暗的鐵片斜面
  if (enabled) {
    g.fillStyle(lighten(base, 0.42), 1).fillRect(x + 1 + c, y + 1 + sink, w - 2 - 2 * c, 0.5);
    g.fillStyle(lighten(base, 0.2), 1).fillRect(x + 1 + c, y + 1.5 + sink, w - 2 - 2 * c, 0.5);
    g.fillStyle(lighten(base, 0.16), 0.9).fillRect(x + 1, y + 1 + sink, 0.5, h - 3);
    g.fillStyle(darken(base, 0.3), 0.9).fillRect(x + w - 1.5, y + 1 + sink, 0.5, h - 3);
    g.fillStyle(darken(base, 0.38), 0.9).fillRect(x + 1 + c, y + h - 2.5 + sink, w - 2 - 2 * c, 0.5);
  }
  if (o.accent !== undefined && enabled) {
    g.lineStyle(2, o.accent, 0.22); // 外暈
    g.strokeRect(x + 1, y + 1 + sink, w - 2, h - 3);
    g.lineStyle(1, o.accent, 0.95);
    g.strokeRect(x + 1.5, y + 1.5 + sink, w - 3, h - 4);
    g.fillStyle(lighten(o.accent, 0.45), 0.9).fillRect(x + 2, y + 1.5 + sink, w - 4, 0.5);
  }
}

function chamferRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, c: number, color: number, alpha: number): void {
  g.fillStyle(color, alpha);
  if (c <= 0) {
    g.fillRect(x, y, w, h);
    return;
  }
  g.fillRect(x + c, y, w - 2 * c, h);
  for (let i = 0; i < c; i++) {
    const inset = c - i;
    g.fillRect(x + i, y + inset, 1, h - 2 * inset);
    g.fillRect(x + w - 1 - i, y + inset, 1, h - 2 * inset);
  }
}

export function lighten(c: number, k: number): number {
  const r = (c >> 16) & 255;
  const g = (c >> 8) & 255;
  const b = c & 255;
  return (Math.round(r + (255 - r) * k) << 16) | (Math.round(g + (255 - g) * k) << 8) | Math.round(b + (255 - b) * k);
}

export function darken(c: number, k: number): number {
  const r = (c >> 16) & 255;
  const g = (c >> 8) & 255;
  const b = c & 255;
  return (Math.round(r * (1 - k)) << 16) | (Math.round(g * (1 - k)) << 8) | Math.round(b * (1 - k));
}

// ───────────────────────── 像素圖示 ─────────────────────────

const ICON_COLORS: Record<string, number> = {
  k: PAL.ink,
  w: 0xf2ece0,
  r: PAL.hp,
  R: PAL.hpLo,
  y: PAL.amber,
  o: PAL.brass,
  O: 0x8a6a2a,
  g: PAL.base,
  G: PAL.baseLo,
  b: PAL.wood,
  B: PAL.woodLo,
  c: PAL.stamina,
  C: PAL.staminaLo,
  s: 0x8f969e,
  S: 0xc9ced4,
  d: 0x4b5058,
  m: 0x6e7a3a,
  M: 0x3f4a1e,
  p: 0xe8b796,
  P: 0xa8735a,
};

/** 像素圖示：每個字元一格，'.' 透明。名稱 → ui_ic_<name> 貼圖 */
const ICONS: Record<string, string[]> = {
  heart: [
    '.kkk.kkk.',
    'krrrkrwrk',
    'krrrrrrwk',
    'krrrrrrrk',
    '.kRrrrrk.',
    '..kRrrk..',
    '...kRk...',
    '....k....',
  ],
  base: [
    '....k....',
    '...kgk...',
    '..kgggk..',
    '.kgggggk.',
    'kkkkkkkkk',
    '.kbbbbbk.',
    '.kbkkkbk.',
    '.kbkykbk.',
    '.kkkkkkk.',
  ],
  barricade: [
    'kk.....kk',
    'kBkkkkkBk',
    'kbbbbbbbk',
    'kBkkkkkBk',
    'kbbbbbbbk',
    'kBkkkkkBk',
    'kbbbbbbbk',
    'kBkkkkkBk',
    'kk.....kk',
  ],
  bolt: [
    '...kkkk',
    '..kcck.',
    '.kcck..',
    'kcccckk',
    'kkkccck',
    '..kcck.',
    '.kcck..',
    '.kck...',
    '.kk....',
  ],
  skull: [
    '.kkkkkk.',
    'kwwwwwwk',
    'kwwwwwwk',
    'kwkkwkkk',
    'kwkkwkkk',
    'kwwwkwwk',
    '.kwwwwk.',
    '.kwkwkk.',
    '..kkkk..',
  ],
  scrap: [
    '..kkkk..',
    '.kSSSSk.',
    'kSSkkSSk',
    'kSk..kSk',
    'kSk..kSk',
    'kssksssk',
    '.kssssk.',
    '..kkkk..',
  ],
  reload: [
    '..kkkkk...',
    '.kyyyyyk..',
    'kykkkkkyk.',
    'kyk...kykk',
    'kyk..kyyyk',
    'kyk...kyk.',
    'kyk....k..',
    'kykk....k.',
    '.kyykkkyk.',
    '..kyyyyk..',
    '...kkkk...',
  ],
  swap: [
    '.....k....',
    'kkkkkyk...',
    'kyyyyyyk..',
    'kkkkkyk...',
    '.....k....',
    '....k.....',
    '...kykkkkk',
    '..kyyyyyyk',
    '...kykkkkk',
    '....k.....',
  ],
  knife: [
    '.......kk',
    '......kSk',
    '.....kSsk',
    '....kSsk.',
    '...kSsk..',
    '.kkSsk...',
    '.kbkk....',
    'kbBk.....',
    'kkk......',
  ],
  gun: [
    'kkkkkkkkkk',
    'ksssssssSk',
    'kkkkssskkk',
    '..kbbkk...',
    '..kbBk....',
    '..kbbk....',
    '..kkkk....',
  ],
  medkit: [
    '...kkk...',
    '..kk.kk..',
    'kkkkkkkkk',
    'kwwwwwwwk',
    'kwwwrwwwk',
    'kwwrrrwwk',
    'kwwwrwwwk',
    'kwwwwwwwk',
    'kkkkkkkkk',
  ],
  fist: [
    '.kkkkkk..',
    'kpkpkpkk.',
    'kpkpkpkpk',
    'kppppkkpk',
    'kpppppppk',
    'kPppppppk',
    '.kPpppPk.',
    '.kPPPPk..',
    '..kkkk...',
  ],
  crew: [
    '..kkk..',
    '.kpppk.',
    '.kpppk.',
    '..kkk..',
    '.kmmmk.',
    'kmmmmmk',
    'kmMmMmk',
    'kkkkkkk',
  ],
  sound: [
    '...k.....',
    '..kk..k..',
    'kkSk...k.',
    'kSSk.k.k.',
    'kSSk.k.k.',
    'kkSk...k.',
    '..kk..k..',
    '...k.....',
  ],
  mute: [
    '...k.....',
    '..kk.....',
    'kkSk.r.r.',
    'kSSk..r..',
    'kSSk.r.r.',
    'kkSk.....',
    '..kk.....',
    '...k.....',
  ],
  shell: ['.kk.', 'kyyk', 'kook', 'kook', 'kook', 'kOOk', 'kkkk'],
  shellEmpty: ['.kk.', 'kddk', 'kddk', 'kddk', 'kddk', 'kddk', 'kkkk'],
  pip: ['kkkk', 'kyyk', 'kOOk', 'kkkk'],
  pipEmpty: ['kkkk', 'kddk', 'kddk', 'kkkk'],
  scope: [
    '...kkk...',
    '.kkwkwkk.',
    '.kw.k.wk.',
    'kw..k..wk',
    'kkkkrkkkk',
    'kw..k..wk',
    '.kw.k.wk.',
    '.kkwkwkk.',
    '...kkk...',
  ],
  moon: [
    '..kkkk..',
    '.kSSkk..',
    'kSSk....',
    'kSk.....',
    'kSk.....',
    'kSSk...k',
    '.kSSkkSk',
    '..kkkkk.',
  ],
};

export type IconName = keyof typeof ICONS;

export function iconKey(name: IconName): string {
  return `ui_ic_${name}`;
}

/** 建立所有 UI 圖示貼圖（重複呼叫沒關係，已存在就跳過） */
/** 圖示統一規格：全部 12×12（字元圖置中）、selout 外框、左上光（Painter.renderIcon） */
export const ICON_SIZE = 12;

export function ensureUiTextures(scene: Phaser.Scene): void {
  // 168 密度：36×36 子像素繪製（3 倍）、顯示縮回 12×12；降級模式 1 倍
  const k = PAINT_K > 1 ? 3 : 1;
  for (const [name, rows] of Object.entries(ICONS)) {
    const key = `ui_ic_${name}`;
    if (scene.textures.exists(key)) continue;
    const tex = scene.textures.createCanvas(key, ICON_SIZE * k, ICON_SIZE * k);
    if (!tex) continue;
    renderIcon(tex.getContext(), iconGrid(rows, ICON_COLORS), 0, 0, k);
    tex.refresh();
    if (k > 1) shrinkTexture(tex, k);
  }
}

export function icon(scene: Phaser.Scene, x: number, y: number, name: IconName, scale = 1): Phaser.GameObjects.Image {
  ensureUiTextures(scene);
  return scene.add.image(Math.round(x), Math.round(y), iconKey(name)).setOrigin(0).setScale(scale).setDepth(101);
}

// ───────────────────────── 分格血條 ─────────────────────────

export interface BarOpts {
  color: number;
  /** 底槽顏色（深色版） */
  dark?: number;
  /** 每格寬（含 1 像素間隔）；0 = 不分格 */
  seg?: number;
  depth?: number;
}

/**
 * 分格血條：黑框＋暗槽＋亮色格子；掉血時會留一段白色殘影慢慢退，看得出剛剛被打了多少。
 * 低於 25% 會閃。
 */
export class PixelBar {
  readonly g: Phaser.GameObjects.Graphics;
  private ratio = 1;
  private ghost = 1;
  private flash = 0;
  private color: number;
  pulseLow = true;

  constructor(
    private scene: Phaser.Scene,
    public x: number,
    public y: number,
    public w: number,
    public h: number,
    private o: BarOpts,
  ) {
    this.color = o.color;
    this.g = scene.add.graphics().setDepth(o.depth ?? 100);
    this.draw();
  }

  set(r: number, color?: number): void {
    r = Phaser.Math.Clamp(Number.isFinite(r) ? r : 0, 0, 1);
    if (color !== undefined) this.color = color;
    if (r < this.ratio - 0.001) this.flash = 1;
    if (r > this.ghost) this.ghost = r;
    this.ratio = r;
  }

  /** 每幀呼叫：殘影退回、低血量閃爍 */
  update(dt: number): void {
    if (this.ghost > this.ratio) this.ghost = Math.max(this.ratio, this.ghost - dt * 0.5);
    this.flash = Math.max(0, this.flash - dt * 4);
    this.draw();
  }

  private draw(): void {
    const { x, y, w, h } = this;
    const g = this.g.clear();
    const seg = this.o.seg ?? 0;
    const dark = this.o.dark ?? darken(this.color, 0.7);
    g.fillStyle(PAL.ink, 1).fillRect(x, y, w, h);
    // 框斜面：上/左亮、下/右暗
    g.fillStyle(PAL.frameHi, 0.8).fillRect(x, y, w, 0.5).fillRect(x, y, 0.5, h);
    g.fillStyle(darken(PAL.frameLo, 0.2), 0.9).fillRect(x, y + h - 0.5, w, 0.5).fillRect(x + w - 0.5, y, 0.5, h);
    g.fillStyle(dark, 1).fillRect(x + 1, y + 1, w - 2, h - 2);
    // 槽材質：上內陰影＋下反光（凹槽感）
    g.fillStyle(0x000000, 0.35).fillRect(x + 1, y + 1, w - 2, 0.5);
    g.fillStyle(lighten(dark, 0.3), 0.5).fillRect(x + 1, y + h - 1.5, w - 2, 0.5);
    const inner = w - 2;
    const fw = Math.round(inner * this.ratio);
    const gw = Math.round(inner * this.ghost);
    if (gw > fw) {
      g.fillStyle(0xf2ece0, 0.85).fillRect(x + 1 + fw, y + 1, gw - fw, h - 2);
      g.fillStyle(0xffffff, 0.7).fillRect(x + 1 + fw, y + 1, gw - fw, 0.5);
    }
    let col = this.color;
    if (this.pulseLow && this.ratio > 0 && this.ratio < 0.25 && Math.floor(this.scene.time.now / 180) % 2 === 0) col = lighten(col, 0.35);
    if (this.flash > 0) col = lighten(col, this.flash * 0.6);
    g.fillStyle(col, 1).fillRect(x + 1, y + 1, fw, h - 2);
    // 填充材質（168 密度）：垂直漸層三階＋頂部鏡面線＋前端亮緣
    if (h >= 5 && fw > 0) {
      const ih = h - 2;
      g.fillStyle(lighten(col, 0.38), 0.85).fillRect(x + 1, y + 1, fw, ih * 0.3);
      g.fillStyle(lighten(col, 0.16), 0.7).fillRect(x + 1, y + 1 + ih * 0.3, fw, ih * 0.28);
      g.fillStyle(darken(col, 0.3), 0.8).fillRect(x + 1, y + h - 1 - ih * 0.26, fw, ih * 0.26);
      g.fillStyle(lighten(col, 0.6), 1).fillRect(x + 1, y + 1, fw, 0.5);
      if (fw >= 3) g.fillStyle(lighten(col, 0.5), 0.9).fillRect(x + fw - 0.5, y + 1, 0.5, ih);
    }
    // 分格（暗線＋右側半像素高光，格子有厚度）
    if (seg > 1) {
      for (let sx = x + seg; sx < x + w - 1; sx += seg) {
        g.fillStyle(PAL.ink, 0.85).fillRect(sx, y + 1, 1, h - 2);
        g.fillStyle(0xffffff, 0.14).fillRect(sx + 1, y + 1, 0.5, h - 2);
      }
    }
  }

  setVisible(v: boolean): this {
    this.g.setVisible(v);
    return this;
  }

  destroy(): void {
    this.g.destroy();
  }
}
