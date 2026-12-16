/**
 * 操作一覽的共用資料：暫停畫面（PauseScene／UIScene）依目前模式顯示對應操作，
 * 電腦／觸控各一份。F 鍵在各模式語意不同（探索＝互動、夜晚＝夥伴指令），
 * 這裡逐模式寫明，不共用含糊的說法；手電筒是 L，不是 F。
 */

export type ControlMode =
  | 'defense' // 夜晚防守
  | 'explore' // 探索小關卡（潛入／戰鬥）
  | 'room' // 好運姐篇室內房間
  | 'prologue' // 阿凱序章（單軸揮棒）
  | 'map' // 大地圖
  | 'expedition' // 搜刮事件卡
  | 'siege' // 圍困救援
  | 'minigame' // QTE／撬鎖／接線
  | 'build'; // 白天布置

export interface ControlSection {
  title: string;
  rows: [string, string][];
}

const COMMON = (touch: boolean): [string, string][] => [
  [touch ? '右上 ❚❚' : 'Esc／Tab', '暫停・操作一覽'],
  ['M', '靜音切換'],
];

export function controlSections(mode: ControlMode, touch: boolean): ControlSection[] {
  const move: [string, string] = touch ? ['左下搖桿', '移動'] : ['WASD／方向鍵', '移動'];
  const moveLR: [string, string] = touch ? ['左下搖桿', '左右移動'] : ['A／D', '左右移動'];
  const aim: [string, string] = touch ? ['點住右半邊', '瞄準射擊（放開停火）'] : ['滑鼠＋左鍵', '瞄準射擊'];
  const melee: [string, string] = touch
    ? ['「近戰」鍵／點畫面', '近戰揮擊（按住連揮）']
    : ['右鍵／V／E', '近戰快揮（按住連揮）'];
  const reload: [string, string] = touch ? ['「換彈」鍵', '換彈'] : ['R', '換彈'];
  const stance: [string, string] = touch ? ['「持刀／持槍」鍵', '切換近戰／槍'] : ['4／X', '切換近戰／槍'];
  const swap: [string, string] = touch ? ['「換槍」鍵', '換下一把槍'] : ['Q／1／2', '換槍'];
  const medkit: [string, string] = touch ? ['「醫療」鍵', '用醫療包'] : ['H', '用醫療包'];

  switch (mode) {
    case 'defense':
      return [
        {
          title: '夜晚防守',
          rows: [
            move,
            aim,
            reload,
            swap,
            stance,
            melee,
            touch ? ['暫停畫面裡切換', '夥伴指令：固守／跟隨'] : ['F', '夥伴指令：固守／跟隨'],
            medkit,
            ...(touch ? [] : [['Z', '狙擊鏡（巴雷特）'] as [string, string]]),
            ...COMMON(touch),
          ],
        },
      ];
    case 'explore':
      return [
        {
          title: '探索',
          rows: [
            move,
            aim,
            reload,
            swap,
            stance,
            melee,
            touch ? ['點頭上的圖示', '互動（開門、封門、斷電）'] : ['F', '互動（開門、封門、斷電）'],
            touch ? ['背後按「近戰」', '暗殺（潛行時）'] : ['背後按 E', '暗殺（潛行時）'],
            touch ? ['「手電」鍵', '手電筒開關'] : ['L', '手電筒開關'],
            medkit,
            ...COMMON(touch),
          ],
        },
      ];
    case 'room':
      return [
        {
          title: '好運姐篇・室內',
          rows: [
            moveLR,
            touch ? ['點頭上的圖示', '互動（開門、躲藏、開燈、搜刮）'] : ['F', '互動（開門、躲藏、開燈、搜刮）'],
            touch ? ['背後按「近戰」', '撞昏／暗殺'] : ['背後按 E', '撞昏／暗殺'],
            aim,
            reload,
            stance,
            touch ? ['「手電」鍵', '手電筒開關'] : ['L', '手電筒開關'],
            medkit,
            ...COMMON(touch),
          ],
        },
      ];
    case 'prologue':
      return [
        {
          title: '序章・殺出校園',
          rows: [
            moveLR,
            touch ? ['點畫面', '揮棒（按住連揮）'] : ['左鍵', '揮棒（按住連揮）'],
            touch ? ['背後按「近戰」', '暗殺（潛行樓層）'] : ['背後按 E', '暗殺（潛行樓層）'],
            touch ? ['點門上的圖示', '封門'] : ['F', '封門'],
            medkit,
            ...COMMON(touch),
          ],
        },
      ];
    case 'map':
      return [
        {
          title: '大地圖',
          rows: [
            [touch ? '點地點' : '點地點', '查看／前往（耗時間）'],
            ['拖曳', '移動地圖視角'],
            ...COMMON(touch),
          ],
        },
      ];
    case 'expedition':
      return [
        {
          title: '搜刮',
          rows: [
            ['點選項', '決定下一步行動'],
            ...COMMON(touch),
          ],
        },
      ];
    case 'siege':
      return [
        {
          title: '圍困救援',
          rows: [
            moveLR,
            touch ? ['點破口／點自己旁邊', '跑過去揮棒／直接揮'] : ['空白鍵／J', '揮棒打退爬上來的霧屍'],
            ...COMMON(touch),
          ],
        },
      ];
    case 'minigame':
      return [
        {
          title: '小遊戲',
          rows: [
            ['照畫面提示', '點按／拖曳／方向鍵操作'],
            ...COMMON(touch),
          ],
        },
      ];
    case 'build':
      return [
        {
          title: '白天布置',
          rows: [
            ['點槽位／按鈕', '建造、修理、整備'],
            ...(touch ? [] : [['Enter', '入夜開始防守'] as [string, string]]),
            ...COMMON(touch),
          ],
        },
      ];
  }
}
