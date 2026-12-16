import Phaser from 'phaser';
import { preloadAssetPacks } from '../render/assetPacks';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { AudioManager } from '../audio/AudioManager';
import { storyComic } from '../comic/storyComic';
import { getZone } from '../data/explore';
import { PROLOGUES } from '../data/story';
import { INTERIORS, getRoom } from '../data/interiors';
import { Expedition } from '../explore/Expedition';
import { InteriorRun } from '../explore/InteriorRun';
import { GameState } from '../state/GameState';
import { pixelText } from '../utils/text';
import type { ExploreFieldData, FieldResult } from './ExploreFieldScene';
import { playComic } from './ComicScene';
import { drawFloorMap } from './interior/floorMap';
import { startMarkCampaign } from './AssaultScene';

export interface InteriorData {
  /** 哪棟建築（src/data/interiors.ts 的 INTERIORS） */
  building?: string;
  /** 開場先播好運姐篇序章劇情（src/data/story.ts 的 PROLOGUES.lucky） */
  intro?: boolean;
  /** 開場先播章節標題（從上一棟接過來） */
  title?: { title: string; lines: string[]; objective?: string };
}

/**
 * 好運姐篇的室內關卡：一棟建築拆成好幾個房間，房間之間用門、樓梯、通風管相連。
 * 這個場景負責：樓層平面圖轉場 → 開房間（ExploreFieldScene 傳入 room）→ 走出入口換房間 →
 * 倒下回到存檔點 → 從出口逃出去。關卡內容在 src/data/interiors.ts，說明見 docs/INTERIOR.md。
 */
export class InteriorScene extends Phaser.Scene {
  private run!: InteriorRun;

  constructor() {
    super('Interior');
  }

  preload(): void {
    // 好運姐篇：動作影格＋室內房間背景（最大的一包）進章前才載
    preloadAssetPacks(this, ['lucky', 'luckyInterior', 'interiorArt'], '進入好運姐篇…');
  }

