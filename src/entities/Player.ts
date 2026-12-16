import Phaser from 'phaser';
import { CHAR_DISPLAY, clampLaneY, depthForY } from '../config';
import { FEEL } from '../feel/FeelConfig';
import { Fx } from '../fx/Fx';
import { GameEvents } from '../systems/GameEvents';
import { GameState } from '../state/GameState';
import { heroBodyTexture, heroBuild } from '../art/HeroArt';
import { isArmless } from '../art/WeaponArt';
import {
  LUCKY_RIG_COLORS,
  hasLuckyArt,
  luckyActDone,
  luckyActFrame,
  luckyHideAct,
  luckyMeleeFrame,
  luckyMuzzle,
  luckyStabAct,
  type LuckyAct,
} from '../art/LuckyArt';
import type { RigColors, WeaponRig } from './WeaponRig';
import { GRIP_OF, gripKey, gripSheet, type GripAnchor, type GripSheet } from '../art/MeleeGrip';
import { AKAI_HIT_SEQ, AKAI_MELEE_SEQ, CREW_FRAMES, CREW_MELEE_POSES, LUCKY_GUN_INBETWEEN, crewMeleeFrame } from '../art/frameAnim';
import { hasCrewFrames } from '../art/CrewArt';
import { ACTION_ORIGIN, actionKey, gunActionFrame, gunMuzzle, gunPose, meleeActionFrame } from '../art/HeroActionArt';

export interface PlayerBounds {
  minX: number;
  maxX: number;
}

/**
 * 主角：在 2.5D 地面帶上自由移動（左右＋前後）。
 * footX / footY 是腳底位置，所有判定都用它；sprite 的 x/y/角度/縮放會因為呼吸、
 * 走路、後座力、受擊等表演而偏移，不拿來做判定。
 *
 * 手感（數值在 src/feel/FeelConfig.ts）：
 * - 有加速度與煞車，不是瞬間到全速
 * - 倒退走（移動方向和瞄準方向相反）較慢
 * - 走路身體前傾、腳步揚塵；轉身時擠壓一下
 * - 被打：閃白轉紅、往後擊退、無敵時間內閃爍
 */
/** 衝刺的慣性：煞車多慢（越小滑越遠）、停止衝刺後慣性持續幾秒 */
const SKID = { decel: 2.6, time: 0.5 };

type FramePick = (phase: string, k: number, contact: boolean) => number;
/**
 * 揮擊影格的排法。第 1 招的 6 格：0 棒在肩後、1 舉起、2 打到正前方（命中格）、3 揮過頭、4 棒子豎起、5 回到備戰。
 * back／chop 是第 2、3 招還沒有專屬影格時，借這 6 格排出來的暫代版本。
 */
// 逐格補幀序列 AKAI_MELEE_SEQ = [0,6,1,7,2,8,3,9,4,10,5]（原 6 格 + 補幀 6–10）
const MELEE_FRAMES: Record<'own' | 'back' | 'chop', FramePick> = {
  own: (ph, k, hit) =>
    ph === 'windup' ? (k < 0.35 ? 0 : k < 0.7 ? 6 : 1) : ph === 'active' ? (hit || k < 0.4 ? 7 : k < 0.7 ? 2 : 8) : k < 0.35 ? 3 : k < 0.65 ? 9 : k < 0.85 ? 4 : 10,
  // 回掃：從揮過頭的位置直接反手拉回來
  back: (ph, k, hit) =>
    ph === 'windup' ? (k < 0.5 ? 3 : 8) : ph === 'active' ? (hit || k < 0.4 ? 2 : k < 0.7 ? 7 : 1) : k < 0.4 ? 6 : k < 0.7 ? 0 : 10,
  // 下劈：棒子高舉蓄力，再一口氣劈到底
  chop: (ph, k, hit) =>
    ph === 'windup' ? (k < 0.4 ? 4 : k < 0.7 ? 9 : 1) : ph === 'active' ? (hit || k < 0.4 ? 7 : k < 0.7 ? 2 : 8) : k < 0.4 ? 3 : k < 0.7 ? 9 : 10,
};
void AKAI_MELEE_SEQ;

export class Player {
  readonly sprite: Phaser.GameObjects.Sprite;
  footX: number;
  footY: number;
  hp: number;
  /** 血量下限：開局教學設 1，怎麼打都不會倒下 */
  minHp = 0;
  readonly maxHp: number;
  /** 1 面向右、-1 面向左 */
  facing = 1;
  /** 目前速度（像素 / 秒） */
  vx = 0;
  vy = 0;
  /** 被打後的無敵時間（秒），避免一群霧屍同一幀把人秒掉 */
  private hurtCooldown = 0;
  private walkPhase = 0;
  private aiAnim = false;
  /** AI 影格的球棒揮擊正在播放（WeaponRig 這時不畫手與球棒） */
  aiMeleeFrame = -1;

  /** 依近戰階段挑揮擊影格；回傳 true 表示由角色影格自己畫手與球棒 */
  /** 揮擊用哪張影格表：連段第 2、3 招有自己的影格就用（akai_ai_melee2／3），沒有就借第 1 招的格子 */
  aiMeleeKey = 'akai_ai_melee';
  /** 持武器待機／走路影格的後綴（鋁棒 '_bat'；其他武器 '_knife' 等，見 docs/ai-art/MELEE_WEAPONS.md） */
  private aiHoldSuffix = '_bat';

