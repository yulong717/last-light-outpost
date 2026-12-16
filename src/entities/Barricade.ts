import Phaser from 'phaser';
import { LANE_BOTTOM, LANE_TOP, depthForY } from '../config';
import { BARRICADE_FRAMES } from '../art/ProceduralArt';
import { Fx } from '../fx/Fx';

/**
 * 路障：沿著地面帶由遠到近排成一道柵欄，擋住整條戰線。
 * 耐久共用一條血量；每一段只是視覺，各自依腳底 y 排序深度。
 */
export class Barricade {
  readonly x: number;
  hp: number;
  maxHp: number;
  private segments: Phaser.GameObjects.Image[] = [];
  /** 最近被打的那一段（頓幀閃白用）與閃白世代 */
  private lastSeg: Phaser.GameObjects.Image | null = null;
  private flashGen = 0;
  /** 背後的堆疊剪影（斜撐、沙包）：讓整道看起來是堆起來的障礙物，不是梯子 */
  private backing?: Phaser.GameObjects.Graphics;
  private backing2?: Phaser.GameObjects.Graphics;
  /** 頭上的小耐久條：受損才出現，被打時亮起、之後淡成半透明 */
  private bar: Phaser.GameObjects.Graphics;

  /**
   * dir：霧屍從哪一側來（1 = 右邊，預設；-1 = 左邊，雙面據點的左側路障）。
   * texture：路障的樣子（各據點用當地的東西堆，見 ProceduralArt 的 BarricadeStyle）。
   * floorY：多樓層據點的某一層地板 y：只在那層堆兩段，不是整條地面帶。
   */
  constructor(private scene: Phaser.Scene, x: number, maxHp: number, readonly dir: 1 | -1 = 1, texture = 'barricade', readonly floorY?: number) {
    this.x = x;
    this.maxHp = maxHp;
    this.hp = maxHp;
    const step = 22;
    const ys: number[] = [];
    if (floorY !== undefined) ys.push(floorY - 3, floorY + 4);
    else for (let y = LANE_TOP - 4; y <= LANE_BOTTOM + 4; y += step) ys.push(y);
    const bottom = floorY !== undefined ? floorY + 4 : LANE_BOTTOM;
    // 背後先鋪一層堆疊剪影：斜撐木條＋底部沙包，把分段之間的橫向重複感打散（P1-7 不像梯子）
    if (floorY === undefined) {
      const g = scene.add.graphics().setDepth(depthForY(LANE_TOP) - 1.5);
      const topY = ys[0] - 40;
      g.fillStyle(0x000000, 0.32).fillEllipse(x, bottom + 3, 52, 12); // 地面影子
      g.fillStyle(0x3a2f26, 0.92).fillTriangle(x - 17, bottom, x + 17, bottom, x + dir * 6, topY);
      g.fillStyle(0x4a3a2c, 0.9).fillTriangle(x - 13, bottom, x + 13, bottom, x + dir * 4, topY + 18);
      // 斜撐：兩根交叉的木條從地面頂住路障
      g.lineStyle(4, 0x5d4630, 1).lineBetween(x - dir * 20, bottom - 2, x + dir * 4, topY + 34);
      g.lineStyle(4, 0x4c3826, 1).lineBetween(x - dir * 20, bottom - 42, x + dir * 8, bottom - 6);
      g.lineStyle(1, 0x7a5c3c, 1).lineBetween(x - dir * 20, bottom - 4, x + dir * 4, topY + 32);
      // 底部沙包列
      for (let i = 0; i < 4; i++) {
        const sx = x - 18 + i * 12;
        g.fillStyle(0x24201c, 1).fillEllipse(sx, bottom - 3, 15, 9);
        g.fillStyle(i % 2 ? 0x6a5f4a : 0x7a6c54, 1).fillEllipse(sx, bottom - 4, 13, 8);
        g.fillStyle(0x8d7f66, 0.9).fillEllipse(sx - 2, bottom - 6, 7, 3);
      }
      this.backing = g;
    }
    ys.forEach((y, i) => {
      // 越遠（y 越小）的段稍微往外上偏一點，做出透視斜線；
      // 每段再交錯左右偏移、翻面、微傾，寬壓扁（1.3×0.78）：堆疊感取代等距橫桿的梯子感
      const jitter = [0, -7, 5, -4, 7, -6][i % 6];
      const img = scene.add
        .image(x + dir * (y - bottom) * (floorY !== undefined ? 0.6 : 0.08) + jitter, y, scene.textures.exists(texture) ? texture : 'barricade', 0)
        .setOrigin(0.5, 1)
        .setDepth(depthForY(y))
        .setFlipX(dir < 0 !== (i % 2 === 1))
        .setScale(1.45, 0.66)
        .setAngle([-3, 2, -1, 3, -2, 1][i % 6])
        .setTint([0xffffff, 0xcfc4b4, 0xe8e0d2, 0xbcae9c][i % 4]);
      img.setData('baseScaleX', 1.45).setData('baseScaleY', 0.66).setData('baseTint', img.tintTopLeft);
      this.segments.push(img);
    });
    // 壓在分段之上的斜木板＋繩索＋警示牌：打斷等距橫桿，整道讀起來是臨時堆的障礙物
    if (floorY === undefined) {
      const g = scene.add.graphics().setDepth(depthForY(bottom) + 0.4);
      const topY = ys[0] - 34;
      const plank = (x0: number, y0: number, x1: number, y1: number, c: number) => {
        g.lineStyle(7, 0x241a12, 1).lineBetween(x0, y0 + 2, x1, y1 + 2);
        g.lineStyle(6, c, 1).lineBetween(x0, y0, x1, y1);
        g.lineStyle(1, 0xa9875f, 0.9).lineBetween(x0, y0 - 2, x1, y1 - 2);
      };
      plank(x - dir * 16, bottom - 6, x + dir * 12, topY + 46, 0x6d4c33);
      plank(x + dir * 15, bottom - 52, x - dir * 13, topY + 8, 0x7d5a3c);
      plank(x - dir * 14, bottom - 96, x + dir * 13, bottom - 58, 0x5d4030);
      // 繩索綁點
      for (const [rx, ry] of [[x - 2, bottom - 34], [x + 3, bottom - 78], [x - 4, topY + 30]] as const) {
        g.fillStyle(0x2a2018, 1).fillCircle(rx, ry, 4);
        g.fillStyle(0xc8a86a, 1).fillCircle(rx, ry, 2.5);
      }
      // 警示牌
      const sx = x - 11;
      const sy = bottom - 66;
      g.fillStyle(0x1c1c1c, 1).fillRect(sx - 1, sy - 1, 24, 15);
      g.fillStyle(0xd8b030, 1).fillRect(sx, sy, 22, 13);
      g.fillStyle(0x242424, 1).fillTriangle(sx + 11, sy + 2, sx + 5, sy + 11, sx + 17, sy + 11);
      g.fillStyle(0xd8b030, 1).fillRect(sx + 10, sy + 6, 2, 3);
      this.backing2 = g;
    }
    this.bar = scene.add.graphics().setDepth(depthForY(bottom) + 0.5).setAlpha(0.55);
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  /** 擋住敵人的那條線（以最近那一段為準，敵人停在這條線外） */
  get frontX(): number {
    return this.x + 10 * this.dir;
  }

  /**
   * 受到攻擊。hitY 是攻擊者的腳底 y：木屑從那一段噴出來，那一段晃一下。
   * 沒給就挑中間那段。
   */
  takeDamage(amount: number, hitY?: number): void {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - amount);
    this.refreshLook();
    this.scene.tweens.killTweensOf(this.bar);
    this.bar.setAlpha(1);
    this.scene.tweens.add({ targets: this.bar, alpha: 0.55, delay: 1800, duration: 600 });
    const seg = this.segmentNear(hitY ?? (LANE_TOP + LANE_BOTTOM) / 2);
    this.lastSeg = seg;
    // 被打：木屑飛濺 + 那一段晃一下
    const fx = Fx.of(this.scene);
    fx?.woodChips(this.frontX - 2 * this.dir, seg.y - seg.displayHeight / 2, seg.y, 4);
    this.scene.tweens.add({ targets: seg, angle: Phaser.Math.FloatBetween(-3, 3), duration: 50, yoyo: true });
    if (!this.alive) {
      for (const s of this.segments) fx?.woodChips(s.x, s.y - s.displayHeight / 2, s.y, 6);
      this.scene.tweens.add({ targets: this.segments, alpha: 0.18, scaleY: 0.2, duration: 250 });
      if (this.backing) this.scene.tweens.add({ targets: this.backing, alpha: 0.15, duration: 250 });
      if (this.backing2) this.scene.tweens.add({ targets: this.backing2, alpha: 0.15, duration: 250 });
    }
  }

