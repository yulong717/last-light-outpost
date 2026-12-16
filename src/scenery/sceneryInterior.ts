// 室內場景：牆面、天花板高度與地板。
import Phaser from 'phaser';
import { hiResTile } from '../render/HiResAssets';
import { GAME_HEIGHT, GROUND_Y } from '../config';
import { Painter, tone } from '../art/Painter';
import type { FloorStyle, InteriorStyle, LocationTheme } from '../data/scenery';
import { B, M, type Sign, layer, sandbagAt, tileLayer } from './sceneryCommon';

/** 室內天花板高度（腳底 y = GROUND_Y 往上幾公尺）：住家 2.8m、倉庫 6m… */
export const CEIL_M: Record<InteriorStyle, number> = {
  store: 3.4,
  ward: 3,
  precinct: 3,
  house: 2.8,
  garage: 4.5,
  bunker: 2.6,
  warehouse: 5.8,
  lobby: 4.2,
  classroom: 3.2,
};

/** 這種室內的天花板 y（日光燈掛在這裡） */
export function ceilingY(style: InteriorStyle): number {
  return GROUND_Y - Math.round(CEIL_M[style] * M);
}

export function drawInterior(
  scene: Phaser.Scene,
  style: InteriorStyle,
  _t: LocationTheme,
  W: number,
  uid: string,
  rnd: Phaser.Math.RandomDataGenerator,
  signs: Sign[],
): void {
  // 新風格室內牆（Meta AI，tools/art/ai/build_interior01.py）：天花板照舊程式畫，牆面用可平鋪的圖、踢腳板照舊
  const wallKey = `scenery_int_${style}`;
  if (scene.textures.exists(wallKey)) {
    const top = Math.max(0, ceilingY(style));
    layer(scene, `intc-${uid}`, W, Math.max(2, top), 0, 1, -71, (p) => {
      p.rect(0, 0, W, top, 0x24272d);
      if (top > 4) {
        for (let x = 0; x < W; x += 40) p.rect(x, 0, 1, top, 0x34383f);
        for (let y = top - 6; y > 0; y -= 14) p.rect(0, y, W, 1, 0x34383f);
        p.rect(0, top - 2, W, 2, 0x0a0b0d);
      }
    });
    const t = hiResTile(scene, wallKey);
    const h = B - top;
    scene.add.tileSprite(0, top, W, h, t.key).setOrigin(0).setScrollFactor(1, 1).setDepth(-70).setTileScale(t.scale, t.scale);
    layer(scene, `ints-${uid}`, W, 4, B - 4, 1, -69, (p) => {
      p.rect(0, 0, W, 4, 0x2a2a2a);
      p.rect(0, 0, W, 1, 0x4a4a4a);
    });
    return;
  }
  layer(scene, `int-${uid}`, W, GROUND_Y + 2, 0, 1, -70, (p) => {
    const top = Math.max(0, ceilingY(style));
    // 天花板：從畫面頂端到天花板線，輕鋼架格子或鋼構
    p.rect(0, 0, W, top, 0x24272d);
    if (top > 4) {
      if (style === 'garage' || style === 'bunker') {
        for (let x = 0; x < W; x += 68) p.rect(x, 0, 5, top, 0x24272c);
        p.rect(0, Math.max(0, top - 8), W, 5, 0x2a2e34);
      } else {
        for (let x = 0; x < W; x += 40) p.rect(x, 0, 1, top, 0x34383f);
        for (let y = top - 6; y > 0; y -= 14) p.rect(0, y, W, 1, 0x34383f);
        for (let x = 80; x < W; x += 260) p.box(x, Math.max(0, top - 14), 28, 12, 0x6a6e74);
      }
      p.rect(0, top - 2, W, 2, 0x0a0b0d);
    }
    const lowerH = (m: number) => B - Math.round(m * M);
    switch (style) {
      case 'store':
        wallTwoTone(p, W, top, 0xd8d4c8, 0xa8a090, lowerH(1));
        // 走道吊牌（從天花板吊下來）
        for (let x = 60; x < W; x += 220) {
          p.rect(x + 30, top, 1, 10, 0x2a2a2a);
          p.box(x, top + 10, 62, 18, rnd.pick([0x2a8a4a, 0xc83a2a, 0x2a6ac8]));
          signs.push({ x: x + 31, y: top + 19, text: rnd.pick(['生鮮', '飲料', '零食', '日用品', '冷凍', '泡麵']), color: '#ffffff', size: 9 });
        }
        break;
      case 'ward': {
        // 上白下綠磁磚（1.2m）、0.9m 扶手、房號牌
        const split = lowerH(1.2);
        wallTwoTone(p, W, top, 0xd0d8d0, 0x5a8a78, split);
        for (let x = 0; x < W; x += 8) p.rect(x, split, 1, B - split, tone(0x5a8a78, -0.12));
        for (let y = split; y < B; y += 8) p.rect(0, y, W, 1, tone(0x5a8a78, -0.12));
        p.box(0, lowerH(0.9), W, 4, 0x9aa0a6, { outline: null });
        for (let x = 70; x < W; x += 200) {
          p.box(x, lowerH(2.4), 26, 12, 0x2a4a6a);
          signs.push({ x: x + 13, y: lowerH(2.4) + 6, text: `${rnd.between(2, 4)}0${rnd.between(1, 9)}`, color: '#ffffff', size: 8 });
        }
        for (let x = rnd.between(0, 200); x < W; x += rnd.between(260, 420)) p.dither(x, B - 40, rnd.between(30, 60), 6, 0x5a0a08, 0.4);
        break;
      }
      case 'precinct': {
        const split = lowerH(1);
        wallTwoTone(p, W, top, 0x7a8494, 0x5a3e28, split);
        for (let x = 0; x < W; x += 14) p.rect(x, split, 1, B - split, tone(0x5a3e28, -0.2));
        p.rect(0, split - 3, W, 3, 0x3a2a1c);
        for (let x = 40; x < W; x += 240) p.window(x, lowerH(2.4), 48, 42, { blinds: true, glass: 0x2a3440 });
        for (let x = 150; x < W; x += 480) {
          p.box(x, lowerH(2.5), 40, 26, 0x2a4a9a);
          p.circle(x + 20, lowerH(2.5) + 13, 8, 0xd0a030);
        }
        break;
      }
      case 'house': {
        const split = lowerH(0.9);
        wallTwoTone(p, W, top, 0xb8a88a, 0x6a4a30, split);
        for (let y = top + 4; y < split - 4; y += 10) for (let x = (y / 10) % 2 ? 5 : 0; x < W; x += 10) p.px(x, y, tone(0xb8a88a, -0.15));
        for (let x = 40; x < W; x += rnd.between(160, 240)) {
          const k = rnd.frac();
          if (k < 0.35) {
            // 相框
            p.box(x, lowerH(2), 22, 26, 0x5a3e28);
            p.rect(x + 3, lowerH(2) + 3, 16, 20, rnd.pick([0x6a8a9a, 0x8a7a6a]));
          } else if (k < 0.7) {
            // 窗戶＋窗簾（1.2m）
            p.window(x, lowerH(2.2), 41, 41, { glass: 0x2a3440 });
            p.rect(x - 6, lowerH(2.35), 12, 54, 0x8a2a32);
            p.rect(x + 35, lowerH(2.35), 12, 54, 0x8a2a32);
            p.rect(x - 8, lowerH(2.35) - 2, 58, 2, 0x5a3e28);
          } else {
            // 月曆
            p.box(x, lowerH(2), 18, 24, 0xf0f0e8);
            p.rect(x + 1, lowerH(2) + 1, 16, 6, 0xc83020);
          }
        }
        break;
      }
      case 'garage':
        // 鐵皮牆、工具板、高窗
        p.rect(0, top, W, B - top, 0x5a5e62);
        for (let x = 0; x < W; x += 4) p.rect(x, top, 1, B - top, x % 8 === 0 ? 0x6a6e72 : 0x4a4e52);
        for (let x = 80; x < W; x += 320) {
          p.box(x, lowerH(2), 80, 40, 0x8a6a4a);
          for (let i = 0; i < 9; i++) p.rect(x + 6 + i * 8, lowerH(2) + 6, 3, rnd.between(10, 26), rnd.pick([0xc83020, 0x9aa0a6, 0x2a2a2a]));
        }
        for (let x = 180; x < W; x += 360) p.window(x, top + 8, 90, 22, { glass: 0x2a3440 });
        break;
      case 'bunker':
        p.rect(0, top, W, B - top, 0x6a665a);
        for (let n = 0; n < W / 30; n++) p.line(rnd.between(0, W), top + rnd.between(0, 30), rnd.between(0, W), top + rnd.between(30, 60), 0x4a463c, 0.6);
        // 1m 高的沙包牆
        for (let x = 0; x < W; x += 23) for (let r = 0; r < 4; r++) sandbagAt(p, x + (r % 2) * 11, B - 9 - r * 8);
        for (let x = 100; x < W; x += 360) {
          p.box(x, top + 8, 70, 44, 0xd8c8a0);
          p.line(x + 8, top + 18, x + 50, top + 42, 0xc83020);
          p.rect(x + 12, top + 30, 26, 1, 0x3a6a3a);
        }
        break;
      case 'warehouse':
        p.rect(0, top, W, B - top, 0x4a4e52);
        for (let x = 0; x < W; x += 5) p.rect(x, top, 1, B - top, 0x3e4246);
        // 5m 高的貨架（每層 1.2m）
        for (let x = 20; x < W; x += 200) {
          const rh = Math.round(5 * M);
          p.rect(x, B - rh, 4, rh, 0xd8a020);
          p.rect(x + 150, B - rh, 4, rh, 0xd8a020);
          for (let y = B - 8; y > B - rh; y -= Math.round(1.25 * M)) {
            p.rect(x, y, 154, 4, 0x2a5a9a);
            for (let k = x + 6; k < x + 144; k += 36) if (rnd.frac() < 0.75) p.box(k, y - 32, 32, 32, rnd.pick([0xa8804a, 0x9a7a4a, 0x4a5a32]));
          }
        }
        break;
      case 'classroom': {
        // 學校走廊：上米白下綠（1m 牆裙）、每間教室一扇前門＋班級牌、門與門之間是教室的窗、公布欄
        const split = lowerH(1);
        wallTwoTone(p, W, top, 0xd8d0b8, 0x4a6a58, split);
        p.rect(0, split - 3, W, 3, 0x2a3a30);
        for (let x = 60; x < W; x += 300) {
          // 前門（0.9 × 2.1m）
          const dh = Math.round(2.1 * M);
          p.box(x, B - dh, 32, dh, 0x7a5a3a, { light: 0.1 });
          p.rect(x + 6, B - dh + 8, 20, 18, 0x2a3440);
          p.rect(x + 26, B - dh / 2, 3, 3, 0xc8b070);
          p.box(x - 6, B - dh - 20, 44, 14, 0x2e4a3a);
          signs.push({ x: x + 16, y: B - dh - 13, text: `${rnd.between(1, 3)}年${rnd.between(1, 9)}班`, color: '#f0ece0', size: 8 });
          // 教室窗（看進去是暗的）
          p.window(x + 56, lowerH(2.3), 150, 44, { glass: 0x1e252e, broken: rnd.frac() < 0.3, blinds: rnd.frac() < 0.3 });
          // 公布欄或消防栓箱
          if (rnd.frac() < 0.5) {
            p.box(x + 222, lowerH(2), 46, 30, 0x9a6a3a);
            for (let k = 0; k < 4; k++) p.rect(x + 226 + (k % 2) * 20, lowerH(2) + 4 + Math.floor(k / 2) * 13, 16, 10, rnd.pick([0xe8e4d8, 0xf0d890, 0xc8e0f0]));
          } else {
            p.box(x + 236, lowerH(1.6), 18, 26, 0xb82a22);
            p.rect(x + 240, lowerH(1.6) + 4, 10, 10, 0xe8d8c8);
          }
        }
        // 地上的血拖痕、翻倒的書包
        for (let x = rnd.between(100, 300); x < W; x += rnd.between(280, 460)) p.dither(x, B - 30, rnd.between(30, 60), 5, 0x5a0a08, 0.35);
        break;
      }
      case 'lobby':
      default: {
        wallTwoTone(p, W, top, 0xa8a49a, 0x7a766c, lowerH(0.6));
        // 柱子＋整片落地窗
        for (let x = 0; x < W; x += 160) p.box(x, top, 24, B - top, 0xc8c4b8, { light: 0.15 });
        for (let x = 44; x < W; x += 320) p.window(x, lowerH(3.2), 96, 90, { glass: 0x2a3440 });
        break;
      }
    }
    // 踢腳板
    p.rect(0, B - 4, W, 4, 0x2a2a2a);
    p.rect(0, B - 4, W, 1, 0x4a4a4a);
  }, { sat: 0.88 }); // 室內近景：描邊＋左上光（Painter.box），顏色收進灰綠色票
}

