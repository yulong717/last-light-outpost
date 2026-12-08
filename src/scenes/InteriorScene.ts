import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { AudioManager } from '../audio/AudioManager';
import { getZone } from '../data/explore';
import { INTERIORS, getRoom } from '../data/interiors';
import { Expedition } from '../explore/Expedition';
import { InteriorRun } from '../explore/InteriorRun';
import { GameState } from '../state/GameState';
import { pixelText } from '../utils/text';
import type { ExploreFieldData, FieldResult } from './ExploreFieldScene';
import { drawFloorMap } from './interior/floorMap';

export interface InteriorData {
  /** 哪棟建築（src/data/interiors.ts 的 INTERIORS） */
  building?: string;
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

  create(data: InteriorData = {}): void {
    const id = data.building && INTERIORS[data.building] ? data.building : 'lottery';
    const run = new InteriorRun(id);
    this.run = run;
    InteriorRun.current = run;
    run.hp = GameState.hero.maxHp;
    run.enter(run.b.start.room, run.b.start.x);
    // 借用探索的一趟（物資袋、手電筒電池、霧屍表）：沒有隊員
    Expedition.current = new Expedition(getZone(run.b.zone)!, []);
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000).setOrigin(0);
    AudioManager.setMood('night');
    this.showMap();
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

  /** 逃出建築：先把搜到的東西收進倉庫，回選單（之後接好運姐篇的下一章） */
  private escaped(): void {
    const run = this.run;
    const exp = Expedition.current;
    if (exp) GameState.addLoot(exp.bag);
    GameState.save();
    Expedition.current = null;
    InteriorRun.current = null;
    AudioManager.play('stinger_win');
    const t1 = pixelText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2 - 20, run.b.doneText, 20, '#9ad17a').setOrigin(0.5).setStroke('#000000', 4);
    const t2 = pixelText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2 + 14, `打倒霧屍 ${run.kills} 隻・拿到 ${run.items.size} 樣關鍵道具`, 9, '#d8d8d8').setOrigin(0.5);
    const t3 = pixelText(this, GAME_WIDTH / 2, GAME_HEIGHT - 30, '點一下回到標題', 8, '#6a7078').setOrigin(0.5);
    let gone = false;
    const leave = () => {
      if (gone) return;
      gone = true;
      [t1, t2, t3].forEach((t) => t.destroy());
      this.scene.start('Menu');
    };
    this.time.delayedCall(600, () => this.input.once('pointerdown', leave));
    this.input.keyboard?.once('keydown-SPACE', leave);
  }
}
