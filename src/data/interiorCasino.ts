import type { InteriorBuilding, InteriorItem } from './interiors';

/**
 * 好運姐篇第二章「地下賭場」（docs/CAMPAIGNS.md §2.6、docs/INTERIOR.md「第二章」）。
 * 夜市檳榔攤後間往下的地下賭場：很暗，牌桌當掩護，老虎機會突然響（噪音陷阱）。大獎是老闆槍櫃裡的 AK-47。
 *
 * 解法：監控室的便條說槍櫃密碼＝三號機上次開的號碼 → 老虎機區看三號機（4721）；
 * 監控室桌上拿辦公室鑰匙（或撬鎖，很難）→ 牌桌大廳進辦公室開槍櫃 → 回頭的樓梯被霧屍堵住，
 * 從辦公室的員工樓梯下後廚，用油壓剪（監控室）剪斷防火門的鐵鍊（或撬鎖）逃出去。
 *
 * 子彈：槍櫃 AK-47 附 5 發、兌換處抽屜 1 發 .357，整棟最多 6 發（CAMPAIGNS §2.5）。
 */

export const CASINO_ITEMS: Record<string, InteriorItem> = {
  officekey: { id: 'officekey', name: '辦公室鑰匙', desc: '鑰匙圈上掛著一個金色的「發」。' },
  cutter: { id: 'cutter', name: '油壓剪', desc: '剪得斷防火門上的鐵鍊。' },
  ak: { id: 'ak', name: 'AK-47', desc: '老闆槍櫃裡那把步槍。' },
};

