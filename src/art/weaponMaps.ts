/**
 * 每把武器的像素圖（純資料，不依賴 Phaser）。槍口朝右、y 往下。
 *
 * 只畫「填色」，1px selout 外框（鄰近色最暗階、右下更深）與左上 45° 光由 WeaponArt 自動加上。
 * 尺寸（ART_STYLE_SPEC §2.1）：長槍約實物 1:1（32px/m）；手槍、刀總長（含外框）12–13px，
 * 誇張倍率 ≤1.5；球棒加長到實物比例（0.86m → 27px 填色）。握點/槍口座標跟著圖走，
 * WeaponRig 直接讀這裡的錨點，不用另外同步。
 * 一把槍拆成好幾個部件，換彈與上膛的動作都是在動部件：
 * - body：不會動的主體
 * - action：滑套、泵動護木、槍栓、拉柄，開槍／上膛時沿 travel 方向後退再回來
 * - mag：彈匣，換彈時掉出去、換新的插回來（左輪是轉輪、M249 是彈箱）
 * - hinge：會轉開的部件（雙管的槍管、M249 的上蓋），繞 pivot 轉 openDeg 度
 *
 * 錨點（以 body 左上為原點、未加外框的座標）：
 * - grip：扳機手握的位置（武器以這點掛在手上、也以這點旋轉）
 * - fore：護木手扶的位置（沒有 = 雙手都握 grip，手槍）
 * - muzzle：槍口（火光、曳光彈起點）
 * - eject：拋殼口
 */

import { PALETTE as MASTER_PALETTE } from './palette';

/** 灰綠末日色票：對齊主調色盤 palette.ts（k=olive_deep、o=vegetation 系、y=amber 系、r=brick_red 系） */
export const PALETTE: Record<string, number> = {
  k: 0x262d21, // 黑色聚合物／烤藍
  g: 0x4a504c, // 槍鋼
  l: 0x727a74, // 淺金屬
  s: 0xaab2aa, // 銀色亮面
  e: 0xdfe6da, // 刀刃反光
  w: 0x74502e, // 木頭
  W: 0x51361e, // 深木頭
  b: 0x9a7444, // 淺木頭
  o: 0x55603d, // 橄欖綠
  t: 0x96865e, // 沙色
  r: 0x90322c, // 紅
  y: 0xc09c3c, // 黃銅
  h: 0x3a3428, // 握把膠布
  m: 0x8c918a, // 鋁
};
export const OUTLINE = MASTER_PALETTE.ink_green; // 對齊主調色盤 ink 系（灰綠描邊）

export interface PartMap {
  map: string[];
  /** 在 body 座標系的左上角位置 */
  x: number;
  y: number;
}

export interface HingeMap extends PartMap {
  /** 旋轉軸（body 座標） */
  pivot: [number, number];
  /** 打開時轉幾度（正 = 順時針，往下折） */
  openDeg: number;
}

export interface WeaponMap {
  body: string[];
  action?: PartMap & { travel: [number, number] };
  mag?: PartMap;
  hinge?: HingeMap;
  grip: [number, number];
  fore?: [number, number];
  muzzle: [number, number];
  eject: [number, number];
  /** 握把離肩膀多遠（像素）：手槍手伸直、長槍抵肩 */
  reach: number;
  /** 槍托抵肩時，槍身往下壓幾像素 */
  drop: number;
}

