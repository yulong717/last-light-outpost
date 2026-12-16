/**
 * 武器資料：槍械與近戰。數值都集中在這裡調整，平衡說明與比較表見 docs/WEAPONS.md。
 *
 * 設計原則：
 * - 每把槍都以真實型號為原型，射速（RPM）、彈匣容量、裝填方式照實物；
 *   傷害與穿透依口徑相對大小換算成遊戲數值（霧屍 30 血為基準）。
 * - 手感差異來自「操作方式」而不只是數字：泵動要拉、栓動要拉栓、
 *   管狀彈倉一顆一顆塞（可以隨時開火打斷）、彈匣槍膛內留一發換彈較快。
 * - 平衡靠三件事：彈藥成本（商店用廢料買）、取得地點（越強的槍藏在越危險的地方）、
 *   負重（移動速度、換槍時間）。起始手槍備彈無限、近戰不耗彈，玩家永遠不會卡死。
 * - 武器不能買，只能在指定的地點撿到（found），或靠劇情、隊員帶來。
 *   商店只賣彈藥和物資；撿到的武器掛在軍械庫的陳列牆上。
 */
import type { CompanionGunDef } from './companions';
import type { DamageType } from '../combat/Damage';

/** 彈藥種類（實際口徑做了簡化合併，見 AMMO） */
export type AmmoType = '9mm' | '357' | '556' | '762' | '12ga' | '50' | 'bolt';

export interface AmmoDef {
  id: AmmoType;
  name: string;
  /** 一盒幾發 */
  box: number;
  /** 一盒多少廢料 */
  price: number;
  /** 新遊戲送的數量 */
  start: number;
  /** 最多能囤多少 */
  max: number;
}

export const AMMO: Record<AmmoType, AmmoDef> = {
  '9mm': { id: '9mm', name: '9mm 手槍彈', box: 30, price: 6, start: 0, max: 360 },
  '357': { id: '357', name: '.357 麥格農', box: 12, price: 8, start: 0, max: 96 },
  '556': { id: '556', name: '5.56 步槍彈', box: 30, price: 12, start: 0, max: 400 },
  '762': { id: '762', name: '7.62 步槍彈', box: 20, price: 12, start: 0, max: 200 },
  '12ga': { id: '12ga', name: '12 號霰彈', box: 10, price: 10, start: 0, max: 80 },
  // 巴雷特專用：又貴又少，一發要打穿一整排才划算
  '50': { id: '50', name: '.50 BMG', box: 5, price: 18, start: 0, max: 30 },
  // 十字弓的箭：射出去的箭可以走過去撿回來
  bolt: { id: 'bolt', name: '十字弓箭', box: 6, price: 8, start: 0, max: 24 },
};

/**
 * 擊發方式
 * - semi：半自動，每按一下一發
 * - auto：全自動，按住連射
 * - pump：泵動，每發之間要拉一下護木（射速 = 拉動節奏）
 * - bolt：栓動，每發之間要拉栓（期間不能開火）
 */
export type FireAction = 'semi' | 'auto' | 'pump' | 'bolt';

/**
 * 裝填方式
 * - magazine：換彈匣。膛內還有一發時是「戰術換彈」，較快且多一發（彈匣 + 1）
 * - single：一顆一顆塞（管狀彈倉、栓動槍）；途中按開火會中斷，已塞的子彈保留
 * - whole：一次裝滿、固定時間（左輪快速裝填器、雙管折開、機槍彈鏈）
 */
export type ReloadStyle = 'magazine' | 'single' | 'whole';

export type WeaponClass = 'pistol' | 'revolver' | 'smg' | 'rifle' | 'shotgun' | 'sniper' | 'lmg' | 'bow';

/** 武器在哪裡撿得到（探索區域 id 見 src/data/explore.ts 的 ZONES） */
export interface WeaponSource {
  /** 陳列牆上空位的提示（「警察局的軍械室」）。探索中撿得到的武器綁在搜刮點上（src/data/explore.ts 的 spots） */
  where: string;
}

export interface FirearmDef {
  kind: 'firearm';
  id: string;
  /** 遊戲內顯示名 */
  name: string;
  /** 真實型號與口徑 */
  model: string;
  cls: WeaponClass;
  /** 一句話特色，顯示在軍械庫 */
  desc: string;
  ammo: AmmoType;
  /** 起始手槍：備彈無限 */
  infiniteReserve?: boolean;

  // ── 傷害 ──
  /** 每顆彈丸傷害 */
  damage: number;
  /** 一次射出幾顆（霰彈） */
  pellets: number;
  damageType: DamageType;
  /** 穿甲 0..1，見 src/combat/Damage.ts */
  penetration: number;
  /** 最多打穿幾隻 */
  pierce: number;
  /** 每打穿一隻，傷害剩下多少比例 */
  pierceFalloff: number;
  /** 傷害從這個距離開始衰減（像素），到 falloffEnd 剩 falloffMin 倍 */
  falloffStart: number;
  falloffEnd: number;
  falloffMin: number;
  /** 最遠射程（像素） */
  range: number;
  /** 爆頭倍率 */
  headshotMul: number;
  /** 每顆命中的基礎擊退（像素）；實際擊退再加上制動性 */
  knockback: number;
  /**
   * 制動性 0..1：子彈把能量留在目標身上的程度，和穿透相反。
   * 越高 → 擊退越遠、硬直越久（能把抓住你的霧屍打開），但越難打穿到後面那隻。
   * 霰彈、.45、.357 高；5.56、步槍彈低（容易貫穿）。見 stoppingKnockback() 等。
   */
  stopping: number;
  /** 每顆命中的硬直（秒） */
  stagger: number;

