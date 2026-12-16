import Phaser from 'phaser';
import { preloadAssetPacks } from '../render/assetPacks';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { AudioManager } from '../audio/AudioManager';
import type { QteGrade, QteSpec } from '../data/explore';
import { COMICS, GRADE_LABEL, type ComicDef } from '../data/comics';
import { ComicSequencer } from '../comic/ComicSequencer';
import type { Beat, ComicScript, Rect } from '../comic/types';
import { uiPanel } from '../explore/ui';
import { pixelText } from '../utils/text';
import { rumble } from '../feel/Haptics';
import { DODGE } from '../data/minigames';
import { installPause } from './PauseScene';
import { toLogical } from '../render/RenderScale';

export interface QteData {
  spec: QteSpec;
  /** 寬容度：1 為標準，越大越簡單（隊伍膽識加成） */
  ease: number;
  /** 招牌事件：用漫畫分鏡演出（src/data/comics.ts），zone 決定分鏡配色 */
  comic?: { id: string; zone: string };
  onDone: (grade: QteGrade) => void;
}

type Dir = 'up' | 'down' | 'left' | 'right';
const ARROW: Record<Dir, string> = { up: '↑', down: '↓', left: '←', right: '→' };
const DIRS: Dir[] = ['up', 'down', 'left', 'right'];

/** 一般模式：畫面中間的面板 */
const BOX = { x: 120, y: 110, w: GAME_WIDTH - 240, h: 150 };
/** 一般模式的閃避：第一人稱要看得到撲過來的霧屍，面板放大 */
const DODGE_BOX = { x: 100, y: 36, w: GAME_WIDTH - 200, h: 288 };

/** 閃避 QTE：撲來的方向 → 要往哪閃 */
type Lunge = 'left' | 'right' | 'high';
type DodgeDir = 'left' | 'right' | 'down';
const DODGE_ANSWER: Record<Lunge, DodgeDir> = { left: 'right', right: 'left', high: 'down' };

/**
 * 撲向鏡頭的霧屍（正面、雙手往前抓）：左半邊的像素圖，右半邊鏡像。
 * #：輪廓　s：皮膚　d：暗部　e：發光的眼睛　m：嘴　b：血　c：破衣服
 */
const LUNGER_HALF = [
  's.s.s........',
  'sssss........',
  '#ssss#.......',
  '.#ssd#.......',
  '..#sd#....###',
  '...#sd#..#dss',
  '....#sd#.#ses',
  '.....#sd##sss',
  '......#sd#smm',
  '.......#sd#sb',
  '.......#cccss',
  '......#cccccc',
  '......#ccbccc',
  '.....#cccccdc',
  '.....#ccccccc',
  '.....#cdccccc',
  '.....#ccccccb',
  '.....#ccccccc',
  '......#cccccc',
  '......#ddd#dd',
  '......#dd#..#',
  '......#dd#...',
];
const LUNGER_PAL: Record<string, number> = {
  '#': 0x0b0c0f,
  s: 0x6f8466,
  d: 0x45573f,
  e: 0xffe27a,
  m: 0x1a0606,
  b: 0x8a1c1c,
  c: 0x2f3440,
};

/** 產生撲擊霧屍的貼圖（第一次用到時畫一次） */
function lungerTexture(scene: Phaser.Scene): string {
  const key = 'qte_lunger';
  if (scene.textures.exists(key)) return key;
  const rows = LUNGER_HALF.map((r) => r + r.split('').reverse().join(''));
  const g = scene.make.graphics({}, false);
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      const c = LUNGER_PAL[r[x]];
      if (c === undefined) continue;
      g.fillStyle(c, 1).fillRect(x, y, 1, 1);
    }
  });
  g.generateTexture(key, rows[0].length, rows.length);
  g.destroy();
  return key;
}
/** 漫畫模式的版面：上排兩格交代狀況、左下動作格（QTE 在裡面）、右下結果格 */
const COMIC_RECT: Record<'s1' | 's2' | 'act' | 'result', Rect> = {
  s1: { x: 18, y: 14, w: 300, h: 158 },
  s2: { x: 332, y: 22, w: 290, h: 150 },
  act: { x: 22, y: 188, w: 364, h: 160 },
  result: { x: 400, y: 184, w: 222, h: 164 },
};

