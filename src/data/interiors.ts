import type { Loot } from './explore';
import type { StageZombie } from './prologue';
import { CASINO, CASINO_ITEMS } from './interiorCasino';
import { CHAPTER_ITEMS, MALL, METRO, SHRINE } from './interiorChapters';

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

/** path：露天的通道（夜市攤位之間），不畫門 */
export type PassageKind = 'door' | 'stairs' | 'vent' | 'exit' | 'path';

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
  /** 背景圖上已經畫了門（不另外畫門的道具） */
  bare?: boolean;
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
  | 'topple'
  /**
   * 老虎機（第二章地下賭場）：按 F 拉桿，中獎音樂響一陣子，把霧屍引過去（跟收音機一樣）。
   * trap：壞掉的機台，有電而且房間燈開著時，主角一走到前面就自己狂響（噪音陷阱）；關燈連機台一起斷電就不會響。
   */
  | 'slot'
  /** 近戰武器：撿起來換成這把（第三章神明廳的武士刀）；give 是同時拿到的關卡道具 */
  | 'melee'
  /** 擲筊問路（第三章神明廳）：笑筊沒事、聖筊給提示並讓房裡霧屍放鬆警覺、陰筊吵到牠們；結果照次序輪 */
  | 'divine'
  /** 順序機關的一盞燈（第三章神明燈）：照 seq 順序點，全對給最後一盞的 give；點錯全部熄掉並出聲 */
  | 'lamp';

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
  /** slot：壞掉的機台，走到前面會自己響 */
  trap?: boolean;
  /** melee：哪把近戰武器（src/data/weapons.ts 的 MELEE） */
  melee?: string;
  /** lamp：順序機關的第幾盞（1 起算） */
  seq?: number;
}

/**
 * 好運巧合（CAMPAIGNS §2.3）：被逼到絕境時，場景裡的巧合救你一命，演出是一段漫畫格（ComicScene）。
 * 觸發：主角往右走到 at，或被發現而且霧屍貼到身邊 70px 內（在 at 前後 range 內）。每個巧合只會發生一次。
 */
export interface LuckSpot {
  id: string;
  /**
   * car：車子從 from 那一側竄出來，把路上的霧屍全撞飛，撞進攤位停住（之後車子警報響，把剩下的引過去）。
   * drop：天花板的吊燈（prop）砸下來，壓死落點附近的霧屍，落點在 stopX（至少離主角 SAFE_GAP），from 是霧屍那一側。
   */
  kind: 'car' | 'drop';
  at: number;
  range?: number;
  /** 車子從哪一側衝進來：1＝右邊 */
  from: 1 | -1;
  /** 車頭最遠停在哪（會依主角位置往後縮，不會撞到主角） */
  stopX: number;
  /** 哪台車（src/art/PropArt.ts 的 car_*）／哪個吊燈（沒有貼圖就用程式畫） */
  prop: string;
  /** 漫畫格的背景（貼圖 key）；沒有或還沒載入就用夜市插圖 */
  art?: string;
  /** 漫畫格的字：竄出來那一格、撞完那一格 */
  lines: [string, string];
  /** drop：砸下來的是什麼（結算文字用；沒填就是吊燈） */
  what?: string;
}

/** 教學提示：主角第一次走到 x 附近時進佇列（一次一件事、做到才消失，見 src/ui/TutorialQueue.ts） */
export interface RoomTip {
  x: number;
  /** 電腦版文字 */
  text: string;
  /** 觸控版文字（沒填就用 text） */
  touch?: string;
  /** 做到這個動作才消失 */
  until?: 'move' | 'hide' | 'light' | 'takedown' | 'interact' | 'flashlight';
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
  /** 好運巧合點 */
  luck?: LuckSpot[];
  /** 教學提示（序章） */
  tips?: RoomTip[];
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
  /** 逃出去之後直接接哪一棟（序章→彩券行）；沒有就是「未完待續」 */
  next?: string;
  /** 接下一棟之前播的章節開場（src/data/story.ts） */
  nextTitle?: { title: string; lines: string[]; objective?: string };
  /** 沒有 next 時的「未完待續」：下一章叫什麼、最後一句旁白 */
  sequel?: { name: string; line: string };
  /** 霧往上漲（第四章百貨）：每 every 秒霧漲一層，低樓層變暗、霧屍警覺；texts 是每一層的警告 */
  fogRise?: { every: number; texts: string[] };
  /** 本篇結尾（第五章三人會合）：逃出後先播這段漫畫，再進結算畫面（可直接接馬克篇） */
  ending?: { title: string; lines: string[]; objective?: string };
  rooms: InteriorRoom[];
}