  /**
   * 霧屍命中頓幀（批次3）：路障本身不移動，「凍結」呈現在受擊段閃白
   * flashMs 後回復原色（與角色受擊閃白同一節奏）；攻擊者那邊真的凍結。
   */
  setHitstop(_ms: number, flashMs = 0): void {
    const seg = this.lastSeg;
    if (!seg || flashMs <= 0 || !this.alive) return;
    seg.setTintFill(0xffffff);
    const gen = ++this.flashGen;
    this.scene.time.delayedCall(flashMs, () => {
      if (gen === this.flashGen && seg.active) seg.setTint(seg.getData('baseTint') ?? 0xffffff);
    });
  }

  /**
   * 直接設定耐久（白天修理／強化、從存檔還原）。
   * 從 0 修回來時把倒下的柵欄重新立起來。
   */
  setHp(hp: number, maxHp = this.maxHp): void {
    this.maxHp = maxHp;
    this.hp = Phaser.Math.Clamp(hp, 0, maxHp);
    for (const s of this.segments) {
      this.scene.tweens.killTweensOf(s);
      s.setScale(s.getData('baseScaleX') ?? 1, s.getData('baseScaleY') ?? 1);
    }
    for (const b of [this.backing, this.backing2]) {
      if (!b) continue;
      this.scene.tweens.killTweensOf(b);
      b.setAlpha(1);
    }
    this.refreshLook();
  }

