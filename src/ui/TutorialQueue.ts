import Phaser from 'phaser';
import { GAME_WIDTH } from '../config';
import { GameState, carriedGuns } from '../state/GameState';
import { GameEvents } from '../systems/GameEvents';
import { Announcer } from './Announcer';
import { drawPanel } from './theme';
import { pixelText } from '../utils/text';

/**
 * 教學提示佇列（P0 第 7 項）：一次只顯示一件事，玩家做到（until 動作）才消失、
 * 進下一條，不再多層提示同時跳又自動消失。沒有 until 的純資訊提示，
 * 等玩家移動一小段（或最長 MAX_MS）才退場，免得卡住佇列。
 * 操作全表隨時可在暫停畫面的「操作一覽」重看。
 */

export type TutorialAction =
  | 'move'
  | 'swing'
  | 'shoot'
  | 'reload'
  | 'interact'
  | 'hide'
  | 'light'
  | 'takedown'
  | 'flashlight';

export interface TutorialItem {
  id: string;
  text: string;
  /** 做到這個動作才消失；省略＝移動一小段後消失 */
  until?: TutorialAction;
}

const MAX_MS = 12000;
const MOVE_PX = 42;

const registry = new WeakMap<Phaser.Scene, TutorialQueue>();

export class TutorialQueue {
  private queue: TutorialItem[] = [];
  private seen = new Set<string>();
  private current?: TutorialItem;
  private box?: Phaser.GameObjects.Container;
  private shownAt = 0;
  private startX: number | null = null;
  private playerX: () => number = () => 0;

  /** busScene：動作事件發在哪個場景（夜晚防守的事件在 Defense、提示畫在 UI） */
  static of(scene: Phaser.Scene, busScene: Phaser.Scene = scene): TutorialQueue {
    let q = registry.get(scene);
    if (!q) {
      q = new TutorialQueue(scene, busScene);
      registry.set(scene, q);
      scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => registry.delete(scene));
    }
    return q;
  }

  private constructor(
    private scene: Phaser.Scene,
    busScene: Phaser.Scene,
  ) {
    const bus = GameEvents.of(busScene);
    bus.on('player:melee-swing', () => this.notify('swing'));
    bus.on('player:shoot', () => this.notify('shoot'));
    bus.on('player:reload-start', () => this.notify('reload'));
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick, this);
    });
  }

  /** 移動判定用的主角 x（宿主場景 create 時綁一次） */
  bindPlayerX(fn: () => number): void {
    this.playerX = fn;
  }

  enqueue(item: TutorialItem): void {
    if (this.seen.has(item.id) || this.current?.id === item.id || this.queue.some((q) => q.id === item.id)) return;
    this.queue.push(item);
    if (!this.current) this.next();
  }

  /** 玩家做了某個動作：目前這條的 until 對上就完成、進下一條 */
  notify(action: TutorialAction): void {
    if (this.current?.until === action) this.complete();
  }

  private tick(): void {
    if (!this.current) return;
    const now = performance.now(); // scene.time.now 在 create 當下可能是 0，不能拿來算停留時間
    if (this.startX === null) this.startX = this.playerX();
    const moved = Math.abs(this.playerX() - this.startX) >= MOVE_PX;
    if (!this.current.until && moved && now - this.shownAt > 1200) this.complete();
    else if (this.current.until === 'move' && moved) this.complete();
    else if (now - this.shownAt > MAX_MS) this.complete();
  }

  private complete(): void {
    if (this.current) this.seen.add(this.current.id);
    this.current = undefined;
    this.box?.destroy(true);
    this.box = undefined;
    this.next();
    // 教學框收掉後，劇情字堆疊回到原本的頂端
    if (!this.current) Announcer.of(this.scene).setTop(56);
  }

  private next(): void {
    const item = this.queue.shift();
    if (!item) return;
    this.current = item;
    this.shownAt = performance.now();
    this.startX = null;
    const s = this.scene;
    const text = pixelText(s, 0, 0, item.text, 9, '#fff3c4').setOrigin(0.5, 0).setWordWrapWidth(430, true).setAlign('center');
    const w = Math.min(460, Math.max(220, text.width + 28));
    const h = text.height + 16;
    const g = s.add.graphics();
    drawPanel(g, -w / 2, 0, w, h, { tone: 'amber', alpha: 0.88 });
    text.y = 8;
    const total = this.queue.length + 1;
    const dots = total > 1 ? pixelText(s, w / 2 - 8, 3, `+${this.queue.length}`, 7, '#9aa3ad').setOrigin(1, 0) : null;
    this.box = s.add
      .container(GAME_WIDTH / 2, 30, dots ? [g, text, dots] : [g, text])
      .setScrollFactor(0)
      .setDepth(210)
      .setAlpha(0);
    // 劇情字（Announcer）排在教學框下方，不被教學框壓住
    Announcer.of(s).setTop(30 + h + 6);
    s.tweens.add({ targets: this.box, alpha: 1, duration: 180 });
  }
}

/**
 * 第一次拿槍（阿凱／好運姐兩篇）：一次性瞄準→換彈提示，旗標存 GameState 不重複跳。
 * 呼叫端：ExploreField／UIScene create（身上有槍時）、好運姐撿到槍的當下。
 */
export function maybeFirstGunHint(scene: Phaser.Scene, busScene: Phaser.Scene = scene): void {
  const st = GameState.data;
  if (st.flags.gunHintSeen) return;
  if (st.hero !== 'student' && st.hero !== 'lucky') return;
  if (carriedGuns(st.armory).length === 0) return;
  st.flags.gunHintSeen = true;
  GameState.save();
  const touch = scene.sys.game.device.input.touch;
  const q = TutorialQueue.of(scene, busScene);
  q.enqueue({
    id: 'first-gun-aim',
    text: touch ? '拿到槍了：手指點住右半邊畫面瞄準射擊，瞄頭打得更痛' : '拿到槍了：滑鼠瞄準、左鍵射擊，瞄頭打得更痛',
    until: 'shoot',
  });
  q.enqueue({
    id: 'first-gun-reload',
    text: touch ? '子彈有限：按右下「換彈」補滿彈匣（打空也會自動換）' : '子彈有限：按 R 換彈補滿彈匣（打空也會自動換）',
    until: 'reload',
  });
}
