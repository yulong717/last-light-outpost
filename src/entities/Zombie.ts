import Phaser from 'phaser';
import { CHAR_DISPLAY, clampFlyY, clampLaneY } from '../config';
import type { EnemyDef } from '../data/enemies';
import { CROW, ENRAGE, GORE, HEAL_AURA, POUNCE, PRONE, type ArmorPiece } from '../data/zombies';
import { ANIMAL_FRAMES } from '../art/AnimalArt';
import { Fx } from '../fx/Fx';
import {
  GEAR_TEXTURE,
  HAT_ART,
  PRONE_FRAMES,
  REACT_FRAMES,
  ensureZombieAnims,
  zombieBaseOf,
  type ZombieBaseSpec,
} from '../art/ZombieComposer';
import { armlessTexture, crawlInfoOf, crawlTexture, goreParts, warmGore } from '../art/ZombieGore';
import { GameEvents } from '../systems/GameEvents';
import { armorAfter, type DamageInfo } from '../combat/Damage';
import type { ZombieSpec } from '../systems/ZombieFactory';
import { cancelDash, cancelWindup, update, updateAbilities } from './zombieAI';
import { ATTACK, KNOCK_SLIDE_DECAY, LAUNCH } from './zombieTuning';
import {
  ZOMBIE_LUNGE_PEAK,
  classifyZombieAttack,
  zombieFollowCurve,
  zombieFollowDur,
  type ZombieAttackKind,
} from './zombieAttackFeel';
import { knockOffHat, restoreTint, swapTexture, sync, takeDamage } from './zombieBody';

/** 受擊資訊：給程式化動畫決定怎麼反應 */
export interface HitInfo {
  headshot?: boolean;
  /** 子彈飛行方向的 x 分量（-1..1），決定血往哪噴、往哪倒、往哪退 */
  dirX?: number;
  /**
   * 傷害類型（和武器的 DamageType 對齊）：'blast' 爆炸不分頭身、護甲效果減半；
   * 'blunt' 鈍擊對頭盔也有效（敲飛頭盔用）。不填當作子彈。
   */
  type?: string;
  /** 穿甲 0..1：護甲減傷先扣掉這個值，max(0, armor − penetration) */
  penetration?: number;
  /** 打中的高度（世界 y），決定斷手還是斷腳 */
  hitY?: number;
  /** 重擊：斷肢機率提高、擊殺時可能炸頭 */
  heavy?: boolean;
  /** 斷肢機率倍率 */
  gore?: number;
}

/** 霧屍每幀需要知道的戰場資訊 */
export interface ZombieContext {
  /** 擋路的那條線（路障或據點外牆）的 x；霧屍不能越過 */
  blockX: number;
  /**
   * 撞到擋路線時的攻擊；y 是攻擊者的腳底 y，讓特效出現在對的那一段。
   * 回傳 false = 沒打到東西（擋路線已破／不存在），不觸發命中頓幀；
   * 回傳 true 或不回傳 = 打到了。blockBody 是受擊的路障／建築本體
   * （頓幀閃白用，沒有就不閃、只凍攻擊者）。
   */
  hitBlock: (damage: number, y: number) => boolean | void;
  blockBody?: HitstopBody;
  player: { x: number; y: number; alive: boolean; body?: HitstopBody };
  /**
   * 打到主角；fromX/fromY 是霧屍腳底，用來決定擊退方向；src 是出手的霧屍（糾纏用）。
   * 回傳 false = 沒真的打中（無敵、閃身步閃開），不觸發命中頓幀。
   */
  hitPlayer: (damage: number, fromX: number, fromY: number, src?: Zombie) => boolean | void;
  /**
   * 據點建築的阻擋（沙包牆等）：依霧屍位置回傳比 blockX 更前面的擋路線，沒有就回傳 null。
   */
  blockerFor?: (x: number, y: number) => { blockX: number; hit: (damage: number, y: number) => boolean | void; body?: HitstopBody } | null;
  /** 地面效果的速度倍率（陷阱、照明燈），1 代表不影響 */
  speedMul?: (x: number, y: number) => number;
  /** 其他可被盯上的目標（NPC 夥伴）；和主角一樣，只有站在擋路線外側才會被追 */
  others?: ZombieTarget[];
  /** 場上所有霧屍（護理師的治療光環用） */
  zombies?: Zombie[];
  /** 多近會盯上主角／夥伴（不填用預設值）；探索戰鬥設很大，霧屍會一路追過來 */
  aggroRange?: number;
}

