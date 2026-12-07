import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { GameState } from '../state/GameState';
import { pixelText } from '../utils/text';
import { AudioManager } from '../audio/AudioManager';

export interface GameOverData {
  survived: boolean;
  /** 失敗原因：據點被攻破，或主角倒下 */
  reason?: 'base' | 'player';
  kills: number;
  headshots: number;
  /** 這一夜賺到的廢料 */
  scrapEarned?: number;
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
    pixelText(this, cx, 106, data.survived ? `天亮了，你撐過了第 ${night} 夜` : data.reason === 'player' ? '你倒在了霧裡' : '據點失守', 16, data.survived ? '#f5d76e' : '#ff6b6b').setOrigin(0.5);
    pixelText(this, cx, 160, `擊殺 ${data.kills}　爆頭 ${data.headshots}`, 10).setOrigin(0.5);
    if (data.survived) {
      pixelText(this, cx, 184, `賺到廢料 ${data.scrapEarned ?? 0}　附近撿拾 +${data.salvage ?? 0}　現有 ${GameState.data.scrap}`, 10, '#f5d76e').setOrigin(0.5);
    }
    const again = pixelText(this, cx, 266, data.survived ? `第 ${GameState.data.day} 天，準備出發…（點擊立刻出發）` : '點擊回到標題', 10, '#ffffff').setOrigin(0.5);
    this.tweens.add({ targets: again, alpha: 0.3, duration: 700, yoyo: true, repeat: -1 });
    let gone = false;
    const next = (): void => {
      if (gone) return;
      gone = true;
      if (data.survived) {
        // 撐過一夜：直接回路線圖開始新的一天（要布置據點就在路線圖上選「在這裡過夜」）
        AudioManager.ui('confirm');
        this.cameras.main.fadeOut(300, 0, 0, 0);
        this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('ExploreMap'));
      } else {
        AudioManager.ui('back');
        this.scene.start('Menu');
      }
    };
    this.time.delayedCall(500, () => {
      this.input.once('pointerdown', next);
      this.input.keyboard?.once('keydown-SPACE', next);
    });
    if (data.survived) this.time.delayedCall(DAWN_AUTO_MS, next);
  }
}