  // ── 擊發與裝填 ──
  action: FireAction;
  /** 每秒射擊次數（全自動 = RPM / 60；泵動／栓動 = 上膛節奏） */
  fireRate: number;
  magazine: number;
  /** 彈匣槍：膛內能多一發（戰術換彈 +1） */
  chamber: boolean;
  reload: ReloadStyle;
  /** magazine：膛內還有子彈時的換彈秒數；whole：固定秒數；single：開始塞之前的準備時間 */
  reloadTime: number;
  /** magazine：打空時的換彈秒數（要多拉一次滑套／槍機） */
  reloadEmptyTime: number;
  /** single：每塞一顆的秒數 */
  perRound?: number;
  /** single：打空時，最後要拉一下泵動／槍栓的秒數 */
  rackTime?: number;
  /** single：打空時改用彈夾一次壓滿（栓動步槍的橋夾；目前沒有武器用到），一次壓幾發 */
  clip?: number;

  // ── 手感 ──
  /** 基礎散射（度） */
  spread: number;
  bloomPerShot: number;
  bloomMax: number;
  bloomRecover: number;
  /** 全速移動時額外散射（度） */
  moveSpread: number;
  /** 槍口上揚：每發往上抬幾度、最多抬幾度、每秒回正幾度 */
  climbPerShot: number;
  climbMax: number;
  climbRecover: number;
  /** 每發左右亂跳的幅度（度） */
  yawJitter: number;
  cameraKick: number;
  trauma: number;
  selfKnockback: number;
  rumbleMs: number;
  /** 拿著它的移動速度倍率（負重） */
  moveMul: number;
  /** 換到這把槍要幾秒 */
  swapTime: number;

  // ── 特殊 ──
  /**
   * 狙擊鏡（巴雷特）：按 Z 開鏡，鏡頭跟著游標平移到整張地圖，看得到畫面外的霧屍。
   * 開鏡時用 spread 取代基礎散射、移動速度乘 moveMul。
   */
  scope?: { spread: number; moveMul: number };
  /** 無聲（十字弓）：探索中開火不加噪音、不會驚醒巡邏的霧屍（沒射死的那隻還是會醒） */
  silent?: boolean;
  /** 射出去的彈藥留在地上或屍體上，走過去能撿回來（十字弓的箭） */
  recoverable?: boolean;

  // ── 取得 ──
  found: WeaponSource;

  // ── 聲音 ──
  /** 槍聲配方（SfxBank 的 key） */
  sound: string;
  /** 每發之後的上膛聲 */
  cycleSound?: 'pump' | 'bolt';
}

/**
 * 連段裡的一招（鈍器的「橫掃 → 回掃 → 下劈」）：每一招的速度、幅度、判定都不同。
 * 沒寫的欄位沿用武器本身的數值；damageMul 是對 damage 的倍率。
 */
export interface MeleeStep {
  name: string;
  windup: number;
  active: number;
  recovery: number;
  reach: number;
  arc: number;
  damageMul: number;
  knockback: number;
  stagger: number;
  hitStop: number;
  trauma: number;
  lunge: number;
  /** 這一招打中會把霧屍打飛（收尾） */
  launch?: boolean;
  /** 刺擊：判定是窄長的直線，畫面上是直刺 */
  thrust?: boolean;
  /** 迴旋：前後一圈都打得到（開山刀迴旋砍） */
  spin?: boolean;
  /** 砸地：以前方落點為中心、這個半徑（px）內全部震到，不限扇形 */
  slam?: number;
  /** 這一招最多打幾隻（不寫用武器的 maxTargets） */
  maxTargets?: number;
}

export interface MeleeDef {
  kind: 'melee';
  id: string;
  name: string;
  desc: string;
  damage: number;
  damageType: DamageType;
  penetration: number;
  /** 觸及距離（腳底水平距離，像素） */
  reach: number;
  /** 揮擊的扇形角度（度）：越大越容易一次掃到好幾隻 */
  arc: number;
  /** 一次最多打中幾隻 */
  maxTargets: number;
  /** 起手、判定、收招秒數；判定期間打到才算 */
  windup: number;
  active: number;
  recovery: number;
  /** 每揮一次耗多少體力（滿 100） */
  stamina: number;
  knockback: number;
  stagger: number;
  /** 打中已經硬直的霧屍時的倍率（處決） */
  staggerBonus: number;
  /**
   * 連段：一串最多連幾下，最後一下是收尾重擊（倍率 comboMul）。
   * 刀類 3～4 下快速連砍；鈍器 0 = 沒有連段，每一棒都要重新掄。
   */
  comboEvery: number;
  comboMul: number;
  /**
   * 收招進行到幾成就能接下一刀（0～1）。刀類很早就能接（連續性高），
   * 鈍器要收完整招（1）再加上 heft 秒的重新掄起，連續性弱。
   */
  chainCancel: number;
  /** 收完招之後還要多久才能再揮（秒），重武器的「重量感」 */
  heft: number;
  /** 收尾重擊的擊退：刀類平常幾乎不擊退，只有最後一下推開一點 */
  finisherKnock: number;
  /** 命中時的卡肉（毫秒）與鏡頭震動 */
  hitStop: number;
  trauma: number;
  /** 揮擊時往前踏步（像素 / 秒） */
  lunge: number;
  found: WeaponSource;
  /** 揮擊軌跡顏色 */
  trailColor: number;
  /** 揮擊音：輕／重 */
  swing: 'light' | 'heavy';
  /** 連段招式表：有寫的話 comboEvery = steps.length，每一下是不同的招 */
  steps?: MeleeStep[];
  /** 衝刺攻擊（衝刺中出手時改用這一招） */
  dashStep?: MeleeStep;
  /** 斷肢機率倍率：刀刃砍得斷手腳（開山刀最高） */
  gore?: number;
  /**
   * 蓄力斬（武士刀）：按住攻擊鍵蓄力，蓄力時可以照常移動；放開就衝出去一閃。
   * 點一下（按不到 tap 秒）還是一般連段。傷害 = step 的倍率 × (1～maxMul，依蓄力比例)。
   */
  charge?: { time: number; tap: number; min: number; maxMul: number; moveMul: number; step: MeleeStep };
}

