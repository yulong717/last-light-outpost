import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { AudioManager, type AudioSettings } from '../audio/AudioManager';
import { pixelText } from '../utils/text';
import { ControlSettings } from '../state/ControlSettings';
import { GameState } from '../state/GameState';
import type { PrologueData } from './PrologueScene';
import { ensureMenuBackdrop } from '../art/IllustrationArt';
import { ensureHeroTexture, heroBuild } from '../art/HeroArt';
import { HERO_ORDER } from '../data/heroes';
import { ILLUS_ASSETS } from '../art/illusAssets';
import { openCampaignPick } from './menu/campaignPick';
import { startMarkCampaign } from './AssaultScene';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create(): void {
    const cx = GAME_WIDTH / 2;
    // 標題插畫：夜裡的據點、亮著的燈、霧裡走來的屍群，三位主角站在牆前（src/art/IllustrationArt.ts）
    this.add.image(0, 0, ensureMenuBackdrop(this)).setOrigin(0).setScale(2);
    // 新風格主視覺（public/assets/sprites/illus/illus_menu.png）自己畫了阿凱，就不再疊舊的三位主角
    const newArt = ILLUS_ASSETS.includes('illus_menu');
    if (!newArt) HERO_ORDER.forEach((id, i) => {
      const key = ensureHeroTexture(this, id);
      if (!key) return;
      const b = heroBuild(id);
      const x = 150 + i * 50;
      const y = 326 + (i % 2) * 6;
      this.add.ellipse(x, y - 1, 30, 5, 0x000000, 0.55);
      const img = this.add.image(x, y, key, 0).setOrigin(0.5, 1).setScale(b.w, b.h);
      this.tweens.add({ targets: img, scaleY: b.h * 1.02, duration: 900 + i * 130, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    });
    // 文字底下壓一條暗帶，插畫上也讀得清楚
    const band = this.add.graphics();
    band.fillStyle(0x000000, newArt ? 0.15 : 0.4).fillRect(0, 60, GAME_WIDTH, 108);
    band.fillStyle(0x000000, 0.2).fillRect(0, 56, GAME_WIDTH, 4).fillRect(0, 168, GAME_WIDTH, 4);
    band.fillStyle(0x000000, 0.5).fillRect(0, GAME_HEIGHT - 30, GAME_WIDTH, 30);
    // 標題底框（透明底，字仍由程式畫）
    if (ILLUS_ASSETS.includes('illus_logo')) this.add.image(cx, 104, 'illus_logo').setScale(2);
    pixelText(this, cx + 2, 94, '殘光據點', 24, '#3a1a0a').setOrigin(0.5);
    pixelText(this, cx, 92, '殘光據點', 24, '#f5d76e').setOrigin(0.5);
    pixelText(this, cx, 130, 'LAST LIGHT OUTPOST', 8, '#c8b88a').setOrigin(0.5);

    const touch = this.sys.game.device.input.touch;
    // 只放通用操作：各篇章的操作不同（阿凱序章揮棒、好運姐潛行…），進遊戲後看暫停的操作一覽
    const hint = touch
      ? '左下搖桿移動　右上 ❚❚ 暫停・操作一覽'
      : 'A／D 或方向鍵移動　Esc 暫停・操作一覽　M 靜音';
    // 操作說明壓在據點火焰正前方：加一條半透明暗底，字不被火光吃掉
    this.add.rectangle(cx, 154, 300, 16, 0x05070a, 0.62).setStrokeStyle(1, 0xf5d76e, 0.25);
    pixelText(this, cx, 154, hint, 8, '#e8e8e8').setOrigin(0.5).setStroke('#000000', 3);

    AudioManager.setMood('menu');
    this.buildVolumeControls();

    // 有存檔：繼續／開新遊戲兩顆按鈕（開新遊戲先問覆蓋）；沒存檔：點畫面開始選篇章
    const save = GameState.peekSave();
    let started = false;
    let picking = false;
    let confirming = false;
    const menuButtons: Phaser.GameObjects.GameObject[] = [];
    const setMenuVisible = (v: boolean) => menuButtons.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(v));

    const pickCampaign = () => {
      if (started || picking) return;
      picking = true;
      AudioManager.ui('confirm');
      setMenuVisible(false);
      openCampaignPick(
        this,
        (id) => {
          started = true;
          if (id === 'lucky') this.newLuckyGame();
          else if (id === 'mark') startMarkCampaign(this);
          else this.newGame();
        },
        () => {
          picking = false;
          setMenuVisible(true);
        },
      );
    };
    const goNew = () => {
      if (started || picking || confirming) return;
      if (!save) return pickCampaign();
      confirming = true;
      AudioManager.ui('tap');
      setMenuVisible(false);
      this.confirmOverwrite(save, () => {
        confirming = false;
        pickCampaign();
      }, () => {
        confirming = false;
        setMenuVisible(true);
      });
    };
    const goContinue = () => {
      if (started || picking || confirming || !save) return;
      started = true;
      AudioManager.ui('confirm');
      this.continueGame();
    };

    if (save) {
      const summary = save.campaign === 'lucky'
        ? `好運姐篇・${save.chapterTitle}`
        : save.campaign === 'mark'
          ? `馬克篇・${save.chapterTitle}`
          : `阿凱篇・第 ${save.day} 天・${save.chapterTitle}`;
      const where = { prologue: '序章', exploreMap: '大地圖', defenseDay: '據點布置', interior: '室內關卡', assault: '進攻' }[save.resume.scene];
      // 按鈕上移到據點牆面區，不蓋住畫面下方中央的阿凱（頭頂約 y=272）
      menuButtons.push(...this.menuButton(cx, 214, 280, 28, '繼續遊戲', goContinue, 0x2e4a2a));
      menuButtons.push(pixelText(this, cx, 236, `${summary}（${where}）`, 8, '#c8c8c8').setOrigin(0.5).setStroke('#000000', 3));
      menuButtons.push(...this.menuButton(cx, 256, 180, 20, '開新遊戲', goNew, 0x3a2a22));
      this.input.keyboard?.on('keydown-SPACE', goContinue);
      this.input.keyboard?.on('keydown-ENTER', goContinue);
      this.input.keyboard?.on('keydown-N', goNew);
    } else {
      const start = pixelText(this, cx, GAME_HEIGHT - 15, touch ? '點擊開始' : '點擊或按空白鍵開始', 10, '#ffffff').setOrigin(0.5);
      this.tweens.add({ targets: start, alpha: 0.3, duration: 700, yoyo: true, repeat: -1 });
      menuButtons.push(start);
      // 點到音量按鈕時不要開始遊戲
      this.input.on('pointerdown', (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        if (over.length === 0) goNew();
      });
      this.input.keyboard?.on('keydown-SPACE', goNew);
      this.input.keyboard?.on('keydown-ENTER', goNew);
    }
    // 霧屍圖鑑：看各職業的外觀、能力，點擊測試護甲
    pixelText(this, 16, GAME_HEIGHT - 16, 'B　霧屍圖鑑', 8, '#9aa3ad').setOrigin(0, 1);
    this.input.keyboard?.on('keydown-B', () => {
      if (started || picking || confirming) return;
      started = true;
      this.scene.start('Bestiary');
    });
  }

  /** 主選單按鈕：底框＋文字，回傳物件讓呼叫端能一起隱藏 */
  private menuButton(x: number, y: number, w: number, h: number, label: string, fn: () => void, fill: number): Phaser.GameObjects.GameObject[] {
    const bg = this.add.rectangle(x, y, w, h, fill, 0.92).setStrokeStyle(1, 0xf5d76e, 0.7).setInteractive({ useHandCursor: true });
    const text = pixelText(this, x, y, label, 11, '#ffffff').setOrigin(0.5);
    bg.on('pointerdown', fn);
    bg.on('pointerover', () => bg.setFillStyle(fill, 1).setStrokeStyle(2, 0xf5d76e, 1));
    bg.on('pointerout', () => bg.setFillStyle(fill, 0.92).setStrokeStyle(1, 0xf5d76e, 0.7));
    return [bg, text];
  }

  /** 開新遊戲覆蓋確認：顯示現有存檔進度，確定才進選篇章 */
  private confirmOverwrite(save: NonNullable<ReturnType<typeof GameState.peekSave>>, onYes: () => void, onNo: () => void): void {
    const cx = GAME_WIDTH / 2;
    const objs: Phaser.GameObjects.GameObject[] = [];
    let done = false;
    const close = (yes: boolean) => {
      if (done) return;
      done = true;
      this.input.keyboard?.off('keydown-ESC', cancel);
      objs.forEach((o) => o.destroy());
      if (yes) onYes();
      else onNo();
    };
    const cancel = () => close(false);
    objs.push(this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070a, 0.88).setOrigin(0).setDepth(210).setInteractive());
    objs.push(this.add.rectangle(cx, 180, 380, 150, 0x13161d, 0.98).setStrokeStyle(1, 0xf5d76e, 0.7).setDepth(211));
    objs.push(pixelText(this, cx, 132, '覆蓋現有存檔？', 14, '#f5d76e').setOrigin(0.5).setDepth(212));
    const summary = save.campaign === 'lucky' ? `好運姐篇・${save.chapterTitle}` : save.campaign === 'mark' ? `馬克篇・${save.chapterTitle}` : `阿凱篇・第 ${save.day} 天・${save.chapterTitle}`;
    objs.push(pixelText(this, cx, 158, `目前進度：${summary}`, 9, '#e8e8e8').setOrigin(0.5).setDepth(212));
    objs.push(pixelText(this, cx, 176, '開新遊戲會刪掉這份進度，無法復原。', 8, '#ffcc80').setOrigin(0.5).setDepth(212));
    const yes = this.menuButton(cx - 92, 216, 164, 28, '覆蓋，開新遊戲', () => close(true), 0x7a2a22);
    const no = this.menuButton(cx + 92, 216, 164, 28, '取消', cancel, 0x2a3a5a);
    for (const o of [...yes, ...no]) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(212);
    objs.push(...yes, ...no);
    this.input.keyboard?.on('keydown-ESC', cancel);
  }

  /** 繼續遊戲：讀檔後依存檔的 resume 落點進對應場景 */
  private continueGame(): void {
    if (!GameState.load()) {
      // 存檔壞了（peek 過得了、load 過不了的極端情況）：重整選單當作沒存檔
      this.scene.restart();
      return;
    }
    const r = GameState.data.resume;
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      if (r.scene === 'prologue') this.scene.start('Prologue', {});
      else if (r.scene === 'defenseDay') this.scene.start('Defense', {});
      else if (r.scene === 'interior') this.scene.start('Interior', { building: r.building ?? 'market', intro: r.intro, title: r.title });
      else if (r.scene === 'assault') this.scene.start('Assault', { segment: r.segment ?? 0 });
      else this.scene.start('ExploreMap');
    });
  }

  /** 好運姐篇：單人、不走路線圖。先播序章劇情，從夜市攤棚（序章）開始，逃出去接第一章彩券行（src/data/interiors.ts，docs/CAMPAIGNS.md §2） */
  private newLuckyGame(): void {
    GameState.reset('lucky');
    // 開局空手：不配槍也沒有刀，槍在關卡裡撿（docs/CAMPAIGNS.md §2.5）
    GameState.stripWeapons();
    // 立刻存檔：覆蓋舊存檔生效，繼續遊戲回到夜市攤棚入口
    GameState.save();
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Interior', { building: 'market', intro: true }));
  }

  /**
   * 開新遊戲：不選角、不選據點，直接以阿凱進入序章（學校＝第一夜）。
   * 其他兩位主角之後在劇情裡會合（見 docs/PROLOGUE.md）。
   * 開發用：網址加 ?floor=N（1～5）可以直接從第 N 層開始。
   */
  private newGame(): void {
    GameState.reset('student');
    // 逃出學校後的第一個落腳處（之後由路線圖決定）
    GameState.data.outpostMap = 'street';
    // 立刻存檔：覆蓋舊存檔生效，繼續遊戲回到序章開頭
    GameState.save();
    const floor = Number(new URLSearchParams(window.location.search).get('floor'));
    const data: PrologueData = floor > 0 ? { from: floor - 1 } : {};
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Prologue', data));
  }

  /** 右下角：音樂／音效音量（0–10），設定會記住 */
  private buildVolumeControls(): void {
    const rows: { key: keyof Pick<AudioSettings, 'music' | 'sfx'>; label: string }[] = [
      { key: 'music', label: '音樂' },
      { key: 'sfx', label: '音效' },
    ];
    const x = GAME_WIDTH - 120;
    rows.forEach((row, i) => {
      const y = 300 + i * 22;
      pixelText(this, x, y, row.label, 8, '#9aa3ad').setOrigin(0, 0.5);
      const value = pixelText(this, x + 70, y, '', 8).setOrigin(0.5);
      const refresh = () => value.setText(`${Math.round(AudioManager.settings[row.key] * 10)}`);
      refresh();
      const btn = (bx: number, label: string, delta: number) => {
        const t = pixelText(this, bx, y, label, 10, '#ffffff').setOrigin(0.5);
        // 觸控友善：點擊範圍比字大
        t.setInteractive(new Phaser.Geom.Rectangle(-6, -6, t.width + 12, t.height + 12), Phaser.Geom.Rectangle.Contains);
        t.on('pointerdown', () => {
          AudioManager.set({ [row.key]: AudioManager.settings[row.key] + delta, muted: false });
          refresh();
          AudioManager.ui('tap');
        });
      };
      btn(x + 48, '◀', -0.1);
      btn(x + 92, '▶', 0.1);
    });

    // 手機自動瞄準：點畫面就鎖定最近的霧屍，按住拖曳改手動（只影響觸控）
    const y = 344;
    pixelText(this, x, y, '自動瞄準', 8, '#9aa3ad').setOrigin(0, 0.5);
    const val = pixelText(this, x + 70, y, '', 8).setOrigin(0.5);
    const refresh = () => val.setText(ControlSettings.prefs.autoAim ? '開' : '關').setColor(ControlSettings.prefs.autoAim ? '#9ad17a' : '#ffffff');
    refresh();
    val.setInteractive(new Phaser.Geom.Rectangle(-40, -8, val.width + 80, val.height + 16), Phaser.Geom.Rectangle.Contains);
    val.on('pointerdown', () => {
      ControlSettings.toggleAutoAim();
      refresh();
      AudioManager.ui('tap');
    });
  }
}