  create(data: InteriorData = {}): void {
    const id = data.building && INTERIORS[data.building] ? data.building : 'market';
    // 存檔落點：繼續遊戲回到這棟建築的入口（章節開頭，含開場劇情）
    GameState.setResume({ scene: 'interior', building: id, intro: data.intro, title: data.title });
    GameState.save();
    const run = new InteriorRun(id);
    this.run = run;
    InteriorRun.current = run;
    run.hp = GameState.hero.maxHp;
    run.enter(run.b.start.room, run.b.start.x);
    // 借用探索的一趟（物資袋、手電筒電池、霧屍表）：沒有隊員
    Expedition.current = new Expedition(getZone(run.b.zone)!, []);
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000).setOrigin(0);
    AudioManager.setMood('night');
    const story = data.intro ? { id: 'prologue_lucky', ...PROLOGUES.lucky, hero: 'lucky' as const, objective: run.b.goalText } : data.title ? { id: `chapter_${id}`, ...data.title } : null;
    if (story) playComic(this, { script: storyComic({ ...story, zone: run.b.zone }), onDone: () => this.showMap() });
    else this.showMap();
  }

  /** 平面圖：點一下或等一下就進房間 */
  private showMap(note?: string): void {
    const objs = drawFloorMap(this, this.run, note);
    for (const o of objs) (o as unknown as Phaser.GameObjects.Components.Alpha).setAlpha?.(0);
    this.tweens.add({ targets: objs, alpha: 1, duration: 250 });
    let gone = false;
    const go = () => {
      if (gone) return;
      gone = true;
      this.tweens.add({
        targets: objs,
        alpha: 0,
        duration: 200,
        onComplete: () => {
          objs.forEach((o) => o.destroy());
          this.playRoom();
        },
      });
    };
    this.time.delayedCall(note ? 3200 : 2200, go);
    this.time.delayedCall(300, () => this.input.once('pointerdown', go));
    this.input.keyboard?.once('keydown-SPACE', go);
  }

  private playRoom(): void {
    const run = this.run;
    const room = run.current;
    const data: ExploreFieldData = {
      spec: { mode: 'stealth', goal: 'reach', title: run.hasGoal ? run.b.escapeText : run.b.goalText, zombies: 0, axis: 'single' },
      room: { run, room },
      onDone: (r) => this.roomDone(r),
    };
    this.scene.sleep();
    this.scene.launch('ExploreField', data);
  }

  private roomDone(r: FieldResult): void {
    this.scene.wake();
    this.cameras.main.fadeIn(200, 0, 0, 0);
    const run = this.run;
    if (r.result === 'down') {
      run.restore();
      run.hp = GameState.hero.maxHp;
      return this.showMap('你倒下了……回到上一個存檔點');
    }
    if (r.result === 'exit') return this.escaped();
    const ps = run.current.passages.find((p) => p.id === r.via);
    if (!ps?.to) return this.showMap();
    const target = getRoom(run.b, ps.to.room);
    const arrive = target.passages.find((p) => p.id === ps.to!.via);
    run.enter(target.id, arrive?.x ?? 60);
    this.showMap();
  }

  /** 逃出建築：先把搜到的東西收進倉庫；有下一棟就接過去（序章→彩券行），沒有就接「未完待續」結尾回標題 */
  private escaped(): void {
    const run = this.run;
    const exp = Expedition.current;
    if (exp) GameState.addLoot(exp.bag);
    // 落點先推進到下一棟（轉場中關掉遊戲也直接進下一章）；沒有下一棟＝本篇打完，存檔清掉
    if (run.b.next) {
      GameState.setResume({ scene: 'interior', building: run.b.next, title: run.b.nextTitle });
      GameState.save();
    } else {
      GameState.clearSave();
    }
    Expedition.current = null;
    InteriorRun.current = null;
    AudioManager.play('stinger_win');
    if (run.b.next) return this.toNext(run.b.next);
    // 本篇結尾（第五章三人會合）：先播會合漫畫，再進結算畫面
    if (run.b.ending) {
      playComic(this, {
        script: storyComic({ id: `ending_${run.b.id}`, ...run.b.ending, zone: run.b.zone }),
        onDone: () => this.showEnd(),
      });
      return;
    }
    this.showEnd();
  }

  /** 最後一棟逃出後的結算畫面：未完待續（sequel）或本篇完（ending，可直接接馬克篇） */
  private showEnd(): void {
    const run = this.run;
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const objs: Phaser.GameObjects.GameObject[] = [
      pixelText(this, cx, cy - 60, run.b.doneText, 20, '#9ad17a').setOrigin(0.5).setStroke('#000000', 4),
      pixelText(this, cx, cy - 30, `打倒霧屍 ${run.kills} 隻・拿到 ${run.items.size} 樣關鍵道具`, 9, '#d8d8d8').setOrigin(0.5),
    ];
    // 未完待續：好運姐篇做到哪一章，最後一棟的 sequel 寫下一章（docs/CAMPAIGNS.md §2.6）
    const tail: (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text)[] = [
      this.add.rectangle(cx, cy + 4, 220, 1, 0xd05a8a, 0.6),
      pixelText(this, cx, cy + 26, run.b.ending ? '好運姐篇　完' : '好運姐篇　未完待續', 16, '#f5d76e').setOrigin(0.5).setStroke('#000000', 4),
    ];
    if (run.b.ending) {
      tail.push(pixelText(this, cx, cy + 52, '三人會合。馬克篇（進攻模式）已開放', 9, '#9ad17a').setOrigin(0.5));
    }
    if (run.b.sequel) {
      tail.push(
        pixelText(this, cx, cy + 52, `下一章：${run.b.sequel.name}`, 9, '#d05a8a').setOrigin(0.5),
        pixelText(this, cx, cy + 74, run.b.sequel.line, 8, '#9aa3ad').setOrigin(0.5),
      );
    }
    tail.forEach((t) => t.setAlpha(0));
    this.tweens.add({ targets: tail, alpha: 1, delay: 1200, duration: 900 });
    objs.push(...tail);
    let gone = false;
    const leave = () => {
      if (gone) return;
      gone = true;
      this.cameras.main.fadeOut(400, 0, 0, 0);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        objs.forEach((t) => t.destroy());
        this.scene.start('Menu');
      });
    };
    if (run.b.ending) {
      // 會合後明確落點：直接進馬克篇，或回標題（選篇卡也能進馬克篇）
      const btn = (x: number, label: string, fn: () => void) => {
        const bg = this.add.rectangle(x, cy + 96, 180, 30, 0x2e4a2a, 0.92).setStrokeStyle(1, 0xf5d76e, 0.7).setInteractive({ useHandCursor: true }).setAlpha(0);
        const t = pixelText(this, x, cy + 96, label, 11, '#ffffff').setOrigin(0.5).setAlpha(0);
        bg.on('pointerdown', () => {
          if (gone) return;
          gone = true;
          fn();
        });
        this.tweens.add({ targets: [bg, t], alpha: 1, delay: 1600, duration: 500 });
        objs.push(bg, t);
      };
      btn(cx - 100, '進馬克篇', () => startMarkCampaign(this));
      btn(cx + 100, '回到標題', () => {
        gone = false;
        leave();
      });
      return;
    }
    const hint = pixelText(this, cx, GAME_HEIGHT - 30, '點一下回到標題', 8, '#6a7078').setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets: hint, alpha: 1, delay: 2200, duration: 400 });
    objs.push(hint);
    this.time.delayedCall(2200, () => {
      this.input.once('pointerdown', leave);
      this.input.keyboard?.once('keydown-SPACE', leave);
    });
  }

  /** 逃出去之後直接進下一棟：身上的槍和子彈照帶（CAMPAIGNS §2.5），開場播下一章的標題 */
  private toNext(next: string): void {
    const run = this.run;
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const done = pixelText(this, cx, cy - 10, run.b.doneText, 18, '#9ad17a').setOrigin(0.5).setStroke('#000000', 4).setAlpha(0);
    this.tweens.add({ targets: done, alpha: 1, duration: 500 });
    this.time.delayedCall(1800, () => {
      this.cameras.main.fadeOut(400, 0, 0, 0);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.scene.restart({ building: next, title: run.b.nextTitle } satisfies InteriorData);
      });
    });
  }
}
