import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, GROUND_Y } from '../config';
import { FX } from './FxTextures';

export interface AtmosphereOptions {
  /** 地面高度（霧貼著地面飄） */
  groundY: number;
  /** 據點燈的位置；不給就不放燈 */
  lamp?: { x: number; y: number };
}

/**
 * 夜晚氣氛：飄落的灰燼、貼地流動的霧、會閃爍的據點燈、畫面暗角。
 * 全部是程式產生的貼圖 + 補間動畫，不需要任何美術檔。
 */
export interface AtmosphereHandle {
  /** 據點燈開關：白天關燈（P1-7），入夜再亮 */
  setLamp(on: boolean): void;
}

export function createAtmosphere(scene: Phaser.Scene, opt: AtmosphereOptions): AtmosphereHandle {
  const width = GAME_WIDTH;
  const height = GAME_HEIGHT;

  // 灰燼：慢慢落下、左右飄
  scene.add.particles(0, -4, FX.px, {
    x: { min: 0, max: width + 80 },
    lifespan: 9000,
    speedY: { min: 8, max: 18 },
    speedX: { min: -14, max: -4 },
    alpha: { start: 0.5, end: 0 },
    tint: [0x9aa3ad, 0xc9c2b8, 0xff9a5a],
    frequency: 160,
    quantity: 1,
    advance: 9000,
  }).setDepth(40).setScrollFactor(0);

  // 貼地霧：幾團大霧從右往左慢慢流過，前後兩層有視差
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < 5; i++) {
      const y = opt.groundY - 6 + layer * 14 + Phaser.Math.Between(-6, 6);
      const fog = scene.add
        .image(Phaser.Math.Between(0, width), y, FX.fog)
        .setTint(0x9aa3ad)
        .setAlpha(layer === 0 ? 0.04 : 0.05)
        .setScale(Phaser.Math.FloatBetween(1.5, 2.6), Phaser.Math.FloatBetween(1, 1.6))
        .setDepth(layer === 0 ? 4 : 30)
        // 霧在畫面座標中流動，鏡頭捲動時不會只蓋住戰場的前半段
        .setScrollFactor(0);
      const speed = layer === 0 ? 6 : 12;
      const drift = (): void => {
        const dist = fog.x + fog.displayWidth / 2;
        scene.tweens.add({
          targets: fog,
          x: -fog.displayWidth / 2,
          duration: (dist / speed) * 1000,
          onComplete: () => {
            fog.x = width + fog.displayWidth / 2;
            drift();
          },
        });
      };
      drift();
      // 霧本身也慢慢「呼吸」
      scene.tweens.add({ targets: fog, alpha: fog.alpha * 1.8, duration: Phaser.Math.Between(2500, 4500), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
  }

  // 據點燈：加色混合的光暈 + 隨機閃爍（白天由 setLamp(false) 關掉，燈泡變灰）
  let lampOn = true;
  let lampBulb: Phaser.GameObjects.Rectangle | undefined;
  let lampGlow: Phaser.GameObjects.Image | undefined;
  if (opt.lamp) {
    const { x, y } = opt.lamp;
    lampBulb = scene.add.rectangle(x, y, 4, 3, 0xffd27a).setDepth(9);
    lampGlow = scene.add.image(x, y + 6, FX.glow).setBlendMode(Phaser.BlendModes.ADD).setDepth(9).setAlpha(0.8);
    const glow = lampGlow;
    const flicker = (): void => {
      if (!glow.active) return;
      if (lampOn) {
        const off = Math.random() < 0.08;
        glow.setAlpha(off ? 0.25 : Phaser.Math.FloatBetween(0.7, 0.9));
        glow.setScale(off ? 0.9 : Phaser.Math.FloatBetween(0.97, 1.03));
      }
      scene.time.delayedCall(Phaser.Math.Between(80, 260), flicker);
    };
    flicker();
  }

  // 暗角固定在鏡頭上
  scene.add.image(0, 0, FX.vignette).setOrigin(0).setScrollFactor(0).setDepth(90).setDisplaySize(width, height);

  return {
    setLamp(on: boolean): void {
      lampOn = on;
      lampGlow?.setVisible(on);
      lampBulb?.setFillStyle(on ? 0xffd27a : 0x8a8f96);
    },
  };
}

/**
 * 白天調色（P1-7 防守白天）：場景素材本身是夜色調，白天要換成白天的樣子。
 * - 天空洗色：蓋在天空／遠景之上、建築立面之下的一層日光漸層，
 *   倒塌店面的空缺處露出的是白天天空（星星、月亮被洗掉），遠景剪影還在。
 * - 日光提亮：全畫面一層淡淡的 screen 混合，把夜色素材整體提亮偏冷，
 *   招牌、角色在白天讀得清楚；入夜時兩層一起淡掉（flow.startNight）。
 * 回傳要淡出銷毀的物件。
 */
export function dayGrade(scene: Phaser.Scene, worldW: number): Phaser.GameObjects.GameObject[] {
  const key = 'fx_daysky';
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, 4, GROUND_Y)!;
    const ctx = tex.getContext();
    const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    grad.addColorStop(0, 'rgba(122,168,204,0.92)');
    grad.addColorStop(0.55, 'rgba(168,196,214,0.88)');
    grad.addColorStop(1, 'rgba(216,224,216,0.82)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 4, GROUND_Y);
    tex.refresh();
  }
  // 天空洗色（世界座標，蓋滿戰場寬；depth 在遠景 -90 之上、中景 -80 之下）
  const sky = scene.add.image(0, 0, key).setOrigin(0).setDepth(-85).setDisplaySize(worldW, GROUND_Y);
  // 日光提亮（鏡頭座標；depth 在入夜調色 55 之下，淡出時不會跳）
  const lift = scene.add
    .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0xc4d8ea, 0.17)
    .setOrigin(0)
    .setScrollFactor(0)
    .setDepth(54)
    .setBlendMode(Phaser.BlendModes.SCREEN);
  return [sky, lift];
}