/**
 * 快速反應事件（疊在探索畫面上）：
 * - timing：指針來回掃，進到綠區時按下（空白鍵、點擊）
 * - sequence：照順序按方向鍵（觸控有四個方向按鈕）
 * - dodge：第一人稱閃避，霧屍從左、右或上方撲向鏡頭，往反方向閃（從上撲下就蹲）；
 *   方向鍵／WASD、面板下方三顆按鈕、或在畫面上滑動
 *
 * 結果分三級：大成功（時機條沒失誤、閃避全閃過、方向鍵剩很多時間）、成功、失敗。
 *
 * 漫畫模式（data.comic）：用共用的分格演出引擎（src/comic/ComicSequencer.ts）——
 * 第 1、2 格交代狀況 → 動作格揭開，QTE 就在這格裡 → 結果格依評等換圖砸進來，點一下繼續。
 */
export class QteScene extends Phaser.Scene {
  private data0!: QteData;
  private done = false;
  /** 漫畫模式的開場分鏡還沒播完：先不收輸入 */
  private ready = false;
  private timeLeft = 0;
  private timerBar!: Phaser.GameObjects.Rectangle;
  private totalTime = 1;
  private tick: (dt: number) => void = () => {};
  /** QTE 面板的位置（漫畫模式是第 3 格） */
  private PX = BOX.x;
  private PY = BOX.y;
  private PW = BOX.w;
  private PH = BOX.h;
  private comic: ComicDef | null = null;
  /** 時機條失誤次數（大成功判定） */
  private misses = 0;
  /** 閃避被撲中的次數（評等用） */
  private hits = 0;
  /** 漫畫模式：QTE 結束時交還給分格演出 */
  private resolveQte: ((grade: string) => void) | null = null;
  private grade: QteGrade = 'fail';

  constructor() {
    super('Qte');
  }

  preload(): void {
    preloadAssetPacks(this, ['exploreArt'], '事件發生…');
  }

  init(data: QteData): void {
    this.data0 = data;
    this.done = false;
    this.misses = 0;
    this.hits = 0;
    this.tick = () => {};
    this.totalTime = 1;
    this.timeLeft = 0;
    this.comic = data.comic ? COMICS[data.comic.id] ?? null : null;
    this.ready = !this.comic;
    this.resolveQte = null;
    this.grade = 'fail';
    if (this.comic) {
      const r = COMIC_RECT.act;
      this.PX = r.x;
      this.PY = r.y;
      this.PW = r.w;
      this.PH = r.h;
    } else {
      const b = data.spec.kind === 'dodge' ? DODGE_BOX : BOX;
      this.PX = b.x;
      this.PY = b.y;
      this.PW = b.w;
      this.PH = b.h;
    }
  }