  /**
   * 每把近戰武器的影格表名稱。鋁棒沿用原本的檔名；其他武器是
   * akai_ai_idle_<id>、akai_ai_walk_<id>、akai_ai_melee_<id>_<招>（衝刺攻擊是 _dash）。
   */
  private static meleeKeys(weapon: string): { hold: string; step: (n: number, dash: boolean) => string } {
    if (weapon === 'bat') return { hold: '_bat', step: (n) => (n > 1 ? `akai_ai_melee${n}` : 'akai_ai_melee') };
    return { hold: `_${weapon}`, step: (n, dash) => `akai_ai_melee_${weapon}_${dash ? 'dash' : n}` };
  }

  /** 新風格握姿：這一格用哪張握姿表、第幾格（null = 沒在用） */
  private gripUse: { key: string; frame: number; data: GripSheet } | null = null;
  /** 握姿影格上「手」在世界座標的位置與武器角度，WeaponRig 把武器疊在這裡 */
  grip: GripAnchor | null = null;
  /** 握姿表用的角色名（阿凱 = akai） */
  private readonly gripHero: string | null;
  private readonly heroId: string;
  /** 新風格阿凱（art/ai/out/akai_new）：備戰、受擊、倒地都有自己的影格 */
  private readonly newLook: boolean;
  /** 好運姐 128 動作（src/art/LuckyArt.ts）：待機、走、蹲走、受擊、倒下都有影格，手臂畫在圖裡 */
  private readonly luckyLook: boolean;
  /** 蹲低潛行（場景每格設定：潛入中還沒被發現）。有蹲走影格的主角才看得出來 */
  crouch = false;
  /** 身體圖來自新風格隊員底圖（本來就沒手臂、6.5 頭身） */
  private readonly armlessBody: boolean;
  /** 馬克（隊員底圖）：有執行期生成的逐格影格（走路／受擊／倒地／近戰揮擊） */
  private readonly crewFramed: boolean;
  /** 馬克近戰身體影格（相對索引 0–7，-1 = 沒在揮）；ready 備戰站姿也算 */
  private crewMeleeBody = -1;
  private crewMeleePhase = '';
  /** 近戰備戰（沒在揮）：播哪一張備戰影格，武器照握把資料疊上 */
  private gripReady: 'akai_ready_idle' | 'akai_ready_walk' | null = null;
  /** 受擊影格剩下的秒數 */
  private hitT = 0;
  /** 頓幀凍結到何時（真實時間 ms）：期間移動與動畫停住，冷卻／無敵照真實時間 */
  private hitstopUntil = 0;

  get frozen(): boolean {
    return this.scene.game.loop.time < this.hitstopUntil;
  }

  private flashWhiteUntil = 0;
  private flashGen = 0;

  /**
   * 頓幀：凍結移動與動畫 ms 毫秒（取最長不疊加）；flashMs > 0 才閃白
   * （受擊者閃、攻擊者不閃，見 Fx.hitstop）。震屏、UI 不受影響。
   */
  setHitstop(ms: number, flashMs = 0): void {
    this.hitstopUntil = Math.max(this.hitstopUntil, this.scene.game.loop.time + ms);
    if (this.sprite.anims.isPlaying) this.sprite.anims.pause();
    if (flashMs > 0) this.flashHit(flashMs);
  }

  /**
   * 受擊閃白一致化（批次3）：白閃 whiteMs → 轉紅 75ms → 回復，
   * 與隊員／霧屍同一套節奏；重複受擊取 max 不疊加，舊計時器失效。
   */
  flashHit(whiteMs: number): void {
    const now = this.scene.game.loop.time;
    this.flashWhiteUntil = Math.max(this.flashWhiteUntil, now + whiteMs);
    this.sprite.setTintFill(0xffffff);
    const gen = ++this.flashGen;
    this.scene.time.delayedCall(this.flashWhiteUntil - now, () => {
      if (!this.sprite.active || gen !== this.flashGen) return;
      if (this.scene.game.loop.time < this.flashWhiteUntil) return;
      this.sprite.setTintFill(0xff3b3b);
      this.scene.time.delayedCall(75, () => {
        if (this.sprite.active && gen === this.flashGen) this.sprite.clearTint();
      });
    });
  }
  /** 躲在櫃子裡（房間的躲藏點）：身體變淡、WeaponRig 不畫 */
  hidden = false;
  /** 好運姐：正在播的單次動作（躲進／出櫃子、背刺） */
  private act: LuckyAct | null = null;
  /** 好運姐近戰（刀）這一格用背刺表第幾格；-1＝備戰走路；null＝沒在近戰 */
  private luckyMelee: number | null = null;
  /** 好運姐持槍：手上有槍（場景每格經 syncGun 設定）、剛開槍、正在換彈 */
  private gunOut = false;
  /** 後座那格還要停多久（WeaponRig 的後座退得很快，至少停 0.12 秒才看得到） */
  private gunKickT = 0;
  private gunReloading = false;
  private gunT = 0;
  /** 目前槍械類別（場景 syncGun 傳入）；動作影格依類別挑姿勢 */
  private gunCls: string | undefined;
  /** 瞄準太陡（>50°）時影格水平姿勢不合，退回 WeaponRig */
  private aimSteep = false;
  /** 近戰動作影格（act_* 表第幾格；-1 = 沒在用） */
  private actionMeleeFrame = -1;
  private static readonly HIT_TIME = 0.3;