/** 能被頓幀凍結／閃白的受擊者本體（Player／Companion／Barricade／Building） */
export interface HitstopBody {
  setHitstop(ms: number, flashMs?: number): void;
}

export interface ZombieTarget {
  x: number;
  y: number;
  alive: boolean;
  /** 受擊者本體（頓幀凍結＋閃白用）；誘餌車、倖存者等沒有實體的目標不填 */
  body?: HitstopBody;
  /** fromX/fromY 是霧屍腳底；src 是出手的霧屍。回傳 false = 沒打中（閃避／無敵），不觸發頓幀 */
  hit: (damage: number, fromX: number, fromY: number, src?: Zombie) => boolean | void;
  /** 誘餌（響警報的車）：距離乘上這個值，越小越吸引霧屍；預設 1 */
  lure?: number;
}

export class Zombie extends Phaser.GameObjects.Sprite {
  readonly def: EnemyDef;
  /** 這隻的職業、外觀、裝備、變異（見 ZombieFactory） */
  readonly spec: ZombieSpec;
  hp: number;
  readonly maxHp: number;
  /** 腳底位置，所有判定都用它（sprite 的 y 會因走路顛簸而偏移） */
  footX: number;
  footY: number;
  attackTimer = 0;
  speedJitter: number;
  /** 走路動態用的相位，讓每隻步伐不同步 */
  walkPhase = Math.random() * Math.PI * 2;
  /** 朝路障前進時想站的 y，讓屍群沿著柵欄散開而不是擠成一點 */
  /** 繞過掩體時 PropSystem 會改這個值，讓牠沿著邊緣走過去而不是一直頂著 */
  laneY: number;
  walkKey: string;
  attackKey: string;
  /** 合成的原貼圖（斷肢版本都從它切） */
  readonly baseKey: string;
  /** 人形霧屍用的底圖規格（影格大小、腳底、脖子、頭頂錨點、判定框） */
  readonly base: ZombieBaseSpec;
  /** 斷手：攻擊力變弱；斷腳：趴在地上爬 */
  armLost = false;
  legLost = false;
  /** 被打中時往後仰的角度，逐漸回正 */
  hitLean = 0;
  /** 被鈍器打飛的滑行速度（像素／秒） */
  knockVX = 0;
  /** 攻擊時往前撲的位移（跟隨收招曲線算出，見 zombieAttackFeel） */
  lunge = 0;
  /** 跟隨收招剩餘／總長（秒）與方向：命中後過衝停住、再緩出收回 */
  atkFollowT = 0;
  atkFollowDur = 0.3;
  atkFollowDir = 1;
  /** 蓄力抖動幅度（px，zombieAI 每幀依前搖進度設定，sync 套用） */
  atkTremble = 0;
  /** 攻擊前搖剩幾秒（> 0 代表正在蓄力，這段不移動） */
  atkWind = 0;
  /** 前搖往後仰的程度 0..1 與方向 */
  atkPose = 0;
  atkDir = 1;
  /** 卡肉抖動：到這個時間（真實時間 ms）前原地左右抖，幅度 px */
  shakeUntil = 0;
  shakeAmp = 0;
  /** 頓幀凍結到何時（真實時間 ms）：期間 AI／移動／動畫停住，閃白與抖動照常 */
  hitstopUntil = 0;
  private flashWhiteUntil = 0;
  private flashGen = 0;

  get frozen(): boolean {
    return !!this.scene && this.scene.game.loop.time < this.hitstopUntil;
  }

  /** 這隻的攻擊分類（一般／跑屍／巨屍／動物）：頓幀、蓄力、跟隨參數都依它 */
  get attackKind(): ZombieAttackKind {
    return classifyZombieAttack(this.spec.body, this.spec.profession.id, this.spec.profession.base);
  }

  /**
   * 頓幀：凍結 ms 毫秒（取最長不疊加）。flashMs > 0 才閃白——
   * 受擊者閃白、攻擊者不閃（Fx.hitstop 的 flashTargets 決定）。
   */
  setHitstop(ms: number, flashMs = 0): void {
    if (!this.scene || this.dead) return;
    const now = this.scene.game.loop.time;
    this.hitstopUntil = Math.max(this.hitstopUntil, now + ms);
    if (this.anims.isPlaying) this.anims.pause();
    if (flashMs > 0) this.flashHit(flashMs);
  }

