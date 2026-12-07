import Phaser from 'phaser';
import { GAME_WIDTH } from '../config';
import { pixelText } from '../utils/text';
import { drawPanel, type PanelTone } from './theme';

/**
 * 畫面中央的提示訊息統一由這裡排版：同時跳出好幾則時往下堆疊、不互相覆蓋，
 * 舊的一則消失後其餘往上補位；同時最多顯示 MAX_VISIBLE 則，多的排隊等空位。
 *
 * 防守夜晚有兩個場景會跳字（DefenseScene 的劇情／新威脅、UIScene 的波次橫幅），
 * 所以 of() 會把 Defense 的訊息導到上層的 UI 場景，兩邊共用同一條堆疊。
 */

export interface AnnounceLine {
  text: string;
  size?: number;
  color?: string;
}

export interface AnnounceOpts {
  /** 完整顯示多久（毫秒），不含淡入淡出 */
  hold?: number;
  /** 底板：box 半透明黑框（一般提示），或主題面板的色調（波次、屍潮橫幅） */
  panel?: 'box' | PanelTone;
  /** 面板最小寬度 */
  minWidth?: number;
  /** 同 key 的訊息只留一則：新的取代舊的（例如連續觸發的提示） */
  key?: string;
  /** 第一行放大彈入 */
  pop?: boolean;
  /** 整則閃爍（預警） */
  blink?: boolean;
  /** 插到最上面，不排隊（波次、屍潮這種一定要立刻看到的） */
  urgent?: boolean;
}

interface Item {
  box: Phaser.GameObjects.Container;
  h: number;
  key?: string;
  hold: number;
  urgent: boolean;
  leaving: boolean;
  texts: Phaser.GameObjects.Text[];
  timer?: Phaser.Time.TimerEvent;
  move?: Phaser.Tweens.Tween;
}

const MAX_VISIBLE = 3;
const GAP = 6;
const DEPTH = 110;
const FADE_IN = 180;
const FADE_OUT = 350;

const registry = new WeakMap<Phaser.Scene, Announcer>();

export class Announcer {
  private items: Item[] = [];
  private queue: { lines: AnnounceLine[]; opts: AnnounceOpts }[] = [];
  private top = 56;