  /** 新風格阿凱的手臂顏色：捲起的白襯衫袖子＋前臂膚色（取自 akai_walk 的調色盤） */
  get rigColors(): RigColors | undefined {
    if (this.luckyLook) return LUCKY_RIG_COLORS;
    return this.newLook ? { sleeve: 0xb8baad, sleeveHi: 0xe2e4db, skin: 0xd69e82 } : undefined;
  }

  /** 前肩離腳底多高（WeaponRig 從這裡畫手臂）：新風格阿凱比舊圖高；跟著等比顯示縮放走 */
  get shoulderLift(): number {
    if (this.luckyLook) return 41 * this.build.h;
    return (this.newLook || this.armlessBody ? 44 : 35) * this.build.h;
  }

  /** 武器收起來（好運姐蹲低潛行、被打後仰時手臂畫在影格裡，WeaponRig 不畫） */
  get holstered(): boolean {
    return this.hidden || (this.luckyLook && (this.crouch || this.hitT > 0 || !!this.act));
  }

  /** 動作影格表 key（act_akai 等）；素材沒載到回傳 null，退回舊流程 */
  private get actionSheet(): string | null {
    const key = actionKey(this.heroId);
    return key && this.scene.textures.exists(key) ? key : null;
  }

  /** 持槍影格：整個人連武器畫在影格裡（act_*），WeaponRig 不畫手臂與槍 */
  private get gunFramed(): boolean {
    return (
      this.alive && this.gunOut && !this.crouch && this.hitT <= 0 && !this.act &&
      this.luckyMelee === null && this.actionMeleeFrame < 0 && this.aiMeleeFrame < 0 && !this.gripUse && !this.gripReady && !this.hidden && !this.aimSteep &&
      ((!!this.actionSheet && !!gunPose(this.gunCls)) || this.luckyLook)
    );
  }

  /** 目前持槍影格編號（act_* 表；-1 = 沒在用，含好運姐舊 lucky_gun 退回路徑） */
  private get gunActionFrameNow(): number {
    if (!this.actionSheet || !this.gunFramed) return -1;
    return gunActionFrame(this.gunCls, {
      firing: this.gunKickT > 0,
      reloading: this.gunReloading,
      walking: this.walkPhase > 0,
      walkPhase: this.walkPhase,
      gunT: this.gunT,
    }) ?? -1;
  }

  /**
   * 場景每格在 rig.update 之前呼叫：把槍的狀態（類別、剛開槍、換彈、瞄準角）交給身體影格。
   * 持槍格自己畫了手和槍，就叫 WeaponRig 不畫，只用影格量好的槍口位置發射與放火光。
   */
  syncGun(rig: WeaponRig, armed: boolean, cls?: string, aimAngle?: number): void {
    this.gunOut = armed;
    this.gunCls = cls;
    if (aimAngle !== undefined) {
      const rel = Math.abs(Math.atan2(Math.sin(aimAngle), Math.cos(aimAngle)));
      const fromHoriz = Math.min(rel, Math.PI - rel);
      this.aimSteep = fromHoriz > Phaser.Math.DegToRad(50);
    }
    if (rig.kicking) this.gunKickT = Math.max(this.gunKickT, (gunPose(cls)?.fireHoldMs ?? 120) / 1000);
    this.gunReloading = rig.reloading;
    if (!this.gunFramed) {
      rig.framed = null;
      return;
    }
    const mz = this.actionSheet ? gunMuzzle(this.heroId, cls) : null;
    rig.framed = mz
      ? { x: this.footX + this.facing * mz[0] * this.build.w, y: this.footY + mz[1] * this.build.h }
      : luckyMuzzle(this.sprite, this.facing);
    // 立刻換上持槍格（player.update 在這之前已 sync 過）
    this.sync();
  }

  /** 躲進／走出櫃子（好運姐有動作影格；其他主角只是變淡） */
  setHidden(on: boolean): void {
    if (on === this.hidden) return;
    this.hidden = on;
    if (this.luckyLook) this.act = luckyHideAct(!on);
    this.sync();
  }

  /** 背刺（潛行暗殺）：好運姐播刀背刺一輪 */
  playStab(): void {
    if (!this.luckyLook || !this.alive) return;
    this.act = luckyStabAct();
    this.sync();
  }

  /** 姿勢全由影格表現（不疊程式顛簸、傾斜、呼吸） */
  private get framed(): boolean {
    return this.aiAnim || this.luckyLook || this.crewFramed || this.actionMeleeFrame >= 0 || this.gunActionFrameNow >= 0;
  }

  setMeleePose(mp: { phase: string; k: number; contact?: boolean; step?: number; weapon?: string; dash?: boolean; dir?: number } | null): boolean {
    const r = this.applyMeleePose(mp);
    // 立刻換上這一格（player.update 在這之前已經 sync 過，不重畫會慢一格）
    this.sync();
    return r;
  }