  /**
   * 受擊閃白一致化（批次3）：白閃 whiteMs → 轉紅 80ms → 回復原色，
   * 主角／隊員／霧屍同一套節奏。重複受擊只把白閃結束時間取 max，
   * 不疊加；舊計時器用世代編號失效，不會把新閃白提前關掉。
   */
  flashHit(whiteMs: number): void {
    if (!this.scene || this.dead) return;
    const now = this.scene.game.loop.time;
    this.flashWhiteUntil = Math.max(this.flashWhiteUntil, now + whiteMs);
    this.setTintFill(0xffffff);
    this.hat?.setTintFill(0xffffff);
    const gen = ++this.flashGen;
    const wait = this.flashWhiteUntil - now;
    this.scene.time.delayedCall(wait, () => {
      if (!this.scene || this.dead || gen !== this.flashGen) return;
      if (this.scene.game.loop.time < this.flashWhiteUntil) return;
      this.setTint(0xff7a6a);
      this.hat?.setTint(0xff7a6a);
      this.scene.time.delayedCall(80, () => {
        if (!this.scene || this.dead || gen !== this.flashGen) return;
        restoreTint(this);
      });
    });
  }

  /** 命中後開始跟隨收招：過衝 → 停住（頓幀期間計時凍結）→ 緩出收回 */
  startFollow(dir: number): void {
    this.atkFollowDur = zombieFollowDur(this.attackIntervalNow);
    // 命中瞬間身體已撲到過衝峰值（曲線 k=0.2）：頓幀就定格在這個姿勢，
    // 頓幀結束後才從峰值微沉、緩出收回
    this.atkFollowT = this.atkFollowDur * 0.8;
    this.atkFollowDir = dir;
    this.lunge = dir * ZOMBIE_LUNGE_PEAK[this.attackKind] * this.s;
  }

  /** 跟隨收招推進（頓幀凍結時不呼叫，畫面定格在過衝姿勢） */
  private tickFollow(dt: number): void {
    if (this.atkFollowT <= 0) return;
    this.atkFollowT = Math.max(0, this.atkFollowT - dt);
    const k = 1 - this.atkFollowT / Math.max(0.01, this.atkFollowDur);
    this.lunge = this.atkFollowDir * ZOMBIE_LUNGE_PEAK[this.attackKind] * zombieFollowCurve(k) * this.s;
    if (this.atkFollowT <= 0) this.lunge = 0;
  }
  /** 擊飛：離地高度、垂直速度、還能彈幾次、這次撞倒了誰 */
  lift = 0;
  liftVy = 0;
  airborne = false;
  bounces = 0;
  bowled = new Set<Zombie>();
  /** 受擊動作剩餘秒數；倒地中（落地後到爬起來）；目前蓋掉動畫的影格（-1 沒有） */
  hitT = 0;
  downed = false;
  bouncing = false;
  reactFrame = -1;
  /**
   * 趴姿（見 data/zombies.ts 的 PRONE）：fall 往前撲倒中、crawl 趴著往目標爬、getup 趴姿起身；null 沒有趴著。
   * proneT 是這一段剩下的秒數，tripCd 是多久內不會再被絆倒。
   */
  proneState: 'fall' | 'crawl' | 'getup' | null = null;
  proneT = 0;
  proneLen = 1;
  tripCd = 0;
  dead = false;
  /**
   * 從哪一側進攻：1 = 從右邊往左走（預設），-1 = 從左邊往右走（雙面據點的左側）。
   * 擋路線、追人、衝刺都依這個方向鏡像；生成時由場景設定，配合同一側的 ZombieContext。
   */
  side: 1 | -1 = 1;
  /** 下次低吼前的秒數（給音效用） */
  groanIn = 1 + Math.random() * 6;

