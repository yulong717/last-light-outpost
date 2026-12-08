import Phaser from 'phaser';
import { GAME_HEIGHT, LANE_TOP } from '../config';
import { LIGHT, zombieSpeedMul, zombieVisionMul } from '../data/light';
import type { Zombie } from '../entities/Zombie';
import type { Player } from '../entities/Player';
import type { PropObj, PropSystem } from '../scenery/PropSystem';
import { AudioManager } from '../audio/AudioManager';
import { Fx } from '../fx/Fx';

export interface LightFieldOpts {
  indoor: boolean;
  worldW: number;
  /** 戶外陽光強度（白天 1、傍晚、起霧較弱） */
  sun: number;
  props: PropSystem;
  /** 陰影區（潛入的暗格） */
  shadows: () => Phaser.Geom.Rectangle[];
  player: Player;
  /** 手電筒剩餘電池（秒），由探索這一趟保存 */
  battery: { get: () => number; set: (v: number) => void };
  /** 室內房間自己決定自然光（好運姐篇：開燈／沒電）；沒填就照入口亮、越深越暗 */
  ambient?: (x: number) => number;
}

/**
 * 探索戰場的光照（規則見 docs/GAME_DESIGN.md §2、數值在 src/data/light.ts）。
 * - 戶外：陽光亮度；陰影區、掩體後面暗。
 * - 室內：入口（左）亮、越深越暗；日光燈下亮（斷電就沒了）；拉開窗簾的窗前是強光。
 * - 手電筒：主角面前的一道光束，照到的霧屍變慢、第一次被照到會僵住。
 */
export class LightField {
  private windows: { x: number; half: number }[] = [];
  private shade?: Phaser.GameObjects.Graphics;
  private beam?: Phaser.GameObjects.Graphics;
  private curtains = new Map<PropObj, Phaser.GameObjects.Rectangle[]>();
  private flinched = new WeakSet<Zombie>();
  flashOn = false;

  constructor(
    private scene: Phaser.Scene,
    private o: LightFieldOpts,
  ) {
    if (o.indoor) {
      // 室內的窗都拉著窗簾：拉開（或打破）才透光
      for (const p of o.props.props) {
        if (p.kind !== 'window' || p.broken || !p.def.wall) continue;
        p.curtained = true;
        this.drawCurtain(p);
      }
      this.shade = scene.add.graphics().setDepth(41);
      this.redrawShade();
    }
    this.beam = scene.add.graphics().setDepth(42).setBlendMode(Phaser.BlendModes.ADD);
  }

  get indoor(): boolean {
    return this.o.indoor;
  }

  get battery(): number {
    return this.o.battery.get();
  }

  /** 自然光（不含手電筒）：室內依深度、戶外依陽光 */
  private ambient(x: number): number {
    const o = this.o;
    if (!o.indoor) return o.sun;
    if (o.ambient) return o.ambient(x);
    const t = Phaser.Math.Clamp(x / o.worldW, 0, 1);
    return Phaser.Math.Linear(LIGHT.indoorEntrance, LIGHT.indoorDeep, t);
  }

  /** 某個位置的亮度 0～1 */
  level(x: number, y: number, withBeam = true): number {
    const o = this.o;
    let l = this.ambient(x);
    if (o.indoor) {
      if (o.props.powerOff) l *= LIGHT.powerOffMul;
      else if (o.props.isLit(x, y)) l = Math.max(l, LIGHT.tubeLight);
    }
    if (o.shadows().some((r) => r.contains(x, y)) || o.props.isHidden(x, y)) l = Math.min(l, LIGHT.shade);
    for (const w of this.windows) if (Math.abs(x - w.x) < w.half) l = Math.max(l, LIGHT.window.level);
    if (withBeam && this.inBeam(x, y)) l = Math.max(l, LIGHT.flashlight.level);
    return l;
  }

  speedMul(x: number, y: number): number {
    return zombieSpeedMul(this.level(x, y));
  }

  visionMul(x: number, y: number): number {
    return zombieVisionMul(this.level(x, y));
  }

  /** 主角站的地方比看他的霧屍亮很多（或開著手電筒）＝很好認 */
  playerExposed(zx: number, zy: number): boolean {
    if (this.flashOn) return true;
    const p = this.o.player;
    return this.level(p.footX, p.footY, false) - this.level(zx, zy, false) >= 0.4;
  }

  /** 霧屍巡邏會不會走進強光（不願意就回頭） */
  avoids(fromX: number, toX: number, y: number): boolean {
    return this.level(fromX, y) < LIGHT.strong && this.level(toX, y) >= LIGHT.strong;
  }

  // ── 窗 ──

  private drawCurtain(p: PropObj): void {
    const top = p.y - p.h + 2;
    const h = p.h - 4;
    const half = (p.w - 4) / 2;
    const color = 0x4a3a34;
    const d = p.img.depth + 0.0001;
    const l = this.scene.add.rectangle(p.x - half, top, half, h, color).setOrigin(0, 0).setDepth(d);
    const r = this.scene.add.rectangle(p.x + half, top, half, h, color).setOrigin(1, 0).setDepth(d);
    // 布紋：幾條直的深色皺褶
    const folds = this.scene.add.graphics().setDepth(d + 0.00001);
    folds.fillStyle(0x2e2420, 1);
    for (let i = 3; i < half * 2; i += 5) folds.fillRect(p.x - half + i, top, 1, h);
    this.curtains.set(p, [l, r, folds as unknown as Phaser.GameObjects.Rectangle]);
  }