  private applyMeleePose(mp: { phase: string; k: number; contact?: boolean; step?: number; weapon?: string; dash?: boolean; dir?: number } | null): boolean {
    // 馬克（隊員底圖）：身體跟著揮（扭轉／前傾／重心），手臂由 WeaponRig 畫、肩膀偏移見 meleeLeanX
    this.crewMeleeBody = this.crewFramed && mp ? crewMeleeFrame(mp.phase, mp.k, mp.dir ?? 1) : -1;
    this.crewMeleePhase = mp?.phase ?? '';
    // 新風格：有這把武器握法的空手握姿影格，就用它，武器由 WeaponRig 疊在手上
    this.gripUse = null;
    this.gripReady = null;
    this.actionMeleeFrame = -1;
    // 好運姐：刀用背刺表的格（手和刀畫在影格裡）；其他近戰走動作影格表（下面）
    this.luckyMelee = this.luckyLook && mp && mp.weapon === 'knife' ? luckyMeleeFrame(mp.phase, mp.k) : null;
    if (this.luckyMelee !== null) return true;
    // 阿凱球棒／匕首／開山刀：既有完整影格表（整個人連武器）優先，不再用空手握姿疊武器
    const aiKeys = Player.meleeKeys(mp?.weapon ?? 'bat');
    const akaiAiSheet = this.aiAnim && mp && this.scene.textures.exists(`akai_ai_idle${aiKeys.hold}`);
    // 動作影格表（act_*）：馬克／好運姐全部近戰、阿凱斧／武士刀／長矛，整個人連武器一格
    if (mp && !akaiAiSheet && this.actionSheet) {
      const f = meleeActionFrame(mp.weapon, mp.phase, mp.k);
      if (f !== null) {
        this.actionMeleeFrame = f;
        this.crewMeleeBody = -1;
        return true;
      }
    }
    // 受擊影格：身體自己畫手，WeaponRig 這段時間不畫手和武器
    if (this.hitT > 0 && this.newLook) return true;
    if (mp && mp.phase === 'ready' && this.newLook) {
      this.gripReady = this.walkPhase > 0 ? 'akai_ready_walk' : 'akai_ready_idle';
      this.aiMeleeFrame = -1;
      return true;
    }
    if (mp && mp.phase !== 'ready' && this.gripHero && !akaiAiSheet) {
      const arch = GRIP_OF[mp.weapon ?? 'bat'];
      const data = arch ? gripSheet(this.scene, this.gripHero, arch) : null;
      if (arch && data) {
        const k = Math.min(0.999, Math.max(0, mp.k));
        const f = Math.min(data.frames.length - 1, MELEE_FRAMES.own(mp.phase, k, !!mp.contact));
        this.gripUse = { key: gripKey(this.gripHero, arch), frame: f, data };
        this.aiMeleeFrame = -1;
        return true;
      }
    }
    const keys = Player.meleeKeys(mp?.weapon ?? 'bat');
    // 這把武器還沒有 AI 影格：交給 WeaponRig 用程式畫手和武器
    if (!this.aiAnim || !mp || !this.scene.textures.exists(`akai_ai_idle${keys.hold}`)) {
      this.aiMeleeFrame = -1;
      return false;
    }
    this.aiHoldSuffix = keys.hold;
    const k = Math.min(0.999, Math.max(0, mp.k));
    if (mp.phase === 'ready') {
      this.aiMeleeFrame = 99; // 持武器待機／走路
      return true;
    }
    const step = mp.step ?? 1;
    const own = keys.step(step, !!mp.dash && mp.weapon !== 'bat');
    if (!this.scene.textures.exists(own) && !this.scene.textures.exists(keys.step(1, false))) {
      this.aiMeleeFrame = 99;
      return true;
    }
    if (this.scene.textures.exists(own)) {
      // 每招自己的影格表：起手 0–1、出手 2（命中格）–3、收招 4–5
      this.aiMeleeKey = own;
      this.aiMeleeFrame = MELEE_FRAMES.own(mp.phase, k, !!mp.contact);
    } else {
      // 還沒有專屬影格：借第 1 招的格子排出不同的順序
      this.aiMeleeKey = keys.step(1, false);
      this.aiMeleeFrame = (step === 2 ? MELEE_FRAMES.back : step === 3 ? MELEE_FRAMES.chop : MELEE_FRAMES.own)(mp.phase, k, !!mp.contact);
    }
    return true;
  }
  private stepIndex = 0;
  /** 往同一個方向連走了幾步（阿凱走滿幾步進入衝刺）、往哪個方向 */
  runSteps = 0;
  private runDir = 0;
  /** 衝刺中（HeroSystem 設定）：有慣性，放開或反向會滑一段 */
  dashing = false;
  private skidT = 0;
  private wasDashing = false;
  private recoil = 0;
  /** 外力（受擊、霰彈後座力）造成的速度，會很快衰減 */
  private pushX = 0;
  private pushY = 0;
  private squashAmt = 0;
  private breath = 0;
  private lean = 0;
  /** 武器負重的移動速度倍率（機槍較慢） */
  speedMul = 1;
  /** 近戰揮擊的身體角度（度），由 MeleeSystem 設定 */
  swingLean = 0;
  /** 主角等比顯示縮放（w = h，目標高／原生高，見 HeroArt.HERO_DISPLAY_H） */
  private readonly build: { w: number; h: number };

