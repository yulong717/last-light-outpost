import Phaser from 'phaser';
import { CHAR_DISPLAY, GAME_HEIGHT, GAME_WIDTH, GROUND_Y, LANE_TOP } from '../config';
import { ensureZombieAnims, zombieBaseOf } from '../art/ZombieComposer';
import { fogLooks } from '../systems/ZombieFactory';
import { GameEvents } from '../systems/GameEvents';
import { FX } from './FxTextures';
import { LIGHT } from '../data/light';
import type { NightLight } from './Atmosphere';

/**
 * 防守：遠方的濃霧與霧中人影（世界觀：霧屍隨霧移動、怕光，夜晚起霧就是攻勢）。
 *
 * - 畫面邊緣（霧屍來的那一側）有一道濃霧牆：白天淡淡一層，入夜湧上來，屍潮前再變厚變寬。
 * - 霧裡有一個個黑色人影慢慢晃過來：有的走、有的站著搖晃，走出濃霧前就散掉，看不清哪些是真的。
 *   真正的霧屍就從同一片霧裡生出來（生成點在畫面外），所以分不出哪個人影會真的走出來。
 * - 人影碰到燈光（據點燈、亮著的招牌）會退回霧裡。
 * - 遠方低吼：人影在的時候不時傳來悶悶的低吼；霧湧上來時一片此起彼落的吼聲。
 *
 * 都疊在入夜調色（depth 55–56）之上，所以霧是夜裡唯一發白的東西、人影是純黑的；
 * 真正的霧屍在調色之下，從霧牆後面走出來時才慢慢顯形。
 * 全部用世界座標、每幀貼著鏡頭邊緣擺，鏡頭縮放（單軸據點 1.5 倍）也對得上。
 */

export const FOG = {
  /** 霧的顏色（疊在入夜調色之上，所以要壓暗，不然像一道白牆） */
  color: 0x76839c, // P1-6：平滑漸層後提亮一點，霧牆才讀得出來
  /** 霧牆貼圖寬度（世界像素）；濃淡從內緣往畫面邊緣漸濃 */
  texWidth: 256,
  /** 一般夜晚：霧牆從畫面邊緣往內吃多寬 */
  width: 185,
  /** 霧頂（比地平線高一點，蓋住遠處的街） */
  top: GROUND_Y - 72,
  /** 霧牆最濃處的不透明度 */
  edgeAlpha: 0.92,
  /** 蓋在人影前面那層霧紗的濃度（× 霧牆） */
  veil: 0.45,
  /** 各時段的霧量：1 = 一般夜晚；屍潮時霧牆變寬變濃 */
  thick: { day: 0.32, night: 1, horde: 1.45, dawn: 0 },
  /** 霧量變化要花多久（秒） */
  rollTime: { night: 4.5, horde: 3, calm: 6, dawn: 5 },
  /** 同時有幾個人影 */
  figures: { day: 0, night: 5, wave: 8, horde: 15 },
  /** 人影的步速（像素／秒）、壽命（秒） */
  speed: [3, 10] as [number, number],
  life: [5, 11] as [number, number],
  /** 站著不動、只搖晃的比例 */
  idleChance: 0.3,
  /** 遠處那排（地面帶後面的街）的比例與大小 */
  farChance: 0.35,
  farScale: [0.5, 0.66] as [number, number],
  /** 遠方低吼的間隔（秒） */
  moanEvery: [3, 7.5] as [number, number],
  /** 一側飄動的霧團數 */
  puffs: 9,
  depthBack: 57,
  depthFig: 57.3,
  depthFront: 57.7,
};

const TEX = 'fx_fogbank';

interface Figure {
  spr: Phaser.GameObjects.Sprite;
  side: 1 | -1;
  /** 往據點走（-side）或退回霧裡（+side） */
  dir: 1 | -1;
  speed: number;
  age: number;
  life: number;
  sway: number;
  baseAlpha: number;
  leaving: boolean;
}

interface Puff {
  img: Phaser.GameObjects.Image;
  side: 1 | -1;
  /** 離畫面邊緣多遠（世界像素，往內為正） */
  e: number;
  speed: number;
  base: number;
  phase: number;
}