export type WeaponDef = FirearmDef | MeleeDef;

// 小工具：大部分槍共用的預設值，個別型號只寫不同的地方
const base = {
  kind: 'firearm' as const,
  pellets: 1,
  damageType: 'ballistic' as DamageType,
  pierceFalloff: 0.7,
  headshotMul: 2.5,
  stagger: 0,
  chamber: true,
  selfKnockback: 0,
  rumbleMs: 0,
  yawJitter: 0.4,
};

export const FIREARMS: FirearmDef[] = [
  {
    ...base,
    id: 'm1911',
    name: 'M1911',
    model: 'M1911A1・.45 ACP',
    cls: 'pistol',
    desc: '老兵的配槍。7 發大口徑，備彈無限，永遠的退路',
    ammo: '9mm',
    infiniteReserve: true,
    damage: 13,
    penetration: 0.15,
    pierce: 1,
    stopping: 0.55,
    falloffStart: 200,
    falloffEnd: 420,
    falloffMin: 0.6,
    range: 480,
    knockback: 3,
    stagger: 0.05,
    action: 'semi',
    fireRate: 4.5,
    magazine: 7,
    reload: 'magazine',
    reloadTime: 1.1,
    reloadEmptyTime: 1.45,
    spread: 1.5,
    bloomPerShot: 1.4,
    bloomMax: 5,
    bloomRecover: 9,
    moveSpread: 2.2,
    climbPerShot: 1.6,
    climbMax: 5,
    climbRecover: 16,
    cameraKick: 2,
    trauma: 0.1,
    moveMul: 1,
    swapTime: 0.25,
    found: { where: '主角的隨身配槍' },
    sound: 'shot_m1911',
  },
  {
    ...base,
    id: 'python',
    name: '.357 左輪',
    model: 'Colt Python・.357 Magnum',
    cls: 'revolver',
    desc: '一發一個。雙動扳機較慢、後座猛，子彈能打穿兩隻',
    ammo: '357',
    damage: 30,
    penetration: 0.45,
    pierce: 1,
    stopping: 0.65,
    pierceFalloff: 0.75,
    falloffStart: 260,
    falloffEnd: 520,
    falloffMin: 0.7,
    range: 560,
    knockback: 8,
    stagger: 0.25,
    action: 'semi',
    fireRate: 2.2,
    magazine: 6,
    chamber: false,
    reload: 'whole',
    reloadTime: 2.1,
    reloadEmptyTime: 2.1,
    spread: 0.9,
    bloomPerShot: 2.4,
    bloomMax: 6,
    bloomRecover: 7,
    moveSpread: 2.6,
    climbPerShot: 4.5,
    climbMax: 9,
    climbRecover: 14,
    yawJitter: 0.8,
    cameraKick: 4.5,
    trauma: 0.24,
    selfKnockback: 25,
    rumbleMs: 30,
    moveMul: 1,
    swapTime: 0.3,
    found: { where: '住宅區某戶臥室的床頭櫃' },
    sound: 'shot_python',
  },
  {
    ...base,
    id: 'mp5',
    name: 'MP5',
    model: 'H&K MP5A3・9mm',
    cls: 'smg',
    desc: '每分鐘 800 發但幾乎不跳，邊退邊掃最穩；9mm 最便宜、換彈最快，拿到步槍後仍是省錢的清小怪槍',
    ammo: '9mm',
    damage: 8,
    penetration: 0.1,
    pierce: 1,
    stopping: 0.25,
    falloffStart: 160,
    falloffEnd: 380,
    falloffMin: 0.55,
    range: 440,
    knockback: 1.5,
    action: 'auto',
    fireRate: 13.3,
    magazine: 30,
    reload: 'magazine',
    reloadTime: 1.8,
    reloadEmptyTime: 2.3,
    spread: 2,
    bloomPerShot: 0.35,
    bloomMax: 4,
    bloomRecover: 10,
    moveSpread: 1,
    climbPerShot: 0.35,
    climbMax: 3,
    climbRecover: 14,
    yawJitter: 0.5,
    cameraKick: 1,
    trauma: 0.04,
    moveMul: 0.98,
    swapTime: 0.35,
    found: { where: '市立醫院的保全室' },
    sound: 'shot_mp5',
  },
  {
    ...base,
    id: 'coach',
    name: '雙管獵槍',
    model: '並排雙管・12 號',
    cls: 'shotgun',
    desc: '兩發連續轟出去，折開槍管一次裝兩發。貼臉爆發最高',
    ammo: '12ga',
    damage: 8,
    pellets: 10,
    damageType: 'buckshot',
    penetration: 0.05,
    pierce: 1,
    stopping: 0.9,
    falloffStart: 60,
    falloffEnd: 220,
    falloffMin: 0.25,
    range: 280,
    headshotMul: 1.8,
    knockback: 4,
    stagger: 0.1,
    action: 'semi',
    fireRate: 5,
    magazine: 2,
    chamber: false,
    reload: 'whole',
    reloadTime: 1.8,
    reloadEmptyTime: 1.8,
    spread: 11,
    bloomPerShot: 2,
    bloomMax: 4,
    bloomRecover: 6,
    moveSpread: 2.5,
    climbPerShot: 7,
    climbMax: 10,
    climbRecover: 12,
    yawJitter: 1.4,
    cameraKick: 6.5,
    trauma: 0.42,
    selfKnockback: 95,
    rumbleMs: 60,
    moveMul: 0.96,
    swapTime: 0.4,
    found: { where: '社區超市保全室（主線第三章）' },
    sound: 'shot_coach',
  },
  {
    ...base,
    id: 'ak47',
    name: 'AK-47',
    model: 'AKM・7.62×39',
    cls: 'rifle',
    desc: '每分鐘 600 發，子彈重、穿得透，但槍口上跳很兇，要點放',
    ammo: '762',
    damage: 13,
    penetration: 0.5,
    pierce: 2,
    stopping: 0.4,
    pierceFalloff: 0.75,
    falloffStart: 320,
    falloffEnd: 640,
    falloffMin: 0.8,
    range: 640,
    knockback: 3,
    stagger: 0.06,
    action: 'auto',
    fireRate: 10,
    magazine: 30,
    reload: 'magazine',
    reloadTime: 2.3,
    reloadEmptyTime: 2.9,
    spread: 1.6,
    bloomPerShot: 0.9,
    bloomMax: 7,
    bloomRecover: 8,
    moveSpread: 3,
    climbPerShot: 1.3,
    climbMax: 11,
    climbRecover: 9,
    yawJitter: 1.1,
    cameraKick: 2.5,
    trauma: 0.1,
    rumbleMs: 15,
    moveMul: 0.92,
    swapTime: 0.5,
    found: { where: '夜市的地下賭場' },
    sound: 'shot_ak47',
  },
  {
    ...base,
    id: 'm4a1',
    name: 'M4A1',
    model: 'Colt M4A1・5.56×45',
    cls: 'rifle',
    desc: '射速快、後座小、準度高，全能但單發不如 AK',
    ammo: '556',
    damage: 10,
    penetration: 0.4,
    pierce: 3,
    stopping: 0.15,
    falloffStart: 300,
    falloffEnd: 640,
    falloffMin: 0.75,
    range: 640,
    knockback: 2,
    stagger: 0.04,
    action: 'auto',
    fireRate: 14,
    magazine: 30,
    reload: 'magazine',
    reloadTime: 2.1,
    reloadEmptyTime: 2.6,
    spread: 0.9,
    bloomPerShot: 0.5,
    bloomMax: 4.5,
    bloomRecover: 10,
    moveSpread: 2.2,
    climbPerShot: 0.6,
    climbMax: 5,
    climbRecover: 12,
    yawJitter: 0.5,
    cameraKick: 1.6,
    trauma: 0.06,
    rumbleMs: 10,
    moveMul: 0.94,
    swapTime: 0.45,
    found: { where: '警察局的軍械室' },
    sound: 'shot_m4a1',
  },
  {
    ...base,
    id: 'm1014',
    name: 'M1014',
    model: 'Benelli M4 (M1014)・12 號',
    cls: 'shotgun',
    desc: '半自動霰彈，不用拉就能連轟；單顆彈丸較弱',
    ammo: '12ga',
    damage: 6,
    pellets: 8,
    damageType: 'buckshot',
    penetration: 0.05,
    pierce: 1,
    stopping: 0.75,
    falloffStart: 90,
    falloffEnd: 280,
    falloffMin: 0.3,
    range: 340,
    headshotMul: 1.8,
    knockback: 2.5,
    stagger: 0.06,
    action: 'semi',
    fireRate: 3.6,
    magazine: 7,
    reload: 'single',
    reloadTime: 0.2,
    reloadEmptyTime: 0,
    perRound: 0.4,
    rackTime: 0.35,
    spread: 7.5,
    bloomPerShot: 1.6,
    bloomMax: 5,
    bloomRecover: 7,
    moveSpread: 2.5,
    climbPerShot: 4,
    climbMax: 9,
    climbRecover: 12,
    yawJitter: 1,
    cameraKick: 4.5,
    trauma: 0.26,
    selfKnockback: 50,
    rumbleMs: 35,
    moveMul: 0.94,
    swapTime: 0.45,
    found: { where: '警察局的軍械室' },
    sound: 'shot_m1014',
  },
  {
    ...base,
    id: 'm249',
    name: 'M249',
    model: 'FN M249 SAW・5.56×45',
    cls: 'lmg',
    desc: '100 發彈鏈壓制整波屍潮。很重、換彈要 5 秒多，越打越散',
    ammo: '556',
    damage: 10,
    penetration: 0.4,
    pierce: 3,
    stopping: 0.25,
    falloffStart: 300,
    falloffEnd: 640,
    falloffMin: 0.75,
    range: 640,
    knockback: 2.5,
    stagger: 0.05,
    action: 'auto',
    fireRate: 12.5,
    magazine: 100,
    chamber: false,
    reload: 'whole',
    reloadTime: 5.5,
    reloadEmptyTime: 5.5,
    spread: 1.8,
    bloomPerShot: 0.3,
    bloomMax: 8,
    bloomRecover: 4,
    moveSpread: 6,
    climbPerShot: 0.5,
    climbMax: 6,
    climbRecover: 8,
    yawJitter: 0.9,
    cameraKick: 2,
    trauma: 0.08,
    rumbleMs: 12,
    moveMul: 0.75,
    swapTime: 0.9,
    found: { where: '軍方檢查站的機槍堡' },
    sound: 'shot_m249',
  },
  {
    ...base,
    id: 'barrett',
    name: '巴雷特',
    model: 'Barrett M82A1・.50 BMG',
    cls: 'sniper',
    desc: '一發打穿整條街。按 Z 開鏡，鏡頭能拉到整張地圖，畫面外的霧屍也打得到；腰射很不準',
    ammo: '50',
    damage: 150,
    penetration: 1,
    pierce: 8,
    stopping: 0.35,
    pierceFalloff: 0.92,
    falloffStart: 9999,
    falloffEnd: 10000,
    falloffMin: 1,
    range: 1500,
    headshotMul: 2.5,
    knockback: 14,
    stagger: 0.5,
    action: 'semi',
    fireRate: 1.3,
    magazine: 10,
    reload: 'magazine',
    reloadTime: 3.0,
    reloadEmptyTime: 3.8,
    spread: 5,
    bloomPerShot: 4,
    bloomMax: 6,
    bloomRecover: 5,
    moveSpread: 9,
    climbPerShot: 9,
    climbMax: 9,
    climbRecover: 10,
    yawJitter: 0.3,
    cameraKick: 8,
    trauma: 0.45,
    selfKnockback: 90,
    rumbleMs: 70,
    moveMul: 0.82,
    swapTime: 0.9,
    scope: { spread: 0.05, moveMul: 0.45 },
    found: { where: '軍方檢查站的狙擊塔' },
    sound: 'shot_barrett',
  },
  {
    ...base,
    id: 'crossbow',
    name: '十字弓',
    model: '複合十字弓・獵用箭',
    cls: 'bow',
    desc: '完全無聲，潛入時一箭放倒中階霧屍也不會驚動其他隻（爆頭連腫脹都一箭）。射出去的箭留在地上或屍體上，走過去撿回來',
    ammo: 'bolt',
    damage: 50,
    penetration: 0.35,
    pierce: 1,
    stopping: 0.5,
    falloffStart: 420,
    falloffEnd: 720,
    falloffMin: 0.8,
    range: 720,
    headshotMul: 3,
    knockback: 6,
    stagger: 0.3,
    action: 'semi',
    fireRate: 2,
    magazine: 1,
    chamber: false,
    reload: 'whole',
    reloadTime: 1.15,
    reloadEmptyTime: 1.15,
    spread: 0.4,
    bloomPerShot: 0,
    bloomMax: 0,
    bloomRecover: 10,
    moveSpread: 3,
    climbPerShot: 1,
    climbMax: 1,
    climbRecover: 10,
    yawJitter: 0.1,
    cameraKick: 1,
    trauma: 0.04,
    moveMul: 0.96,
    swapTime: 0.4,
    silent: true,
    recoverable: true,
    found: { where: '社區超市的運動用品區' },
    sound: 'shot_crossbow',
  },
];

