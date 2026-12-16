import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { AudioManager } from '../audio/AudioManager';
import { GameState } from '../state/GameState';
import { registerUIRect } from '../input/InputManager';
import { controlSections, type ControlMode } from '../ui/controls';
import { PAL, drawPlate, ensureUiTextures } from '../ui/theme';
import { pixelText } from '../utils/text';
import { isPortraitNow, watchOrientation } from '../utils/orientation';

/**
 * 共用暫停覆蓋層（P0 第 6 項）：所有玩法場景 Esc／Tab 或觸控右上 ❚❚ 開啟，
 * 手機轉直向自動暫停（轉回橫向不自動恢復，由玩家按「繼續」）。
 *
 * 用法：場景 create() 裡呼叫 installPause(this, { mode, title })。
 * 開啟時把宿主場景 scene.pause()（邏輯／計時／tween 全凍結，dt 本來就 clamp，
 * 恢復不跳幀）並凍結 AudioContext；本場景註冊在 main.ts 清單最後，
 * launch 後仍照守則 bringToTop。
 * 夜晚防守有自己的資訊型暫停畫面（UIScene），不走這裡，但操作一覽共用同一份資料。
 */

export interface PauseOptions {
  /** 操作一覽顯示哪個模式 */
  mode: ControlMode;
  /** 暫停畫面標題（例如「探索」「好運姐篇」） */
  title: string;
  /** 一起暫停的其他場景（例如白天布置時底下的 Defense） */
  alsoPause?: string[];
  /** 現在能不能暫停（例如軍械庫開著時 Esc 先關軍械庫） */
  canPause?: () => boolean;
  /** 回標題前先存檔的自訂動作（預設 GameState.save()） */
  onQuitSave?: () => void;
  /** 暫停按鈕位置（預設右上角；和宿主 HUD 衝突時挪開） */
  buttonAt?: { x: number; y: number };
  /** 不畫觸控暫停按鈕（宿主已有自己的按鈕時） */
  noButton?: boolean;
  /** 暫停按鈕放進這個圖層（Siege 的 HUD 圖層，雙鏡頭才不會畫兩次） */
  buttonLayer?: Phaser.GameObjects.Layer;
}

interface PauseData extends PauseOptions {
  hostKey: string;
  /** 因為轉直向自動暫停：畫面提示轉回橫向 */
  forRotate?: boolean;
}

/** 同一時間只開一層暫停（疊加場景的宿主與小遊戲都裝了 installPause 時擋重複） */
let pauseOpen = false;
/**
 * Esc 同一次 keydown 可能同時觸發宿主與 PauseScene 兩個 handler（順序不定）：
 * 開／關後 250ms 內的反向動作視為同一次按鍵，忽略。
 */
let lastToggleAt = 0;

export function isPauseOpen(): boolean {
  return pauseOpen;
}