export const INTERIOR_ITEMS: Record<string, InteriorItem> = {
  fuse: { id: 'fuse', name: '保險絲', desc: '後場電箱跳電了，裝上就有電。' },
  backkey: { id: 'backkey', name: '後門鑰匙', desc: '掛著「後巷」的小牌子。' },
  ticket: { id: 'ticket', name: '頭獎刮刮樂', desc: '那張還沒刮的刮刮樂。' },
  ...CASINO_ITEMS,
  ...CHAPTER_ITEMS,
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
  next: 'casino',
  nextTitle: {
    title: '第二章　地下賭場',
    lines: [
      '後巷的霧更濃了。巷口檳榔攤的後門半開著，底下傳來老虎機的音樂。',
      '夜市的人都知道，那底下有一間不能說的賭場。',
      '聽說老闆辦公室的槍櫃裡，鎖著一把真正的步槍。',
    ],
    objective: '找到老闆辦公室的槍櫃，拿到 AK-47，從後廚的防火巷逃出去',
  },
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

/**
 * 好運姐篇序章「爆發當晚」：夜市攤棚（CAMPAIGNS §2.6）。教學關：躲藏、開關燈、背後撞昏、收音機引怪、推倒攤架、手電筒，
 * 最後在夜市口被霧屍堵住時第一次好運巧合（車子竄出撞飛霧屍）。逃出去直接接第一章彩券行。
 * 三段都是露天的攤位街（出入口用 path，不畫門）。
 */
const MARKET: InteriorBuilding = {
  id: 'market',
  name: '夜市攤棚',
  zone: 'nightmarket',
  power: true,
  start: { room: 'stall', x: 60 },
  goal: '',
  goalText: '穿過夜市，逃到夜市口',
  escapeText: '',
  doneText: '逃出夜市攤棚',
  next: 'lottery',
  nextTitle: {
    title: '第一章　頭獎',
    lines: [
      '那台車的警報響了一整條街。你頭也不回，鑽進自己的彩券行。',
      '鐵捲門拉下來，外面全是霧。',
      '店裡斷電了。樓上住家的保險箱裡，還鎖著那張沒刮的刮刮樂。',
    ],
    objective: '找出保險箱密碼，拿到刮刮樂，從後巷逃出去',
  },
  rooms: [
    {
      id: 'stall',
      name: '好運彩券攤',
      floor: 1,
      col: 0,
      set: 'mk_stall',
      worldW: 560,
      lit: true,
      darkLevel: 0.5,
      checkpoint: true,
      enterText: '霧從夜市口灌進來，人群一下子全散了。攤子的燈還亮著。',
      sleepers: [{ x: 400, id: 'basic', facing: -1, patrol: 70 }],
      fixtures: [
        { id: 'switch', kind: 'switch', x: 110, mount: 40, label: '攤子的燈' },
        // 彩券亭、攤桌都畫在背景圖裡（tools/art/ai/build_market.py），這裡只放互動點
        { id: 'booth', kind: 'hide', x: 175, label: '躲到彩券亭後' },
        { id: 'cashbox', kind: 'loot', x: 225, prop: 'boxes', label: '收錢箱', loot: { supplies: { medkit: 1 } } },
        { id: 'stools', kind: 'hide', x: 330, label: '躲到攤桌下' },
      ],
      passages: [{ id: 'east', kind: 'path', x: 535, label: '夜市裡面', to: { room: 'food', via: 'west' } }],
      tips: [
        { x: 60, text: 'A／D 移動。燈下的霧屍走得慢，但牠也看得清楚你', touch: '左下搖桿移動。燈下的霧屍走得慢，但牠也看得清楚你', until: 'move' },
        { x: 140, text: '霧屍走過來了。靠近攤子按 F 躲進去，等牠走開', touch: '霧屍走過來了。靠近攤子，點頭上的圖示躲進去，等牠走開', until: 'hide' },
        { x: 120, text: '按 F 關掉攤子的燈：暗處好藏，但霧屍會變快變兇', touch: '點開關的圖示關掉攤子的燈：暗處好藏，但霧屍會變快變兇', until: 'light' },
      ],
    },
    {
      id: 'food',
      name: '小吃攤區',
      floor: 1,
      col: 1,
      set: 'mk_food',
      worldW: 600,
      lit: false,
      darkLevel: 0.48,
      enterText: '一半的燈泡熄了。蚵仔煎的鐵板還在冒煙。',
      sleepers: [
        // 背對你、站著不動：教背後撞昏
        { x: 240, id: 'basic', facing: 1, patrol: 0 },
        // 守在出口前不肯走：教收音機引怪、推倒攤架
        { x: 480, id: 'basic', facing: -1, patrol: 0 },
      ],
      fixtures: [
        { id: 'cart', kind: 'hide', x: 70, label: '躲到蚵仔煎車後' },
        { id: 'radio', kind: 'radio', x: 140, prop: 'lt_radio', label: '攤販的收音機' },
        { id: 'rack', kind: 'topple', x: 420, prop: 'shelf', label: '推倒攤架' },
        { id: 'stock', kind: 'loot', x: 330, prop: 'crate', label: '翻攤位底下', loot: { supplies: { medkit: 1 } } },
      ],
      passages: [
        { id: 'west', kind: 'path', x: 25, label: '彩券攤', to: { room: 'stall', via: 'east' } },
        { id: 'east', kind: 'path', x: 575, label: '夜市口', to: { room: 'gate', via: 'west' } },
      ],
      tips: [
        { x: 170, text: '牠背對你。空手也能從背後按 E 撞昏牠（昏 7 秒，殺不死）', touch: '牠背對你。空手也能從背後按「近戰」撞昏牠（昏 7 秒，殺不死）', until: 'takedown' },
        { x: 330, text: '出口那隻不肯走：按 F 打開收音機把牠引開，或面向牠推倒攤架砸下去', touch: '出口那隻不肯走：點收音機的圖示把牠引開，或面向牠推倒攤架砸下去', until: 'interact' },
      ],
    },
    {
      id: 'gate',
      name: '夜市口',
      floor: 1,
      col: 2,
      set: 'mk_gate',
      worldW: 620,
      lit: false,
      darkLevel: 0.34,
      checkpoint: true,
      enterText: '夜市口停電了。路口對面就是你的彩券行。',
      sleepers: [
        { x: 410, id: 'basic', facing: -1, patrol: 20 },
        { x: 450, id: 'basic', facing: -1, patrol: 0 },
        { x: 495, id: 'runner', facing: -1, patrol: 15 },
      ],
      fixtures: [{ id: 'stand', kind: 'hide', x: 95, label: '躲到空攤子後' }],
      passages: [
        { id: 'west', kind: 'path', x: 25, label: '小吃攤區', to: { room: 'food', via: 'east' } },
        { id: 'shop', kind: 'exit', x: 550, label: '彩券行', bare: true },
      ],
      luck: [
        {
          id: 'car',
          kind: 'car',
          at: 330,
          range: 220,
          from: 1,
          stopX: 360,
          prop: 'car_white',
          lines: ['路口一台車失控竄出來，車燈直直照過來——', '砰！整排霧屍被撞飛，車子一頭栽進攤位。'],
        },
      ],
      tips: [
        { x: 90, text: 'L 開手電筒：照到的霧屍會僵一下，但牠們也看得到你', touch: '點「手電」開手電筒：照到的霧屍會僵一下，但牠們也看得到你', until: 'flashlight' },
        { x: 250, text: '三隻擋在路口……躲不過去了', until: 'move' },
      ],
    },
  ],
};

export const INTERIORS: Record<string, InteriorBuilding> = { market: MARKET, lottery: LOTTERY, casino: CASINO, shrine: SHRINE, mall: MALL, metro: METRO };

export function getRoom(b: InteriorBuilding, id: string): InteriorRoom {
  const r = b.rooms.find((x) => x.id === id);
  if (!r) throw new Error(`沒有房間 ${id}`);
  return r;
}
