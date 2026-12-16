import Phaser from 'phaser';
import { HIRES, HIRES_K, shrinkTexture } from '../render/HiResAssets';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';

/**
 * 特效用的小貼圖全部在這裡用程式畫出來，不需要任何美術檔案。
 * 在 BootScene.create() 呼叫一次 createFxTextures(this)。
 *
 * 像素風的祕訣：只用 fillRect 畫整數像素、不做反鋸齒，
 * 「柔和」的東西（煙、霧、光暈）用棋盤格抖色（dither）或少階漸層來做。
 */
export const FX = {
  px: 'fx_px', // 1×1 白點：血滴、火花
  px2: 'fx_px2', // 2×2 白點：較大的碎塊
  shell: 'fx_shell', // 彈殼
  chip: 'fx_chip', // 木屑
  streak: 'fx_streak', // 曳光彈頭：前端亮、尾巴漸暗
  smoke: 'fx_smoke', // 抖色煙團
  splat: 'fx_splat', // 地上血跡（3 個影格）
  shadow: 'fx_shadow', // 腳下影子
  fog: 'fx_fog', // 霧團
  glow: 'fx_glow', // 燈光光暈
  vignette: 'fx_vignette', // 畫面暗角
} as const;

export const SPLAT_FRAMES = 3;

/**
 * 2 倍素材模式（128，HIRES）時特效貼圖直接畫成 2 倍：圓、抖色、光暈、暗角、曳光彈在 2 倍像素上畫（更細），
 * 方塊類（彈殼、木屑、影子、血點）照比例放大；畫完把顯示尺寸縮回 64 版，呼叫端不用改。
 */
let K = 1;