/** 在玩法場景安裝暫停：Esc／Tab、觸控 ❚❚ 按鈕、直向自動暫停。場景 shutdown 時自動解除。 */
export function installPause(host: Phaser.Scene, opts: PauseOptions): void {
  const touch = host.sys.game.device.input.touch;
  const open = (forRotate = false) => {
    if (pauseOpen || !host.scene.isActive()) return;
    if (!forRotate && performance.now() - lastToggleAt < 250) return;
    if (opts.canPause && !opts.canPause()) return;
    pauseOpen = true;
    lastToggleAt = performance.now();
    AudioManager.ui('tap');
    AudioManager.setPaused(true);
    host.scene.pause();
    for (const key of opts.alsoPause ?? []) if (host.scene.isActive(key)) host.scene.pause(key);
    host.scene.launch('Pause', { ...opts, hostKey: host.scene.key, forRotate } satisfies PauseData);
    host.scene.bringToTop('Pause');
  };

  const kb = host.input.keyboard;
  kb?.addCapture('TAB');
  const onEsc = () => open();
  const onTab = (e: KeyboardEvent) => {
    e.preventDefault();
    open();
  };
  kb?.on('keydown-ESC', onEsc);
  kb?.on('keydown-TAB', onTab);

  // 觸控暫停按鈕（右上角 ❚❚，和夜晚 HUD 同款）；電腦也畫小的，滑鼠點得到
  const s = touch ? 22 : 16;
  const bx = opts.buttonAt?.x ?? GAME_WIDTH - s - 4;
  const by = opts.buttonAt?.y ?? 4;
  let unregisterRect: (() => void) | undefined;
  if (!opts.noButton) {
    ensureUiTextures(host);
    const g = host.add.graphics().setScrollFactor(0).setDepth(400);
    drawPlate(g, bx, by, s, s, { chamfer: 1 });
    g.fillStyle(0xe8e0d0, 1);
    const bh = Math.round(s * 0.45);
    const bby = by + Math.round((s - bh) / 2);
    g.fillRect(bx + Math.round(s * 0.32), bby, 2, bh).fillRect(bx + Math.round(s * 0.58), bby, 2, bh);
    g.setAlpha(0.7);
    opts.buttonLayer?.add(g);
    if (!touch) {
      const label = pixelText(host, bx - 3, by + s / 2, 'Esc', 7, '#8a8070')
        .setOrigin(1, 0.5)
        .setStroke('#000000', 2)
        .setScrollFactor(0)
        .setDepth(400)
        .setAlpha(0.8);
      opts.buttonLayer?.add(label);
    }
    const hit = host.add.zone(bx - 2, by - 2, s + 4, s + 4).setOrigin(0).setScrollFactor(0).setDepth(401).setInteractive();
    opts.buttonLayer?.add(hit);
    hit.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      open();
    });
    unregisterRect = registerUIRect({ x: bx - 2, y: by - 2, w: s + 4, h: s + 4 });
  }

  // 手機轉直向自動暫停；轉回橫向不自動恢復（PauseScene 裡按「繼續」）
  const stopWatch = watchOrientation((portrait) => {
    host.scale.refresh();
    if (portrait && touch) open(true);
  });
  if (touch && isPortraitNow()) host.time.delayedCall(50, () => open(true));

  host.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    kb?.off('keydown-ESC', onEsc);
    kb?.off('keydown-TAB', onTab);
    kb?.removeCapture('TAB');
    stopWatch();
    unregisterRect?.();
  });
}

/** 回標題：先存檔，再停掉所有玩法場景（宿主、疊加小遊戲、睡著的串場場景）回主選單 */
export function quitToTitle(from: Phaser.Scene, onQuitSave?: () => void): void {
  if (onQuitSave) onQuitSave();
  else GameState.save();
  AudioManager.setPaused(false);
  pauseOpen = false;
  for (const s of from.game.scene.scenes) {
    const key = s.scene.key;
    if (key === 'Menu' || key === 'Boot' || key === from.scene.key) continue;
    if (s.scene.isActive() || s.scene.isPaused() || s.scene.isSleeping()) from.scene.stop(key);
  }
  from.scene.start('Menu');
}

export class PauseScene extends Phaser.Scene {
  private data2!: PauseData;
  private view: 'menu' | 'controls' = 'menu';
  private portrait = false;
  private root?: Phaser.GameObjects.Container;
  private unregister: (() => void)[] = [];

  constructor() {
    super('Pause');
  }

  init(data: PauseData): void {
    this.data2 = data;
    this.view = 'menu';
  }