  constructor(private scene: Phaser.Scene, x: number, y: number, maxHp: number) {
    this.footX = x;
    this.footY = clampLaneY(y);
    this.maxHp = maxHp;
    this.hp = maxHp;
    // 有擦掉手臂的身體圖就用它，手與武器由 WeaponRig 畫
    // 每位主角有自己的像素形象（src/art/HeroArt.ts）；畫不出來時退回舊的共用圖
    const hero = GameState.data.hero ?? 'soldier';
    this.heroId = hero;
    // 阿凱（student）改用 H3 生成的影格（64×64 腳底在第 61 列，64×72 在第 69 列）
    this.aiAnim = hero === 'student' && scene.anims.exists('akai_ai_walk');
    this.gripHero = hero === 'student' ? 'akai' : null;
    this.newLook = this.aiAnim && scene.anims.exists('akai_ready_idle') && scene.anims.exists('akai_hit');
    this.luckyLook = hero === 'lucky' && hasLuckyArt(scene);
    const heroBody = this.aiAnim ? 'akai_ai_idle' : this.luckyLook ? 'lucky_idle' : heroBodyTexture(scene, hero);
    this.armlessBody = !this.framed && heroBody !== null && isArmless(heroBody);
    this.crewFramed = !this.framed && hasCrewFrames(scene, heroBody);
    // 等比縮放到體型表目標高（阿凱／好運姐 M56、馬克 L60），逐格影格也一樣，不再非等比拉伸
    // 場景顯示放大 CHAR_DISPLAY 倍（P1-5）；選角／主選單立繪仍用 heroBuild 原倍率
    const hb = heroBody ? heroBuild(hero) : { w: 1, h: 1 };
    this.build = { w: hb.w * CHAR_DISPLAY, h: hb.h * CHAR_DISPLAY };
    const body = heroBody !== null || scene.textures.exists('player_body');
    this.sprite = scene.add.sprite(x, this.footY, heroBody ?? (body ? 'player_body' : 'player'), 0);
    // 影格腳底在 64 格中的第 63 列（AI 影格在第 61 列）
    this.sprite.setOrigin(0.5, this.framed ? 63 / 64 : body || scene.anims.exists('player_shoot') ? 63 / 64 : 1);
    if (this.aiAnim) this.sprite.play('akai_ai_idle');
    else if (this.luckyLook) this.sprite.play('lucky_idle');
    this.sync();
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  get invulnerable(): boolean {
    return this.hurtCooldown > 0;
  }

  /** 走路動畫速率：跟實際速度成正比，起步/煞車/倒退時腳不滑行 */
  private get walkTimeScale(): number {
    return Phaser.Math.Clamp(Math.hypot(this.vx, this.vy) / FEEL.move.speedX, 0.55, 1.15);
  }

  /** 0..1：目前移動速度佔最高速度的比例（散射懲罰、腳步用） */
  get moveFactor(): number {
    return Math.min(1, Math.hypot(this.vx / FEEL.move.speedX, this.vy / FEEL.move.speedY));
  }

  /** 槍口的大約高度與位置（相對腳底），用來算射線起點 */
  get gunX(): number {
    return this.footX + 10 * this.facing;
  }

  get gunY(): number {
    return this.footY - this.shoulderLift - 5;
  }

  /** 走路上下顛簸（像素），WeaponRig 跟著身體動 */
  /** 近戰身體影格造成的肩膀水平偏移（邏輯像素，正 = 往面向方向），WeaponRig 手臂跟著身體 */
  get meleeLeanX(): number {
    if (this.crewMeleeBody < 0 || this.crewMeleePhase === 'ready') return 0;
    const m = CREW_MELEE_POSES[this.crewMeleeBody];
    return (m.shift + m.lean * 0.75) * this.build.h;
  }

  get bob(): number {
    // 馬克近戰：身體下蹲時肩膀跟著降
    if (this.crewMeleeBody >= 0 && this.crewMeleePhase !== 'ready') {
      const m = CREW_MELEE_POSES[this.crewMeleeBody];
      return -(m.crouch + m.bob);
    }
    // AI 影格：依當格頭頂高度（idle 頭頂在第 6 列）讓手臂跟著身體起伏
    if (this.framed) return 0;
    return this.walkPhase > 0 ? Math.abs(Math.sin(this.walkPhase)) * 1.5 : 0;
  }

  update(dt: number, moveX: number, moveY: number, aimX: number, bounds: PlayerBounds): void {
    this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
    if (this.frozen) {
      // 頓幀：移動、走路相位、後座格、受擊格全部定格；只有無敵計時照走（不延長冷卻）
      const s = this.sprite;
      s.x = this.footX - this.recoil * this.facing;
      s.y = this.footY;
      s.setAlpha(this.hurtCooldown > 0 && Math.floor(this.hurtCooldown * 1000 / 60) % 2 === 0 ? 0.35 : 1);
      return;
    }
    if (this.sprite.anims.isPaused) this.sprite.anims.resume();
    this.hitT = Math.max(0, this.hitT - dt);
    this.gunT += dt;
    this.gunKickT = Math.max(0, this.gunKickT - dt);
    if (this.act) {
      this.act.t += dt;
      if (luckyActDone(this.act)) this.act = null;
    }
    this.recoil = Math.max(0, this.recoil - dt * 40);
    this.squashAmt = Math.max(0, this.squashAmt - dt * 9);
    if (!this.alive) return;
    const m = FEEL.move;

    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }

    // 永遠面向瞄準方向（邊退邊打是這類遊戲的核心手感）；轉身時擠壓一下
    const facing = aimX >= this.footX ? 1 : -1;
    if (facing !== this.facing) this.squashAmt = Math.max(this.squashAmt, 0.6);
    this.facing = facing;

    // 連走步數：放開左右、或改按反方向就重算
    const inDir = Math.abs(moveX) > 0.3 ? Math.sign(moveX) : 0;
    if (inDir === 0 || (this.runDir !== 0 && inDir !== this.runDir)) {
      this.runSteps = 0;
      this.runDir = inDir;
    } else if (this.runDir === 0) this.runDir = inDir;
    // 衝刺結束（放開、反向、出手）後還會滑一小段
    if (this.wasDashing && !this.dashing) this.skidT = SKID.time;
    this.wasDashing = this.dashing;
    this.skidT = Math.max(0, this.skidT - dt);

    // 倒退走較慢
    const back = moveX !== 0 && Math.sign(moveX) !== this.facing ? m.backpedal : 1;
    const tx = moveX * m.speedX * back * this.speedMul;
    const ty = moveY * m.speedY * this.speedMul;
    // 加速／煞車：指數逼近目標速度，放開時煞得比起步快
    let kx: number = Math.abs(tx) > Math.abs(this.vx) * 0.5 && tx !== 0 ? m.accel : m.decel;
    // 慣性：衝刺中或剛停下時，煞車和反向都很慢（腳底會揚塵）
    const braking = tx === 0 || Math.sign(tx) !== Math.sign(this.vx);
    if ((this.dashing || this.skidT > 0) && braking && Math.abs(this.vx) > 10) {
      kx = SKID.decel;
      if (Math.random() < dt * 25) Fx.of(this.scene)?.footDust(this.footX, this.footY, Math.sign(this.vx));
    }
    const ky = Math.abs(ty) > Math.abs(this.vy) * 0.5 && ty !== 0 ? m.accel : m.decel;
    this.vx += (tx - this.vx) * (1 - Math.exp(-kx * dt));
    this.vy += (ty - this.vy) * (1 - Math.exp(-ky * dt));
    if (Math.abs(this.vx) < 0.5 && tx === 0) this.vx = 0;
    if (Math.abs(this.vy) < 0.5 && ty === 0) this.vy = 0;

    const pushDecay = Math.exp(-10 * dt);
    this.pushX *= pushDecay;
    this.pushY *= pushDecay;

    this.footX = Phaser.Math.Clamp(this.footX + (this.vx + this.pushX) * dt, bounds.minX, bounds.maxX);
    this.footY = clampLaneY(this.footY + (this.vy + this.pushY) * dt);

    // 走路：步伐相位，每半圈落一隻腳
    const speed = this.moveFactor;
    if (speed > 0.15) {
      const prev = Math.floor(this.walkPhase / Math.PI);
      this.walkPhase += dt * m.stepsPerSecond * Math.PI * (0.6 + 0.4 * speed);
      if (Math.floor(this.walkPhase / Math.PI) !== prev) this.step(speed);
    } else {
      this.walkPhase = 0;
    }
    // 往移動方向前傾（倒退時往後仰一點）
    const targetLean = (this.vx / m.speedX) * m.lean;
    this.lean += (targetLean - this.lean) * Math.min(1, dt * 12);
    this.breath += dt;
    this.sync();
  }