  // ── 裝備與能力 ──
  /** 頭盔（擋爆頭，耐久歸零就被打飛） */
  helmet: ArmorPiece | null;
  /** 防彈背心（擋身體，耐久歸零就失效） */
  vest: ArmorPiece | null;
  /** 硬直剩餘秒數：期間不能移動、不能攻擊（近戰武器用 stagger() 施加） */
  stunTimer = 0;
  hat: Phaser.GameObjects.Image | null = null;
  mark: Phaser.GameObjects.Image | null = null;
  /** 治療型（護理師）的優先目標圖示：頭上綠十字圈，位置由 zombieBody.syncGear 跟 */
  healMark: Phaser.GameObjects.Container | null = null;
  /** 最近一次受擊被護甲吸收的比例 0..1（0 = 打肉；命中回饋讀這個，見 zombieBody.mitigate） */
  lastArmorRatio = 0;
  enraged = false;
  sinceHit = 99;
  healTimer = Math.random() * HEAL_AURA.interval;

  // ── 動物 ──
  /** 屍鴉飛行高度（像素，腳底往上） */
  alt = 0;
  crowState: 'approach' | 'dive' | 'retreat' = 'approach';
  crowTimer = 0;
  crowShadow: Phaser.GameObjects.Ellipse | null = null;
  /** 屍犬撲咬：冷卻、剩餘時間、速度、這次撲咬打中沒 */
  pounceCd = Math.random() * POUNCE.cooldown;
  pounceT = 0;
  pounceVx = 0;
  pounceVy = 0;
  pounceHit = false;
  /** 屍熊衝撞過了沒（每隻只撞第一下） */
  charged = false;

  // ── 狂奔屍 ──
  /** stalk 走近 → windup 嘶吼蓄力 → dash 直線衝刺 → recover 喘氣 */
  dashState: 'stalk' | 'windup' | 'dash' | 'recover' = 'stalk';
  dashT = 0;
  dashCd = 0.5 + Math.random();
  dashDir = -1;
  dashVx = 0;
  dashVy = 0;
  /** 這次衝刺鎖定的目標（null = 衝路障） */
  dashTarget: ZombieTarget | null = null;
  alertIcon: Phaser.GameObjects.Text | null = null;
  /** 蓄力時地上的衝刺路線（紅色虛線，越接近起跑越亮） */
  dashLine: Phaser.GameObjects.Graphics | null = null;