  create(): void {
    const { spec } = this.data0;
    const { PX, PY, PW, PH } = this;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.input.keyboard?.removeAllListeners());
    if (this.comic) {
      this.comicIntro(this.comic);
    } else {
      this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.55).setOrigin(0);
      uiPanel(this, PX, PY, PW, PH, 0xff8a6a);
      pixelText(this, GAME_WIDTH / 2, PY + 10, spec.prompt, 10, '#ffd24a').setOrigin(0.5, 0);
    }
    this.add.rectangle(PX + 10, PY + PH - 12, PW - 20, 4, 0x000000).setOrigin(0).setDepth(100);
    this.timerBar = this.add.rectangle(PX + 11, PY + PH - 11, PW - 22, 2, 0xff8a6a).setOrigin(0).setDepth(101);
    if (spec.kind === 'timing') this.setupTiming();
    else if (spec.kind === 'sequence') this.setupSequence();
    else this.setupDodge();
    // 漫畫模式：QTE 的元件先藏起來，動作格滑進來之後才出現
    if (this.comic) this.setWidgetsAlpha(0);
    installPause(this, { mode: 'minigame', title: '事件', canPause: () => !this.done });
  }

  /** QTE 元件（深度 100 以上）一起顯示／隱藏 */
  private setWidgetsAlpha(a: number): void {
    for (const o of this.children.list) {
      const go = o as Phaser.GameObjects.GameObject & { depth: number; setAlpha?: (a: number) => unknown };
      if (go.depth >= 100) go.setAlpha?.(a);
    }
  }

  // ── 漫畫分鏡（src/comic/ComicSequencer.ts） ──

  /**
   * 招牌事件的分格演出：第 1、2 格交代狀況 → 動作格用 wipe 揭開，QTE 在這格裡進行
   * → 結果格依評等換圖砸進來。點一下快轉，結果格點一下繼續。
   */
  private comicIntro(cm: ComicDef): void {
    const zone = this.data0.comic!.zone;
    const art = (slot: string) => `qte/${cm.id}/${slot}`;
    const res = (grade: QteGrade): Beat[] => {
      const r = cm.result[grade];
      const g = GRADE_LABEL[grade];
      const big = grade !== 'ok';
      return [
        {
          type: 'panel',
          id: 'result',
          art: art(grade),
          rect: COMIC_RECT.result,
          tilt: grade === 'fail' ? -2.5 : 1.5,
          enter: big ? 'slam' : 'slide-up',
          fx: grade === 'fail' ? ['red', 'shake'] : grade === 'great' ? ['speed'] : [],
          cam: { from: { zoom: 1.2 }, to: { zoom: 1 }, dur: 900 },
          texts: r.caption ? [{ text: r.caption, x: 8, y: 8, w: COMIC_RECT.result.w - 30 }] : [],
          sfx: [
            ...(r.sfx ? [{ text: r.sfx, x: COMIC_RECT.result.w - 50, y: COMIC_RECT.result.h - 26, size: 16 }] : []),
            { text: g.text, x: COMIC_RECT.result.w / 2, y: COMIC_RECT.result.h / 2 + 8, size: 22, color: g.color, angle: -10, delay: 260 },
          ],
          hold: 'tap',
        },
      ];
    };
    const script: ComicScript = {
      id: `qte_${cm.id}`,
      endTap: false,
      beats: [
        { type: 'panel', id: 's1', art: art('s1'), rect: COMIC_RECT.s1, tilt: -1.2, enter: 'slide-left', texts: [{ text: cm.setup[0].caption, x: 8, y: 8 }], sfx: cm.setup[0].sfx ? [{ text: cm.setup[0].sfx, x: COMIC_RECT.s1.w - 50, y: COMIC_RECT.s1.h - 24 }] : [], hold: 800 },
        { type: 'panel', id: 's2', art: art('s2'), rect: COMIC_RECT.s2, tilt: 1, enter: 'slide-right', cam: { from: { zoom: 1 }, to: { zoom: 1.15 }, dur: 2000 }, texts: [{ text: cm.setup[1].caption, x: 8, y: 8 }], sfx: cm.setup[1].sfx ? [{ text: cm.setup[1].sfx, x: COMIC_RECT.s2.w - 50, y: COMIC_RECT.s2.h - 24 }] : [], hold: 800 },
        // 動作格：第 2 格放大裁切、壓暗，QTE 疊在上面
        { type: 'panel', id: 'act', art: art('s2'), rect: COMIC_RECT.act, enter: 'wipe-right', shade: 0.6, fx: ['speed'], cam: { from: { zoom: 1.7, x: 0.55, y: 0.45 } }, texts: [{ text: cm.action, x: 6, y: 6, w: COMIC_RECT.act.w - 30 }], hold: 1 },
        { type: 'interact', id: 'qte', panel: 'act' },
        { type: 'branch', cases: { great: res('great'), ok: res('ok'), fail: res('fail') } },
      ],
    };
    const seq = new ComicSequencer(this, script, {
      zone,
      bgAlpha: 0.92,
      interact: () =>
        new Promise<string>((resolve) => {
          this.resolveQte = resolve;
          this.ready = true;
          this.setWidgetsAlpha(1);
        }),
    });
    seq.run().then(() => this.close(this.grade));
  }

  update(_t: number, deltaMs: number): void {
    if (this.done || !this.ready) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    this.tick(dt);
    if (this.totalTime > 0 && this.timeLeft > 0) {
      this.timeLeft -= dt;
      this.timerBar.width = (this.PW - 22) * Math.max(0, this.timeLeft / this.totalTime);
      if (this.timeLeft <= 0) this.finish(false);
    }
  }

  /** 空白鍵、Enter、點擊都算「按下」 */
  private onPress(fn: () => void): void {
    this.input.keyboard?.on('keydown-SPACE', fn);
    this.input.keyboard?.on('keydown-ENTER', fn);
    this.input.on('pointerdown', (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) fn();
    });
  }

  /** 開場分鏡播完才算數 */
  private get live(): boolean {
    return this.ready && !this.done;
  }

  // ── 時機條 ──
  private setupTiming(): void {
    const { spec, ease } = this.data0;
    const { PX, PY, PW } = this;
    const bx = PX + 30;
    const bw = PW - 60;
    const by = PY + 64;
    this.add.rectangle(bx, by, bw, 16, 0x1c2029).setOrigin(0).setStrokeStyle(1, 0xffffff, 0.3).setDepth(100);
    const zone = this.add.rectangle(bx, by + 1, 10, 14, 0x4caf50, 0.85).setOrigin(0).setDepth(101);
    const needle = this.add.rectangle(bx, by - 4, 3, 24, 0xffffff).setOrigin(0.5, 0).setDepth(102);
    const status = pixelText(this, (PX + PW / 2), by + 26, '', 9).setOrigin(0.5, 0);
    const hint = pixelText(this, (PX + PW / 2), by + 44, '空白鍵或點擊', 7, '#90a4ae').setOrigin(0.5, 0);
    hint.setAlpha(0.8);
    let hits = 0;
    let misses = 0;
    let t = 0;
    let lock = 0;
    this.timerBar.setVisible(false);
    const period = spec.time * ease;
    const place = () => {
      const w = bw * Phaser.Math.Clamp((0.2 - hits * 0.025) * ease, 0.08, 0.35);
      zone.width = w;
      zone.x = bx + Phaser.Math.FloatBetween(0.15, 0.85) * (bw - w);
    };
    place();
    const label = () => status.setText(`${'●'.repeat(hits)}${'○'.repeat(spec.count - hits)}　還能失誤 ${1 - misses} 次`);
    label();
    this.tick = (dt) => {
      if (lock > 0) {
        lock -= dt;
        return;
      }
      t += dt;
      // 來回掃：0→1→0
      const ph = (t / period) % 2;
      needle.x = bx + (ph < 1 ? ph : 2 - ph) * bw;
    };
    this.onPress(() => {
      if (!this.live || lock > 0) return;
      const inZone = needle.x >= zone.x - 1 && needle.x <= zone.x + zone.width + 1;
      if (inZone) {
        hits++;
        AudioManager.ui('confirm');
        this.flash(zone, 0x4caf50);
        if (hits >= spec.count) return this.finish(true);
        place();
      } else {
        misses++;
        this.misses = misses;
        AudioManager.play('dry_fire');
        rumble(60, 0.5);
        this.cameras.main.shake(120, 0.006);
        if (misses > 1) return this.finish(false);
      }
      lock = 0.25;
      label();
    });
  }

  // ── 方向鍵序列 ──
  private setupSequence(): void {
    const { spec, ease } = this.data0;
    const { PX, PY, PW } = this;
    const seq: Dir[] = Array.from({ length: spec.count }, () => Phaser.Utils.Array.GetRandom(DIRS));
    this.totalTime = this.timeLeft = spec.time * ease;
    const gap = 30;
    const x0 = (PX + PW / 2) - ((seq.length - 1) * gap) / 2;
    const cells = seq.map((d, i) => {
      const bg = this.add.rectangle(x0 + i * gap, PY + 60, 24, 24, 0x2a2f3a).setStrokeStyle(1, 0xffffff, 0.5).setDepth(100);
      const t = pixelText(this, x0 + i * gap, PY + 60, ARROW[d], 12).setOrigin(0.5);
      return { bg, t };
    });
    let at = 0;
    const press = (d: Dir) => {
      if (!this.live) return;
      if (d !== seq[at]) {
        AudioManager.play('dry_fire');
        cells[at].bg.setFillStyle(0xa83232);
        this.cameras.main.shake(150, 0.008);
        rumble(80, 0.6);
        return this.finish(false);
      }
      cells[at].bg.setFillStyle(0x3a7a2a);
      AudioManager.ui('tap');
      at++;
      if (at >= seq.length) this.finish(true);
    };
    const kb = this.input.keyboard;
    const bind: [string, Dir][] = [
      ['UP', 'up'], ['W', 'up'], ['DOWN', 'down'], ['S', 'down'], ['LEFT', 'left'], ['A', 'left'], ['RIGHT', 'right'], ['D', 'right'],
    ];
    for (const [k, d] of bind) kb?.on(`keydown-${k}`, () => press(d));
    // 觸控方向鍵
    const by = PY + 96;
    DIRS.forEach((d, i) => {
      const x = (PX + PW / 2) + (i - 1.5) * 44;
      const b = this.add.rectangle(x, by + 10, 36, 26, 0x1c2029).setStrokeStyle(1, 0xffffff, 0.4).setDepth(100);
      pixelText(this, x, by + 10, ARROW[d], 11, '#c8c8c8').setOrigin(0.5);
      b.setInteractive({ useHandCursor: true }).on('pointerdown', () => press(d));
    });
  }

  // ── 閃避（第一人稱） ──
  private setupDodge(): void {
    const { spec, ease } = this.data0;
    const { PX, PY, PW, PH } = this;
    const comic = !!this.comic;
    this.timerBar.setVisible(false);
    const lungeTime = spec.time * ease;
    const total = Math.max(1, spec.count);
    // 可視區：題目下面到按鈕上面
    const btnH = comic ? 24 : 30;
    const btnY = PY + PH - btnH - 8;
    const view = { x: PX + 4, y: PY + (comic ? 22 : 26), w: PW - 8, h: btnY - 6 - (PY + (comic ? 22 : 26)) };
    const cx = view.x + view.w / 2;
    const horizon = view.y + view.h * 0.42;
    const maskG = this.make.graphics({}, false);
    maskG.fillStyle(0xffffff).fillRect(view.x, view.y, view.w, view.h);
    const mask = maskG.createGeometryMask();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => maskG.destroy());
    if (!comic) {
      // 第一人稱的走廊：消失點在地平線中間，霧從遠處壓過來
      const g = this.add.graphics().setDepth(100);
      g.fillStyle(0x0c0e12, 1).fillRect(view.x, view.y, view.w, view.h);
      g.fillStyle(0x161a20, 1).fillTriangle(view.x, view.y + view.h, view.x + view.w, view.y + view.h, cx, horizon);
      g.lineStyle(1, 0x2a3038, 1);
      for (const [x, y] of [[view.x, view.y], [view.x + view.w, view.y], [view.x, view.y + view.h], [view.x + view.w, view.y + view.h]]) {
        g.lineBetween(cx, horizon, x, y);
      }
      for (let i = 1; i <= 4; i++) {
        const k = (i / 5) ** 1.6;
        const y = horizon + (view.y + view.h - horizon) * k;
        g.lineBetween(cx - (cx - view.x) * k, y, cx + (cx - view.x) * k, y);
      }
      const fog = this.add.ellipse(cx, horizon, view.w * 0.7, view.h * 0.5, 0x9aa8b4, 0.12).setDepth(100);
      this.tweens.add({ targets: fog, alpha: 0.2, scaleX: 1.1, duration: 1400, yoyo: true, repeat: -1 });
    }
    // 撲來那一側的紅色警示（壓在霧屍下面，剪影才保持黑）
    const warn = this.add.rectangle(0, 0, 10, 10, 0xff1a1a, 0).setOrigin(0).setDepth(100.5).setMask(mask);
    // 正式美術（Meta 剪影，public/assets/sprites/illus/qte_lunge_*）；沒載到就用程式畫的像素霧屍
    const art = this.textures.exists('qte_lunge_side') && this.textures.exists('qte_lunge_high');
    const texOf = (side: Lunge) => (art ? (side === 'high' ? 'qte_lunge_high' : 'qte_lunge_side') : lungerTexture(this));
    const z = this.add.image(cx, horizon, texOf('left')).setOrigin(0.5, 0.35).setDepth(101).setMask(mask);
    z.setVisible(false);
    const hurt = this.add.rectangle(view.x, view.y, view.w, view.h, 0xb01010, 0).setOrigin(0).setDepth(104);
    const status = pixelText(this, view.x + view.w - 4, view.y + view.h - 4, '', 7, '#e0e0e0').setOrigin(1, 1).setDepth(105);
    const hint = pixelText(this, view.x + 4, view.y + view.h - 4, '撲向哪邊就往另一邊閃・從上面撲就蹲', 7, '#90a4ae').setOrigin(0, 1).setDepth(105);
    const label = (done: number) =>
      status.setText(`${'●'.repeat(done)}${'○'.repeat(total - done)}　還能被撲中 ${Math.max(0, DODGE.maxHits - this.hits)} 次`);

    let done = 0;
    let cur: Lunge | null = null;
    let t = 0;
    let last: Lunge[] = [];
    // 撲擊大小：遠處約可視區高度的兩成，撲到臉上約 1.7 倍（依貼圖高度換算）
    const sFar = () => (view.h * 0.2) / z.height;
    const sNear = () => (view.h * 1.7) / z.height;
    const tilt = art ? 6 : 14;
    const path = (side: Lunge) => {
      const dx = view.w * 0.24;
      if (side === 'left') return { x0: cx - dx, y0: horizon, x1: cx - dx * 0.45, y1: horizon + view.h * 0.1, a: tilt };
      if (side === 'right') return { x0: cx + dx, y0: horizon, x1: cx + dx * 0.45, y1: horizon + view.h * 0.1, a: -tilt };
      return { x0: cx, y0: view.y + view.h * 0.08, x1: cx, y1: view.y + view.h * 0.32, a: 0 };
    };
    const warnRect = (side: Lunge) => {
      if (side === 'high') warn.setPosition(view.x, view.y).setSize(view.w, view.h * 0.38);
      else warn.setPosition(side === 'left' ? view.x : view.x + view.w * 0.55, view.y).setSize(view.w * 0.45, view.h);
    };

    const next = () => {
      if (this.done) return;
      if (done >= total) return this.finish(true);
      const opts: Lunge[] = ['left', 'right', 'high'];
      // 不要連三次同一邊
      const pool = last.length >= 2 && last[0] === last[1] ? opts.filter((o) => o !== last[0]) : opts;
      cur = Phaser.Utils.Array.GetRandom(pool);
      last = [cur, ...last].slice(0, 2);
      t = 0;
      warnRect(cur);
      // 側撲的剪影朝右撲；從右邊撲來就鏡像
      z.setTexture(texOf(cur)).setFlipX(art && cur === 'right');
      z.setVisible(true).setAlpha(0).setScale(sFar()).setAngle(0);
      AudioManager.play('zombie_groan');
    };

    const resolve = (ok: boolean) => {
      const side = cur!;
      cur = null;
      warn.setFillStyle(0xff1a1a, 0);
      if (ok) {
        done++;
        AudioManager.play('swing_light');
        rumble(30, 0.3);
        // 往旁邊閃：霧屍從反方向掠過；蹲下：從頭上飛過去
        const p = path(side);
        const off = side === 'high' ? { y: view.y - view.h * 0.6 } : { x: side === 'left' ? view.x - view.w * 0.3 : view.x + view.w * 1.3 };
        this.tweens.add({ targets: z, ...off, angle: p.a * 2, alpha: 0, duration: 200, ease: 'Quad.easeIn' });
        const ans = DODGE_ANSWER[side];
        const tx = ans === 'left' ? view.x + view.w * 0.25 : ans === 'right' ? view.x + view.w * 0.75 : cx;
        const pop = pixelText(this, tx, view.y + view.h * (ans === 'down' ? 0.7 : 0.5), '閃！', 14, '#7dff8a').setOrigin(0.5).setStroke('#000000', 3).setDepth(106);
        this.tweens.add({ targets: pop, y: pop.y - 12, alpha: 0, duration: 450, onComplete: () => pop.destroy() });
      } else {
        this.hits++;
        AudioManager.play('zombie_attack');
        AudioManager.play('player_hurt');
        rumble(140, 0.8);
        this.cameras.main.shake(180, 0.012);
        hurt.setFillStyle(0xb01010, 0.55);
        this.tweens.add({ targets: hurt, fillAlpha: 0, duration: 380 });
        this.tweens.add({ targets: z, alpha: 0, duration: 260 });
        if (this.hits > DODGE.maxHits) {
          label(done);
          return this.time.delayedCall(260, () => this.finish(false));
        }
        done++;
      }
      label(done);
      this.time.delayedCall(DODGE.gap * 1000, next);
    };

    this.tick = (dt) => {
      if (!cur) return;
      t += dt;
      const p = Math.min(1, t / lungeTime);
      const path0 = path(cur);
      // 先慢後快：最後一段猛撲到臉上
      const k = p * p;
      const bob = Math.sin(t * 22) * view.h * 0.012 * (1 - p);
      z.setPosition(Phaser.Math.Linear(path0.x0, path0.x1, k), Phaser.Math.Linear(path0.y0, path0.y1, k) + bob);
      z.setScale(Phaser.Math.Linear(sFar(), sNear(), k));
      z.setAngle(path0.a * k);
      z.setAlpha(Math.min(1, p / 0.15));
      if (p > DODGE.warnAt) {
        const w = (p - DODGE.warnAt) / (1 - DODGE.warnAt);
        warn.setFillStyle(0xff1a1a, (0.12 + 0.22 * w) * (Math.floor(t * 12) % 2 ? 1 : 0.6));
      }
      if (p >= 1) resolve(false);
    };

    const press = (d: DodgeDir) => {
      if (!this.live || !cur) return;
      if (t / lungeTime < DODGE.tellAt) return;
      resolve(d === DODGE_ANSWER[cur]);
    };

    // 鍵盤
    const kb = this.input.keyboard;
    const bind: [string, DodgeDir][] = [
      ['LEFT', 'left'], ['A', 'left'], ['RIGHT', 'right'], ['D', 'right'], ['DOWN', 'down'], ['S', 'down'],
    ];
    for (const [key, d] of bind) kb?.on(`keydown-${key}`, () => press(d));
    // 觸控：三顆大按鈕（左閃／蹲下／右閃）
    const btns: [DodgeDir, string][] = [['left', '← 左閃'], ['down', '↓ 蹲下'], ['right', '右閃 →']];
    const bw = Math.min(110, (PW - 32) / 3 - 6);
    btns.forEach(([d, text], i) => {
      const x = PX + PW / 2 + (i - 1) * (bw + 8);
      const b = this.add.rectangle(x, btnY + btnH / 2, bw, btnH, 0x1c2029).setStrokeStyle(1, 0xffffff, 0.5).setDepth(105);
      pixelText(this, x, btnY + btnH / 2, text, 9, '#e6e6e6').setOrigin(0.5).setDepth(106);
      b.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        b.setFillStyle(0x3a4250);
        this.time.delayedCall(90, () => b.setFillStyle(0x1c2029));
        press(d);
      });
    });
    // 觸控：在畫面上滑動也行（往左滑＝左閃、往下滑＝蹲）
    let sw: { x: number; y: number } | null = null;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      sw = over.length === 0 ? toLogical(p.x, p.y) : null;
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (!sw) return;
      const up = toLogical(p.x, p.y);
      const dx = up.x - sw.x;
      const dy = up.y - sw.y;
      sw = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
      if (Math.abs(dx) >= Math.abs(dy)) press(dx < 0 ? 'left' : 'right');
      else if (dy > 0) press('down');
    });

    label(0);
    hint.setAlpha(0.85);
    // 漫畫模式要等動作格揭開才開始撲
    const start = () => (this.live ? next() : this.time.delayedCall(100, start));
    this.time.delayedCall(comic ? 100 : 450, start);
  }

  private flash(o: Phaser.GameObjects.Rectangle, color: number): void {
    const f = this.add.rectangle(o.x, o.y, o.width, o.height, color, 1).setOrigin(0).setDepth(103);
    this.tweens.add({ targets: f, alpha: 0, scaleY: 2, duration: 200, onComplete: () => f.destroy() });
  }

  /** 評等：時機條沒失誤、閃避沒被撲中、方向鍵剩一半左右的時間 = 大成功 */
  private gradeOf(ok: boolean): QteGrade {
    if (!ok) return 'fail';
    const kind = this.data0.spec.kind;
    if (kind === 'timing') return this.misses === 0 ? 'great' : 'ok';
    if (kind === 'dodge') return this.hits === 0 ? 'great' : 'ok';
    const left = this.timeLeft / Math.max(0.01, this.totalTime);
    return left > 0.45 ? 'great' : 'ok';
  }

  private finish(ok: boolean): void {
    if (this.done) return;
    this.done = true;
    const grade = this.gradeOf(ok);
    AudioManager.play(grade === 'fail' ? 'player_hurt' : grade === 'great' ? 'stinger_win' : 'ui_confirm');
    if (grade === 'fail') rumble(160, 0.8);
    if (this.comic) {
      // 動作格上的元件淡掉，結果格滑進來
      for (const o of this.children.list) {
        const go = o as Phaser.GameObjects.GameObject & { depth: number };
        if (go.depth >= 100) this.tweens.add({ targets: go, alpha: 0, duration: 200 });
      }
      this.grade = grade;
      this.time.delayedCall(220, () => this.resolveQte?.(grade));
      return;
    }
    const g = GRADE_LABEL[grade];
    const t = pixelText(this, GAME_WIDTH / 2, this.PY + this.PH / 2, g.text, 18, g.color).setOrigin(0.5).setStroke('#000000', 4);
    t.setDepth(110).setScale(0.6);
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.easeOut' });
    this.time.delayedCall(700, () => this.close(grade));
  }

  private close(grade: QteGrade): void {
    const cb = this.data0.onDone;
    this.scene.stop();
    cb(grade);
  }
}
