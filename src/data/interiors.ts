import type { Loot } from './explore';
import type { StageZombie } from './prologue';

/**
 * 好運姐篇的室內關卡：一棟建築＝一關，拆成好幾個房間（企劃見 docs/CAMPAIGNS.md §2、說明見 docs/INTERIOR.md）。
 * 每個房間是一個單軸的 ExploreFieldScene（傳入 room），流程與房間切換由 InteriorScene 負責。
 * 房間之間用門、樓梯、通風管相連；霧屍死活、撿到的關鍵道具、開過的鎖都記在 InteriorRun。
 */

/** 關卡道具（離開這一關就清掉） */
export interface InteriorItem {
  id: string;
  name: string;
  /** 撿到時的說明 */
  desc: string;
}

export type PassageKind = 'door' | 'stairs' | 'vent' | 'exit';

/** 通往別的房間（或外面）的出入口 */
export interface Passage {
  id: string;
  kind: PassageKind;
  x: number;
  /** 牌子上的字 */
  label: string;
  /** 通往哪個房間的哪個出入口；exit 不用填 */
  to?: { room: string; via: string };
  /** 上鎖：要某個道具，或撬鎖（開鎖小遊戲，失敗會吵） */
  lock?: { item?: string; pick?: 1 | 2 | 3; text: string };
  /** 拿到大獎之後被堵住（逼你找別條路出去） */
  blockedAfterGoal?: string;
  /** exit：要先拿到大獎才能走 */
  needGoal?: boolean;
}

export type FixtureKind =
  /** 躲藏點：按 F 躲進去，霧屍看不到；被追的時候躲進去，牠們找一下就會走 */
  | 'hide'
  /** 電燈開關：有電才會亮 */
  | 'switch'
  /** 電箱：裝上保險絲就恢復整棟的電（機器聲會吵） */
  | 'fusebox'
  /** 收音機：打開把霧屍引過去 */
  | 'radio'
  /** 線索：便條、月曆 */
  | 'note'
  /** 地上的關鍵道具 */
  | 'item'
  /** 密碼保險箱：密碼在別的房間 */
  | 'safe'
  /** 抽屜、紙箱：搜一下掉一般物資 */
  | 'loot'
  /** 藏起來的槍：撿到就能開槍，只附極少的子彈（好運姐篇開局空手） */
  | 'gun'
  /** 推倒的機關（貨架、鐵架）：往面向的方向倒，砸死砸昏前面的霧屍，聲音會吵醒別隻 */
  | 'topple';

/** 房間裡可以按 F 的東西 */
export interface Fixture {
  id: string;
  kind: FixtureKind;
  x: number;
  /** 畫哪個道具（src/art/PropArt.ts 的 PROPS）；沒填就畫小圖示 */
  prop?: string;
  /** 掛在牆上：離地幾 px（開關、月曆、電箱） */
  mount?: number;
  /** 靠近時的提示字 */
  label: string;
  /** item：撿到哪個道具；fusebox：要哪個道具 */
  item?: string;
  /** note 的內容 */
  text?: string;
  /** safe 的密碼（4 位數） */
  code?: string;
  /** safe／loot 打開得到的東西；safe 也可以給關卡道具 */
  loot?: Loot;
  give?: string;
  /** gun：哪把槍（src/data/weapons.ts 的 FIREARMS）、裡面剩幾發 */
  gun?: string;
  rounds?: number;
}

export interface InteriorRoom {
  id: string;
  name: string;
  /** 樓層，平面圖分層畫 */
  floor: number;
  /** 平面圖上的格子（同一層由左到右） */
  col: number;
  /** 場景佈置（src/data/scenery.ts 的 EVENT_SETS） */
  set: string;
  worldW: number;
  /** 亮度：一開始有沒有開燈（沒電時一律暗） */
  lit: boolean;
  /** 沒開燈時的亮度（窗外透光的程度） */
  darkLevel?: number;
  sleepers: StageZombie[];
  fixtures: Fixture[];
  passages: Passage[];
  /** 進這個房間時存檔（倒下回到這裡） */
  checkpoint?: boolean;
  /** 第一次進來時的一句話 */
  enterText?: string;
}