export const MELEE: MeleeDef[] = [
  {
    kind: 'melee',
    id: 'knife',
    name: '匕首',
    desc: '連刺：四下快刺接一記重戳，越刺越快、出手最快；幾乎不擊退，打暈的霧屍處決加倍',
    damage: 13,
    damageType: 'slash',
    penetration: 0.2,
    reach: 22,
    arc: 50,
    maxTargets: 1,
    windup: 0.03,
    active: 0.05,
    recovery: 0.12,
    stamina: 5,
    knockback: 0,
    stagger: 0.12,
    staggerBonus: 1.8,
    comboEvery: 5,
    chainCancel: 0.1,
    // 五連：刺 → 連刺 → 連刺 → 連刺（每下更快）→ 壓低身體重戳（貫穿、硬直）
    steps: [
      { name: '刺', windup: 0.035, active: 0.05, recovery: 0.13, reach: 22, arc: 40, damageMul: 1, knockback: 0, stagger: 0.12, hitStop: 22, trauma: 0, lunge: 40, thrust: true, maxTargets: 1 },
      { name: '連刺', windup: 0.03, active: 0.045, recovery: 0.12, reach: 22, arc: 40, damageMul: 1, knockback: 0, stagger: 0.12, hitStop: 22, trauma: 0, lunge: 34, thrust: true, maxTargets: 1 },
      { name: '連刺', windup: 0.025, active: 0.045, recovery: 0.11, reach: 22, arc: 40, damageMul: 1.05, knockback: 0, stagger: 0.12, hitStop: 22, trauma: 0, lunge: 34, thrust: true, maxTargets: 1 },
      { name: '連刺', windup: 0.02, active: 0.045, recovery: 0.1, reach: 22, arc: 40, damageMul: 1.1, knockback: 0, stagger: 0.14, hitStop: 24, trauma: 0, lunge: 34, thrust: true, maxTargets: 1 },
      { name: '重戳', windup: 0.1, active: 0.08, recovery: 0.3, reach: 30, arc: 26, damageMul: 2.5, knockback: 10, stagger: 0.45, hitStop: 70, trauma: 0, lunge: 70, thrust: true, maxTargets: 2 },
    ],
    // 衝刺：壓低身體滑步突刺，一路刺穿前面兩隻
    dashStep: { name: '滑步突刺', windup: 0.03, active: 0.12, recovery: 0.3, reach: 36, arc: 26, damageMul: 1.8, knockback: 8, stagger: 0.4, hitStop: 60, trauma: 0, lunge: 110, thrust: true, maxTargets: 2 },
    gore: 0.6,
    heft: 0,
    finisherKnock: 8,
    comboMul: 2,
    hitStop: 25,
    trauma: 0.05,
    lunge: 40,
    found: { where: '市立高中的教官室' },
    trailColor: 0xdfe6ee,
    swing: 'light',
  },
  {
    kind: 'melee',
    id: 'machete',
    name: '開山刀',
    desc: '劈砍：斜劈、回劈、跳起來往下劈三連，刀刀砍進肉裡，最容易砍斷手腳；衝刺中出手是迴旋砍',
    damage: 26,
    damageType: 'slash',
    penetration: 0.2,
    reach: 28,
    arc: 100,
    maxTargets: 2,
    windup: 0.06,
    active: 0.08,
    recovery: 0.24,
    stamina: 11,
    knockback: 1,
    stagger: 0.22,
    staggerBonus: 1.5,
    comboEvery: 3,
    chainCancel: 0.25,
    // 三連都是由上往下的劈：斜劈 → 回劈（掃到兩三隻）→ 跳起來往下劈（最重，最容易砍斷手腳）
    // 每一刀卡肉都比匕首久：砍進去、拔出來的手感
    steps: [
      { name: '斜劈', windup: 0.08, active: 0.08, recovery: 0.22, reach: 28, arc: 100, damageMul: 1.1, knockback: 2, stagger: 0.28, hitStop: 55, trauma: 0, lunge: 46 },
      { name: '回劈', windup: 0.07, active: 0.08, recovery: 0.22, reach: 27, arc: 130, damageMul: 1, knockback: 3, stagger: 0.28, hitStop: 55, trauma: 0, lunge: 40, maxTargets: 3 },
      { name: '跳劈', windup: 0.15, active: 0.1, recovery: 0.34, reach: 32, arc: 70, damageMul: 2.1, knockback: 12, stagger: 0.55, hitStop: 90, trauma: 0, lunge: 64 },
    ],
    // 衝刺：轉一圈的迴旋砍，四周都砍得到
    dashStep: { name: '迴旋砍', windup: 0.06, active: 0.16, recovery: 0.36, reach: 30, arc: 360, damageMul: 1.2, knockback: 8, stagger: 0.35, hitStop: 60, trauma: 0, lunge: 60, spin: true, maxTargets: 4 },
    gore: 2.2,
    heft: 0,
    finisherKnock: 12,
    comboMul: 1.7,
    hitStop: 35,
    trauma: 0.08,
    lunge: 50,
    found: { where: '鬧區的五金行' },
    trailColor: 0xc9d3dc,
    swing: 'light',
  },
  {
    kind: 'melee',
    id: 'bat',
    name: '鋁棒',
    desc: '左揮、右揮、下揮三段連擊，每段速度和範圍不同，最後一下把霧屍打飛',
    damage: 22,
    damageType: 'blunt',
    penetration: 0,
    reach: 30,
    arc: 130,
    maxTargets: 3,
    windup: 0.15,
    active: 0.12,
    recovery: 0.36,
    stamina: 18,
    knockback: 34,
    stagger: 0.75,
    staggerBonus: 1.3,
    comboEvery: 3,
    chainCancel: 0.35,
    heft: 0.12,
    finisherKnock: 0,
    comboMul: 1,
    hitStop: 50,
    trauma: 0.14,
    lunge: 30,
    // 三段連段：左揮（標準）→ 右揮（借反彈力道，最快、最寬、最短）→ 下揮（蓄力最久、最遠、最窄，把霧屍打飛）
    steps: [
      { name: '左揮', windup: 0.14, active: 0.1, recovery: 0.3, reach: 30, arc: 120, damageMul: 1, knockback: 20, stagger: 0.6, hitStop: 75, trauma: 0.17, lunge: 26 },
      { name: '右揮', windup: 0.07, active: 0.08, recovery: 0.26, reach: 26, arc: 160, damageMul: 0.85, knockback: 24, stagger: 0.6, hitStop: 65, trauma: 0.16, lunge: 34 },
      { name: '下揮', windup: 0.24, active: 0.12, recovery: 0.5, reach: 38, arc: 70, damageMul: 1.6, knockback: 40, stagger: 1, hitStop: 120, trauma: 0.3, lunge: 46, launch: true },
    ],
    // 衝刺攻擊：幾乎不用起手，帶著衝勁往前滑一大段，判定長、把前方一排撞飛
    dashStep: { name: '衝刺打', windup: 0.05, active: 0.16, recovery: 0.4, reach: 38, arc: 110, damageMul: 1.3, knockback: 44, stagger: 0.9, hitStop: 105, trauma: 0.28, lunge: 90, launch: true },
    found: { where: '市立高中的器材室' },
    trailColor: 0xb8c4cf,
    swing: 'heavy',
  },
  {
    kind: 'melee',
    id: 'axe',
    name: '消防斧',
    desc: '斜劈接高舉劈落，一斧劈開頭盔；打暈的霧屍直接處決',
    damage: 48,
    damageType: 'slash',
    penetration: 0.5,
    reach: 30,
    arc: 90,
    maxTargets: 2,
    windup: 0.2,
    active: 0.1,
    recovery: 0.42,
    stamina: 26,
    knockback: 14,
    stagger: 0.55,
    staggerBonus: 2,
    comboEvery: 2,
    chainCancel: 0.6,
    heft: 0.1,
    // 兩下：斜劈（敲掉頭盔）→ 雙手高舉過頭劈下（劈開護甲、打暈的直接處決）
    steps: [
      { name: '斜劈', windup: 0.2, active: 0.1, recovery: 0.42, reach: 30, arc: 90, damageMul: 1, knockback: 14, stagger: 0.55, hitStop: 80, trauma: 0, lunge: 45 },
      { name: '劈落', windup: 0.3, active: 0.12, recovery: 0.55, reach: 34, arc: 50, damageMul: 1.8, knockback: 20, stagger: 0.9, hitStop: 120, trauma: 0, lunge: 55 },
    ],
    // 衝刺：帶著衝勁一斧劈下，把正前方那隻劈飛
    dashStep: { name: '衝鋒劈', windup: 0.06, active: 0.14, recovery: 0.45, reach: 36, arc: 70, damageMul: 1.5, knockback: 40, stagger: 0.8, hitStop: 110, trauma: 0, lunge: 90, launch: true, maxTargets: 2 },
    gore: 1.4,
    finisherKnock: 0,
    comboMul: 1,
    hitStop: 70,
    trauma: 0.2,
    lunge: 45,
    found: { where: '光明國小走廊的消防箱' },
    trailColor: 0xff8a65,
    swing: 'heavy',
  },
  {
    kind: 'melee',
    id: 'katana',
    name: '武士刀',
    desc: '點一下是拔刀斬、返身斬兩連；按住蓄力（可以邊走邊蓄），放開衝出去一閃，直線上的霧屍全部斬斷',
    damage: 30,
    damageType: 'slash',
    penetration: 0.4,
    reach: 30,
    arc: 110,
    maxTargets: 2,
    windup: 0.07,
    active: 0.08,
    recovery: 0.22,
    stamina: 12,
    knockback: 2,
    stagger: 0.25,
    staggerBonus: 1.5,
    comboEvery: 2,
    chainCancel: 0.3,
    // 兩連：拔刀橫斬（最寬）→ 返身斜斬
    steps: [
      { name: '拔刀斬', windup: 0.06, active: 0.08, recovery: 0.22, reach: 32, arc: 130, damageMul: 1, knockback: 2, stagger: 0.25, hitStop: 40, trauma: 0, lunge: 40, maxTargets: 3 },
      { name: '返身斬', windup: 0.07, active: 0.08, recovery: 0.3, reach: 30, arc: 100, damageMul: 1.3, knockback: 8, stagger: 0.4, hitStop: 55, trauma: 0, lunge: 50, maxTargets: 2 },
    ],
    // 蓄力一閃：滿蓄力 1 秒、最高 3.2 倍；衝刺距離約 70 px，判定是一條直線
    charge: {
      time: 1,
      tap: 0.18,
      min: 0.25,
      maxMul: 3.2,
      moveMul: 0.85,
      step: { name: '一閃', windup: 0.02, active: 0.16, recovery: 0.42, reach: 44, arc: 40, damageMul: 2.2, knockback: 10, stagger: 0.8, hitStop: 95, trauma: 0, lunge: 700, thrust: true, maxTargets: 8 },
    },
    gore: 1.6,
    heft: 0,
    finisherKnock: 8,
    comboMul: 1.3,
    hitStop: 40,
    trauma: 0.06,
    lunge: 40,
    found: { where: '夜市角頭的神明廳' },
    trailColor: 0xe8eef5,
    swing: 'light',
  },
];