export interface FogFrontOptions {
  /** 霧屍從哪幾側來：1 = 右、-1 = 左 */
  sides: (1 | -1)[];
  /** 人影腳底 y 的範圍（多樓層據點只放在一樓） */
  lane: [number, number];
  /** 要不要在地面帶後面的遠街也放人影 */
  far: boolean;
}

export class FogFront {
  private thick = FOG.thick.day;
  private target = FOG.figures.day;
  private figures: Figure[] = [];
  private puffs: Puff[] = [];
  private banks: { img: Phaser.GameObjects.Image; side: 1 | -1; veil: boolean }[] = [];
  private lights: NightLight[] = [];
  private spawnCd = 0;
  private moanCd = 4;
  private t = 0;
  private rollTween?: Phaser.Tweens.Tween;
  private calmTimer?: Phaser.Time.TimerEvent;
  private looks: string[] = [];

  constructor(
    private scene: Phaser.Scene,
    private opt: FogFrontOptions,
  ) {
    makeBankTexture(scene);
    const H = GAME_HEIGHT - FOG.top;
    for (const side of opt.sides) {
      // 後層霧牆在人影後面；前層是一層較淡的紗，越深處的人影被蓋得越多
      for (const veil of [false, true]) {
        const img = scene.add
          .image(0, FOG.top, TEX)
          .setOrigin(side > 0 ? 0 : 1, 0)
          .setFlipX(side < 0)
          .setDepth(veil ? FOG.depthFront - 0.05 : FOG.depthBack)
          .setTint(FOG.color);
        img.setDisplaySize(FOG.texWidth, H);
        this.banks.push({ img, side, veil });
      }
      for (let i = 0; i < FOG.puffs; i++) {
        const front = i % 2 === 0;
        const p: Puff = {
          img: scene.add
            .image(0, Phaser.Math.Between(FOG.top + 24, GAME_HEIGHT - 6), FX.fog)
            .setTint(FOG.color)
            .setScale(Phaser.Math.FloatBetween(2.2, 3.6), Phaser.Math.FloatBetween(1.6, 2.6))
            .setDepth(front ? FOG.depthFront : FOG.depthBack + 0.05)
            .setAlpha(0),
          side,
          e: Phaser.Math.Between(-40, FOG.texWidth),
          speed: Phaser.Math.FloatBetween(4, 11),
          base: front ? Phaser.Math.FloatBetween(0.35, 0.6) : Phaser.Math.FloatBetween(0.5, 0.8),
          phase: Math.random() * Math.PI * 2,
        };
        this.puffs.push(p);
      }
    }
    // 屍潮：預警時霧先湧上來，屍潮那波打完前都維持厚霧
    const onWarn = () => this.surge();
    const onWave = (_n: number, _total: number, horde: boolean) => this.onWave(horde);
    scene.events.on('horde-warning', onWarn);
    scene.events.on('wave-start', onWave);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off('horde-warning', onWarn);
      scene.events.off('wave-start', onWave);
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
    });
    this.layout();
  }

  /** 入夜：霧湧上來、人影開始出現。lights：會把人影逼退的燈（世界座標） */
  night(lights: NightLight[]): void {
    this.lights = lights;
    this.looks = fogLooks(this.scene);
    this.rollTo(FOG.thick.night, FOG.rollTime.night);
    this.target = FOG.figures.night;
    this.spawnCd = 1.2;
    this.roll(false);
  }

  /** 天亮（守住了）：霧退掉，人影散去 */
  recede(): void {
    this.calmTimer?.remove();
    this.target = 0;
    for (const f of this.figures) this.leave(f);
    this.rollTo(FOG.thick.dawn, FOG.rollTime.dawn);
  }

  private surge(): void {
    if (this.target === 0) return;
    this.calmTimer?.remove();
    this.rollTo(FOG.thick.horde, FOG.rollTime.horde);
    this.target = FOG.figures.horde;
    this.spawnCd = 0;
    this.roll(true);
  }

  private onWave(horde: boolean): void {
    if (this.target === 0) return;
    if (horde) {
      this.surge();
      // 屍潮開始一陣子後霧慢慢回到一般夜晚的厚度
      this.calmTimer = this.scene.time.delayedCall(14000, () => this.calm());
      return;
    }
    // 一般波次：多冒幾個人影，過一會兒回到平常
    this.target = FOG.figures.wave;
    this.calmTimer?.remove();
    this.calmTimer = this.scene.time.delayedCall(8000, () => this.calm());
  }

  private calm(): void {
    if (this.target === 0) return;
    this.target = FOG.figures.night;
    this.rollTo(FOG.thick.night, FOG.rollTime.calm);
  }

  private rollTo(v: number, seconds: number): void {
    this.rollTween?.stop();
    this.rollTween = this.scene.tweens.addCounter({
      from: this.thick,
      to: v,
      duration: seconds * 1000,
      ease: 'Sine.easeInOut',
      onUpdate: (tw) => (this.thick = tw.getValue() ?? v),
    });
  }

  /** 霧湧上來的聲音，從霧那一側傳來 */
  private roll(horde: boolean): void {
    const view = this.scene.cameras.main.worldView;
    for (const side of this.opt.sides) GameEvents.of(this.scene).emit('fog:roll', { x: side > 0 ? view.right - 30 : view.left + 30, horde });
  }

  /**
   * 鏡頭拉近（單軸據點 1.5 倍）時看到的世界比較窄：霧牆跟著縮，佔畫面的比例不變。
   */
  private zoomK(): number {
    return this.scene.cameras.main.worldView.width / GAME_WIDTH || 1;
  }

  /** 霧牆貼圖在世界中的寬度 */
  private texW(): number {
    return FOG.texWidth * this.zoomK();
  }

  /** 霧牆在畫面上吃進來多寬（世界像素） */
  private visible(): number {
    return FOG.width * this.thick * this.zoomK();
  }

  /** 世界 x 在這一側霧牆裡的濃淡位置：0 = 霧的內緣，1 = 霧牆貼圖最外側 */
  private depthIn(x: number, side: 1 | -1): number {
    const view = this.scene.cameras.main.worldView;
    const e = side > 0 ? view.right - x : x - view.left;
    return (this.visible() - e) / this.texW();
  }

  private update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.t += dt;
    this.layout();
    // 人影
    this.spawnCd -= dt;
    if (this.figures.length < this.target && this.spawnCd <= 0 && this.looks.length) {
      this.spawnFigure();
      this.spawnCd = this.target >= FOG.figures.horde ? Phaser.Math.FloatBetween(0.15, 0.45) : Phaser.Math.FloatBetween(0.5, 1.4);
    }
    for (const f of this.figures) this.stepFigure(f, dt);
    this.figures = this.figures.filter((f) => f.spr.active);
    // 遠方低吼：霧裡有人影時才有
    this.moanCd -= dt;
    if (this.moanCd <= 0) {
      this.moanCd = Phaser.Math.FloatBetween(FOG.moanEvery[0], FOG.moanEvery[1]) / (this.target >= FOG.figures.horde ? 2 : 1);
      const f = this.figures.length ? Phaser.Utils.Array.GetRandom(this.figures) : null;
      if (f) {
        const far = f.spr.scale < 0.8;
        GameEvents.of(this.scene).emit('fog:moan', { x: f.spr.x, volume: far ? 0.55 : 0.85, semitones: Phaser.Math.Between(-5, 1) });
      }
    }
  }

  /** 霧牆、霧團貼著鏡頭邊緣擺 */
  private layout(): void {
    const view = this.scene.cameras.main.worldView;
    const vis = this.visible();
    const breathe = 0.93 + 0.07 * Math.sin(this.t * 0.7);
    const bankAlpha = FOG.edgeAlpha * Math.min(1, this.thick) * breathe;
    for (const b of this.banks) {
      // 霧量變化時貼圖不縮放（抖色格才不會閃）：整片往外推／往內拉來改變霧牆寬度
      const x = b.side > 0 ? view.right - vis : view.left + vis;
      b.img.displayWidth = this.texW();
      b.img.setX(Math.round(x)).setAlpha(bankAlpha * (b.veil ? FOG.veil : 1)).setVisible(this.thick > 0.01);
    }
    for (const p of this.puffs) {
      // 霧團在霧牆裡往據點方向慢慢流，流出內緣就回到最外側
      p.e += p.speed * (1 / 60) * (this.scene.game.loop.delta / 16.7);
      if (p.e > vis + 20) p.e = vis - this.texW() * 0.75 - Phaser.Math.Between(0, 40);
      const x = p.side > 0 ? view.right - p.e : view.left + p.e;
      const u = (vis - p.e) / this.texW();
      const a = p.base * 0.85 * Phaser.Math.Clamp((u - 0.04) / 0.42, 0, 1) // 霧團壓淡、羽化拉長，不搶霧牆的邊 * Math.min(1, this.thick) * (0.8 + 0.2 * Math.sin(this.t * 0.9 + p.phase));
      p.img.setPosition(Math.round(x), p.img.y).setAlpha(a);
    }
  }

  private spawnFigure(): void {
    const side = Phaser.Utils.Array.GetRandom(this.opt.sides) as 1 | -1;
    const view = this.scene.cameras.main.worldView;
    const vis = this.visible();
    const far = this.opt.far && Math.random() < FOG.farChance;
    const [y0, y1] = far ? [GROUND_Y + 3, LANE_TOP - 6] : this.opt.lane;
    let x = 0;
    let y = 0;
    let ok = false;
    for (let i = 0; i < 8 && !ok; i++) {
      // 從霧牆深處（含畫面外一點點）冒出來；跟其他人影錯開，不要疊成一團
      const e = Phaser.Math.FloatBetween(-12, vis * 0.8);
      x = side > 0 ? view.right - e : view.left + e;
      y = Phaser.Math.Between(y0, y1);
      ok = !this.nearLight(x) && !this.figures.some((f) => Math.abs(f.spr.x - x) < 16 && Math.abs(f.spr.y - y) < 14);
    }
    if (!ok) return;
    const scale = far
      ? Phaser.Math.FloatBetween(FOG.farScale[0], FOG.farScale[1])
      : (0.86 + 0.18 * ((y - this.opt.lane[0]) / Math.max(1, this.opt.lane[1] - this.opt.lane[0]))) * Phaser.Math.FloatBetween(0.92, 1.08);
    const key = Phaser.Utils.Array.GetRandom(this.looks) as string;
    // 外觀在收集後可能被貼圖預算淘汰：貼圖不在就不生這個人影（避免 __MISSING 貼圖）
    if (!this.scene.textures.exists(key)) return;
    const base = zombieBaseOf(key);
    const spr = this.scene.add
      .sprite(x, y, key, 0)
      .setOrigin(0.5, base.foot / base.size)
      .setScale(scale * CHAR_DISPLAY * Phaser.Math.FloatBetween(0.9, 1.15), scale * CHAR_DISPLAY) // 與真霧屍同顯示大小
      .setTintFill(0x07090d)
      .setDepth(FOG.depthFig + y / 10000)
      .setAlpha(0)
      // 美術朝右；往據點走（右側的往左）就翻過來
      .setFlipX(side > 0);
    const idle = Math.random() < FOG.idleChance;
    // 外觀可能在收集後被貼圖預算淘汰：補註冊，補不回來就靜止站著，不跳 Missing animation
    if (ensureZombieAnims(this.scene, key)) spr.play({ key: `${key}_walk`, startFrame: Phaser.Math.Between(0, 3) });
    spr.anims.timeScale = far ? 0.45 : 0.6;
    if (idle) spr.anims.pause();
    this.figures.push({
      spr,
      side,
      dir: (side > 0 ? -1 : 1) as 1 | -1,
      speed: idle ? 0 : Phaser.Math.FloatBetween(FOG.speed[0], FOG.speed[1]) * (far ? 0.6 : 1),
      age: 0,
      life: Phaser.Math.FloatBetween(FOG.life[0], FOG.life[1]),
      sway: Math.random() * Math.PI * 2,
      baseAlpha: far ? Phaser.Math.FloatBetween(0.5, 0.7) : Phaser.Math.FloatBetween(0.7, 0.9),
      leaving: false,
    });
  }

  private stepFigure(f: Figure, dt: number): void {
    f.age += dt;
    const s = f.spr;
    s.x += f.dir * f.speed * dt;
    // 站著的人影原地搖晃
    if (f.speed === 0) s.setAngle(Math.sin(f.age * 1.3 + f.sway) * 3);
    // 怕光：靠近燈就轉頭退回霧裡
    if (!f.leaving && this.nearLight(s.x + f.dir * 20)) {
      this.leave(f);
      f.dir = f.side;
      f.speed = Math.max(f.speed, 6);
      s.setFlipX(f.side < 0);
      if (s.anims.isPaused) s.anims.resume();
    }
    if (!f.leaving && f.age > f.life) this.leave(f);
    const u = this.depthIn(s.x, f.side);
    // 走出霧的內緣就散掉；在霧最深處被霧蓋得比較淡
    const inFog = Phaser.Math.Clamp((u - 0.06) / 0.22, 0, 1) * (1 - 0.3 * Phaser.Math.Clamp((u - 0.7) / 0.3, 0, 1));
    const fadeIn = Math.min(1, f.age / 1.4);
    const fadeOut = f.leaving ? Math.max(0, 1 - (f.age - f.life) / 1.4) : 1;
    s.setAlpha(f.baseAlpha * inFog * fadeIn * fadeOut);
    // 滑出畫面太遠、或已經散掉
    if ((f.leaving && fadeOut <= 0) || u < -0.2 || u > 1.3) s.destroy();
  }

  private leave(f: Figure): void {
    if (f.leaving) return;
    f.leaving = true;
    // 從現在開始算淡出
    f.life = f.age;
  }

  private nearLight(x: number): boolean {
    return this.lights.some((l) => Math.abs(x - l.x) < LIGHT.lamp.half * (l.scale ?? 1));
  }
}

