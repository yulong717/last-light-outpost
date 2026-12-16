import Phaser from 'phaser';
import { HIRES_GEN_IMAGES, HIRES_GEN_SHEETS } from './hiresManifest';
import { CHAR168_IMAGES, CHAR168_SHEETS } from './char168Manifest';
import { SCALE_DECISION } from './scalePolicy';

/**
 * 2 倍素材（1280×720 規格的素材密度，docs/ART_STYLE_SPEC.md §0）。
 *
 * 畫布預設以 RENDER_SCALE（≥2）倍繪製、鏡頭放大回 640×360 邏輯座標（src/render/RenderScale.ts）。
 * HIRES 打開時，下面列的 key 改載入 2 倍尺寸的 PNG（public/assets/sprites/hires/），載入後把每個影格的
 * 「顯示尺寸」減半、UV 不變：遊戲程式看到的寬高、座標、握把點都和 64 版一樣，
 * 在 1280×720 畫布上 1 個素材像素＝1 個畫布像素。沒有 2 倍版的素材照舊用 64 版（像素比較粗）。
 *
 * 是否開啟由 scalePolicy 統一決策：預設開；?hires=0／localStorage llo_hires=0 改回 64 素材
 * （畫布維持 ≥2 倍、文字仍清晰），低階手機／省流量自動降級，?hires=1 可強制開回來。
 * 覆蓋率清單用 `npm run audit:hires` 量測（tools/hires/audit_coverage.mjs）。
 */
export const HIRES: boolean = SCALE_DECISION.hires;

/** 2 倍素材對 64 版的倍率 */
export const HIRES_K = 2;

/** 角色 168px 細緻質感素材倍率：邏輯格 64 的 3 倍（角色本體約 168px），場景維持 2 倍 */
export const CHAR168_K = 3;
const CHAR168_DIR = 'assets/sprites/char168';

const DIR = 'assets/sprites/hires';

/** 單張圖：key → 檔名（不含副檔名） */
const IMAGES: string[] = [
  'scenery_sky_night',
  'scenery_far_city',
  'scenery_mid_street',
  'scenery_ground_street',
  'scenery_shopfront_1',
  'scenery_shopfront_2',
  'scenery_shopfront_3',
  'illus_menu',
  'illus_logo',
  'cine_pro_roof',
  'cine_pro_wake',
  'cine_pro_yard',
  'cine_pro_grab',
  'cine_pro_door',
  'cine_pro_hand',
  'cine_missing',
  // 隊員底圖 18 人＋部位遮罩（遮罩是 64 版最近鄰放大，CrewArt 換裝時縮回 64 判斷）
  'crew_bases',
  'crew_bases_regions',
  // 主角射擊部位遮罩（最近鄰精確放大）＋QTE 撲屍剪影
  'player_regions',
  'qte_lunge_side',
  'qte_lunge_high',
];

/** 影格表：key、64 版影格寬高、有沒有握把 json（`${key}_data`） */
const SHEETS: [string, number, number, boolean][] = [
  ['akai_ready_idle', 64, 64, true],
  ['akai_ready_walk', 64, 64, true],
  ['akai_walk', 64, 64, false],
  ['akai_run', 64, 64, false],
  ['akai_hit', 64, 64, false],
  ['akai_death', 64, 64, false],
  // 好運姐 128 動作（src/art/LuckyArt.ts）
  ['lucky_idle', 64, 64, false],
  ['lucky_walk', 64, 64, false],
  ['lucky_crouch_walk', 64, 64, false],
  ['lucky_hit', 64, 64, false],
  ['lucky_death', 64, 64, false],
  ['lucky_hide', 64, 64, false],
  ['lucky_stab', 64, 64, false],
  ['lucky_gun', 64, 64, false],
  ['lucky_gun_walk', 64, 64, false],
  // 拿槍用的無手臂身體
  ['akai_ai_idle', 64, 64, false],
  ['akai_ai_walk', 64, 64, false],
  // 新風格近戰握姿（揮、刺、劈）＋握把 json
  ['akai_grip_swing', 64, 64, true],
  ['akai_grip_stab', 64, 64, true],
  ['akai_grip_chop', 64, 64, true],
  // 霧屍底圖（ZombieComposer 換裝、斷肢都依倍率運作）：一般 128、巨屍 144
  ['zombie_basic', 64, 64, false],
  ['zombie_brute', 72, 72, false],
  ['zombie_runner', 64, 64, false],
  // 主角射擊/換彈＋阿凱舊武器表（tools/hires/upscale_remaining_characters.py）
  ['player', 64, 64, false],
  ['player_reload', 64, 64, false],
  ['akai_ai_idle_bat', 64, 72, false],
  ['akai_ai_idle_knife', 64, 72, false],
  ['akai_ai_idle_machete', 64, 72, false],
  ['akai_ai_walk_bat', 64, 72, false],
  ['akai_ai_walk_knife', 64, 72, false],
  ['akai_ai_walk_machete', 64, 72, false],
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
  ['akai_ai_melee_machete_dash', 64, 72, false],
  ['akai_ai_melee_machete_3', 64, 80, false],
  // 主角武器動作影格表（批次1）：168 版優先，這裡是 2 倍備用清單
  ['act_akai', 96, 72, false],
  ['act_mark', 96, 72, false],
  ['act_lucky', 96, 72, false],
];