export interface NightLight {
  x: number;
  y: number;
  /** 光圈大小倍率（1 = 一盞路燈） */
  scale?: number;
  color?: number;
}

/**
 * 入夜調色：整個戰場慢慢壓暗、偏冷藍（乘法混合），再把燈、主角身邊的光加回來。
 * 疊在角色之上、特效（槍口火光、曳光、血）之下，所以開槍的火光仍然很亮。
 * follow：會跟著移動的光源（主角的手電筒餘光）。
 */
export function nightGrade(scene: Phaser.Scene, lights: NightLight[], follow?: Phaser.GameObjects.Components.Transform): void {
  const shade = scene.add
    .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x6670a0)
    .setOrigin(0)
    .setScrollFactor(0)
    .setDepth(55)
    .setBlendMode(Phaser.BlendModes.MULTIPLY)
    .setAlpha(0);
  scene.tweens.add({ targets: shade, alpha: 1, duration: 1800, ease: 'Sine.easeIn' });
  const pools: Phaser.GameObjects.Image[] = [];
  for (const l of lights) {
    const g = scene.add
      .image(l.x, l.y, FX.glow)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(l.color ?? 0xffc070)
      .setScale(2.4 * (l.scale ?? 1), 1.6 * (l.scale ?? 1))
      .setDepth(56)
      .setAlpha(0);
    pools.push(g);
  }
  scene.tweens.add({ targets: pools, alpha: 0.32, duration: 1800 });
  if (follow) {
    // 主角身邊的光圈加強（P1-5）：夜裡人形要讀得出來，不只是腳下一圈亮
    const halo = scene.add.image(follow.x, follow.y, FX.glow).setBlendMode(Phaser.BlendModes.ADD).setTint(0xaac4ff).setScale(2.2, 1.7).setDepth(56).setAlpha(0);
    scene.tweens.add({ targets: halo, alpha: 0.38, duration: 1800 });
    const sync = (): void => {
      if (!halo.active) return;
      halo.setPosition(follow.x, follow.y - 26); // 對齊放大後的主角身高中心
    };
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, sync);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.POST_UPDATE, sync));
  }
}
