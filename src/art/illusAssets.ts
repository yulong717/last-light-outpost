/**
 * 新風格靜態插圖（Meta AI 主圖＋像素後處理，tools/art/ai/build_illus01.py 產生並改寫這個清單）。
 * 檔案在 public/assets/sprites/illus/<key>.png，BootScene 預載成同名貼圖 key；
 * 各 ensure* 偵測到貼圖已存在就直接用，程式畫的占位圖自動退場。
 *
 * key 規則：
 * - illus_menu（320×180）、illus_logo（標題底框，透明底）
 * - cine_<id>：序章劇情格（CinemaArt）
 * - illus_<區域>：章節插圖 400×120（IllustrationArt）
 * - evart_<事件>：探索事件分鏡 284×86，各區域共用（EventArt）
 * - comic_<事件>_<格>：QTE 漫畫格 128×78，各區域共用（ComicArt）
 */
export const ILLUS_ASSETS: string[] = [
  'cine_missing',
  'cine_pro_door',
  'cine_pro_grab',
  'cine_pro_hand',
  'cine_pro_roof',
  'cine_pro_wake',
  'cine_pro_yard',
  'evart_ambush',
  'evart_armory',
  'evart_cache',
  'evart_door',
  'evart_floor',
  'evart_hold',
  'evart_horde',
  'evart_locked',
  'evart_patrol',
  'evart_quiet',
  'evart_shelter',
  'evart_sleepers',
  'evart_stash',
  'evart_trader',
  'evart_trap',
  'evart_trapped',
  'evart_wounded',
  'illus_checkpoint',
  'illus_downtown',
  'illus_gas',
  'illus_homes',
  'illus_hospital',
  'illus_logo',
  'illus_market',
  'illus_menu',
  'illus_nightmarket',
  'illus_outpost',
  'illus_police',
  'illus_school',
];