/**
 * 霧牆貼圖：由內緣（左）往外（右）漸濃，頂端是起伏的霧頂。
 * P1-6：不再用有序抖色量化（1280×720 下棋盤格與色帶邊界很明顯，看起來像一塊矩形色塊），
 * 改成 2 倍解析度的平滑 alpha 漸層：內緣依 y 起伏（每列濃淡起點不同，沒有直線邊界）、
 * 霧頂羽化拉長、再疊一層低頻濃淡起伏讓霧面有團塊感。
 */
function makeBankTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(TEX)) return;
  const K = 2; // 貼圖解析度倍率（顯示尺寸不變，漸層更細）
  const W = FOG.texWidth * K;
  const H = (GAME_HEIGHT - FOG.top) * K;
  const tex = scene.textures.createCanvas(TEX, W, H)!;
  const ctx = tex.getContext();
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const ly = y / K; // 邏輯 y
    // 內緣起伏：濃淡起點隨高度漂移 ±30 邏輯像素，邊界不再是一條直線
    const wobble = 0.11 * Math.sin(ly * 0.045) + 0.07 * Math.sin(ly * 0.013 + 2.1) + 0.04 * Math.sin(ly * 0.11 + 0.7);
    for (let x = 0; x < W; x++) {
      const lx = x / K;
      const u = lx / FOG.texWidth - wobble;
      // 羽化拉長到貼圖 85% 寬，內側三分之一幾乎透明
      const ramp = Math.pow(Phaser.Math.SmoothStep(u, 0, 0.72), 1.15);
      if (ramp <= 0.003) continue;
      // 霧頂起伏：越往外越高，羽化 64 邏輯像素
      const top = 34 - 26 * ramp + 8 * Math.sin(lx * 0.035) + 5 * Math.sin(lx * 0.09 + 1.3);
      const v = Phaser.Math.SmoothStep(ly, top, top + 64);
      if (v <= 0.003) continue;
      // 低頻團塊：濃淡成團起伏，不是均勻一片
      const blob = 0.84 + 0.16 * Math.sin(lx * 0.021 + ly * 0.017) * Math.sin(ly * 0.026 - lx * 0.008 + 1.7);
      const a = Math.min(1, ramp * v * blob);
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  tex.refresh();
}
