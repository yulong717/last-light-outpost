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
  start: { room: 'kiosk', x: 60 },
  goal: 'ak',
  goalText: '找到老闆辦公室的槍櫃，拿到 AK-47',
  escapeText: '樓梯被堵了，從後廚的防火巷出去',
  doneText: '逃出地下賭場',
  sequel: { name: '角頭神明廳', line: '她扛著那把 AK 鑽出防火巷，巷尾宮廟的香爐還在冒煙。' },
  rooms: [
    {
      id: 'kiosk',
      name: '檳榔攤後間',
      floor: 1,
      col: 0,
      set: 'cs_kiosk',
      worldW: 480,
      lit: true,
      darkLevel: 0.45,
      checkpoint: true,
      enterText: '檳榔攤的燈還亮著。後間的鐵門沒鎖，樓梯一路往下，底下有老虎機的音樂。',
      sleepers: [{ x: 300, id: 'basic', facing: -1, patrol: 50 }],
      fixtures: [
        { id: 'switch', kind: 'switch', x: 120, prop: 'lt_switch', mount: 40, label: '電燈開關' },
        { id: 'stand', kind: 'hide', x: 175, label: '躲到檳榔櫃後' },
        { id: 'fridge', kind: 'loot', x: 230, prop: 'boxes', label: '翻飲料櫃', loot: { supplies: { medkit: 1 } } },
      ],
      passages: [{ id: 'down', kind: 'stairs', x: 430, label: '下樓', to: { room: 'cage', via: 'up' } }],
    },
    {
      id: 'cage',
      name: '籌碼兌換處',
      floor: -1,
      col: 0,
      set: 'cs_cage',
      worldW: 560,
      lit: false,
      darkLevel: 0.36,
      enterText: '兌換窗口的鐵欄杆後面，籌碼散了一地。',
      sleepers: [
        // 站在窗口前背對你：可以撞昏
        { x: 250, id: 'basic', facing: 1, patrol: 0 },
        { x: 440, id: 'basic', facing: -1, patrol: 60 },
      ],
      fixtures: [
        { id: 'switch', kind: 'switch', x: 150, prop: 'lt_switch', mount: 40, label: '電燈開關' },
        { id: 'counter', kind: 'hide', x: 320, prop: 'lt_counter', label: '躲到兌換櫃台下' },
        { id: 'drawer', kind: 'loot', x: 370, prop: 'boxes', label: '翻兌換抽屜', loot: { ammo: { '357': 1 } } },
        { id: 'radio', kind: 'radio', x: 500, prop: 'lt_radio', label: '打開櫃台的收音機' },
      ],
      passages: [
        { id: 'up', kind: 'stairs', x: 40, label: '上樓', to: { room: 'kiosk', via: 'down' }, blockedAfterGoal: '樓梯上全是霧屍，一路擠到底下來了' },
        { id: 'toSlots', kind: 'door', x: 530, label: '老虎機區', to: { room: 'slots', via: 'toCage' } },
      ],
    },
    {
      id: 'slots',
      name: '老虎機區',
      floor: -1,
      col: 1,
      set: 'cs_slots',
      worldW: 640,
      lit: true,
      darkLevel: 0.3,
      checkpoint: true,
      enterText: '一整排老虎機還插著電，螢幕一閃一閃。有幾台看起來壞了，隨時會自己響。',
      sleepers: [
        { x: 260, id: 'basic', facing: -1, patrol: 60 },
        { x: 500, id: 'runner', facing: -1, patrol: 30 },
      ],
      fixtures: [
        { id: 'switch', kind: 'switch', x: 70, prop: 'lt_switch', mount: 40, label: '電燈開關' },
        { id: 'slotA', kind: 'slot', x: 150, label: '拉老虎機', trap: true },
        { id: 'stool', kind: 'hide', x: 210, label: '躲到兌幣機後' },
        { id: 'slot3', kind: 'note', x: 330, mount: 44, label: '看三號機', text: '三號機的螢幕還亮著：「上期頭獎　4　7　2　1」。機台上貼著「老闆專用　勿動」。' },
        { id: 'slotB', kind: 'slot', x: 400, label: '拉老虎機', trap: true },
        { id: 'slotC', kind: 'slot', x: 560, label: '拉老虎機（會很吵）' },
      ],
      passages: [
        { id: 'toCage', kind: 'door', x: 30, label: '兌換處', to: { room: 'cage', via: 'toSlots' } },
        { id: 'staff', kind: 'stairs', x: 460, label: '員工樓梯（往下）', to: { room: 'cctv', via: 'up' } },
        { id: 'toHall', kind: 'door', x: 612, label: '牌桌大廳', to: { room: 'hall', via: 'toSlots' } },
      ],
      tips: [{ x: 110, text: '前面那台老虎機在閃：壞掉的機台走過去會自己狂響。關燈連機台一起斷電就不會響，但暗處霧屍更兇' }],
    },
    {
      id: 'hall',
      name: '牌桌大廳',
      floor: -1,
      col: 2,
      set: 'cs_hall',
      worldW: 640,
      lit: false,
      darkLevel: 0.28,
      enterText: '大廳停電了。麻將桌翻了好幾張，頭頂的水晶吊燈晃個不停。',
      sleepers: [
        { x: 230, id: 'basic', facing: 1, patrol: 40 },
        { x: 400, id: 'basic', facing: -1, patrol: 0 },
        { x: 470, id: 'brute', facing: -1, patrol: 30 },
      ],
      fixtures: [
        { id: 'table1', kind: 'hide', x: 140, label: '躲到麻將桌下' },
        { id: 'switch', kind: 'switch', x: 90, prop: 'lt_switch', mount: 40, label: '電燈開關' },
        { id: 'rack', kind: 'topple', x: 300, prop: 'shelf', label: '推倒籌碼架' },
        { id: 'table2', kind: 'hide', x: 350, label: '躲到牌桌下' },
        { id: 'tip', kind: 'loot', x: 540, prop: 'boxes', label: '翻荷官的抽屜', loot: { supplies: { medkit: 1 } } },
      ],
      passages: [
        { id: 'toSlots', kind: 'door', x: 30, label: '老虎機區', to: { room: 'slots', via: 'toHall' } },
        { id: 'vent', kind: 'vent', x: 200, label: '通風管', to: { room: 'cctv', via: 'vent' } },
        {
          id: 'toOffice',
          kind: 'door',
          x: 612,
          label: '老闆辦公室',
          to: { room: 'office', via: 'toHall' },
          lock: { item: 'officekey', pick: 3, text: '辦公室的門鎖得很牢，要鑰匙' },
        },
      ],
      luck: [
        {
          id: 'chandelier',
          kind: 'drop',
          at: 430,
          range: 260,
          from: 1,
          stopX: 440,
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
      worldW: 520,
      lit: false,
      darkLevel: 0.32,
      enterText: '財神爺的神明燈還亮著。牆上的槍櫃是密碼鎖。',
      // 老闆本人：窩在沙發旁邊不動
      sleepers: [{ x: 300, id: 'brute', facing: -1, patrol: 0 }],
      fixtures: [
        { id: 'sofa', kind: 'hide', x: 170, prop: 'sofa', label: '躲到皮沙發後' },
        {
          id: 'guncab',
          kind: 'safe',
          x: 420,
          prop: 'lt_safe',
          label: '槍櫃（4 位數密碼）',
          code: '4721',
          give: 'ak',
          gun: 'ak47',
          rounds: 5,
        },
        { id: 'shrine', kind: 'note', x: 470, mount: 40, label: '看財神桌', text: '財神桌上壓著一張紙：「三號機只准我玩。號碼記在機台上，別亂動。」' },
      ],
      passages: [
        { id: 'toHall', kind: 'door', x: 30, label: '牌桌大廳', to: { room: 'hall', via: 'toOffice' } },
        { id: 'staff', kind: 'stairs', x: 490, label: '員工樓梯（往下）', to: { room: 'kitchen', via: 'up' } },
      ],
    },
    {
      id: 'cctv',
      name: '監控室',
      floor: -2,
      col: 1,
      set: 'cs_cctv',
      worldW: 520,
      lit: true,
      darkLevel: 0.34,
      enterText: '整面牆的監視器。有一格畫面裡，樓梯口的霧越來越濃。',
      sleepers: [{ x: 330, id: 'police', facing: 1, patrol: 40 }],
      fixtures: [
        { id: 'switch', kind: 'switch', x: 90, prop: 'lt_switch', mount: 40, label: '電燈開關' },
        { id: 'memo', kind: 'note', x: 200, mount: 46, label: '看監視器旁的便條', text: '便條：「老闆又換槍櫃密碼了，說跟他的幸運三號機上次開的頭獎一樣。誰記得住啊。」' },
        { id: 'key', kind: 'item', x: 250, label: '桌上的鑰匙圈', item: 'officekey' },
        { id: 'desk', kind: 'hide', x: 300, label: '躲到控制台下' },
        { id: 'cutter', kind: 'item', x: 440, label: '牆角的油壓剪', item: 'cutter' },
      ],
      passages: [
        { id: 'up', kind: 'stairs', x: 40, label: '上樓', to: { room: 'slots', via: 'staff' } },
        { id: 'vent', kind: 'vent', x: 490, label: '通風管', to: { room: 'hall', via: 'vent' } },
      ],
    },
    {
      id: 'kitchen',
      name: '員工後廚',
      floor: -2,
      col: 2,
      set: 'cs_kitchen',
      worldW: 600,
      lit: false,
      darkLevel: 0.34,
      checkpoint: true,
      enterText: '後廚的抽風機還在轉。走廊盡頭是防火門，外面就是防火巷。',
      sleepers: [
        { x: 260, id: 'basic', facing: -1, patrol: 50 },
        { x: 430, id: 'basic', facing: 1, patrol: 0 },
      ],
      fixtures: [
        { id: 'switch', kind: 'switch', x: 160, prop: 'lt_switch', mount: 40, label: '電燈開關' },
        { id: 'radio', kind: 'radio', x: 200, prop: 'lt_radio', label: '打開廚房的收音機' },
        { id: 'locker', kind: 'hide', x: 330, prop: 'locker', label: '躲進員工鐵櫃' },
        { id: 'pantry', kind: 'loot', x: 380, prop: 'crate', label: '翻儲藏箱', loot: { supplies: { medkit: 1 } } },
      ],
      passages: [
        { id: 'up', kind: 'stairs', x: 60, label: '上樓（辦公室）', to: { room: 'office', via: 'staff' } },
        { id: 'alley', kind: 'exit', x: 570, label: '防火巷', needGoal: true, lock: { item: 'cutter', pick: 2, text: '防火門被鐵鍊鎖住了，要剪斷' } },
      ],
    },
  ],
};