/** 制動性換算：每顆命中的擊退（像素）。霰彈的每顆彈丸分攤 */
export function stoppingKnockback(d: FirearmDef): number {
  const k = d.knockback + d.stopping * 14;
  return d.pellets > 1 ? (k * 3) / d.pellets : k;
}

/** 制動性換算：命中硬直（秒）。≥ 0.2 秒能讓抓住你的霧屍鬆手 */
export function stoppingStagger(d: FirearmDef): number {
  return Math.max(d.stagger, d.stopping * 0.4);
}

/** 制動性換算：打穿一隻後剩下的傷害比例 */
export function stoppingCarry(d: FirearmDef): number {
  return d.pierceFalloff * (1 - d.stopping * 0.5);
}

/** 體力（近戰用） */
export const STAMINA = {
  max: 100,
  /** 每秒回復 */
  regen: 30,
  /** 揮完多久才開始回 */
  regenDelay: 0.6,
  /** 體力不夠時照樣能揮，但變慢、變弱 */
  tiredSpeed: 1.5,
  tiredDamage: 0.5,
};

/** 爆頭傷害倍率（舊介面：夥伴、砲塔仍在用） */
export const HEADSHOT_MULTIPLIER = 2.5;

/** 開局的武器 */
/** 開局只有主角身上這兩樣：其他武器靠主線與探索找到（見 src/data/story.ts） */
export const START_LOADOUT = { guns: ['m1911'], melee: 'knife' };
/**
 * 主角身上的槍位：主武器（長槍，背在背上）＋副武器（手槍，插在槍套），1／2 鍵切換。
 * 手槍、左輪是副武器，其他都是主武器。
 */