  /** 窗戶透光了（拉開或打破）：窗前一段變成強光，那裡的霧屍嚇一跳 */
  openWindow(p: PropObj, zombies: Zombie[]): void {
    const parts = this.curtains.get(p);
    if (parts) {
      const [l, r, folds] = parts;
      folds.destroy();
      this.scene.tweens.add({ targets: [l, r], scaleX: 0.18, duration: 260, ease: 'Quad.easeOut' });
      this.curtains.delete(p);
    }
    const half = LIGHT.window.half;
    this.windows.push({ x: p.x, half });
    // 光柱：從窗戶斜斜照到地上
    const g = this.scene.add.graphics().setDepth(42).setBlendMode(Phaser.BlendModes.ADD);
    const top = p.y - p.h + 2;
    g.fillStyle(0xfff0c0, 0.16);
    g.fillPoints([
      new Phaser.Math.Vector2(p.x - p.w / 2 + 2, top),
      new Phaser.Math.Vector2(p.x + p.w / 2 - 2, top),
      new Phaser.Math.Vector2(p.x + half + 10, GAME_HEIGHT),
      new Phaser.Math.Vector2(p.x - half + 10, GAME_HEIGHT),
    ], true);
    g.fillStyle(0xfff0c0, 0.1).fillRect(p.x - half + 10, LANE_TOP - 4, half * 2, GAME_HEIGHT - LANE_TOP + 4);
    g.setAlpha(0);
    this.scene.tweens.add({ targets: g, alpha: 1, duration: 400 });
    this.redrawShade();
    for (const z of zombies) if (!z.dead && Math.abs(z.footX - p.x) < half) this.flinch(z);
  }

  /** 自然光變了（開關燈、恢復電力）：重畫壓暗層 */
  refresh(): void {
    this.redrawShade();
  }

  /** 室內越深越暗：一層世界座標的漸層（窗前留亮）；房間自訂自然光時照亮度壓暗 */
  private redrawShade(): void {
    const g = this.shade;
    if (!g) return;
    g.clear();
    const W = this.o.worldW;
    const amb = this.o.ambient;
    for (let x = 0; x < W; x += 8) {
      const t = Phaser.Math.Clamp(x / W, 0, 1);
      let a = amb
        ? LIGHT.deepShade * 1.4 * Phaser.Math.Clamp((LIGHT.roomLit - amb(x)) / (LIGHT.roomLit - LIGHT.indoorDeep), 0, 1.2)
        : LIGHT.deepShade * Math.pow(t, 1.2);
      for (const w of this.windows) if (Math.abs(x + 4 - w.x) < w.half + 10) a *= 0.25;
      if (a > 0.01) g.fillStyle(0x05070c, a).fillRect(x, 0, 8, GAME_HEIGHT);
    }
  }

  // ── 手電筒 ──

  toggleFlash(): void {
    if (!this.flashOn && this.battery <= 0) {
      Fx.of(this.scene)?.popText(this.o.player.footX, this.o.player.footY - 70, '手電筒沒電了', '#ff8a80');
      return;
    }
    this.flashOn = !this.flashOn;
    AudioManager.play('reload_in', { semitones: this.flashOn ? 12 : 9, volume: 0.35 });
  }

  private beamOrigin(): { x: number; y: number; dir: number } {
    const p = this.o.player;
    return { x: p.footX + 8 * p.facing, y: p.footY, dir: p.facing };
  }

  /** 地面上的點在不在光束裡（光束沿地面往前、越遠越寬） */
  private inBeam(x: number, y: number): boolean {
    if (!this.flashOn) return false;
    const f = LIGHT.flashlight;
    const b = this.beamOrigin();
    const dx = (x - b.x) * b.dir;
    if (dx < 0 || dx > f.range) return false;
    return Math.abs(y - b.y) < f.halfH * 0.4 + dx * f.spread;
  }

  /** 第一次被強光照到：僵住一下 */
  private flinch(z: Zombie): void {
    if (this.flinched.has(z)) return;
    this.flinched.add(z);
    z.stagger(LIGHT.flashlight.flinch);
    Fx.of(this.scene)?.popText(z.footX, z.footY - 66, '怕光', '#ffe9a0');
  }

  update(dt: number, zombies: Zombie[]): void {
    const g = this.beam!;
    g.clear();
    if (!this.flashOn) return;
    const left = Math.max(0, this.battery - dt);
    this.o.battery.set(left);
    if (left <= 0 || !this.o.player.alive) {
      this.flashOn = false;
      if (left <= 0) Fx.of(this.scene)?.popText(this.o.player.footX, this.o.player.footY - 70, '手電筒沒電了', '#ff8a80');
      return;
    }
    const f = LIGHT.flashlight;
    const b = this.beamOrigin();
    const hy = b.y - 34;
    const far = b.x + b.dir * f.range;
    const spreadY = f.halfH * 0.4 + f.range * f.spread;
    // 快沒電時閃爍
    const flick = left < 6 && Math.sin(this.scene.time.now / 45) > 0.6 ? 0.4 : 1;
    // 從手上射出的光錐（空中）＋地上的光斑
    g.fillStyle(0xfff6d0, 0.1 * flick);
    g.fillTriangle(b.x, hy, far, hy - 26, far, b.y + 4);
    g.fillStyle(0xfff6d0, 0.14 * flick);
    g.fillPoints([
      new Phaser.Math.Vector2(b.x, b.y - f.halfH * 0.4),
      new Phaser.Math.Vector2(far, b.y - spreadY),
      new Phaser.Math.Vector2(far, b.y + spreadY),
      new Phaser.Math.Vector2(b.x, b.y + f.halfH * 0.4),
    ], true);
    for (const z of zombies) if (!z.dead && this.inBeam(z.footX, z.footY)) this.flinch(z);
  }
}