export const WEAPON_MAPS: Record<string, WeaponMap> = {
  // ── 手槍 ─────────────────────────────────────────────
  m1911: {
    body: [
      '           ',
      '           ',
      'kkkkkkkkkk ',
      ' Wwwk  k   ',
      ' wwwkkk    ',
      ' wwwk      ',
      ' www       ',
    ],
    action: { map: ['slllllllll', 'ggggggggggg'], x: 0, y: 0, travel: [-3, 0] },
    mag: { map: ['gg'], x: 1, y: 7 },
    grip: [2, 4],
    muzzle: [11, 1],
    eject: [6, 0],
    reach: 13,
    drop: 0,
  },
  python: {
    body: [
      '    kkkkkkk ',
      '  lggggggggg',
      '  g    ggggg',
      '  gk  k     ',
      ' Wwwk k     ',
      ' wwww       ',
      'wwww        ',
      'www         ',
    ],
    mag: { map: ['lsll', 'gggg', 'llgl'], x: 3, y: 2 },
    grip: [2, 5],
    muzzle: [12, 1],
    eject: [4, 2],
    reach: 13,
    drop: 0,
  },
  // ── 衝鋒槍、步槍 ─────────────────────────────────────
  mp5: {
    body: [
      '         k           k     ',
      'kkkkk   kgggggggggggggkkkkk',
      'k   kkkkkggggggggggggggkkkk',
      'kkkkkkk  kkk kkkkkkkkk     ',
      '       kkk  kkk            ',
      '       kkk                 ',
      '       kk                  ',
    ],
    action: { map: ['l'], x: 19, y: 0, travel: [-4, 0] },
    mag: { map: ['kk', 'kk', 'kkk', ' kk', ' kk', '  kk'], x: 13, y: 4 },
    grip: [8, 4],
    fore: [17, 3],
    muzzle: [27, 1],
    eject: [14, 1],
    reach: 7,
    drop: 1,
  },
  m4a1: {
    body: [
      '            kkkkk        k      ',
      'kkkkk     kkggggkkkkkkkkkk      ',
      'kgggkkkkkkgggggggggggggggkkkkkkk',
      'kkkkk   kkkkggkkkkkkkkkkkk      ',
      '        kkk  k  kk  kk          ',
      '        kkk                     ',
      '         kk                     ',
    ],
    action: { map: ['ll'], x: 9, y: 1, travel: [-3, 0] },
    mag: { map: ['ggg', 'ggg', 'ggg', 'ggg', ' ggg', ' ggg'], x: 13, y: 4 },
    grip: [9, 4],
    fore: [19, 3],
    muzzle: [32, 2],
    eject: [14, 2],
    reach: 6,
    drop: 1,
  },
  ak47: {
    body: [
      '                       k       ',
      'WWw        gggggggggg wwwwkkkkk',
      'wwwwwwgggggggggggggggggwwwwgggg',
      ' Wwwwwwgggg kkk kggggwwww      ',
      '      wwkk   k               ',
      '       www                    ',
      '        ww                    ',
    ],
    action: { map: ['ll'], x: 16, y: 2, travel: [-5, 0] },
    mag: { map: ['ggg', 'ggg', ' ggg', ' ggg', '  ggg', '   gg'], x: 12, y: 4 },
    grip: [8, 4],
    fore: [21, 3],
    muzzle: [31, 2],
    eject: [15, 1],
    reach: 6,
    drop: 1,
  },
  // ── 霰彈槍 ───────────────────────────────────────────
  coach: {
    body: [
      '            ',
      'WWw         ',
      'wwwwwwwssss ',
      ' Wwwwwwwss  ',
      '       ww k ',
      '        ww  ',
    ],
    hinge: {
      map: ['gggggggggggggggggg', 'llllllllllllllllll', 'wwwwwwwwww        '],
      x: 11,
      y: 1,
      pivot: [11, 3],
      openDeg: 35,
    },
    grip: [8, 4],
    fore: [16, 4],
    muzzle: [29, 2],
    eject: [12, 2],
    reach: 6,
    drop: 1,
  },
  m1014: {
    body: [
      '            k     k          ',
      'kkkkk   kkggggggggkkkkkkkkkkk',
      'kgggkkkkkkgggggggggggggggggggk',
      'kkkkk   kkkkggggkkkkkkkkkkkkk',
      '        kkk  k               ',
      '        kkk                  ',
      '         kk                  ',
    ],
    action: { map: ['ll'], x: 13, y: 2, travel: [-3, 0] },
    grip: [9, 4],
    fore: [20, 3],
    muzzle: [30, 2],
    eject: [14, 2],
    reach: 6,
    drop: 1,
  },
  // ── 狙擊、機槍 ───────────────────────────────────────
  // 巴雷特：粗槍管、大型制退器、上方長狙擊鏡、前面兩腳架
  barrett: {
    body: [
      '            kkkkkkkkkk                    ',
      '           kggllllllggk                   ',
      'kkkk        kkkkkkkkkk                    ',
      'kgggkk    kkkkkkkkkkkkkkkkkkkkkkkkkkk  kkk',
      'kggggkkkkkkggggggggggggggggggggggggggggggk',
      'kkkkk   kkkkkkggggggggkkkkkkkkkkkkkkkgkkkk',
      '        kkk  k              k k           ',
      '        kkk                k   k          ',
      '         kk               k     k         ',
    ],
    action: { map: ['ll'], x: 12, y: 4, travel: [-5, 0] },
    mag: { map: ['ggggg', 'ggggg', 'ggggg'], x: 14, y: 6 },
    grip: [9, 6],
    fore: [22, 5],
    muzzle: [42, 4],
    eject: [16, 3],
    reach: 6,
    drop: 2,
  },
  m249: {
    body: [
      '                                    ',
      'kkkk      kgggggggggk          k    ',
      'kgggkkkkkkggggggggggkkkkkkkkkkkkkkkk',
      'kkkkk   kkkkggggggggkkkk  l         ',
      '        kkk  k          l  l        ',
      '        kkk            l    l       ',
      '         kk                         ',
    ],
    hinge: { map: ['kkkkkkkkkk', 'gggggggggg'], x: 10, y: 0, pivot: [10, 1], openDeg: -40 },
    action: { map: ['l'], x: 21, y: 2, travel: [-4, 0] },
    mag: { map: ['oooo', 'oooo', 'otto', 'oooo'], x: 13, y: 4 },
    grip: [9, 4],
    fore: [20, 3],
    muzzle: [36, 2],
    eject: [16, 3],
    reach: 6,
    drop: 2,
  },
  // ── 十字弓（弓臂在前端上下張開，弦拉到扳機上方） ─────────
  crossbow: {
    body: [
      '                   kk  ',
      '                  kgk  ',
      '                 kgk   ',
      'WWw     kkkkkkkkkgkkkk ',
      'wwwwwwwwwwwwwwwwwgwwwwe',
      ' Wwwwwwwkkkkkkkkkgkkkk ',
      '       ww k      kgk   ',
      '        ww        kgk  ',
      '                   kk  ',
    ],
    action: { map: ['ttttttttt'], x: 8, y: 3, travel: [3, 0] },
    grip: [9, 6],
    fore: [15, 5],
    muzzle: [22, 4],
    eject: [12, 3],
    reach: 6,
    drop: 1,
  },
  // ── 近戰（握柄底端在左，刃朝右） ─────────────────────
  knife: {
    body: ['hhhh lseeee', 'hhhhkggggg ', '     g     '],
    grip: [1, 1],
    muzzle: [10, 0],
    eject: [0, 0],
    reach: 11,
    drop: 0,
  },
  machete: {
    body: ['hhhhkk lseeeeeeeeeee ', 'hhhhkkggggggggggggggge', '      gggggggggggggg  '],
    grip: [1, 1],
    muzzle: [20, 1],
    eject: [0, 0],
    reach: 11,
    drop: 0,
  },
  bat: {
    body: ['                      mmmm ', 'hhhhhkmmmmmmmmmmmmmmmmmmmmm', 'hhhhhkmmmmmmmmmmmmmmmmmmmmm', '                      ssss '],
    grip: [1, 1],
    muzzle: [26, 1],
    eject: [0, 0],
    reach: 10,
    drop: 0,
  },
  axe: {
    body: [
      '                    rrrr ',
      '                    rrrrre',
      'wwwwwwwwwwwwwwwwwwwwrrrre',
      'WWWWWWWWWWWWWWWWWWWWrrrre',
      '                    rrrrre',
      '                    kk   ',
    ],
    grip: [1, 2],
    muzzle: [24, 2],
    eject: [0, 0],
    reach: 10,
    drop: 0,
  },
  // 武士刀：纏繩刀柄、金色刀鐔、微彎的長刀身
  katana: {
    body: [
      '        y                      ',
      'rhrhrhrhyysssssssssssssssssseee ',
      'hrhrhrhryyggggggggggggggggggggee',
      '        y                       ',
    ],
    grip: [3, 1],
    muzzle: [31, 2],
    eject: [0, 0],
    reach: 10,
    drop: 0,
  },
};