  /** 選取時讓整道柵欄亮一下 */
  setHighlight(on: boolean): void {
    for (const s of this.segments) {
      if (on) s.setTint(0xfff3b0);
      else s.setTint(s.getData('baseTint') ?? 0xffffff);
    }
  }

  /** 依耐久切換損壞階段的影格（ProceduralArt 用程式畫的 3 格），沒有影格時改用透明度 */
  private refreshLook(): void {
    const ratio = this.maxHp > 0 ? this.hp / this.maxHp : 0;
    this.drawBar(ratio);
    for (const s of this.segments) {
      if (!this.alive) {
        s.setAlpha(0.18);
        continue;
      }
      if (s.texture.frameTotal > BARRICADE_FRAMES) {
        s.setAlpha(1);
        s.setFrame(Math.min(BARRICADE_FRAMES - 1, Math.floor((1 - ratio) * BARRICADE_FRAMES)));
      } else {
        s.setAlpha(0.35 + 0.65 * ratio);
      }
    }
  }

  /** 修理（工兵用）。路障已被打爛就修不回來，回傳實際修了多少。 */
  repair(amount: number): number {
    if (!this.alive || this.hp >= this.maxHp) return 0;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.refreshLook();
    return this.hp - before;
  }

  /** 耐久條畫在最遠那段柵欄的頂上；滿血或倒了就不畫 */
  private drawBar(ratio: number): void {
    const g = this.bar.clear();
    if (!this.alive || ratio >= 1) return;
    const top = this.segments.reduce((m, s) => Math.min(m, s.y - s.displayHeight), Infinity);
    const far = this.segments[0];
    const w = 22;
    const x = Math.round(far.x - w / 2);
    const y = Math.round(top - 6);
    const c = ratio > 0.5 ? 0xd9a35a : ratio > 0.25 ? 0xf2c14e : 0xd8402f;
    g.fillStyle(0x000000, 0.75).fillRect(x - 1, y - 1, w + 2, 5);
    g.fillStyle(0x3a2a20, 1).fillRect(x, y, w, 3);
    g.fillStyle(c, 1).fillRect(x, y, Math.max(1, Math.round(w * ratio)), 3);
  }

  private segmentNear(y: number): Phaser.GameObjects.Image {
    let best = this.segments[0];
    for (const s of this.segments) if (Math.abs(s.y - y) < Math.abs(best.y - y)) best = s;
    return best;
  }
}
