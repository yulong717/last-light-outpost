import Phaser from 'phaser';
import { isPointerOverUI } from '../input/InputManager';

type HitKind = 'hit' | 'kill' | 'headshot' | 'armor';

/**
 * 準星（世界座標，畫在瞄準點上）：
 * - 四根短線的間距反映目前散射：連射、移動時張開，站定後收回
 * - 命中時閃一個 ✕（白＝命中、紅＝擊殺、金＝爆頭、灰＝打在護甲上被吸收），開槍時整個準星彈一下
 * 手機版顯示在最後一次瞄準的位置。
 *
 * 電腦版的系統游標不隱藏（隱藏後在近戰模式、結算畫面、暫停時會找不到滑鼠）：
 * - 拿槍：小圓點游標，落在畫出來的準星正中間（後座力讓準星上飄時，圓點仍標出滑鼠位置）
 * - 近戰模式／倒地：準星不畫，改用較大的十字游標，看得出滑鼠在主角哪一側＝往哪邊揮
 * - 指在 HUD 按鈕上、場景暫停、結束、白天建造：一般箭頭游標
 */
/** 白點黑邊的小圓點（11×11，熱點在中心） */
const DOT_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11"><circle cx="5.5" cy="5.5" r="3" fill="none" stroke="#000" stroke-width="3" opacity=".7"/><circle cx="5.5" cy="5.5" r="3" fill="none" stroke="#fff" stroke-width="1.2"/><rect x="5" y="5" width="1" height="1" fill="#fff"/></svg>',
)}") 5 5, crosshair`;
/** 近戰模式用的十字（21×21，熱點在中心） */
const CROSS_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="21" height="21"><g stroke="#000" stroke-width="4" opacity=".7"><path d="M10.5 1v6M10.5 14v6M1 10.5h6M14 10.5h6"/></g><g stroke="#fff" stroke-width="2"><path d="M10.5 2v5M10.5 14v5M2 10.5h5M14 10.5h5"/></g><circle cx="10.5" cy="10.5" r="1.5" fill="#fff" stroke="#000" stroke-width=".8"/></svg>',
)}") 10 10, crosshair`;

export class Crosshair {
  private g: Phaser.GameObjects.Graphics;
  private markT = 0;
  private markKind: HitKind = 'hit';
  private pop = 0;
  private gap = 4;
  /** 目前設定的系統游標；只在改變時才寫，才不會蓋掉按鈕懸停的手指游標 */
  private cursor = 'default';

  constructor(
    private scene: Phaser.Scene,
    depth = 96,
  ) {
    this.g = scene.add.graphics().setDepth(depth);
    scene.input.setDefaultCursor('default');
    // 暫停選單、結束：換回一般游標（update 不會再被呼叫）
    const release = () => this.release();
    scene.events.on(Phaser.Scenes.Events.PAUSE, release);
    scene.events.on(Phaser.Scenes.Events.SLEEP, release);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      release();
      scene.events.off(Phaser.Scenes.Events.PAUSE, release);
      scene.events.off(Phaser.Scenes.Events.SLEEP, release);
    });
  }

  /** 換回一般游標（暫停、結束、白天建造）；下一次 update 會再換回戰鬥游標 */
  release(): void {
    this.setCursor('default');
  }

  private setCursor(c: string): void {
    if (c === this.cursor) return;
    this.cursor = c;
    this.scene.input.setDefaultCursor(c);
  }

  /** 開槍時呼叫，準星往外彈一下 */
  fired(): void {
    this.pop = 1;
  }

  /** 命中確認；同一槍多次命中取最重要的那種 */
  hit(kind: HitKind): void {
    // 護甲灰叉壓過爆頭金叉（打頭盔要先知道沒打穿），擊殺紅叉最高
    const rank = { hit: 0, headshot: 1, armor: 2, kill: 3 };
    if (this.markT <= 0 || rank[kind] >= rank[this.markKind]) this.markKind = kind;
    this.markT = kind === 'hit' ? 0.12 : 0.22;
  }

  /**
   * @param spreadDeg 目前散射角（度）
   * @param dist 槍口到瞄準點的距離，散射在這個距離上換算成像素
   */
  update(dt: number, x: number, y: number, spreadDeg: number, dist: number, visible: boolean): void {
    const g = this.g;
    g.clear();
    const ptr = this.scene.input.activePointer;
    this.setCursor(ptr.wasTouch || isPointerOverUI(ptr) ? 'default' : visible ? DOT_CURSOR : CROSS_CURSOR);
    this.markT = Math.max(0, this.markT - dt);
    this.pop = Math.max(0, this.pop - dt * 8);
    if (!visible) return;

    const target = Phaser.Math.Clamp(Math.tan(Phaser.Math.DegToRad(spreadDeg)) * dist, 3, 26);
    // 平滑跟上，避免準星跳動
    this.gap += (target - this.gap) * Math.min(1, dt * 20);
    const gap = Math.round(this.gap + this.pop * 3);
    const len = 4;
    const cx = Math.round(x);
    const cy = Math.round(y);

    // 黑邊 + 白線，任何背景都看得清楚
    for (const [w, color, a] of [
      [3, 0x000000, 0.6],
      [1, 0xffffff, 0.9],
    ] as const) {
      g.lineStyle(w, color, a);
      g.lineBetween(cx - gap - len, cy, cx - gap, cy);
      g.lineBetween(cx + gap, cy, cx + gap + len, cy);
      g.lineBetween(cx, cy - gap - len, cx, cy - gap);
      g.lineBetween(cx, cy + gap, cx, cy + gap + len);
    }
    g.fillStyle(0xffffff, 0.9).fillRect(cx, cy, 1, 1);

    if (this.markT > 0) {
      const color = this.markKind === 'headshot' ? 0xffd24a : this.markKind === 'kill' ? 0xff4b4b : this.markKind === 'armor' ? 0x9aa3ad : 0xffffff;
      const r0 = 3;
      const r1 = this.markKind === 'hit' ? 6 : 8;
      // 護甲：叉外再加一圈灰菱形，和命中點的灰標記同語言
      if (this.markKind === 'armor') {
        g.lineStyle(1, 0x9aa3ad, 0.9);
        g.strokePoints([{ x: cx, y: cy - 10 }, { x: cx + 8, y: cy }, { x: cx, y: cy + 10 }, { x: cx - 8, y: cy }], true);
      }
      g.lineStyle(3, 0x000000, 0.5);
      this.drawX(cx, cy, r0, r1);
      g.lineStyle(1, color, 1);
      this.drawX(cx, cy, r0, r1);
    }
  }

  private drawX(cx: number, cy: number, r0: number, r1: number): void {
    for (const [sx, sy] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      this.g.lineBetween(cx + sx * r0, cy + sy * r0, cx + sx * r1, cy + sy * r1);
    }
  }
}