export const CASINO: InteriorBuilding = {
  id: 'casino',
  name: '地下賭場',
  zone: 'nightmarket',
  power: true,
  start: { room: 'kiosk', x: 130 },
  goal: 'ak',
  goalText: '找到老闆辦公室的槍櫃，拿到 AK-47',
  escapeText: '樓梯被堵了，從後廚的防火巷出去',
  doneText: '逃出地下賭場',
  next: 'shrine',
  nextTitle: {
    title: '第三章　角頭神明廳',
    lines: [
      '她扛著那把 AK 鑽出防火巷，巷尾宮廟的香爐還在冒煙。',
      '夜市的人都知道，角頭在神明廳後殿供了一把武士刀。',
      '子彈總會打完。刀不會。',
    ],
    objective: '點亮神明燈進後殿，拿到武士刀，從後巷離開',
  },
  rooms: [
    {
      id: 'kiosk',
      name: '檳榔攤後間',
      floor: 1,
      col: 0,
      set: 'cs_kiosk',
      worldW: 482,
      lit: true,
      darkLevel: 0.45,
      checkpoint: true,
      enterText: '檳榔攤的燈還亮著。後間的鐵門沒鎖，樓梯一路往下，底下有老虎機的音樂。',
      sleepers: [{ x: 278, id: 'basic', facing: -1, patrol: 46 }],
      fixtures: [
        // 檳榔櫃、飲料櫃、紙箱、往下的樓梯都畫在背景圖裡（tools/art/ai/build_casino.py），這裡只放互動點
        { id: 'stand', kind: 'hide', x: 42, label: '躲到檳榔櫃後' },
        { id: 'fridge', kind: 'loot', x: 85, label: '翻飲料櫃', loot: { supplies: { medkit: 1 } } },
        { id: 'switch', kind: 'switch', x: 199, prop: 'lt_switch', mount: 60, label: '電燈開關' },
      ],
      passages: [{ id: 'down', kind: 'stairs', x: 412, label: '下樓', to: { room: 'cage', via: 'up' }, bare: true }],
    },
    {
      id: 'cage',
      name: '籌碼兌換處',
      floor: -1,
      col: 0,
      set: 'cs_cage',
      worldW: 493,
      lit: false,
      darkLevel: 0.36,
      enterText: '兌換窗口的鐵欄杆後面，籌碼散了一地。',
      sleepers: [
        // 站在窗口前背對你：可以撞昏
        { x: 220, id: 'basic', facing: 1, patrol: 0 },
        { x: 414, id: 'basic', facing: -1, patrol: 44 },
      ],
      fixtures: [
        { id: 'switch', kind: 'switch', x: 97, prop: 'lt_switch', mount: 60, label: '電燈開關' },
        { id: 'drawer', kind: 'loot', x: 167, label: '翻兌換抽屜', loot: { ammo: { '357': 1 } } },
        { id: 'counter', kind: 'hide', x: 291, label: '躲到兌換櫃台下' },
        { id: 'radio', kind: 'radio', x: 385, label: '打開櫃台的收音機' },
      ],
      passages: [
        { id: 'up', kind: 'stairs', x: 35, label: '上樓', to: { room: 'kiosk', via: 'down' }, blockedAfterGoal: '樓梯上全是霧屍，一路擠到底下來了' },
        { id: 'toSlots', kind: 'door', x: 467, label: '老虎機區', to: { room: 'slots', via: 'toCage' } },
      ],
    },
    {
      id: 'slots',
      name: '老虎機區',
      floor: -1,
      col: 1,
      set: 'cs_slots',
      worldW: 489,
      lit: true,
      darkLevel: 0.3,
      checkpoint: true,
      enterText: '一整排老虎機還插著電，螢幕一閃一閃。有幾台看起來壞了，隨時會自己響。',
      sleepers: [
        { x: 199, id: 'basic', facing: -1, patrol: 46 },
        { x: 382, id: 'runner', facing: -1, patrol: 23 },
      ],
      fixtures: [
        // 七台機台畫在背景圖裡（中心約 35／101／168／236／302／369／436），mount＝螢幕離地高度（壞機台的閃爍預警畫在螢幕上）
        { id: 'slotA', kind: 'slot', x: 102, mount: 83, label: '拉老虎機', trap: true },
        { id: 'slot3', kind: 'note', x: 168, label: '看三號機', text: '三號機的螢幕還亮著：「上期頭獎　4　7　2　1」。機台上貼著「老闆專用　勿動」。' },
        { id: 'stool', kind: 'hide', x: 222, label: '縮進機台旁的陰影' },
        { id: 'slotB', kind: 'slot', x: 369, mount: 83, label: '拉老虎機', trap: true },
        { id: 'slotC', kind: 'slot', x: 436, mount: 83, label: '拉老虎機（會很吵）' },
        { id: 'switch', kind: 'switch', x: 397, prop: 'lt_switch', mount: 60, label: '電燈開關' },
      ],
      passages: [
        { id: 'toCage', kind: 'door', x: 17, label: '兌換處', to: { room: 'cage', via: 'toSlots' } },
        { id: 'staff', kind: 'stairs', x: 336, label: '員工樓梯（往下）', to: { room: 'cctv', via: 'up' } },
        { id: 'toHall', kind: 'door', x: 472, label: '牌桌大廳', to: { room: 'hall', via: 'toSlots' } },
      ],
      tips: [{ x: 61, text: '前面那台老虎機在閃：壞掉的機台走過去會自己狂響。關燈連機台一起斷電就不會響，但暗處霧屍更兇' }],
    },
    {
      id: 'hall',
      name: '牌桌大廳',
      floor: -1,
      col: 2,
      set: 'cs_hall',
      worldW: 479,
      lit: false,
      darkLevel: 0.28,
      enterText: '大廳停電了。麻將桌翻了好幾張，頭頂的水晶吊燈晃個不停。',
      sleepers: [
        { x: 172, id: 'basic', facing: 1, patrol: 30 },
        { x: 299, id: 'basic', facing: -1, patrol: 0 },
        { x: 352, id: 'brute', facing: -1, patrol: 22 },
      ],
      fixtures: [
        // 麻將桌、牌桌、籌碼櫃畫在背景圖裡；推倒的是另外放的鐵架
        { id: 'table1', kind: 'hide', x: 135, label: '躲到麻將桌下' },
        { id: 'rack', kind: 'topple', x: 232, prop: 'shelf', label: '推倒鐵架' },
        { id: 'switch', kind: 'switch', x: 258, prop: 'lt_switch', mount: 70, label: '電燈開關' },
        { id: 'table2', kind: 'hide', x: 341, label: '躲到牌桌下' },
        { id: 'tip', kind: 'loot', x: 419, label: '翻荷官的抽屜', loot: { supplies: { medkit: 1 } } },
      ],
      passages: [
        { id: 'toSlots', kind: 'door', x: 16, label: '老虎機區', to: { room: 'slots', via: 'toHall' } },
        { id: 'vent', kind: 'vent', x: 60, label: '通風管', to: { room: 'cctv', via: 'vent' } },
        {
          id: 'toOffice',
          kind: 'door',
          x: 463,
          label: '老闆辦公室',
          to: { room: 'office', via: 'toHall' },
          lock: { item: 'officekey', pick: 3, text: '辦公室的門鎖得很牢，要鑰匙' },
        },
      ],
      luck: [
        {
          id: 'chandelier',
          kind: 'drop',
          at: 322,
          range: 195,
          from: 1,
          stopX: 329,
          prop: 'chandelier',
          art: 'scenery_lt_hall_lit',
          lines: ['頭頂嘎啦一聲，水晶吊燈的鐵鍊斷了一節——', '轟！整盞吊燈砸在牌桌上，底下的霧屍全被壓扁。'],
        },
      ],
    },
    {
      id: 'office',
      name: '老闆辦公室',
      floor: -1,
      col: 3,
      set: 'cs_office',
      worldW: 482,
      lit: false,
      darkLevel: 0.32,
      enterText: '財神爺的神明燈還亮著。牆上的槍櫃是密碼鎖。',
      // 老闆本人：窩在沙發旁邊不動
      sleepers: [{ x: 250, id: 'brute', facing: -1, patrol: 0 }],
      fixtures: [
        // 沙發、辦公桌、槍櫃、財神桌都畫在背景圖裡
        { id: 'sofa', kind: 'hide', x: 102, label: '躲到皮沙發後' },
        {
          id: 'guncab',
          kind: 'safe',
          x: 348,
          label: '槍櫃（4 位數密碼）',
          code: '4721',
          give: 'ak',
          gun: 'ak47',
          rounds: 5,
        },
        { id: 'shrine', kind: 'note', x: 431, label: '看財神桌', text: '財神桌上壓著一張紙：「三號機只准我玩。號碼記在機台上，別亂動。」' },
      ],
      passages: [
        { id: 'toHall', kind: 'door', x: 20, label: '牌桌大廳', to: { room: 'hall', via: 'toOffice' } },
        { id: 'staff', kind: 'stairs', x: 463, label: '員工樓梯（往下）', to: { room: 'kitchen', via: 'up' } },
      ],
    },
    {
      id: 'cctv',
      name: '監控室',
      floor: -2,
      col: 1,
      set: 'cs_cctv',
      worldW: 473,
      lit: true,
      darkLevel: 0.34,
      enterText: '整面牆的監視器。有一格畫面裡，樓梯口的霧越來越濃。',
      sleepers: [{ x: 273, id: 'police', facing: 1, patrol: 36 }],
      fixtures: [
        // 監視器牆、控制台、鑰匙圈、通風口都畫在背景圖裡
        { id: 'switch', kind: 'switch', x: 56, prop: 'lt_switch', mount: 60, label: '電燈開關' },
        { id: 'desk', kind: 'hide', x: 182, label: '躲到控制台下' },
        { id: 'memo', kind: 'note', x: 268, label: '看監視器旁的便條', text: '便條：「老闆又換槍櫃密碼了，說跟他的幸運三號機上次開的頭獎一樣。誰記得住啊。」' },
        { id: 'key', kind: 'item', x: 323, label: '桌上的鑰匙圈', item: 'officekey' },
        { id: 'cutter', kind: 'item', x: 446, label: '牆角的油壓剪', item: 'cutter' },
      ],
      passages: [
        { id: 'up', kind: 'stairs', x: 25, label: '上樓', to: { room: 'slots', via: 'staff' } },
        { id: 'vent', kind: 'vent', x: 404, label: '通風管', to: { room: 'hall', via: 'vent' }, bare: true },
      ],
    },
    {
      id: 'kitchen',
      name: '員工後廚',
      floor: -2,
      col: 2,
      set: 'cs_kitchen',
      worldW: 489,
      lit: false,
      darkLevel: 0.34,
      checkpoint: true,
      enterText: '後廚的抽風機還在轉。走廊盡頭是防火門，外面就是防火巷。',
      sleepers: [
        { x: 212, id: 'basic', facing: -1, patrol: 41 },
        { x: 359, id: 'basic', facing: 1, patrol: 0 },
      ],
      fixtures: [
        // 爐子、電鍋、收音機、鐵櫃、上了鐵鍊的防火門都畫在背景圖裡
        { id: 'switch', kind: 'switch', x: 57, prop: 'lt_switch', mount: 60, label: '電燈開關' },
        { id: 'pantry', kind: 'loot', x: 200, label: '翻電鍋旁的櫃子', loot: { supplies: { medkit: 1 } } },
        { id: 'radio', kind: 'radio', x: 258, label: '打開廚房的收音機' },
        { id: 'locker', kind: 'hide', x: 326, label: '躲進員工鐵櫃' },
      ],
      passages: [
        { id: 'up', kind: 'stairs', x: 23, label: '上樓（辦公室）', to: { room: 'office', via: 'staff' } },
        { id: 'alley', kind: 'exit', x: 432, label: '防火巷', bare: true, needGoal: true, lock: { item: 'cutter', pick: 2, text: '防火門被鐵鍊鎖住了，要剪斷' } },
      ],
    },
  ],
};