  /** 取得場景的訊息堆疊；防守夜晚 UI 場景在跑時改用 UI 場景的那一條 */
  static of(scene: Phaser.Scene): Announcer {
    if (scene.scene.key === 'Defense' && scene.scene.isActive('UI')) scene = scene.scene.get('UI');
    let a = registry.get(scene);
    if (!a) {
      a = new Announcer(scene);
      registry.set(scene, a);
      scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => registry.delete(scene));
    }
    return a;
  }

  private constructor(private scene: Phaser.Scene) {}

  /** 堆疊從這個 y 往下排（例如上方有教學框時往下讓） */
  setTop(y: number): this {
    this.top = y;
    this.layout();
    return this;
  }

  show(lines: AnnounceLine[] | string, opts: AnnounceOpts = {}): void {
    const list = typeof lines === 'string' ? [{ text: lines }] : lines.filter((l) => l.text);
    if (!list.length) return;
    if (opts.key) {
      this.queue = this.queue.filter((q) => q.opts.key !== opts.key);
      for (const it of this.items) if (it.key === opts.key && !it.leaving) this.remove(it, true);
    }
    const shown = this.items.filter((i) => !i.leaving).length;
    if (shown >= MAX_VISIBLE && !opts.urgent) {
      this.queue.push({ lines: list, opts });
      return;
    }
    // 緊急訊息硬插：滿了就讓最舊的一則提早退場
    if (shown >= MAX_VISIBLE) {
      const oldest = this.items.find((i) => !i.leaving && !i.urgent) ?? this.items.find((i) => !i.leaving);
      if (oldest) this.remove(oldest, true);
    }
    this.spawn(list, opts);
  }

  private spawn(lines: AnnounceLine[], opts: AnnounceOpts): void {
    const s = this.scene;
    const box = s.add.container(GAME_WIDTH / 2, 0).setScrollFactor(0).setDepth(DEPTH).setAlpha(0);
    const texts: Phaser.GameObjects.Text[] = [];
    let y = 0;
    for (const l of lines) {
      const t = pixelText(s, 0, y, l.text, l.size ?? 9, l.color ?? '#fff3c4').setOrigin(0.5, 0).setStroke('#000000', 3);
      texts.push(t);
      y += t.height + 1;
    }
    const textH = y - 1;
    const textW = Math.max(...texts.map((t) => t.width));
    let h = textH;
    if (opts.panel) {
      const padX = opts.panel === 'box' ? 10 : 14;
      const padY = opts.panel === 'box' ? 5 : 7;
      const w = Math.max(opts.minWidth ?? 0, Math.ceil(textW) + padX * 2);
      h = Math.ceil(textH) + padY * 2;
      if (opts.panel === 'box') {
        const bg = s.add.rectangle(0, 0, w, h, 0x000000, 0.62).setOrigin(0.5, 0).setStrokeStyle(1, 0xf5d76e, 0.6);
        box.add(bg);
      } else {
        const g = s.add.graphics();
        drawPanel(g, -w / 2, 0, w, h, { tone: opts.panel, alpha: 0.88, hazard: opts.panel === 'danger' });
        box.add(g);
      }
      for (const t of texts) t.y += padY;
    }
    box.add(texts);
    if (opts.pop && texts[0]) {
      texts[0].setScale(1.5);
      s.tweens.add({ targets: texts[0], scale: 1, duration: 240, ease: 'Back.Out' });
    }

    // 緊急訊息插到最上面：還在淡出的直接收掉，免得被往下推的訊息壓到
    if (opts.urgent) for (const it of this.items.filter((i) => i.leaving)) this.finish(it);
    const item: Item = { box, h, key: opts.key, hold: opts.hold ?? 2500, urgent: !!opts.urgent, leaving: false, texts };
    if (opts.urgent) this.items.unshift(item);
    else this.items.push(item);
    this.layout(item);
    s.tweens.add({ targets: box, alpha: 1, duration: FADE_IN });
    if (opts.blink) s.tweens.add({ targets: texts, alpha: 0.3, duration: 260, yoyo: true, repeat: -1, delay: FADE_IN });
    item.timer = s.time.delayedCall(FADE_IN + item.hold, () => this.remove(item));
  }

  /** 退場：淡出後移除，其餘補位；自然到時（pull）才讓排隊的補上 */
  private remove(item: Item, fast = false, pull = !fast): void {
    if (item.leaving) return;
    item.leaving = true;
    item.timer?.remove();
    const s = this.scene;
    item.move?.stop();
    s.tweens.killTweensOf(item.box);
    s.tweens.add({
      targets: item.box,
      alpha: 0,
      duration: fast ? 150 : FADE_OUT,
      onComplete: () => this.finish(item),
    });
    // 排隊的下一則馬上進場（先排在最下面，淡出那則消失後再一起往上補位）
    const next = pull ? this.queue.shift() : undefined;
    if (next) this.spawn(next.lines, next.opts);
  }

  private finish(item: Item): void {
    if (!this.items.includes(item)) return;
    this.items = this.items.filter((i) => i !== item);
    this.scene.tweens.killTweensOf([item.box, ...item.texts]);
    item.box.destroy(true);
    this.layout();
  }

  /** 依序往下排；fresh 是剛建立的那則，直接放到位、不用滑過去 */
  private layout(fresh?: Item): void {
    let y = this.top;
    for (const it of this.items) {
      // 正在淡出的那則留在原地、佔住位置，淡完才讓下面的補上來，不會有字疊在一起
      if (it.leaving) {
        y = Math.max(y, it.box.y + it.h + GAP);
        continue;
      }
      if (it === fresh) it.box.y = y;
      else if (it.box.y !== y) {
        it.move?.stop();
        it.move = this.scene.tweens.add({ targets: it.box, y, duration: 180, ease: 'Quad.Out' });
      }
      y += it.h + GAP;
    }
  }
}