export type GunSlot = 'primary' | 'secondary';

export function gunSlot(d: FirearmDef): GunSlot {
  return d.cls === 'pistol' || d.cls === 'revolver' ? 'secondary' : 'primary';
}

/**
 * 空手（好運姐篇開局沒有任何武器）：不列在 MELEE（不進武器庫、不會掉落），只當 MeleeSystem 的近戰定義。
 * 一拳幾乎打不死，用來把撲上來的霧屍推開、打出硬直，爭取逃跑或躲藏的時間。
 */
export const FISTS: MeleeDef = {
  kind: 'melee',
  id: 'fists',
  name: '空手',
  desc: '推開撲上來的霧屍：傷害很低，但擊退與硬直夠你轉身逃跑或躲起來',
  damage: 4,
  damageType: 'blunt',
  penetration: 0,
  reach: 20,
  arc: 70,
  maxTargets: 1,
  windup: 0.07,
  active: 0.07,
  recovery: 0.28,
  stamina: 14,
  knockback: 22,
  stagger: 0.6,
  staggerBonus: 1,
  comboEvery: 0,
  comboMul: 1,
  chainCancel: 1,
  heft: 0.15,
  finisherKnock: 0,
  hitStop: 45,
  trauma: 0.06,
  lunge: 24,
  found: { where: '一開始就有' },
  trailColor: 0xe8d8c8,
  swing: 'light',
};

