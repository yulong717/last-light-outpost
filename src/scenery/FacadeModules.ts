import type { FacadeStyle } from '../data/scenery';

/**
 * 新風格室外建築模組（public/assets/sprites/scenery/fac_<name>.png，tools/art/ai/build_bg02.py 產生）。
 *
 * 每張高 208、第 206 列是人行道交界、透明背景、可左右接。圖上留了空白牌面（plates），
 * 牌子上的中文字照舊由程式疊上去。座標都是模組左上角起算。
 * 某個風格的模組沒有全部載入時，那個風格整個退回程式畫法。
 */
export interface FacPlate {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 'class' = 隨機「N年N班」；'vert' = 隨機直立招牌字（一字一行） */
  text: string;
  color: string;
  size: number;
}

export interface FacModule {
  name: string;
  w: number;
  plates?: FacPlate[];
}

export const FAC_MODULES: Partial<Record<FacadeStyle, FacModule[]>> = {
  homes: [
    { name: 'homes_1', w: 144 },
    { name: 'homes_2', w: 152, plates: [{ x: 128, y: 10, w: 18, h: 70, text: 'vert', color: '#ffffff', size: 9 }] },
    { name: 'homes_3', w: 160 },
    { name: 'homes_4', w: 170, plates: [{ x: 146, y: 10, w: 18, h: 70, text: 'vert', color: '#ffffff', size: 9 }] },
  ],
  hospital: [
    { name: 'hospital_win', w: 144 },
    {
      name: 'hospital_er',
      w: 272,
      plates: [
        { x: 66, y: 52, w: 140, h: 18, text: '市立醫院', color: '#2a4a6a', size: 12 },
        { x: 20, y: 84, w: 232, h: 14, text: '急診 EMERGENCY', color: '#c82828', size: 10 },
      ],
    },
    { name: 'hospital_cross', w: 144 },
  ],
  police: [
    { name: 'police_win', w: 128 },
    { name: 'police_door', w: 160, plates: [{ x: 10, y: 96, w: 140, h: 17, text: '警察局 POLICE', color: '#ffffff', size: 12 }] },
  ],
  school: [
    { name: 'school_room1', w: 240, plates: [{ x: 32, y: 139, w: 30, h: 9, text: 'class', color: '#2a2a2a', size: 7 }] },
    {
      name: 'school_room2',
      w: 240,
      plates: [
        { x: 32, y: 139, w: 30, h: 9, text: 'class', color: '#2a2a2a', size: 7 },
        { x: 62, y: 1, w: 116, h: 15, text: '光明國小', color: '#8a2a22', size: 12 },
      ],
    },
    { name: 'school_wall', w: 204 },
  ],
  gas: [
    { name: 'gas_canopy', w: 290, plates: [{ x: 64, y: 4, w: 162, h: 16, text: '加油站', color: '#c83020', size: 10 }] },
    { name: 'gas_pole', w: 48 },
    { name: 'gas_store', w: 180, plates: [{ x: 16, y: 83, w: 148, h: 13, text: '便利商店', color: '#ffffff', size: 11 }] },
    { name: 'gas_garage', w: 176, plates: [{ x: 24, y: 70, w: 128, h: 14, text: '修車保養', color: '#3a3a3a', size: 10 }] },
  ],
  market: [
    { name: 'market_front', w: 456, plates: [{ x: 118, y: 96, w: 220, h: 20, text: '全聯社區超市', color: '#ffffff', size: 14 }] },
  ],
  alley: [
    { name: 'alley_1', w: 224 },
    { name: 'alley_2', w: 224, plates: [{ x: 78, y: 68, w: 84, h: 22, text: '禁止停車', color: '#e8e0d0', size: 10 }] },
    { name: 'alley_3', w: 132 },
  ],
  parking: [
    { name: 'parking_1', w: 220 },
    { name: 'parking_2', w: 220, plates: [{ x: 100, y: 108, w: 26, h: 26, text: 'P', color: '#ffffff', size: 16 }] },
  ],
  // 第 3 批（Meta AI，tools/art/ai/build_bg03.py）
  military: [
    { name: 'mil_wall_a', w: 111 },
    { name: 'mil_wall_b', w: 107 },
    { name: 'mil_bunker', w: 92 },
    { name: 'mil_wall_c', w: 143 },
    { name: 'mil_tower', w: 64 },
  ],
  rooftop: [
    { name: 'roof_tank', w: 111 },
    { name: 'roof_rail', w: 66 },
    { name: 'roof_ac', w: 153 },
    { name: 'roof_hut', w: 153 },
  ],
  islandshop: [
    { name: 'island_lot_l', w: 277 },
    { name: 'island_store', w: 231, plates: [{ x: 68, y: 68, w: 88, h: 18, text: '孤島小店　24H', color: '#e8f0e0', size: 9 }] },
    { name: 'island_lot_r', w: 258 },
  ],
  site: [
    { name: 'site_frame', w: 341 },
    { name: 'site_crane', w: 150 },
  ],
};

/** 已經做好、要載入的模組（沒做的風格不列，免得 404） */
export const FAC_READY: FacadeStyle[] = ['homes', 'hospital', 'police', 'school', 'gas', 'market', 'alley', 'parking', 'military', 'rooftop', 'islandshop', 'site'];

export function facModuleFiles(): string[] {
  return FAC_READY.flatMap((s) => (FAC_MODULES[s] ?? []).map((m) => `fac_${m.name}`));
}