  constructor(scene: Phaser.Scene, x: number, y: number, spec: ZombieSpec) {
    super(scene, x, y, spec.def.texture);
    this.spec = spec;
    this.def = spec.def;
    this.hp = spec.def.hp;
    this.maxHp = spec.def.hp;
    this.helmet = spec.helmet ? { ...spec.helmet } : null;
    this.vest = spec.vest ? { ...spec.vest } : null;
    const def = spec.def;
    this.footX = x;
    this.footY = clampLaneY(y);
    this.laneY = this.footY;
    this.baseKey = def.texture;
    this.base = zombieBaseOf(def.texture);
    // 斷肢／爆頭碎塊的貼圖趁空檔先切好，第一次打斷手、爆頭時才不會卡住（手機上很明顯）
    if (spec.body === 'human') warmGore(scene, this.baseKey, true);
    this.walkKey = `${def.texture}_walk`;
    this.attackKey = `${def.texture}_attack`;
    // 外觀貼圖在擲出後、生成前可能被貼圖預算淘汰掉動畫：生成當下補註冊（P0-3）
    if (spec.body === 'human') ensureZombieAnims(scene, def.texture);
    // 人形的腳底列、影格大小跟著底圖（一般霧屍 64 格第 62 列、巨屍 72 格第 69 列）；動物各自的腳底列見 ANIMAL_FRAMES
    if (spec.body !== 'human') {
      const info = ANIMAL_FRAMES[spec.body];
      this.setOrigin(0.5, spec.body === 'crow' ? 0.5 : info.footRow / info.h);
    } else this.setOrigin(0.5, scene.anims.exists(this.walkKey) ? this.base.foot / this.base.size : 1);
    if (spec.body === 'crow') {
      this.alt = CROW.cruiseAlt + Phaser.Math.Between(-10, 14);
      this.crowShadow = scene.add.ellipse(x, this.footY, 12, 3, 0x000000, 0.3);
    }
    // 美術素材朝右繪製，霧屍預設往左走所以水平翻轉
    this.setFlipX(true);
    // 顯示一律等比縮放，不做非等比拉伸：一般霧屍高 56、跑屍 54、巨屍 62（職業 scale = 目標高／原生高）。
    // 個體隨機高矮夾在 ±4%（ZombieFactory 擲的隨機倍率超出就收回）；巨型變異的等比放大保留。
    if (spec.body === 'human') {
      const baseScale = spec.profession.scale;
      const mutScale = spec.mutations.reduce((k, m) => k * (m.scaleMul ?? 1), 1);
      const jitter = Phaser.Math.Clamp((def.scale ?? 1) / (baseScale * mutScale), 0.96, 1.04);
      def.scale = baseScale * mutScale * jitter;
    }
    this.setScale(this.displayScale); // 顯示放大 CHAR_DISPLAY 倍（P1-5）；判定框用未放大的 s
    if (spec.hat !== 'none' && scene.textures.exists(GEAR_TEXTURE)) {
      const art = HAT_ART[spec.hat];
      this.hat = scene.add.image(x, y, GEAR_TEXTURE, spec.hat);
      this.hat.setData('ox', (art.ax + 0.5) / art.rows[0].length).setData('oy', (art.ay + 0.5) / art.rows.length);
    }
    if (spec.mutations.length && scene.textures.exists(GEAR_TEXTURE)) {
      this.mark = scene.add.image(x, y, GEAR_TEXTURE, 'mark').setTint(spec.mutations[0].mark);
    }
    if (spec.profession.ability === 'heal_aura') {
      // 優先目標圖示：綠十字＋圈，屍群裡一眼認出要先打誰（程式繪圖，不加貼圖）
      const g = scene.add.graphics();
      g.fillStyle(0x0d2818, 0.75).fillCircle(0, 0, 7);
      g.lineStyle(1.5, 0x7aff9a, 0.95).strokeCircle(0, 0, 7);
      g.fillStyle(0x7aff9a, 1).fillRect(-1.5, -4.5, 3, 9).fillRect(-4.5, -1.5, 9, 3);
      this.healMark = scene.add.container(x, y - 64, [g]);
    }
    restoreTint(this);
    if (scene.anims.exists(this.walkKey)) {
      this.play({ key: this.walkKey, startFrame: Phaser.Math.Between(0, 3) });
      // 跑得快的步伐也快
      this.anims.timeScale = spec.body === 'human' ? Phaser.Math.Clamp(def.speed / 18, 0.6, 2) : 1;
    }
    // 一點點速度差，讓屍群不會疊成一直線
    this.speedJitter = Phaser.Math.FloatBetween(0.85, 1.15);
    scene.add.existing(this);
    sync(this, 0);
    const shadowW = { human: 22, dog: 30, bear: 56, crow: 0 }[spec.body];
    if (shadowW) Fx.of(scene)?.attachShadow(this, shadowW * this.displayScale);
    GameEvents.of(scene).emit('enemy:spawn', { enemyId: def.id, x, y: this.footY });
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.hat?.destroy();
      this.mark?.destroy();
      this.healMark?.destroy();
      this.crowShadow?.destroy();
      this.alertIcon?.destroy();
      this.dashLine?.destroy();
    });
  }

  /** 目前的移動速度與攻擊間隔（暴走時變快） */
  get speedNow(): number {
    return this.def.speed * (this.enraged ? ENRAGE.speedMul : 1) * (this.legLost ? GORE.crawl.speedMul : 1) * (this.proneState ? PRONE.speedMul : 1);
  }

  get attackIntervalNow(): number {
    return this.def.attackInterval * (this.enraged ? ENRAGE.attackIntervalMul : 1) * (this.legLost ? GORE.crawl.attackMul : 1);
  }

  /** 攻擊力（斷手變弱） */
  get damageNow(): number {
    return this.def.damage * (this.armLost ? GORE.armDamageMul : 1);
  }

  /** 施加硬直（近戰武器用）；硬直抵抗高的職業（消防員）只會頓一下 */
  stagger(seconds: number): void {
    this.stunTimer = Math.max(this.stunTimer, seconds * (1 - this.spec.staggerResist));
  }

  /** 邏輯尺寸倍率：判定框、攻擊站位都用這個，不隨顯示放大（玩法平衡不變） */
  get s(): number {
    return this.def.scale ?? 1;
  }

  /** 顯示倍率 = 邏輯倍率 × CHAR_DISPLAY（P1-5 場景放大）；影子、屍體、斷肢等視覺跟這個走 */
  get displayScale(): number {
    return this.s * CHAR_DISPLAY;
  }

  /**
   * 命中判定框：走路圖的影格四周有透明邊，所以不用整張圖的外框，
   * 只取身體所在的中間區域。以腳底為準，不受走路顛簸影響。
   */
  /** 正在出手前搖（一般攻擊蓄力或狂奔屍嘶吼）：自動瞄準優先打這種 */
  get winding(): boolean {
    return !this.dead && (this.atkWind > 0 || this.dashState === 'windup');
  }

  getHitRect(): Phaser.Geom.Rectangle {
    const s = this.s;
    switch (this.spec.body) {
      case 'dog':
        return new Phaser.Geom.Rectangle(this.footX - 17 * s, this.footY - 19 * s, 34 * s, 19 * s);
      case 'bear':
        return new Phaser.Geom.Rectangle(this.footX - 31 * s, this.footY - 44 * s, 62 * s, 44 * s);
      case 'crow': {
        // 飛在空中：判定框跟著高度走，比圖稍大一點，不然太難打
        const cy = this.footY - this.alt;
        return new Phaser.Geom.Rectangle(this.footX - 11 * s, cy - 8 * s, 22 * s, 15 * s);
      }
      default: {
        if (this.legLost || this.proneState) {
          // 趴在地上爬：又寬又矮
          return new Phaser.Geom.Rectangle(this.footX - 18 * s, this.footY - 24 * s, 36 * s, 24 * s);
        }
        const w = this.base.hit.w * s;
        const h = this.base.hit.h * s;
        return new Phaser.Geom.Rectangle(this.footX - w / 2, this.footY - h, w, h);
      }
    }
  }

  /** 頭部區域：人形是判定框上方 25%；屍犬的頭抬得高，上方 40%；屍鴉不分頭身 */
  isHeadshot(hitY: number): boolean {
    if (this.spec.body === 'crow') return false;
    const r = this.getHitRect();
    return hitY <= r.y + r.height * (this.spec.body === 'dog' || this.legLost || this.proneState ? 0.4 : 0.25);
  }

  update(dt: number, ctx: ZombieContext): void {
    // 同一幀先被隊員／砲塔打死：sprite 已銷毀、anims 不存在，陣列要到幀尾才清掉
    if (this.dead || !this.scene) return;
    if (this.frozen) {
      // 頓幀：AI、移動、受擊計時全停；只同步位置讓閃白／抖動（真實時間）看得到
      sync(this, 0, 0);
      return;
    }
    if (this.anims.isPaused) this.anims.resume();
    this.tickFollow(dt);
    update(this, dt, ctx);
  }

  /** 原地走路（圖鑑用）：只更新動態與頭飾，不移動 */
  idle(dt: number): void {
    if (this.dead) return;
    updateAbilities(this, dt, {} as ZombieContext);
    this.walkPhase += dt * (4 + this.speedNow * 0.12);
    sync(this, 1, dt);
  }

  // ───────────────────── 狂奔屍 ─────────────────────

  // ───────────────────── 動物行為 ─────────────────────

  /** 夾住腳底 y：烏鴉會飛，多樓層據點裡可以在各層之間移動；其他霧屍只能待在自己那層 */
  clampY(y: number): number {
    return this.spec.body === 'crow' ? clampFlyY(y) : clampLaneY(y);
  }

  /** 這隻的攻擊前搖長度（秒） */
  get windupLen(): number {
    return Phaser.Math.Clamp(this.attackIntervalNow * ATTACK.ratio, ATTACK.min, ATTACK.max);
  }

  /**
   * 互相推開：兩隻在地面上太近時沿著彼此的方向各退一半，
   * 屍群會沿著柵欄散成一排、圍住主角時也會散成一圈，而不是疊成一團。
   * 地面距離把 y 放大計算（前後方向較「擠」），由場景每幀對所有霧屍兩兩呼叫。
   */
  static separate(a: Zombie, b: Zombie): void {
    if (a.dead || b.dead) return;
    if (a.airborne || b.airborne) return;
    // 飛在天上的不推擠
    if (a.spec.body === 'crow' || b.spec.body === 'crow') return;
    const Y_WEIGHT = 2;
    const dx = b.footX - a.footX;
    const dy = (b.footY - a.footY) * Y_WEIGHT;
    const minDist = 14 * CHAR_DISPLAY * Math.max(a.s, b.s); // 身體放大後站位間距跟著放寬，避免疊成一團
    const dist = Math.hypot(dx, dy);
    if (dist >= minDist) return;
    let nx: number;
    let ny: number;
    if (dist < 0.01) {
      const r = Math.random() * Math.PI * 2;
      nx = Math.cos(r);
      ny = Math.sin(r);
    } else {
      nx = dx / dist;
      ny = dy / dist;
    }
    const push = (minDist - dist) / 2;
    a.footX -= nx * push;
    b.footX += nx * push;
    a.footY = a.clampY(a.footY - (ny * push) / Y_WEIGHT);
    b.footY = b.clampY(b.footY + (ny * push) / Y_WEIGHT);
    a.laneY = a.footY;
    b.laneY = b.footY;
  }

  /** 有 H3 受擊影格的霧屍（一般人形）：受擊、擊飛、落地、爬起直接換格，不靠程式傾斜 */
  get hasReact(): boolean {
    return this.spec.body === 'human' && this.texture.has(String(REACT_FRAMES.getup[3]));
  }

  // ───────────────────── 趴姿 ─────────────────────

  /** 底圖有趴姿影格（一般霧屍第 26–35 格）；斷腳的另外用爬行貼圖 */
  get hasProne(): boolean {
    return this.spec.body === 'human' && !this.legLost && this.texture.has(String(PRONE_FRAMES.getup[2]));
  }

  /** 正趴在地上（撲倒、爬行、起身中）：抓到主角時是抓腳 */
  get prone(): boolean {
    return this.proneState !== null;
  }

  /**
   * 往前撲倒：被從背後打飛、或腳被打中絆倒。slide 是往前滑的速度（像素／秒）。
   * 撲倒 → 趴著往活人爬一段 → 趴姿起身（見 PRONE）。
   */
  fallForward(dir: number, slide = 0): void {
    if (this.dead || !this.hasProne) return;
    cancelWindup(this);
    if (this.dashState === 'windup' || this.dashState === 'dash') cancelDash(this);
    this.airborne = false;
    this.lift = 0;
    this.liftVy = 0;
    this.downed = false;
    this.bouncing = false;
    this.hitT = 0;
    this.hitLean = 0;
    this.stunTimer = 0;
    this.attackTimer = 0;
    this.atkFollowT = 0;
    this.lunge = 0;
    this.knockVX = (Math.sign(dir) || 1) * slide;
    this.proneState = 'fall';
    this.proneT = this.proneLen = PRONE.fall;
    this.tripCd = PRONE.tripCooldown;
    if (this.anims.isPlaying) this.anims.stop();
    // 朝撲倒的方向（屍體面向那邊）
    this.setFlipX(dir < 0);
  }

  /** 正在硬直（近戰處決、子彈打暈） */
  get stunned(): boolean {
    return this.stunTimer > 0;
  }

  /**
   * 子彈打到這裡會不會被擋下、不再往後穿：看這一槍打到的部位剩多少護甲（≥ 30% 就停）。
   * 只是預判，不會扣裝備耐久。
   */
  stopsBullet(info: Pick<DamageInfo, 'type' | 'penetration' | 'headshot'>): boolean {
    const raw = info.headshot ? (this.helmet?.armor ?? 0) : Math.max(this.vest?.armor ?? 0, this.spec.bodyArmor);
    return armorAfter(raw, info.type, info.penetration) >= 0.3;
  }

  /** 武器的統一入口：先上硬直（已含職業抗性），再交給 takeDamage 扣血與結算護甲 */
  takeHit(info: DamageInfo): boolean {
    if (this.dead) return false;
    if (info.stagger > 0) this.stagger(info.stagger);
    return takeDamage(this, info.amount, info.knockback, {
      headshot: info.headshot,
      dirX: info.dirX,
      type: info.type,
      penetration: info.penetration,
      hitY: info.hitY,
      heavy: info.heavy,
      gore: info.gore,
    });
  }

  takeDamage(amount: number, knockback: number, info: HitInfo = {}): boolean {
    return takeDamage(this, amount, knockback, info);
  }

  /** 斷手：前臂飛出去，照樣往前走，但攻擊力變弱 */
  loseArm(dir: number): void {
    if (this.armLost || this.dead) return;
    const key = this.legLost ? crawlTexture(this.scene, this.baseKey, true) : armlessTexture(this.scene, this.baseKey);
    const parts = goreParts(this.scene, this.baseKey);
    if (!key || !parts) return;
    this.armLost = true;
    swapTexture(this, key);
    const facing = this.flipX ? -1 : 1;
    const y = this.legLost ? this.footY - 10 * this.s : this.footY - 32 * this.s;
    Fx.of(this.scene)?.limb(parts, 'arm', this.footX + facing * 14 * this.s, y, dir, this.footY, {
      scale: this.displayScale,
      tint: this.spec.tint ?? this.def.tint,
      flipX: this.flipX,
    });
    GameEvents.of(this.scene).emit('enemy:dismember', { enemyId: this.def.id, x: this.footX, y: this.footY, part: 'arm' });
  }

  /** 斷腳：腿飛出去、倒在地上，之後趴著往前爬 */
  loseLegs(dir: number): void {
    if (this.legLost || this.dead) return;
    const key = crawlTexture(this.scene, this.baseKey, this.armLost);
    const parts = goreParts(this.scene, this.baseKey);
    const info = key ? crawlInfoOf(key) : undefined;
    if (!key || !parts || !info) return;
    this.legLost = true;
    // 倒地中、受擊動作、趴姿都取消，直接趴下
    this.proneState = null;
    this.downed = false;
    this.hitT = 0;
    this.lift = 0;
    this.hitLean = 0;
    this.reactFrame = -1;
    swapTexture(this, key);
    this.setOrigin(info.cx / this.base.size, this.base.foot / this.base.size);
    const fx = Fx.of(this.scene);
    fx?.limb(parts, 'leg', this.footX, this.footY - 14 * this.s, dir, this.footY, {
      scale: this.displayScale,
      tint: this.spec.tint ?? this.def.tint,
      flipX: this.flipX,
    });
    fx?.dust(this.footX, this.footY, 6);
    // 頭飾在倒下時掉了
    knockOffHat(this, dir, 0.6);
    this.stagger(0.6);
    GameEvents.of(this.scene).emit('enemy:dismember', { enemyId: this.def.id, x: this.footX, y: this.footY, part: 'leg' });
  }

  /** 卡肉期間原地左右抖（用真實時間，畫面停住也照抖） */
  hitShake(ms: number, amp: number): void {
    // 同一刀裡已經被銷毀（例如腫脹霧屍爆開把旁邊的炸死、屍體直接回收）：scene 已經不在了
    if (!this.scene) return;
    this.shakeUntil = this.scene.game.loop.time + ms;
    this.shakeAmp = amp;
  }

  get inAir(): boolean {
    return this.airborne;
  }

  /**
   * 重擊打飛：拋物線飛起 → 落地彈一次 → 滑行 → 倒地一段時間再爬起來。
   * power 是起飛的垂直速度（px/s），dist 是大約的水平距離。動物和重量級（擊退抗性高）飛不高。
   */
  launch(dir: number, power: number, dist: number): void {
    if (this.dead || this.spec.body === 'crow' || this.legLost) return;
    const res = this.spec.knockbackResist;
    if (res >= 0.8) return;
    // 從背後打（打的方向＝牠面向的方向）：不是往後飛，而是往前撲倒、臉朝下滑出去
    const facing = this.flipX ? -1 : 1;
    if (this.hasProne && !this.airborne && Math.sign(dir) === facing) {
      this.fallForward(dir, dist * (1 - res) * KNOCK_SLIDE_DECAY * 0.7);
      return;
    }
    this.proneState = null;
    // 空中追打（浮空連段）：再被打只會小彈一下，不會越打越高
    const k = (1 - res) * (this.airborne || this.lift > 0 ? 0.55 : 1);
    this.airborne = true;
    this.liftVy = -power * k;
    this.bounces = 1;
    this.bowled.clear();
    const air = (2 * power * k) / LAUNCH.gravity;
    this.knockVX = (Math.sign(dir) || 1) * ((dist * k) / Math.max(0.15, air));
    this.hitLean = this.hasReact ? 0 : (Math.sign(dir) || 1) * 35;
    this.bouncing = false;
    this.downed = false;
    this.stunTimer = Math.max(this.stunTimer, 3);
  }

}