const ALL_IMAGES = [...IMAGES, ...HIRES_GEN_IMAGES];
/** 圖示直接用本體圖的近戰武器（BootScene NEW_MELEE） */
const MELEE_ICON = new Set(['knife', 'machete', 'bat', 'axe', 'katana']);
const ALL_SHEETS: [string, number, number, boolean][] = [...SHEETS, ...HIRES_GEN_SHEETS.map(([k, w, h]) => [k, w, h, false] as [string, number, number, boolean])];
const KEYS = new Set<string>([...ALL_IMAGES, ...ALL_SHEETS.map((s) => s[0]), ...[...MELEE_ICON].map((id) => `wpn_${id}_icon`), ...CHAR168_IMAGES, ...CHAR168_SHEETS.map((s) => s[0])]);
const CHAR168_KEYS = new Set<string>([...CHAR168_IMAGES, ...CHAR168_SHEETS.map((s) => s[0])]);
/** 這個 key 的素材倍率：角色 168 版 3 倍、其餘 hires 2 倍 */
/** 這個 key 有沒有角色 168 版（BootScene 據此跳過同 key 的 64 版，避免格狀 atlas 單圖與影格表重複註冊） */
export function hasChar168(key: string): boolean {
  return HIRES && CHAR168_KEYS.has(key);
}
export function keyK(key: string): number {
  return CHAR168_KEYS.has(key) ? CHAR168_K : HIRES_K;
}

/**
 * 先排進 2 倍版，之後同 key 的 64 版會被 Loader 當成重複而略過。
 * include 不給 = 全部；分包延遲載入時（src/render/assetPacks.ts）只排該包的 key，
 * BootScene 只排核心包，後期章節資產進章前再載。
 */
export function loadHiRes(load: Phaser.Loader.LoaderPlugin, include?: (key: string) => boolean): void {
  if (!HIRES) return;
  patchCrop();
  // 角色 168 版先排（WebP），同 key 的 2 倍／64 版被 Loader 當重複略過；?hires=0 時不排、走舊素材降級
  for (const k of CHAR168_IMAGES) if (!include || include(k)) load.image(k, `${CHAR168_DIR}/${k}.webp`);
  for (const [k, w, h, grip, cols] of CHAR168_SHEETS) {
    if (include && !include(k)) continue;
    // 格狀 atlas（cols>0）：先當單圖載，applyHiResAssets 再依格註冊影格，每表邊長 ≤4096
    if (cols) load.image(k, `${CHAR168_DIR}/${k}.webp`);
    else load.spritesheet(k, `${CHAR168_DIR}/${k}.webp`, { frameWidth: w * CHAR168_K, frameHeight: h * CHAR168_K });
    if (grip) load.json(`${k}_data`, `${CHAR168_DIR}/${k}.json`);
  }
  for (const k of ALL_IMAGES) if (!CHAR168_KEYS.has(k) && (!include || include(k))) load.image(k, `${DIR}/${k}.png`);
  // 近戰武器的圖示和本體是同一張圖（BootScene 也是這樣載）
  for (const k of ALL_IMAGES) {
    const m = /^wpn_(\w+)_body$/.exec(k);
    if (m && MELEE_ICON.has(m[1]) && (!include || include(k))) load.image(`wpn_${m[1]}_icon`, `${DIR}/${k}.png`);
  }
  for (const [k, w, h, grip] of ALL_SHEETS) {
    if (CHAR168_KEYS.has(k)) continue; // 168 版已排，避免同 key 重複註冊
    if (include && !include(k)) continue;
    load.spritesheet(k, `${DIR}/${k}.png`, { frameWidth: w * HIRES_K, frameHeight: h * HIRES_K });
    if (grip) load.json(`${k}_data`, `${DIR}/${k}.json`);
  }
}

