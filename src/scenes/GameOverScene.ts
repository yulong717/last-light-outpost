import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { GameState } from '../state/GameState';
import { pixelText } from '../utils/text';
import { AudioManager } from '../audio/AudioManager';

export interface GameOverData {
  survived: boolean;
  kills: number;
  headshots: number;
  /** 這一夜賺到的廢料（擊殺＋守夜獎勵＋拾荒－維護費） */
  scrapEarned?: number;
  /** 明細：擊殺廢料（同夜遞減後） */
  scrapFromKills?: number;
  /** 明細：守夜獎勵（掛鉤路障完整度） */
  nightBonus?: number;
  /** 路障平均完整度 0..1 */
  barricadeIntegrity?: number;
  /** 明細：建築維護費 */
  upkeep?: number;
  /** 天亮後附近撿拾入帳的廢料（新的一天在 finish 時就開好了） */
  salvage?: number;
}

/** 撐過一夜：結算停留這麼久後自動回路線圖（點擊可提早出發） */
const DAWN_AUTO_MS = 3200;

export class GameOverScene extends Phaser.Scene {
  constructor() {
    super('GameOver');
  }

  create(data: GameOverData): void {
    const cx = GAME_WIDTH / 2;
    this.add.rectangle(cx, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.75);
    // 撐過的那一夜是 day - 1（finish 時已經把天數加一）
    const night = GameState.data.day - 1;
    pixelText(this, cx, 106, data.survived ? `天亮了，你撐過了第 ${night} 夜` : '你倒在了霧裡', 16, data.survived ? '#f5d76e' : '#ff6b6b').setOrigin(0.5);
    pixelText(this, cx, 160, `擊殺 ${data.kills}　爆頭 ${data.headshots}`, 10).setOrigin(0.5);
    if (data.survived) {
      pixelText(this, cx, 184, `賺到廢料 ${data.scrapEarned ?? 0}　附近撿拾 +${data.salvage ?? 0}　現有 ${GameState.data.scrap}`, 10, '#f5d76e').setOrigin(0.5);
      const pct = Math.round((data.barricadeIntegrity ?? 1) * 100);
      const other = (data.scrapEarned ?? 0) - (data.scrapFromKills ?? 0) - (data.nightBonus ?? 0) + (data.upkeep ?? 0);
      pixelText(
        this,
        cx,
        204,
        `擊殺 +${data.scrapFromKills ?? 0}（同夜遞減）　守夜獎勵 +${data.nightBonus ?? 0}（路障完整度 ${pct}%）${other > 0 ? `　拾荒 +${other}` : ''}　維護費 -${data.upkeep ?? 0}`,
        8,
        '#c8c8c8',
      ).setOrigin(0.5);
    }
    let gone = false;
    const leave = (fn: () => void): void => {
      if (gone) return;
      gone = true;
      fn();
    };
    if (data.survived) {
      const again = pixelText(this, cx, 266, `第 ${GameState.data.day} 天，準備出發…（點擊立刻出發）`, 10, '#ffffff').setOrigin(0.5);
      this.tweens.add({ targets: again, alpha: 0.3, duration: 700, yoyo: true, repeat: -1 });
      const next = (): void =>
        leave(() => {
          // 撐過一夜：直接回路線圖開始新的一天（要布置據點就在路線圖上選「在這裡過夜」）
          AudioManager.ui('confirm');
          this.cameras.main.fadeOut(300, 0, 0, 0);
          this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('ExploreMap'));
        });
      this.time.delayedCall(500, () => {
        this.input.once('pointerdown', next);
        this.input.keyboard?.once('keydown-SPACE', next);
      });
      this.time.delayedCall(DAWN_AUTO_MS, next);
      return;
    }
    // 死亡：重打今晚（還原入夜前快照，回到白天布置重新準備）或回標題（存檔仍停在入夜前，繼續遊戲也能重打）
    const canRetry = !!GameState.data.nightSnapshot;
    pixelText(this, cx, 196, canRetry ? `第 ${GameState.data.day} 天夜裡倒下了。回到入夜前，重新布置再守一次？` : '這一夜沒有留下存檔。', 9, '#c8c8c8').setOrigin(0.5);
    const retry = (): void =>
      leave(() => {
        if (!GameState.restoreNightSnapshot()) return this.scene.start('Menu');
        AudioManager.ui('confirm');
        this.cameras.main.fadeOut(300, 0, 0, 0);
        this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Defense', {}));
      });
    const toMenu = (): void =>
      leave(() => {
        AudioManager.ui('back');
        this.scene.start('Menu');
      });
    const button = (x: number, label: string, fn: () => void, fill: number) => {
      const bg = this.add.rectangle(x, 244, 190, 30, fill, 0.92).setStrokeStyle(1, 0xf5d76e, 0.7).setInteractive({ useHandCursor: true });
      pixelText(this, x, 244, label, 11, '#ffffff').setOrigin(0.5);
      // 延後半秒才接點擊，避免死亡那一下的點擊直接觸發
      this.time.delayedCall(500, () => bg.on('pointerdown', fn));
    };
    if (canRetry) {
      button(cx - 104, '重打今晚（R）', retry, 0x2e4a2a);
      button(cx + 104, '回到標題', toMenu, 0x3a2a22);
      this.input.keyboard?.once('keydown-R', retry);
    } else {
      button(cx, '回到標題', toMenu, 0x3a2a22);
    }
  }
}