export function createFxTextures(scene: Phaser.Scene): void {
  const tex = scene.textures;
  if (tex.exists(FX.px)) return;
  K = HIRES ? HIRES_K : 1;

  rects(scene, FX.px, 1, 1, [[0, 0, 1, 1, 0xffffff]]);
  rects(scene, FX.px2, 2, 2, [[0, 0, 2, 2, 0xffffff]]);
  // 黃銅彈殼：亮面 + 暗面
  rects(scene, FX.shell, 3, 2, [
    [0, 0, 3, 1, 0xe8c25a],
    [0, 1, 3, 1, 0x9c7a2c],
    [0, 0, 3, 0.5, 0xffe9a8], // 半像素高光
    [0, 1.5, 3, 0.5, 0x6a5014],
    [2.5, 0, 0.5, 2, 0x8a6a1e], // 殼底緣
  ]);
  canvas(scene, FX.streak, 12, 1, (ctx) => {
    // 由尾到頭：暗橘 → 亮黃 → 白，像素風只用 5 階
    // 2 倍密度：10 階漸層＋中央亮芯（上下半像素較透）
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      ctx.fillStyle = `rgba(${200 + Math.round(55 * t)},${90 + Math.round(165 * t)},${30 + Math.round(225 * t)},${0.12 + 0.88 * t * t})`;
      const x0 = Math.floor((12 * i * K) / steps);
      const x1 = Math.floor((12 * (i + 1) * K) / steps);
      ctx.fillRect(x0, 0, Math.max(1, x1 - x0), K);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fillRect(9 * K, Math.floor(K / 2), 3 * K, Math.max(1, K - Math.floor(K / 2) * 2 + (K > 1 ? 0 : 0)));
  });
  rects(scene, FX.chip, 3, 2, [
    [0, 0, 3, 1, 0xb08a64],
    [0, 1, 2, 1, 0x6d4c33],
    [0, 0, 2, 0.5, 0xd8b48a], // 木屑亮面
    [0.5, 1, 1, 0.5, 0x4a3324], // 木紋
  ]);
  // 腳下影子：橢圓邊緣半像素階梯（2 倍密度時輪廓更圓）
  canvas(scene, FX.shadow, 24, 6, (ctx) => {
    ctx.fillStyle = '#000000';
    for (let j = 0; j < 6 * K; j++) {
      const t = (j + 0.5) / (6 * K) * 2 - 1;
      const hw = 12 * K * Math.sqrt(Math.max(0, 1 - t * t * 0.82));
      ctx.fillRect(Math.round(12 * K - hw), j, Math.round(hw * 2), 1);
    }
  });

  canvas(scene, FX.smoke, 8, 8, (ctx) => ditherCircle(ctx, 4 * K, 4 * K, 4 * K, '#ffffff', 0.55));
  canvas(scene, FX.fog, 64, 20, (ctx) => {
    // 幾顆抖色圓疊成一團霧
    for (let i = 0; i < 6; i++) ditherCircle(ctx, (10 + i * 9) * K, (10 + ((i * 7) % 5) - 2) * K, (8 + (i % 3) * 2) * K, '#ffffff', 0.5);
  });

  // 血跡：3 種隨機形狀，左右攤平（地面透視）
  const splat = tex.createCanvas(FX.splat, 16 * SPLAT_FRAMES * K, 6 * K)!;
  const sctx = splat.getContext();
  const rnd = new Phaser.Math.RandomDataGenerator(['blood']);
  for (let f = 0; f < SPLAT_FRAMES; f++) {
    sctx.fillStyle = '#ffffff';
    for (let i = 0; i < 9; i++) {
      const w = rnd.between(2, 7);
      const x = f * 16 + rnd.between(1, 15 - w);
      const y = rnd.between(1, 4);
      sctx.fillRect(x * K, y * K, w * K, rnd.between(1, 2) * K);
    }
    // 子像素飛濺點與拖痕（2 倍密度才看得出來的細節）
    for (let i = 0; i < 14; i++) {
      const x = f * 16 * K + rnd.between(0, 16 * K - 1);
      const y = rnd.between(0, 6 * K - 1);
      sctx.fillRect(x, y, 1, 1);
      if (rnd.frac() < 0.3) sctx.fillRect(Math.min((f + 1) * 16 * K - 1, x + rnd.between(1, 3)), y, rnd.between(1, 3), 1);
    }
    splat.add(f, 0, f * 16 * K, 0, 16 * K, 6 * K);
  }
  splat.refresh();
  if (K !== 1) shrinkTexture(splat, K);

  // 光暈：同心圓少階漸層（像素風不要平滑漸層）
  canvas(scene, FX.glow, 96, 96, (ctx) => {
    const steps = K > 1 ? 12 : 6; // 2 倍密度：光暈色階加倍
    for (let i = steps; i >= 1; i--) {
      ctx.fillStyle = `rgba(255,200,120,${0.03 + ((steps - i) * 0.018 * 6) / steps})`;
      pixelCircle(ctx, 48 * K, 48 * K, (48 * K * i) / steps);
    }
  });

  // 暗角：邊緣變暗，讓夜晚更有壓迫感；用 4 階讓它保持像素感
  const width = GAME_WIDTH * K;
  const height = GAME_HEIGHT * K;
  canvas(scene, FX.vignette, GAME_WIDTH, GAME_HEIGHT, (ctx) => {
    const cx = width / 2;
    const cy = height / 2;
    const maxR = Math.hypot(cx, cy);
    const img = ctx.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const d = Math.hypot((x - cx) * 0.9, (y - cy) * 1.3) / maxR;
        // 外圈才開始變暗；用 2×2 棋盤格抖色混合相鄰兩階，避免一圈圈的色帶
        const v = Math.max(0, d - 0.62) * 14;
        const lo = Math.floor(v);
        const level = (x + y) % 2 === 0 && v - lo > 0.5 ? lo + 1 : lo;
        const i = (y * width + x) * 4;
        img.data[i + 3] = Math.min(5, level) * 26;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}

type Rect = [number, number, number, number, number];

function rects(scene: Phaser.Scene, key: string, w: number, h: number, list: Rect[]): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  for (const [x, y, rw, rh, c] of list) g.fillStyle(c, 1).fillRect(x * K, y * K, rw * K, rh * K);
  g.generateTexture(key, w * K, h * K);
  g.destroy();
  if (K !== 1) shrinkTexture(scene.textures.get(key), K);
}

/** w、h 是顯示尺寸（64 版）；draw 用的是 K 倍像素座標 */
function canvas(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
  const t = scene.textures.createCanvas(key, w * K, h * K)!;
  draw(t.getContext());
  t.refresh();
  if (K !== 1) shrinkTexture(t, K);
}

function pixelCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y));
    ctx.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, 1);
  }
}

/** 抖色圓：中心實、邊緣用棋盤格，模擬透明度 */
function ditherCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, edge: number): void {
  ctx.fillStyle = color;
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y) / r;
      if (d > 1) continue;
      const px = Math.round(cx + x);
      const py = Math.round(cy + y);
      if (d > edge && (px + py) % 2 === 0) continue;
      ctx.fillRect(px, py, 1, 1);
    }
  }
}