/** 影格顯示尺寸除以 k，UV 不動（整張 2 倍貼圖縮在 64 版的大小裡畫） */
function shrinkFrame(f: Phaser.Textures.Frame, k: number): void {
  const fr = f as unknown as Record<string, number>;
  for (const p of ['cutWidth', 'cutHeight', 'width', 'height', 'x', 'y']) fr[p] = fr[p] / k;
  // realWidth／realHeight 是 getter（讀 data.sourceSize）
  const ss = (f as unknown as { data: { sourceSize: { w: number; h: number } } }).data.sourceSize;
  ss.w /= k;
  ss.h /= k;
  fr.__k = k;
  fr.halfWidth = Math.floor(fr.width / 2);
  fr.halfHeight = Math.floor(fr.height / 2);
  fr.centerX = Math.floor(fr.width / 2);
  fr.centerY = Math.floor(fr.height / 2);
}

/** 貼圖（或其中幾格）的顯示尺寸除以 K，並標記成 2 倍貼圖 */
export function shrinkTexture(tex: Phaser.Textures.Texture, K: number, frames?: Phaser.Textures.Frame[]): void {
  for (const f of frames ?? tex.getFrameNames(true).map((n) => tex.get(n))) shrinkFrame(f, K);
  (tex as unknown as { __hires?: true; __k?: number }).__hires = true;
  (tex as unknown as { __k?: number }).__k = K;
}

/**
 * WebGL 貼圖邊長上限（多數裝置 8192，iPhone 尤其）。逐格補幀後 zombie_basic 的
 * 128 版影格表寬 8832px 超過上限，上傳失敗整張變黑矩形（只剩另外畫的帽子）。
 * 超寬的影格表在執行期折成多列重新打包、影格 cut 座標跟著改，檔案不用動；
 * 讀像素合成的程式（ZombieComposer 等）由 HiResPixels.nativePixels 還原成單列。
 */
export const MAX_TEXTURE_SIZE = 8192;

function wrapOversizedSheet(scene: Phaser.Scene, tex: Phaser.Textures.Texture): void {
  const src = tex.source[0];
  if (src.width <= MAX_TEXTURE_SIZE && src.height <= MAX_TEXTURE_SIZE) return;
  const names = tex.getFrameNames().filter((n) => /^\d+$/.test(n)).sort((a, b) => Number(a) - Number(b));
  if (names.length < 2) return; // 單張圖超限沒辦法折（目前沒有這種素材）
  const frames = names.map((n) => tex.get(n));
  const fw = frames[0].cutWidth;
  const fh = frames[0].cutHeight;
  const rows = Math.ceil((names.length * fw) / MAX_TEXTURE_SIZE);
  const cols = Math.ceil(names.length / rows);
  const cv = document.createElement('canvas');
  cv.width = cols * fw;
  cv.height = rows * fh;
  const cx = cv.getContext('2d')!;
  const img = tex.getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  frames.forEach((f, i) => {
    const dx = (i % cols) * fw;
    const dy = Math.floor(i / cols) * fh;
    cx.drawImage(img, f.cutX, f.cutY, fw, fh, dx, dy, fw, fh);
    f.cutX = dx;
    f.cutY = dy;
  });
  // 換掉來源圖並重建 GL 貼圖（舊的超寬上傳已經是黑的）
  src.image = cv;
  src.source = cv;
  src.width = cv.width;
  src.height = cv.height;
  src.isCanvas = true;
  src.isPowerOf2 = (cv.width & (cv.width - 1)) === 0 && (cv.height & (cv.height - 1)) === 0;
  if (src.glTexture) {
    src.glTexture.gl.deleteTexture(src.glTexture.webGLTexture);
    src.glTexture = null;
    src.init(scene.game);
  }
  const base = tex.get('__BASE');
  base.cutWidth = cv.width;
  base.cutHeight = cv.height;
  base.width = cv.width;
  base.height = cv.height;
  for (const f of tex.getFrameNames(true).map((n) => tex.get(n))) f.updateUVs();
}

/**
 * 載入成功的 2 倍貼圖縮成 64 版的顯示尺寸，握把 json 換算回 64 座標。
 * BootScene.create() 與每個延遲載入包完成後都呼叫；已縮過的（__hires 標記）跳過，可重複呼叫。
 */
