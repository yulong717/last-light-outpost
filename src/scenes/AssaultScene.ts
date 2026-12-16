import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { AudioManager } from '../audio/AudioManager';
import { storyComic } from '../comic/storyComic';
import { ASSAULT_INTRO, ASSAULT_SEGMENTS } from '../data/assault';
import { makeCrewMember } from '../data/companions';
import { getZone } from '../data/explore';
import { Expedition } from '../explore/Expedition';
import { GameState } from '../state/GameState';
import { pixelText } from '../utils/text';
import type { ExploreFieldData, FieldResult } from './ExploreFieldScene';
import { playComic } from './ComicScene';

export interface AssaultData {
  /** 第幾段（src/data/assault.ts 的 ASSAULT_SEGMENTS） */
  segment?: number;
  /** 開場先播馬克篇序章漫畫 */
  intro?: boolean;
}

/** 開新馬克篇（選篇卡、好運姐篇會合結尾共用）：特種兵起始裝備＋固定小隊，立刻存檔 */
export function startMarkCampaign(from: Phaser.Scene): void {
  GameState.reset('soldier');
  GameState.save();
  from.cameras.main.fadeOut(400, 0, 0, 0);
  from.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () =>
    from.scene.start('Assault', { segment: 0, intro: true } satisfies AssaultData),
  );
}

/**
 * 馬克篇「進攻模式」骨架（docs/CAMPAIGNS.md §3）：一條街區三段，由左往右推進。
 * 流程：前進基地（簡報＋補給）→ ExploreField 推進／清剿段 → 下一段前進基地 → 霧巢清剿 → 結算。
 * 小隊固定兩名隊員跟著打（G 指令跟上／守住，見 exploreField/update.ts）；馬克技能是既有的戰術擊倒（C）。
 * 存檔落點是每一段的開頭（resume.segment），倒下回這一段的前進基地重打。
 */
export class AssaultScene extends Phaser.Scene {
  private segment = 0;
  private kills = 0;
  private startedAt = 0;

  constructor() {
    super('Assault');
  }