export function wallTwoTone(p: Painter, W: number, top: number, upper: number, lower: number, split: number): void {
  p.rect(0, top, W, split - top, upper);
  p.rect(0, split, W, B - split, lower);
  p.rect(0, split - 1, W, 2, tone(lower, -0.3));
  for (let x = 0; x < W; x += 37) p.dither(x, top + ((x * 7) % 40), 10 + (x % 20), 6, tone(upper, -0.25), 0.15);
}

export function drawFloor(scene: Phaser.Scene, style: FloorStyle, _t: LocationTheme, W: number, uid: string, rnd: Phaser.Math.RandomDataGenerator): void {
  const H = GAME_HEIGHT - GROUND_Y;
  // 新風格室內地板（tile／linoleum／wood／checker），有圖就平鋪
  const floorKey = `scenery_floor_${style}`;
  if (scene.textures.exists(floorKey)) {
    tileLayer(scene, floorKey, W, GROUND_Y, 1, -60);
    return;
  }
  layer(scene, `flr-${uid}`, W, H, GROUND_Y, 1, -60, (p) => {
    const base = style === 'wood' ? 0x5a3e28 : style === 'checker' ? 0x8a8e94 : style === 'linoleum' ? 0x6a7a72 : style === 'tile' ? 0x4a4e58 : 0x4a4a46;
    for (let i = 0; i < 6; i++) p.rect(0, Math.floor((H * i) / 6), W, Math.ceil(H / 6) + 1, tone(base, -0.25 + i * 0.04));
    // 磁磚縫：越近越大（簡單的透視）
    let y = 0;
    let row = 0;
    let size = 8;
    while (y < H) {
      const c = tone(base, -0.32 + row * 0.01);
      p.rect(0, y, W, 1, c);
      if (style === 'wood') {
        for (let x = (row % 2) * 20; x < W; x += 40) p.rect(x, y, 1, size, c);
      } else if (style !== 'concrete') {
        for (let x = (row % 2) * (style === 'checker' ? 0 : size / 2); x < W; x += size * 1.6) {
          if (style === 'checker' && row % 2 === Math.floor(x / (size * 1.6)) % 2) p.rect(x, y + 1, size * 1.6, size - 1, tone(base, -0.18), 0.7);
          p.rect(Math.round(x), y, 1, size, c);
        }
      }
      y += size;
      size = Math.min(26, Math.round(size * 1.18));
      row++;
    }
    if (style === 'concrete') for (let n = 0; n < W / 160; n++) p.ellipse(rnd.between(0, W), rnd.between(0, H), rnd.between(14, 30), 3, tone(base, -0.22), 0.5); // 前景不放細雜點
    // 散落的紙張、玻璃、血跡
    for (let n = 0; n < W / 130; n++) p.rect(rnd.between(0, W), rnd.between(8, H - 4), rnd.between(4, 7), rnd.between(2, 4), rnd.pick([0xd8d4c8, 0xb8b4a8]), 0.45);
    for (let n = 0; n < W / 200; n++) p.ellipse(rnd.between(20, W - 20), rnd.between(20, H - 10), rnd.between(8, 16), rnd.between(2, 4), 0x4a0a08, 0.55);
    // 牆角陰影
    p.dither(0, 0, W, 8, 0x000000, 0.4);
  }, { sat: 0.9 });
}