  create(): void {
    ensureUiTextures(this);
    this.portrait = this.sys.game.device.input.touch && isPortraitNow();
    const stopWatch = watchOrientation((portrait) => {
      this.scale.refresh();
      const now = this.sys.game.device.input.touch && portrait;
      if (now !== this.portrait) {
        this.portrait = now;
        this.render();
      }
    });
    const kb = this.input.keyboard;
    kb?.addCapture('TAB');
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      if (this.view === 'controls') {
        this.view = 'menu';
        this.render();
      } else this.resume();
    };
    kb?.on('keydown-ESC', onKey);
    kb?.on('keydown-TAB', onKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      pauseOpen = false; // 被外部停掉時也解除，免得之後開不了暫停
      kb?.off('keydown-ESC', onKey);
      kb?.off('keydown-TAB', onKey);
      kb?.removeCapture('TAB');
      stopWatch();
      this.unregister.forEach((fn) => fn());
      this.unregister = [];
    });
    this.render();
  }

  private resume(): void {
    if (this.portrait) return; // 直向先轉回橫向，再由玩家按繼續
    if (performance.now() - lastToggleAt < 250) return;
    pauseOpen = false;
    lastToggleAt = performance.now();
    AudioManager.setPaused(false);
    AudioManager.ui('tap');
    const hostKey = this.data2.hostKey;
    this.scene.stop();
    if (this.scene.isPaused(hostKey)) this.scene.resume(hostKey);
    for (const key of this.data2.alsoPause ?? []) if (this.scene.isPaused(key)) this.scene.resume(key);
  }

  private render(): void {
    this.root?.destroy(true);
    this.unregister.forEach((fn) => fn());
    this.unregister = [];
    const touch = this.sys.game.device.input.touch;
    const L = this.add.container(0, 0).setDepth(500);
    this.root = L;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      L.add(o);
      return o;
    };
    const txt = (x: number, y: number, s: string, size = 8, color = '#e8e0d0') => add(pixelText(this, x, y, s, size, color));
    add(this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x08090c, 0.85).setOrigin(0).setInteractive());

    if (this.view === 'controls') {
      this.renderControls(add, txt, touch);
      return;
    }

    const cx = GAME_WIDTH / 2;
    txt(cx, 52, '暫停', 9, '#8a8070').setOrigin(0.5, 0);
    txt(cx, 68, this.data2.title, 16, '#f2ece0').setOrigin(0.5, 0);
    if (this.portrait) txt(cx, 96, '請將手機轉為橫向，再按「繼續」', 10, '#f2c14e').setOrigin(0.5, 0);

    const items: { label: string; sub?: string; act: () => void; accent?: boolean; disabled?: boolean }[] = [
      {
        label: '繼續',
        sub: touch ? undefined : 'Esc',
        act: () => this.resume(),
        accent: true,
        disabled: this.portrait,
      },
      {
        label: '操作一覽',
        act: () => {
          this.view = 'controls';
          this.render();
        },
      },
      {
        label: `音效：${AudioManager.settings.muted ? '關' : '開'}`,
        sub: touch ? undefined : 'M',
        act: () => {
          AudioManager.toggleMute();
          this.render();
        },
      },
      {
        label: '回標題（進度已存）',
        act: () => quitToTitle(this, this.data2.onQuitSave),
      },
    ];
    const w = 200;
    const x = cx - w / 2;
    items.forEach((it, i) => {
      const y = 128 + i * 34;
      const g = add(this.add.graphics());
      drawPlate(g, x, y, w, 26, { accent: it.accent && !it.disabled ? PAL.amber : undefined, fill: it.disabled ? PAL.plateOff : undefined });
      txt(x + 14, y + 13, it.label, 10, it.disabled ? '#6b645c' : '#e8e0d0').setOrigin(0, 0.5);
      if (it.sub) txt(x + w - 12, y + 13, it.sub, 8, '#8a8070').setOrigin(1, 0.5);
      if (!it.disabled) {
        const hit = add(this.add.zone(x, y, w, 26).setOrigin(0).setInteractive({ useHandCursor: true }));
        hit.on('pointerdown', () => it.act());
        this.unregister.push(registerUIRect({ x, y, w, h: 26 }));
      }
    });
  }

  private renderControls(
    add: <T extends Phaser.GameObjects.GameObject>(o: T) => T,
    txt: (x: number, y: number, s: string, size?: number, color?: string) => Phaser.GameObjects.Text,
    touch: boolean,
  ): void {
    const cx = GAME_WIDTH / 2;
    const sections = controlSections(this.data2.mode, touch);
    txt(cx, 26, `操作一覽・${sections[0]?.title ?? ''}`, 14, '#f2ece0').setOrigin(0.5, 0);
    let y = 58;
    for (const sec of sections) {
      for (const [key, action] of sec.rows) {
        txt(cx - 150, y, key, 9, '#f2c14e').setOrigin(0, 0);
        txt(cx - 10, y, action, 9, '#e8e0d0').setOrigin(0, 0);
        y += 19;
      }
    }
    const w = 140;
    const by = GAME_HEIGHT - 44;
    const g = add(this.add.graphics());
    drawPlate(g, cx - w / 2, by, w, 26, { accent: PAL.amber });
    txt(cx, by + 13, touch ? '返回' : '返回（Esc）', 10).setOrigin(0.5);
    const hit = add(this.add.zone(cx - w / 2, by, w, 26).setOrigin(0).setInteractive({ useHandCursor: true }));
    hit.on('pointerdown', () => {
      this.view = 'menu';
      this.render();
    });
    this.unregister.push(registerUIRect({ x: cx - w / 2, y: by, w, h: 26 }));
  }
}
