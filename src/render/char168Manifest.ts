/**
 * 角色 168px 細緻質感素材清單（3 倍密度，public/assets/sprites/char168/*.webp）。
 * 由整合腳本依實際產出檔案產生；清單內的 key 優先載入 168 版，
 * ?hires=0 時不載、退回 2 倍／64 版舊素材。
 */
export const CHAR168_IMAGES: string[] = [
  'crew_bases',
  'crew_bases_regions', // 無損 WebP：遮罩色精確
  'player_regions', // 無損 WebP：遮罩色精確
  // 馬克專屬 168 素材（不再共用隊員 soldier 底圖）：無手臂身體＋完整立繪
  'mark_base',
  'mark_portrait',
];
/** [key, 邏輯格寬, 邏輯格高, 有握把 json, 格狀 atlas 每列幀數（0/省略=單列）] */
export const CHAR168_SHEETS: [string, number, number, boolean, number?][] = [
  ['zombie_basic', 64, 64, false, 16],
  ['zombie_runner', 64, 64, false, 16],
  ['zombie_brute', 72, 72, false, 14],
  ['animal_dog_0', 48, 32, false],
  ['animal_dog_1', 48, 32, false],
  ['animal_dog_2', 48, 32, false],
  ['animal_dog_3', 48, 32, false],
  ['animal_crow_0', 32, 24, false],
  ['animal_crow_1', 32, 24, false],
  ['animal_bear_0', 80, 56, false, 12],
  ['animal_bear_1', 80, 56, false, 12],
  ['akai_ai_idle', 64, 64, false],
  ['akai_ai_idle_bat', 64, 72, false],
  ['akai_ai_idle_knife', 64, 72, false],
  ['akai_ai_idle_machete', 64, 72, false],
  ['akai_ai_melee', 64, 72, false],
  ['akai_ai_melee2', 64, 72, false],
  ['akai_ai_melee3', 64, 72, false],
  ['akai_ai_melee_knife_1', 64, 72, false],
  ['akai_ai_melee_knife_2', 64, 72, false],
  ['akai_ai_melee_knife_3', 64, 72, false],
  ['akai_ai_melee_knife_4', 64, 72, false],
  ['akai_ai_melee_knife_dash', 64, 72, false],
  ['akai_ai_melee_machete_1', 64, 72, false],
  ['akai_ai_melee_machete_2', 64, 72, false],
  ['akai_ai_melee_machete_3', 64, 80, false],
  ['akai_ai_melee_machete_dash', 64, 72, false],
  ['akai_ai_walk', 64, 64, false],
  ['akai_ai_walk_bat', 64, 72, false],
  ['akai_ai_walk_knife', 64, 72, false],
  ['akai_ai_walk_machete', 64, 72, false],
  ['akai_death', 64, 64, false],
  ['akai_grip_chop', 64, 64, true],
  ['akai_grip_stab', 64, 64, true],
  ['akai_grip_swing', 64, 64, true],
  ['akai_hit', 64, 64, false],
  ['akai_ready_idle', 64, 64, true],
  ['akai_ready_walk', 64, 64, true],
  ['akai_run', 64, 64, false],
  ['akai_walk', 64, 64, false],
  ['lucky_crouch_walk', 64, 64, false],
  ['lucky_death', 64, 64, false],
  ['lucky_gun', 64, 64, false],
  ['lucky_gun_walk', 64, 64, false],
  ['lucky_hide', 64, 64, false],
  ['lucky_hit', 64, 64, false],
  ['lucky_idle', 64, 64, false],
  ['lucky_stab', 64, 64, false],
  ['lucky_walk', 64, 64, false],
  ['player', 64, 64, false],
  ['player_reload', 64, 64, false],
  // 馬克持步槍影格（走路下半身接入身體影格表，見 CrewArt.ensureMarkTexture）
  ['mark_idle', 64, 64, false],
  ['mark_walk', 64, 64, false],
];