  create(data: AssaultData = {}): void {
    this.segment = Phaser.Math.Clamp(data.segment ?? 0, 0, ASSAULT_SEGMENTS.length - 1);
    this.kills = 0;
    this.startedAt = this.time.now;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x0b0e12).setOrigin(0);
    AudioManager.setMood('night');
    if (data.intro) {
      playComic(this, {
        script: storyComic({ id: 'assault_intro', ...ASSAULT_INTRO, hero: 'soldier', zone: 'downtown' }),
        onDone: () => this.showBase(),
      });
    } else this.showBase();
  }

  /** 固定小隊：射手＋醫護（名字固定，種子固定，每次進來都是同一隊人） */
  private squad() {
    return [
      makeCrewMember('mark-shooter', 'shooter', 20261216, [], '阿哲'),
      makeCrewMember('mark-medic', 'medic', 20261217, ['阿哲'], '小芬'),
    ];
  }

  /** 前進基地：簡報、補給說明，點一下出發；同時把存檔落點推進到這一段 */
  private showBase(note?: string): void {
    GameState.setResume({ scene: 'assault', segment: this.segment });
    GameState.save();
    const seg = ASSAULT_SEGMENTS[this.segment];
    const cx = GAME_WIDTH / 2;
    const objs: Phaser.GameObjects.GameObject[] = [];
    objs.push(pixelText(this, cx, 74, `馬克篇・進攻　${this.segment + 1}／${ASSAULT_SEGMENTS.length}`, 10, '#9aa3ad').setOrigin(0.5));
    objs.push(pixelText(this, cx, 104, seg.name, 22, '#f5d76e').setOrigin(0.5).setStroke('#000000', 4));
    objs.push(
      pixelText(this, cx, 142, seg.brief, 9, '#e8e0c8').setOrigin(0.5).setWordWrapWidth(440, true).setAlign('center').setLineSpacing(4),
    );
    const a = GameState.data.armory;
    objs.push(
      pixelText(this, cx, 196, `小隊：馬克（戰術擊倒 C）・阿哲（射手）・小芬（醫護）　G：跟上／守住這裡`, 8, '#c8d0d8').setOrigin(0.5),
      pixelText(this, cx, 216, `5.56 備彈 ${a.ammo['556']} 發・醫療包 ${GameState.data.supplies.medkit} 個（H 使用）`, 8, '#c8d0d8').setOrigin(0.5),
    );
    if (note) objs.push(pixelText(this, cx, 244, note, 9, '#ff8a80').setOrigin(0.5));
    const hint = pixelText(this, cx, GAME_HEIGHT - 44, '點一下或按空白鍵出發', 10, '#ffffff').setOrigin(0.5);
    this.tweens.add({ targets: hint, alpha: 0.35, duration: 700, yoyo: true, repeat: -1 });
    objs.push(hint);
    let gone = false;
    const go = () => {
      if (gone) return;
      gone = true;
      this.input.keyboard?.off('keydown-SPACE', go);
      objs.forEach((o) => o.destroy());
      this.playSegment();
    };
    this.time.delayedCall(300, () => {
      if (gone) return;
      this.input.once('pointerdown', go);
      this.input.keyboard?.on('keydown-SPACE', go);
    });
  }

  private playSegment(): void {
    const seg = ASSAULT_SEGMENTS[this.segment];
    // 借用探索的一趟（隊員血量、物資袋、噪音）：固定小隊跟著打
    Expedition.current = new Expedition(getZone(seg.zone)!, this.squad());
    const data: ExploreFieldData = {
      spec: seg.spec,
      eventId: seg.eventId,
      onDone: (r) => this.segmentDone(r),
    };
    this.scene.sleep();
    this.scene.launch('ExploreField', data);
    this.scene.bringToTop('ExploreField');
  }

  private segmentDone(r: FieldResult): void {
    this.scene.wake();
    this.cameras.main.fadeIn(200, 0, 0, 0);
    this.kills += r.kills;
    const exp = Expedition.current;
    if (exp) GameState.addLoot(exp.bag);
    Expedition.current = null;
    if (r.result === 'down' || r.result === 'failed') {
      return this.showBase('小隊被打退了……退回前進基地，重新整備再攻一次');
    }
    if (this.segment >= ASSAULT_SEGMENTS.length - 1) return this.victory();
    // 拿下據點＝前進基地：補給彈藥、醫療包，隊員在基地休整（下一段滿血上場）
    this.segment++;
    GameState.addLoot({ ammo: { '556': 60 }, supplies: { medkit: 1 } });
    GameState.setResume({ scene: 'assault', segment: this.segment });
    GameState.save();
    AudioManager.play('stinger_win');
    this.showBase('據點拿下了！補給送到：5.56 子彈＋60、醫療包＋1');
  }

  /** 霧巢清剿完成：結算（骨架版一關），清存檔，回標題或再攻一次 */
  private victory(): void {
    GameState.clearSave();
    AudioManager.play('stinger_win');
    const cx = GAME_WIDTH / 2;
    const secs = Math.max(1, Math.round((this.time.now - this.startedAt) / 1000));
    const objs: Phaser.GameObjects.GameObject[] = [
      pixelText(this, cx, 110, '霧巢摧毀，街區奪回', 20, '#9ad17a').setOrigin(0.5).setStroke('#000000', 4),
      pixelText(this, cx, 148, `打倒霧屍 ${this.kills} 隻・用時 ${Math.floor(secs / 60)} 分 ${secs % 60} 秒`, 10, '#d8d8d8').setOrigin(0.5),
      pixelText(this, cx, 178, '馬克篇進攻模式（骨架版一關）完成', 9, '#f5d76e').setOrigin(0.5),
      pixelText(this, cx, 200, '霧還在往下一條街漫。下一條街區，之後再打。', 8, '#9aa3ad').setOrigin(0.5),
    ];
    const btn = (x: number, label: string, fn: () => void) => {
      const bg = this.add.rectangle(x, 256, 180, 30, 0x2e4a2a, 0.92).setStrokeStyle(1, 0xf5d76e, 0.7).setInteractive({ useHandCursor: true });
      const t = pixelText(this, x, 256, label, 11, '#ffffff').setOrigin(0.5);
      bg.on('pointerdown', fn);
      objs.push(bg, t);
    };
    btn(cx - 100, '再攻一次', () => startMarkCampaign(this));
    btn(cx + 100, '回到標題', () => {
      this.cameras.main.fadeOut(400, 0, 0, 0);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Menu'));
    });
  }
}
