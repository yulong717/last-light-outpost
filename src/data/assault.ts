import type { FieldSpec } from './explore';

/**
 * 馬克篇「進攻模式」骨架（docs/CAMPAIGNS.md §3 草案）：一條街區＝一關，由左往右推進。
 * 目前是一關三段：街口據點→車陣防線（沿街推進，走到段尾就是拔掉據點）→霧巢（清剿）。
 * 段與段之間是前進基地：補給、治療隊員、存檔落點（resume.segment）。
 * 小隊固定兩名隊員（射手＋醫護），G 鍵下「跟上／守住這裡」指令；馬克技能是既有的戰術擊倒（C）。
 * 這是可玩骨架，不是完整章節：還沒有霧反撲、天黑撤退、呼叫火力支援（見 docs/TODO.md）。
 */
export interface AssaultSegment {
  id: string;
  name: string;
  /** 開場一句話（前進基地畫面） */
  brief: string;
  spec: FieldSpec;
  /** 探索區域（霧屍表與場景主題） */
  zone: string;
  /** 場景佈置（src/data/scenery.ts 的 EVENT_SETS）；沒填用區域預設街道 */
  eventId?: string;
}

export const ASSAULT_SEGMENTS: AssaultSegment[] = [
  {
    id: 'streethead',
    name: '街口據點',
    brief: '霧最濃的街區入口。帶小隊往右推進，拔掉街口的霧屍據點，站穩第一個前進基地。',
    spec: { mode: 'fight', goal: 'reach', title: '推進：拔掉街口據點，走到街尾', zombies: 6, axis: 'single', walk: true, exitLabel: '前進基地' },
    zone: 'downtown',
  },
  {
    id: 'convoy',
    name: '車陣防線',
    brief: '翻覆的車陣堵住整條街，霧屍窩在車後。清出一條路，推進到霧巢外圍。',
    spec: { mode: 'fight', goal: 'reach', title: '推進：穿過車陣防線', zombies: 9, axis: 'single', walk: true, exitLabel: '霧巢外圍' },
    zone: 'downtown',
  },
  {
    id: 'nest',
    name: '霧巢',
    brief: '霧就是從這裡冒出來的。清剿霧巢周圍所有霧屍，把這條街搶回來。',
    spec: { mode: 'fight', goal: 'clear', title: '清剿霧巢：消滅全部霧屍', zombies: 11 },
    zone: 'downtown',
  },
];

/** 馬克篇開場（選篇卡進入或好運姐篇會合後接續時播） */
export const ASSAULT_INTRO = {
  title: '馬克篇　進攻',
  lines: [
    '霧爆發那天，特種兵馬克正在鬧區執勤。隊伍打散了，只剩兩名隊員跟著他。',
    '他的任務沒變：往霧最濃的地方推進，找到霧巢，把街區一條一條搶回來。',
    '白天進攻，天黑之前，要站穩前進基地。',
  ],
  objective: '帶小隊推進街區，摧毀霧巢（G 指令跟上／守住，C 戰術擊倒）',
};