  private step(speed: number): void {
    this.stepIndex ^= 1;
    if (this.runDir !== 0 && Math.sign(this.vx) === this.runDir) this.runSteps++;
    Fx.of(this.scene)?.footDust(this.footX - this.vx * 0.04, this.footY, Math.sign(this.vx) || this.facing);
    GameEvents.of(this.scene).emit('player:step', {
      x: this.footX,
      y: this.footY,
      foot: this.stepIndex as 0 | 1,
      speed,
    });
  }

  /** 近戰打中的反作用力：身體壓扁一下 */
  impact(amount: number): void {
    this.squashAmt = Math.max(this.squashAmt, amount);
  }

  /** 沒有開火影格時的後座力：往後頓 2px */
  kick(): void {
    this.recoil = 2;
  }

  /** 清掉外力（被抓住時不會被打飛） */
  clearPush(): void {
    this.pushX = 0;
    this.pushY = 0;
  }

  /** 給一段無敵時間（閃身步、大難不死） */
  grantIframes(seconds: number): void {
    this.hurtCooldown = Math.max(this.hurtCooldown, seconds);
  }

  /** 補血（醫護夥伴用），回傳實際補了多少 */
  heal(amount: number): number {
    if (!this.alive) return 0;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    return this.hp - before;
  }

  /** 外力推一下（霰彈後座力、被打退），單位像素 / 秒 */
  push(vx: number, vy = 0): void {
    this.pushX += vx;
    this.pushY += vy;
  }