const ALL: Record<string, WeaponDef> = Object.fromEntries([...FIREARMS, ...MELEE, FISTS].map((w) => [w.id, w]));

export function getWeapon(id: string): WeaponDef | undefined {
  return ALL[id];
}

export function getFirearm(id: string): FirearmDef | undefined {
  const w = ALL[id];
  return w?.kind === 'firearm' ? w : undefined;
}

export function getMelee(id: string): MeleeDef | undefined {
  const w = ALL[id];
  return w?.kind === 'melee' ? w : undefined;
}

/** 完整換彈大約要多久（HUD、換彈動畫用） */
export function fullReloadTime(def: FirearmDef, loaded: number): number {
  if (def.reload !== 'single') return loaded > 0 && def.chamber ? def.reloadTime : def.reloadEmptyTime;
  if (loaded === 0 && def.clip) return def.reloadTime + def.perRound! * 2 + def.rackTime!;
  return def.reloadTime + def.perRound! * (def.magazine - loaded) + (loaded === 0 ? def.rackTime ?? 0 : 0);
}

/**
 * 隊員版持續火力上限（期望 DPS：打完一匣含換彈、含爆頭期望 1+1.5×headChance）。
 * 沒有上限時巴雷特隊員版約 93 DPS（期望含爆頭約 156），是預設隨身槍（約 12）的十幾倍，
 * 配重武器給隊員變成支配性選項、主角反而沒槍可用。上限依類型分：重武器仍最強，
 * 但只剩約 3 倍，且照樣吃據點彈藥（巴雷特一發 .50 要 3.6 廢料）。
 * 試算：node tools/balance/economy-dominance.mjs
 */
