/**
 * 全遊戲主調色盤：48 色灰綠末日主色票＋8 色 UI／特效保留色。
 * 由 tools/art/build_palette.py 產生（統計現有素材主導色收斂），勿手改；
 * 素材對色用 tools/art/unify_art.py，驗收用 tools/art/check_palette.py。
 * 規格見 docs/ART_STYLE_SPEC.md §2。程式繪圖（Painter／theme／Fx 等）
 * 改用這組常數時，ink 四色是 selout 描邊色（鄰近色最暗階、不用純黑）。
 */
export const PALETTE = {
  ink_warm: 0x120d0a, // ink｜動物／程式 OUTLINE 常數原色
  ink: 0x121110, // ink｜霧屍／隊員／物件最主導色（全素材第一名）
  ink_blue: 0x0d1219, // ink｜夜色群中心 #0c111b 收斂
  ink_green: 0x0e130e, // ink｜灰綠陰影收斂
  charcoal: 0x2a2929, // concrete｜群中心
  slate_dark: 0x1b2028, // concrete｜場景主導色（藍灰陰影）
  concrete_dark: 0x433c34, // concrete｜群中心（暖暗）
  concrete: 0x52524f, // concrete｜群中心
  concrete_light: 0x66665c, // concrete｜群中心
  stone: 0x7e7e75, // concrete｜群中心
  shirt_shadow: 0x9c9b94, // shirt｜霧屍上衣暗階原色
  shirt_mid: 0xbfbeb6, // shirt｜霧屍上衣中階原色
  shirt_light: 0xe0dfd7, // shirt｜霧屍上衣亮階原色
  night_deep: 0x0f1c2e, // night｜群中心（夜空深）
  night: 0x162d48, // night｜群中心（夜空）
  slate_mid: 0x46566f, // metal｜場景最主導藍灰（天空雲層／立面陰影，避免吸進丹寧藍）
  denim_dark: 0x233c4d, // denim｜霧屍褲子暗階原色
  denim: 0x375463, // denim｜霧屍褲子中階原色
  denim_light: 0x4d7186, // denim｜霧屍褲子亮階原色
  steel: 0x5c6975, // metal｜群中心（金屬／藍灰）
  sky_pale: 0x7c9aab, // night｜群中心（霧藍高光）
  olive_deep: 0x262d21, // vegetation｜群中心
  olive_dark: 0x3a5039, // vegetation｜群中心
  zombie_skin_dark: 0x56694e, // zombie_skin｜霧屍皮膚暗階原色
  zombie_skin: 0x7f9370, // zombie_skin｜巨屍皮膚中階原色
  zombie_skin_light: 0xa9ba98, // zombie_skin｜霧屍皮膚亮階原色
  vegetation: 0x436a42, // vegetation｜群中心
  vegetation_light: 0x74a772, // vegetation｜群中心
  prop_green: 0x40883c, // vegetation｜物件主導綠（綠車／植栽，可互動物件飽和）
  khaki_olive: 0x818c60, // vegetation｜群中心（卡其橄欖）
  wood_dark: 0x342720, // wood｜群中心
  skin_shadow: 0x503728, // skin｜群中心
  wood_mid: 0x664f40, // wood｜群中心
  wood: 0x774f35, // wood｜群中心
  skin_mid: 0xaa7051, // skin｜群中心（隊員膚色 #b47959 收斂）
  skin_light: 0xdea880, // skin｜群中心（隊員膚色 #ecb78f 收斂）
  wood_light: 0x9d773d, // wood｜群中心（舊木／黃銅）
  sand: 0xa59e85, // sand｜群中心
  sand_light: 0xd2bb8f, // sand｜群中心
  wine_dark: 0x341a1f, // rust｜群中心（酒紅暗）
  rust_dark: 0x4f2022, // rust｜群中心
  rust: 0x6e2a27, // rust｜群中心
  brick_red: 0x7e3530, // rust｜群中心（主色票最紅，危險物）
  mauve: 0x946f70, // rust｜場景主導灰粉（招牌／牆面）
  amber: 0xdaa339, // warm_light｜群中心（燈箱／路燈）
  warm_light: 0xefcd7e, // warm_light｜群中心（暖光高光）
  dusk_purple: 0x602e78, // dusk｜場景主導紫（招牌）
  glass_teal: 0x3f6f5e, // glass｜場景青綠收斂（hue 162，不跨霧屍褲子分區）
} as const;

export type PaletteName = keyof typeof PALETTE;

/** 保留色：只給 UI／特效與插圖的血、火、霧、提示，不進一般素材對色。 */
export const PALETTE_RESERVED = {
  blood_dark: 0x7a1016, // fx｜插圖血色暗階收斂
  blood: 0xc1272d, // fx｜血紅（插圖 #fe3534 壓到規格飽和內）
  flame_orange: 0xf47a10, // fx｜火光橘（crewLooks 反光橘同值）
  flame_yellow: 0xffd24a, // fx｜火光黃
  fog_white: 0xf4f6f6, // fx｜霧白
  hint_yellow: 0xe8d850, // ui｜提示黃（ZombieComposer 反光條同值）
  hp_green: 0x58c472, // ui｜UI 血量綠
  ui_cyan: 0x57c8dc, // ui｜UI 提示青
} as const;

export type PaletteReservedName = keyof typeof PALETTE_RESERVED;

/** 主色票 48 色（數字陣列，給需要遍歷的程式用）。 */
export const PALETTE_MAIN: readonly number[] = Object.values(PALETTE);