  /**
   * 回傳 true 代表這次真的扣血了。
   * fromX / fromY 是攻擊者位置，用來決定往哪邊擊退。
   */
  takeDamage(amount: number, fromX = this.footX - this.facing, fromY = this.footY): boolean {
    if (!this.alive || this.hurtCooldown > 0) return false;
    const h = FEEL.hurt;
    this.hp = Math.max(this.minHp, this.hp - amount);
    this.hurtCooldown = h.iframes;
    this.hitT = Player.HIT_TIME;

    // 往攻擊者反方向擊退（y 方向小一點）
    const dx = this.footX - fromX;
    const dy = this.footY - fromY;
    const d = Math.hypot(dx, dy * 2) || 1;
    this.push((dx / d) * h.knockback, ((dy * 2) / d) * h.knockback * 0.35);
    this.squashAmt = 1;

    // 閃白 → 閃紅 → 恢復，讀得出「被打了」（霧屍命中頓幀會把白閃延長到頓幀時長）
    this.flashHit(45);

    GameEvents.of(this.scene).emit('player:hurt', { amount, hp: this.hp, maxHp: this.maxHp, fromX, fromY });
    if (!this.alive) {
      this.scene.tweens.killTweensOf(this.sprite);
      this.sprite.setAlpha(1);
      if (this.newLook && this.scene.anims.exists('akai_death')) {
        // 新風格阿凱：倒地影格（往後倒、平躺），不再整張轉 90 度
        this.hitT = 0;
        this.gripUse = null;
        this.gripReady = null;
        this.grip = null;
        this.sprite.setOrigin(0.5, 63 / 64).setAngle(0).play('akai_death');
      } else if (this.luckyLook) {
        this.hitT = 0;
        this.sprite.setOrigin(0.5, 63 / 64).setAngle(0).play('lucky_death');
      } else if (this.crewFramed) {
        // 馬克：逐格倒地影格，不再整張旋轉
        this.hitT = 0;
        const key = this.sprite.texture.key;
        if (!this.scene.anims.exists(`${key}_death`)) {
          this.scene.anims.create({
            key: `${key}_death`,
            frames: Array.from({ length: CREW_FRAMES.deathCount }, (_, i) => ({ key, frame: CREW_FRAMES.deathStart + i })),
            frameRate: 14,
          });
        }
        this.sprite.setOrigin(0.5, 63 / 64).setAngle(0).play(`${key}_death`);
        this.scene.tweens.add({ targets: this.sprite, alpha: 0.5, duration: 700 });
      } else this.scene.tweens.add({ targets: this.sprite, angle: -90 * this.facing, alpha: 0.4, duration: 400 });
      GameEvents.of(this.scene).emit('player:death', { x: this.footX, y: this.footY });
    }
    return true;
  }

  /** 直接擺到某個位置（多樓層據點爬樓梯時用：中途的 y 不夾回樓層） */
  placeAt(x: number, y: number): void {
    this.footX = x;
    this.footY = y;
    this.vy = 0;
    this.sync();
  }

  private sync(): void {
    const s = this.sprite;
    if (!this.alive) return;
    if (this.hitT > 0 && this.newLook) {
      // 受擊逐格 7 格：縮身 → 後仰 → 踉蹌 → 回復
      const k = (Player.HIT_TIME - this.hitT) / Player.HIT_TIME;
      s.anims.stop();
      s.setTexture('akai_hit', AKAI_HIT_SEQ[Math.min(AKAI_HIT_SEQ.length - 1, Math.floor(k * AKAI_HIT_SEQ.length))]);
    } else if (this.actionMeleeFrame >= 0 && this.actionSheet) {
      // 近戰動作影格：整個人連武器一格（act_*）
      s.anims.stop();
      s.setTexture(this.actionSheet, this.actionMeleeFrame);
    } else if (this.gunActionFrameNow >= 0 && this.actionSheet) {
      // 持槍動作影格：瞄準／開火／換彈／走路瞄準，雙手真握持、槍托抵肩貼腮
      s.anims.stop();
      s.setTexture(this.actionSheet, this.gunActionFrameNow);
    } else if (this.crewFramed) {
      s.anims.stop();
      if (this.hitT > 0) {
        const k = 1 - this.hitT / Player.HIT_TIME;
        s.setFrame(CREW_FRAMES.hurtStart + Math.min(CREW_FRAMES.hurtCount - 1, Math.floor(k * CREW_FRAMES.hurtCount)));
      } else if (this.crewMeleeBody >= 0 && (this.crewMeleePhase !== 'ready' || this.walkPhase === 0)) {
        s.setFrame(CREW_FRAMES.meleeStart + this.crewMeleeBody);
      } else if (this.walkPhase > 0) {
        const speed = this.dashing ? 1.6 : 1;
        s.setFrame(CREW_FRAMES.walkStart + (Math.floor((this.walkPhase * speed) / (Math.PI * 2) * CREW_FRAMES.walkCount) % CREW_FRAMES.walkCount));
      } else {
        // 待機呼吸格（0 站姿、1–2 呼吸）
        const cyc = [0, 1, 2, 2, 1, 0];
        s.setFrame(cyc[Math.floor(this.breath / 0.42) % cyc.length]);
      }
    } else if (this.luckyLook) {
      this.syncLucky(s);
    } else if (this.gripUse) {
      s.anims.stop();
      s.setTexture(this.gripUse.key, this.gripUse.frame);
    } else if (this.gripReady) {
      if (s.anims.currentAnim?.key !== this.gripReady || !s.anims.isPlaying) s.play(this.gripReady);
      // 步頻跟實際速度走（加速/煞車/倒退不滑行），衝刺再加快
      s.anims.timeScale = this.dashing ? 1.6 : this.walkTimeScale;
    } else if (this.aiAnim && this.aiMeleeFrame >= 0 && this.aiMeleeFrame < 99) {
      s.anims.stop();
      s.setTexture(this.aiMeleeKey, this.aiMeleeFrame);
    } else if (this.aiAnim) {
      const bat = this.aiMeleeFrame === 99;
      const want = (this.walkPhase > 0 ? 'akai_ai_walk' : 'akai_ai_idle') + (bat ? this.aiHoldSuffix : '');
      if (s.anims.currentAnim?.key !== want || !s.anims.isPlaying) s.play(want);
      s.anims.timeScale = this.walkPhase > 0 ? (this.dashing ? 1.6 : this.walkTimeScale) : 1;
    }
    // 64×64 影格腳底在第 61 列，持棒／揮擊的 64×72 影格腳底在第 69 列
    // 高舉武器的招用 64×80（腳底第 77 列）：一律是「從底部往上第 3 列」
    if (this.actionMeleeFrame >= 0 || this.gunActionFrameNow >= 0) s.setOrigin(ACTION_ORIGIN.x, ACTION_ORIGIN.y);
    else if (this.gripUse) s.setOrigin(0.5, (this.gripUse.data.footRow + 1) / this.gripUse.data.frameHeight);
    else if (this.aiAnim) s.setOrigin(0.5, s.height > 64 ? (s.height - 2) / s.height : 63 / 64);
    else s.setOrigin(0.5, 63 / 64);
    if (!this.gripReady && !this.aiAnim) s.anims.timeScale = 1;
    // AI 影格本身有上下起伏，不再疊加程式顛簸
    const bob = this.walkPhase > 0 && !this.framed ? Math.abs(Math.sin(this.walkPhase)) * 1.5 : 0;
    s.x = this.footX - this.recoil * this.facing;
    s.y = this.footY - bob;
    s.setFlipX(this.facing < 0);
    s.setDepth(depthForY(this.footY));
    // 有 AI 動作影格時，姿勢全由影格表現，不再轉動整張貼圖（揮棒時整張圖歪掉很廉價）
    s.angle = this.framed ? 0 : this.lean + this.swingLean * this.facing;
    // 待機呼吸（走路時停掉）＋ 受擊／轉身擠壓
    const breathe = this.walkPhase > 0 || this.framed ? 0 : Math.sin(this.breath * (Math.PI / 0.9)) * 0.015 + 0.015;
    const squash = this.framed ? this.squashAmt * 0.35 : this.squashAmt;
    s.setScale(this.build.w * (1 + 0.16 * squash), this.build.h * (1 + breathe - 0.12 * squash));
    this.grip = null;
    let gd: { data: GripSheet; frame: number } | null = this.gripUse;
    if (!gd && this.gripReady) {
      const data = this.scene.cache.json.get(`${this.gripReady}_data`) as GripSheet | undefined;
      const idx = Math.max(0, Number(s.frame.name) || 0); // 補幀交錯播放：用實際影格編號查握把資料
      if (data?.frames?.length) gd = { data, frame: Math.min(idx, data.frames.length - 1) };
    }
    if (gd) {
      const d = gd.data;
      const g = d.frames[gd.frame];
      const fx = this.facing < 0 ? d.frameWidth - 1 - g.hand[0] : g.hand[0];
      this.grip = {
        x: s.x + (fx + 0.5 - d.frameWidth * s.originX) * s.scaleX,
        y: s.y + (g.hand[1] + 0.5 - d.frameHeight * s.originY) * s.scaleY,
        angle: g.angle,
        facing: this.facing,
        scale: s.scaleX,
      };
    }
    // 無敵時間內閃爍（每 60ms 換一次）
    // 躲在櫃子裡：鑽進去的動作播完才變淡
    if (this.hidden && !this.act) s.setAlpha(0.22);
    else s.setAlpha(this.hurtCooldown > 0 && Math.floor(this.hurtCooldown * 1000 / 60) % 2 === 0 ? 0.35 : 1);
  }