export interface InteriorBuilding {
  id: string;
  name: string;
  /** 借用哪個探索區的霧屍、物資表（src/data/explore.ts） */
  zone: string;
  /** 一開始有沒有電 */
  power: boolean;
  start: { room: string; x: number };
  /** 大獎（關卡道具 id） */
  goal: string;
  /** 平面圖下方、轉場的目標說明 */
  goalText: string;
  /** 拿到大獎後的目標說明 */
  escapeText: string;
  doneText: string;
  rooms: InteriorRoom[];
}

export const INTERIOR_ITEMS: Record<string, InteriorItem> = {
  fuse: { id: 'fuse', name: '保險絲', desc: '後場電箱跳電了，裝上就有電。' },
  backkey: { id: 'backkey', name: '後門鑰匙', desc: '掛著「後巷」的小牌子。' },
  ticket: { id: 'ticket', name: '頭獎刮刮樂', desc: '那張還沒刮的刮刮樂。' },
};

/** 彩券行＋樓上住家（好運姐篇第一章「頭獎」的雛形） */
const LOTTERY: InteriorBuilding = {
  id: 'lottery',
  name: '好運彩券行',
  zone: 'nightmarket',
  power: false,
  start: { room: 'shop', x: 70 },
  goal: 'ticket',
  goalText: '到樓上臥室的保險箱拿那張刮刮樂',
  escapeText: '前門被堵了，從後巷離開',
  doneText: '逃出彩券行',
  rooms: [
    {
      id: 'shop',
      name: '彩券行店面',
      floor: 1,
      col: 0,
      set: 'lt_shop',
      worldW: 600,
      lit: false,
      darkLevel: 0.55,
      checkpoint: true,
      enterText: '鐵捲門外全是霧。店裡只剩招牌的光。',
      sleepers: [{ x: 360, id: 'basic', facing: -1, patrol: 50 }],
      fixtures: [
        { id: 'counter', kind: 'hide', x: 190, prop: 'lt_counter', label: '躲到櫃檯下' },
        { id: 'drawer', kind: 'item', x: 240, label: '翻收銀抽屜', item: 'fuse' },
        { id: 'shelf', kind: 'topple', x: 300, prop: 'shelf', label: '推倒彩券架' },
        { id: 'rack', kind: 'loot', x: 450, prop: 'boxes', label: '搜紙箱', loot: { ammo: { '357': 1 } } },
      ],
      passages: [
        { id: 'front', kind: 'exit', x: 34, label: '鐵捲門', blockedAfterGoal: '鐵捲門外擠滿了霧屍', needGoal: true },
        { id: 'toBack', kind: 'door', x: 565, label: '後場', to: { room: 'back', via: 'toShop' } },
      ],
    },
    {
      id: 'back',
      name: '後場倉庫',
      floor: 1,
      col: 1,
      set: 'lt_back',
      worldW: 590,
      lit: true,
      darkLevel: 0.4,
      sleepers: [
        { x: 270, id: 'basic', facing: 1, patrol: 40 },
        { x: 390, id: 'basic', facing: -1, patrol: 0 },
      ],
      fixtures: [
        { id: 'fusebox', kind: 'fusebox', x: 485, prop: 'lt_fusebox', mount: 30, label: '電箱', item: 'fuse' },
        { id: 'switch', kind: 'switch', x: 430, prop: 'lt_switch', mount: 40, label: '電燈開關' },
        { id: 'locker', kind: 'hide', x: 220, prop: 'locker', label: '躲進鐵櫃' },
        { id: 'crate', kind: 'loot', x: 255, prop: 'crate', label: '撬開木箱', loot: { supplies: { medkit: 1 } } },
        { id: 'rackB', kind: 'topple', x: 320, prop: 'shelf', label: '推倒鐵架' },
      ],
      passages: [
        { id: 'toShop', kind: 'door', x: 30, label: '店面', to: { room: 'shop', via: 'toBack' } },
        { id: 'up', kind: 'stairs', x: 130, label: '上樓', to: { room: 'living', via: 'down' } },
        { id: 'alley', kind: 'exit', x: 560, label: '後巷', needGoal: true, lock: { item: 'backkey', pick: 2, text: '後門鎖著，要鑰匙' } },
      ],
    },
    {
      id: 'living',
      name: '二樓客廳',
      floor: 2,
      col: 1,
      set: 'lt_living',
      worldW: 600,
      lit: false,
      darkLevel: 0.42,
      checkpoint: true,
      enterText: '樓上是住家。電視黑著，沒有人。',
      sleepers: [
        { x: 330, id: 'basic', facing: -1, patrol: 40 },
        { x: 540, id: 'runner', facing: 1, patrol: 0 },
      ],
      fixtures: [
        { id: 'switch', kind: 'switch', x: 215, prop: 'lt_switch', mount: 40, label: '電燈開關' },
        { id: 'calendar', kind: 'note', x: 300, prop: 'lt_calendar', mount: 46, label: '看月曆', text: '月曆上 8 月 17 日被紅筆圈起來：「阿嬤生日」。旁邊寫著：保險箱別再忘了。' },
        { id: 'radio', kind: 'radio', x: 255, prop: 'lt_radio', label: '打開收音機' },
        { id: 'sofa', kind: 'hide', x: 380, prop: 'sofa', label: '躲到沙發後' },
        // 關卡中途唯一的槍：只剩 3 發，整棟加起來最多 6 發（紙箱 1、保險箱 2）
        { id: 'revolver', kind: 'gun', x: 95, label: '翻電視櫃抽屜', gun: 'python', rounds: 3 },
      ],
      passages: [
        { id: 'down', kind: 'stairs', x: 165, label: '下樓', to: { room: 'back', via: 'up' } },
        { id: 'toBed', kind: 'door', x: 455, label: '臥室', to: { room: 'bedroom', via: 'toLiving' } },
        { id: 'toBath', kind: 'door', x: 30, label: '浴室', to: { room: 'bath', via: 'toLiving' } },
      ],
    },
    {
      id: 'bath',
      name: '浴室',
      floor: 2,
      col: 0,
      set: 'lt_bath',
      worldW: 520,
      lit: false,
      darkLevel: 0.42,
      sleepers: [{ x: 430, id: 'basic', facing: -1, patrol: 0 }],
      fixtures: [
        { id: 'key', kind: 'item', x: 335, label: '洗手台上的鑰匙', item: 'backkey' },
        { id: 'cabinet', kind: 'loot', x: 230, prop: 'filecab', label: '翻藥櫃', loot: { supplies: { medkit: 1 } } },
      ],
      passages: [{ id: 'toLiving', kind: 'door', x: 140, label: '客廳', to: { room: 'living', via: 'toBath' } }],
    },
    {
      id: 'bedroom',
      name: '臥室',
      floor: 2,
      col: 2,
      set: 'lt_bedroom',
      worldW: 600,
      lit: false,
      darkLevel: 0.38,
      sleepers: [{ x: 330, id: 'basic', facing: 1, patrol: 70 }],
      fixtures: [
        { id: 'wardrobe', kind: 'hide', x: 95, prop: 'lt_wardrobe', label: '躲進衣櫃' },
        { id: 'safe', kind: 'safe', x: 540, prop: 'lt_safe', label: '保險箱（4 位數密碼）', code: '0817', give: 'ticket', loot: { ammo: { '357': 2 } } },
      ],
      passages: [
        { id: 'toLiving', kind: 'door', x: 30, label: '客廳', to: { room: 'living', via: 'toBed' } },
        { id: 'vent', kind: 'vent', x: 170, label: '通風管', to: { room: 'back', via: 'up' } },
      ],
    },
  ],
};

export const INTERIORS: Record<string, InteriorBuilding> = { lottery: LOTTERY };

export function getRoom(b: InteriorBuilding, id: string): InteriorRoom {
  const r = b.rooms.find((x) => x.id === id);
  if (!r) throw new Error(`沒有房間 ${id}`);
  return r;
}