export const COMPANION_DPS_CAP: Record<WeaponClass, number> = {
  pistol: 26,
  revolver: 30,
  smg: 30,
  rifle: 38,
  shotgun: 40,
  sniper: 42,
  lmg: 40,
  bow: 24,
};

/** 隊員版槍的期望持續 DPS（含換彈與爆頭期望，不含散布打空） */
export function companionDps(g: Pick<CompanionGunDef, 'damage' | 'fireRate' | 'magazine' | 'reloadTime' | 'headChance'>): number {
  const cycle = g.magazine / g.fireRate + g.reloadTime;
  return (g.damage * g.magazine * (1 + 1.5 * g.headChance)) / cycle;
}

/** 把隊員版槍壓到類型上限內（原地縮傷害，回傳折扣；resolveCrewStats 套完特質後再壓一次） */
export function capCompanionGun(g: CompanionGunDef, cls: WeaponClass): number {
  const cap = COMPANION_DPS_CAP[cls];
  g.dpsCap = cap;
  const dps = companionDps(g);
  const scale = dps > cap ? cap / dps : 1;
  if (scale < 1) g.damage = Math.round(g.damage * scale * 10) / 10;
  g.damageScale = (g.damageScale ?? 1) * scale;
  return scale;
}

/**
 * 夥伴拿這把槍時的數值。夥伴照樣吃據點彈藥、換彈不能打斷，所以把操作細節攤平成平均值；
 * 傷害先打 0.8 折，再壓進 COMPANION_DPS_CAP 的類型上限（重武器折扣最深）。
 */
export function companionGunFor(id: string): CompanionGunDef {
  const d = getFirearm(id) ?? FIREARMS[0];
  const g: CompanionGunDef = {
    weaponId: d.id,
    damage: Math.round(d.damage * d.pellets * 0.8 * 10) / 10,
    // 全自動 AI 打短點放，射速打 6 折
    fireRate: d.action === 'auto' ? d.fireRate * 0.6 : d.fireRate * 0.85,
    magazine: d.magazine,
    reloadTime: fullReloadTime(d, 0),
    range: Math.min(d.range, d.cls === 'shotgun' ? 160 : d.cls === 'sniper' ? 420 : 320),
    spread: d.spread + d.bloomMax * 0.4,
    headChance: d.cls === 'sniper' ? 0.45 : d.cls === 'shotgun' ? 0.05 : 0.18,
    knockback: d.knockback * Math.min(3, d.pellets),
    damageScale: 1,
  };
  capCompanionGun(g, d.cls);
  return g;
}

/** 撿到已經有的武器：拆成廢料 */
export const DUPLICATE_WEAPON_SCRAP = 20;