  /** 好運姐：受擊、躲櫃／背刺、刀、蹲走／蹲著不動、持槍（瞄準／後座／換彈／持槍走）、走路、待機 */
  private syncLucky(s: Phaser.GameObjects.Sprite): void {
    const still = (key: string, frame: number) => {
      s.anims.stop();
      s.setTexture(key, frame);
    };
    if (this.hitT > 0) {
      const seq = [0, 3, 4, 1, 5, 6, 2];
      const k = (Player.HIT_TIME - this.hitT) / Player.HIT_TIME;
      return still('lucky_hit', seq[Math.min(seq.length - 1, Math.floor(k * seq.length))]);
    }
    if (this.act) return still(this.act.key, luckyActFrame(this.act));
    if (this.hidden) return still('lucky_hide', 3);
    // 刀：揮的時候用背刺表；備戰站著＝收刀站好那格，備戰走路就照一般走路
    if (this.luckyMelee !== null && this.luckyMelee >= 0) return still('lucky_stab', this.luckyMelee);
    if (this.luckyMelee !== null && this.walkPhase === 0) return still('lucky_stab', 3);
    if (this.gunFramed) {
      // 換彈：槍口朝上、左手塞子彈兩格輪流；剛開槍：手臂往上彈
      if (this.gunReloading) {
        const seq = [2, LUCKY_GUN_INBETWEEN.reloadAB, 3, LUCKY_GUN_INBETWEEN.reloadBA];
        return still('lucky_gun', seq[Math.floor(this.gunT * 8) % seq.length]);
      }
      if (this.gunKickT > 0) return still('lucky_gun', this.gunKickT > 0.08 ? LUCKY_GUN_INBETWEEN.aimToKick : this.gunKickT > 0.04 ? 1 : LUCKY_GUN_INBETWEEN.kickToAim);
      if (this.walkPhase === 0) return still('lucky_gun', 0);
      if (s.anims.currentAnim?.key !== 'lucky_gun_walk' || !s.anims.isPlaying) s.play('lucky_gun_walk');
      return;
    }
    if (this.crouch && this.walkPhase === 0) {
      // 蹲著不動：停在蹲走第 2 格（兩腳著地、身體最低）
      s.anims.stop();
      s.setTexture('lucky_crouch_walk', 1);
      return;
    }
    const want = this.crouch ? 'lucky_crouch_walk' : this.walkPhase > 0 ? 'lucky_walk' : 'lucky_idle';
    if (s.anims.currentAnim?.key !== want || !s.anims.isPlaying) s.play(want);
  }
}