export function applyHiResAssets(scene: Phaser.Scene): void {
  if (!HIRES) return;
  for (const key of KEYS) {
    if (!scene.textures.exists(key)) continue;
    const tex = scene.textures.get(key);
    if (tex.source[0].width < 2) continue;
    if ((tex as unknown as { __hires?: true }).__hires) continue;
    // 格狀 atlas：依 cols 註冊影格（幀序左到右、上到下），之後照常縮顯示尺寸
    const grid = CHAR168_SHEETS.find(([k, , , , cols]) => k === key && cols);
    if (grid) {
      const [, w, h, , cols] = grid;
      const fw = w * CHAR168_K;
      const fh = h * CHAR168_K;
      const total = Math.floor(tex.source[0].width / fw) * Math.floor(tex.source[0].height / fh);
      for (let i = 0; i < total; i++) tex.add(i, 0, (i % cols!) * fw, Math.floor(i / cols!) * fh, fw, fh);
    }
    // 平鋪用的原尺寸副本（__full）不在這裡預先建立：每張都是另一份 GPU 貼圖，
    // 沒被平鋪的 scenery 圖白佔記憶體；改由 hiResTile 第一次用到時才建。
    wrapOversizedSheet(scene, tex);
    shrinkTexture(tex, keyK(key));
  }
  for (const [k, , , grip] of [...SHEETS, ...CHAR168_SHEETS]) {
    if (!grip) continue;
    const d = scene.cache.json.get(`${k}_data`) as
      | { scale?: number; frameWidth: number; frameHeight: number; footRow: number; frames: { hand: number[] | null }[] }
      | undefined;
    if (!d?.scale || d.scale === 1) continue;
    const s = d.scale;
    d.frameWidth /= s;
    d.frameHeight /= s;
    d.footRow = (d.footRow + 1) / s - 1;
    for (const f of d.frames) if (f.hand) f.hand = [(f.hand[0] + 0.5) / s - 0.5, (f.hand[1] + 0.5) / s - 0.5];
    d.scale = 1;
  }
}

/** 這張貼圖是不是 2 倍版（除錯、截圖說明用） */
export function isHiRes(scene: Phaser.Scene, key: string): boolean {
  return HIRES && !!(scene.textures.exists(key) && (scene.textures.get(key) as unknown as { __hires?: true }).__hires);
}

/**
 * 平鋪用：2 倍貼圖改用原尺寸那份＋tileScale 1/2，平鋪週期和顯示大小才跟 64 版一樣。
 * TileSprite 會照影格的 cut 範圍把來源複製成平鋪用貼圖，縮過的影格只會複製到左上 1/4，
 * 所以要另存一份原尺寸（__full）；第一次用到才建，沒平鋪的圖不佔 GPU 記憶體。
 */
export function hiResTile(scene: Phaser.Scene, key: string): { key: string; scale: number } {
  if (!isHiRes(scene, key)) return { key, scale: 1 };
  if (!scene.textures.exists(`${key}__full`))
    scene.textures.addImage(`${key}__full`, scene.textures.get(key).getSourceImage() as HTMLImageElement);
  return { key: `${key}__full`, scale: 1 / keyK(key) };
}

/**
 * setCrop 給的是顯示座標（64 版），縮過的影格要把裁切範圍乘 K 換成貼圖像素再算 UV（Phaser 原本用 cutX + x）。
 * 只影響縮過的影格（frame.__k），其他影格走原本的計算。
 */
let cropPatched = false;
function patchCrop(): void {
  if (cropPatched) return;
  cropPatched = true;
  type Crop = Record<string, number | boolean>;
  const proto = Phaser.Textures.Frame.prototype as unknown as {
    setCropUVs: (crop: Crop, x: number, y: number, w: number, h: number, fx: boolean, fy: boolean) => Crop;
  };
  const orig = proto.setCropUVs;
  proto.setCropUVs = function (this: Phaser.Textures.Frame & { __k?: number }, crop, x, y, width, height, flipX, flipY) {
    const K = this.__k;
    if (!K || (this as unknown as { data: { trim: boolean } }).data.trim) return orig.call(this, crop, x, y, width, height, flipX, flipY);
    const rw = this.realWidth;
    const rh = this.realHeight;
    x = Phaser.Math.Clamp(x, 0, rw);
    y = Phaser.Math.Clamp(y, 0, rh);
    width = Phaser.Math.Clamp(width, 0, rw - x);
    height = Phaser.Math.Clamp(height, 0, rh - y);
    const ox = this.cutX + (flipX ? (rw - x - width) * K : x * K);
    const oy = this.cutY + (flipY ? (rh - y - height) * K : y * K);
    const tw = this.source.width;
    const th = this.source.height;
    crop.u0 = Math.max(0, ox / tw);
    crop.v0 = Math.max(0, oy / th);
    crop.u1 = Math.min(1, (ox + width * K) / tw);
    crop.v1 = Math.min(1, (oy + height * K) / th);
    crop.x = x;
    crop.y = y;
    crop.cx = ox;
    crop.cy = oy;
    crop.cw = width * K;
    crop.ch = height * K;
    crop.width = width;
    crop.height = height;
    crop.flipX = flipX;
    crop.flipY = flipY;
    return crop;
  };
}
