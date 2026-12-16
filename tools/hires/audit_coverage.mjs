#!/usr/bin/env node
/**
 * 2 倍素材覆蓋率稽核＋載入量量測（1280×720 規格，docs/ART_STYLE_SPEC.md §0）。
 *
 * 用法：
 *   node tools/hires/audit_coverage.mjs           # Markdown 報告
 *   node tools/hires/audit_coverage.mjs --json    # 機器可讀
 *   node tools/hires/audit_coverage.mjs --check   # 有缺檔／孤兒 hires 時 exit 1
 *
 * 做法：載入 key 清單直接解析程式碼裡的清單（BootScene／assetPacks／illusAssets…），
 * 分包規則直接解析 src/render/packPolicy.ts，不在這裡手抄一份，避免量測與遊戲脫節。
 * 解析不到的清單會列在報告的「解析警告」，不會默默少算。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SPRITES = join(ROOT, 'public/assets/sprites');
const HIRES_DIR = join(SPRITES, 'hires');
const CHAR168_DIR = join(SPRITES, 'char168');
const MAX_TEXTURE = 8192;
const warnings = [];

const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const mib = (b) => (b / 1024 / 1024).toFixed(2);

/** 從 TS 原始碼抓某個 const 陣列裡的字串字面值 */
function stringArray(src, name, file) {
  const m = new RegExp(`const ${name}[^=]*=\\s*\\[([\\s\\S]*?)\\](?: as const)?;`).exec(src);
  if (!m) {
    warnings.push(`解析不到 ${file} 的 ${name}`);
    return [];
  }
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

/** PNG 尺寸（讀 IHDR，不引影像套件） */
function pngSize(path) {
  const buf = readFileSync(path);
  if (buf.subarray(1, 4).toString('ascii') !== 'PNG') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

/** WebP 尺寸（VP8X／VP8L／VP8 三種封裝） */
function webpSize(path) {
  const buf = readFileSync(path);
  if (buf.subarray(0, 4).toString('ascii') !== 'RIFF' || buf.subarray(8, 12).toString('ascii') !== 'WEBP') return null;
  const type = buf.subarray(12, 16).toString('ascii');
  if (type === 'VP8X') return { w: buf.readUIntLE(24, 3) + 1, h: buf.readUIntLE(27, 3) + 1 };
  if (type === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
  }
  if (type === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  return null;
}

function fileInfo(path) {
  if (!path || !existsSync(path)) return null;
  const size = statSync(path).size;
  const dim = path.endsWith('.png') ? pngSize(path) : path.endsWith('.webp') ? webpSize(path) : null;
  return { path: relative(ROOT, path), bytes: size, w: dim?.w ?? 0, h: dim?.h ?? 0, decoded: dim ? dim.w * dim.h * 4 : 0 };
}

// ── 分包規則：直接解析 packPolicy.ts ─────────────────────────────
const packRules = [];
for (const line of read('src/render/packPolicy.ts').split('\n')) {
  const m = /if \((.+)\) return '(\w+)';/.exec(line);
  if (!m) continue;
  for (const r of m[1].matchAll(/\/([^/]+)\/\.test\(key\)/g)) packRules.push({ re: new RegExp(r[1]), pack: m[2] });
}
if (!packRules.length) warnings.push('解析不到 packPolicy.ts 的分包規則');
const packOfKey = (key) => packRules.find((r) => r.re.test(key))?.pack ?? null;

// ── 2 倍素材清單：manifest＋HiResAssets 手寫清單 ──────────────────
const manifestSrc = read('src/render/hiresManifest.ts');
const genImages = stringArray(manifestSrc, 'HIRES_GEN_IMAGES', 'hiresManifest.ts');
const genSheets = [...manifestSrc.matchAll(/\['(\w+)', (\d+), (\d+)\]/g)].map((m) => m[1]);
const hiResSrc = read('src/render/HiResAssets.ts');
const handImagesBlock = /const IMAGES: string\[\] = \[([\s\S]*?)\];/.exec(hiResSrc)?.[1] ?? '';
const handImages = [...handImagesBlock.matchAll(/'(\w+)'/g)].map((m) => m[1]);
const handSheets = [...hiResSrc.matchAll(/\['(\w+)', (\d+), (\d+), (true|false)\]/g)].map((m) => m[1]);
const MELEE_ICON = ['knife', 'machete', 'bat', 'axe', 'katana'];
const hiresKeys = new Set([...genImages, ...genSheets, ...handImages, ...handSheets, ...MELEE_ICON.map((id) => `wpn_${id}_icon`)]);
// 角色 168 版（3 倍 WebP，char168Manifest）：載入時優先於 2 倍版
const char168Src = read('src/render/char168Manifest.ts');
const char168Images = stringArray(char168Src, 'CHAR168_IMAGES', 'char168Manifest.ts');
const char168Sheets = [...char168Src.matchAll(/\['(\w+)', (\d+), (\d+), (true|false)\]/g)].map((m) => m[1]);
const char168Keys = new Set([...char168Images, ...char168Sheets]);

// ── 載入 key 清單：解析各清單 ────────────────────────────────────
const loaded = new Map(); // key -> 來源說明
const add = (key, source) => {
  if (!loaded.has(key)) loaded.set(key, source);
};

const boot = read('src/scenes/BootScene.ts');
const packs = read('src/render/assetPacks.ts');

// 字面值 load 呼叫（BootScene／assetPacks／LuckyArt）
for (const [file, src] of [['BootScene.ts', boot], ['assetPacks.ts', packs], ['LuckyArt.ts', read('src/art/LuckyArt.ts')]]) {
  for (const m of src.matchAll(/load\.(?:image|spritesheet|json)\('([^']+)',\s*'([^']+)'/g)) add(m[1], file);
}
// BootScene 清單展開
for (const m of boot.matchAll(/\['(\w+)', \d+, \d+\]/g)) add(`prop_${m[1]}`, 'BootScene NEW_PROPS');
for (const id of stringArray(boot, 'NEW_BARRICADES', 'BootScene.ts')) add(`barricade_${id}`, 'BootScene NEW_BARRICADES');
for (const st of stringArray(boot, 'SIGN_STYLES', 'BootScene.ts')) {
  for (const w of [112, 140, 176]) add(`sign_${st}_${w}`, 'BootScene signs');
}
for (const st of ['box', 'tin', 'cracked']) for (const w of [18, 22]) add(`vsign_${st}_${w}`, 'BootScene signs');
add('sign_icons', 'BootScene signs');
for (const c of ['red', 'green', 'blue']) for (const w of [136, 170, 204]) add(`awning_${c}_${w}`, 'BootScene signs');
for (const n of stringArray(boot, 'SCENERY_IMAGES', 'BootScene.ts')) add(`scenery_${n}`, 'BootScene SCENERY_IMAGES');
for (let i = 1; i <= 6; i++) add(`scenery_shopfront_${i}`, 'BootScene SCENERY_IMAGES');
for (const n of stringArray(boot, 'SCENERY_IMAGES_2', 'BootScene.ts')) add(`scenery_${n}`, 'BootScene SCENERY_IMAGES_2');
for (const m of boot.matchAll(/\['(akai_\w+)', '(?:grip)?'\]/g)) add(m[1], 'BootScene AKAI_NEW_SHEETS');
for (const m of boot.matchAll(/\['(\w+)', \[([^\]]+)\]\]/g)) {
  // AKAI_WEAPON_SHEETS：['knife', ['1',...]]
  if (!['knife', 'machete'].includes(m[1])) continue;
  add(`akai_ai_idle_${m[1]}`, 'BootScene AKAI_WEAPON_SHEETS');
  add(`akai_ai_walk_${m[1]}`, 'BootScene AKAI_WEAPON_SHEETS');
  for (const s of [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1].split(':')[0])) add(`akai_ai_melee_${m[1]}_${s}`, 'BootScene AKAI_WEAPON_SHEETS');
}
// 插圖／章節／好運姐／霧屍／握姿
for (const k of stringArray(read('src/art/illusAssets.ts'), 'ILLUS_ASSETS', 'illusAssets.ts')) add(k, 'ILLUS_ASSETS');
for (const a of stringArray(read('src/data/route.ts'), 'STAGE_ART', 'route.ts')) {
  add(`stage_${a}`, 'STAGE_ART');
  add(`stagebn_${a}`, 'STAGE_ART');
}
for (const k of stringArray(read('src/art/LuckyArt.ts'), 'LUCKY_SHEETS', 'LuckyArt.ts')) add(k, 'LUCKY_SHEETS');
for (const k of stringArray(read('src/art/sprites.ts'), 'ZOMBIE_SHEETS', 'sprites.ts')) add(k, 'ZOMBIE_SHEETS');
const gripSrc = read('src/art/MeleeGrip.ts');
for (const m of gripSrc.matchAll(/hero: '(\w+)', archetypes: \[([^\]]+)\]/g)) {
  for (const a of [...m[2].matchAll(/'(\w+)'/g)].map((x) => x[1])) add(`${m[1]}_grip_${a}`, 'GRIP_SHEETS');
}
// 建築模組（只算 FAC_READY 的風格）
const facSrc = read('src/scenery/FacadeModules.ts');
const facReady = stringArray(facSrc, 'FAC_READY', 'FacadeModules.ts');
const facBody = /FAC_MODULES[^=]*= \{([\s\S]*?)\n\};/.exec(facSrc)?.[1] ?? '';
for (const block of facBody.split(/\n {2}(?=\w+: \[)/)) {
  const style = /^ {2}?(\w+): \[/.exec(block)?.[1] ?? /^(\w+): \[/.exec(block.trim())?.[1];
  if (!style || !facReady.includes(style)) continue;
  for (const m of block.matchAll(/name: '(\w+)'/g)) add(`scenery_fac_${m[1]}`, 'FacadeModules');
}
// 武器：槍枝部件（讀 json）、近戰本體／圖示、軍械庫展示
const gunIds = stringArray(packs, 'GUN_IDS', 'assetPacks.ts');
const meleeIds = stringArray(packs, 'MELEE_IDS', 'assetPacks.ts');
for (const id of gunIds) {
  const jsonPath = join(SPRITES, 'weapons', `gun_${id}.json`);
  if (!existsSync(jsonPath)) {
    warnings.push(`缺槍枝 json gun_${id}.json`);
    continue;
  }
  const data = JSON.parse(readFileSync(jsonPath, 'utf8'));
  for (const part of Object.keys(data.parts ?? {})) add(`wpn_${id}_${part}`, 'gun json parts');
}
for (const id of meleeIds) {
  add(`wpn_${id}_body`, 'NEW_MELEE');
  add(`wpn_${id}_icon`, 'NEW_MELEE');
}
for (const id of [...gunIds, ...meleeIds]) for (const v of ['disp', 'big']) add(`wpn_${id}_${v}`, 'armoryDisplay');
// assetPacks 的包內清單（好運姐室內／室內牆／據點／圍困）
for (const r of stringArray(packs, 'LT_ROOMS', 'assetPacks.ts')) for (const v of ['lit', 'dark']) add(`scenery_lt_${r}_${v}`, 'luckyInterior');
for (const n of stringArray(packs, 'OUTPOST_NAMES', 'assetPacks.ts')) add(`scenery_${n}`, 'outpostArt');
for (const n of stringArray(packs, 'SIEGE_NAMES', 'assetPacks.ts')) add(`scenery_${n}`, 'siegeArt');
for (const m of packs.matchAll(/\['(lt_\w+)', \d+, \d+\]/g)) add(`prop_${m[1]}`, 'LT_PROPS');
const interiorBlock = /const INTERIOR_NAMES = \[([\s\S]*?)\];/.exec(packs)?.[1] ?? '';
for (const m of interiorBlock.matchAll(/\.\.\[([^\]]+)\]\.map\(\(n\) => `(\w+)_\$\{n\}`\)/g)) {
  for (const n of [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1])) add(`scenery_${m[2]}_${n}`, 'interiorArt');
}
// loadHiRes 會把 hires 清單全部排進載入（依 packOfKey 分包），包含沒有 1 倍版的
// prop_*／bld_*／animal_*（hires=0 時退回程式繪製）
for (const k of hiresKeys) add(k, 'loadHiRes（2 倍清單）');
for (const k of char168Keys) add(k, 'loadHiRes（角色 168 清單）');

// ── 1 倍檔案對應 ─────────────────────────────────────────────────
const fileIndex = new Map(); // basename -> [paths]
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (p !== HIRES_DIR && p !== CHAR168_DIR) walk(p);
    } else if (e.name.endsWith('.png')) {
      const base = e.name.slice(0, -4);
      if (!fileIndex.has(base)) fileIndex.set(base, []);
      fileIndex.get(base).push(p);
    }
  }
})(SPRITES);

const SPECIAL_1X = { player: 'player_shoot', player_regions: 'player_shoot_regions' };
function oneXFile(key) {
  const candidates = [SPECIAL_1X[key], key, key.replace(/^scenery_/, ''), key.replace(/^wpn_/, 'gun_'), key.replace(/_icon$/, '_body')].filter(Boolean);
  for (const c of candidates) {
    const hits = fileIndex.get(c);
    if (hits?.length) return hits[0];
  }
  return null;
}

// ── 組裝每 key 的紀錄 ────────────────────────────────────────────
const records = [];
for (const [key, source] of [...loaded.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const hiresFile = hiresKeys.has(key)
    ? fileInfo(join(HIRES_DIR, `${key.replace(/_icon$/, '_body')}.png`)) ?? fileInfo(join(HIRES_DIR, `${key}.png`))
    : null;
  const char168 = char168Keys.has(key) ? fileInfo(join(CHAR168_DIR, `${key}.webp`)) : null;
  const oneX = fileInfo(oneXFile(key));
  records.push({
    key,
    source,
    pack: packOfKey(key) ?? 'core',
    hasHires: hiresKeys.has(key) || char168Keys.has(key),
    hires: hiresFile,
    char168,
    oneX,
    // hires 模式實際下載：角色 168 版優先，其次 2 倍版，否則 1 倍版
    loadHiresMode: char168 ?? hiresFile ?? oneX,
    loadOneXMode: oneX,
  });
}

const orphanHires = [...hiresKeys, ...char168Keys].filter((k) => !loaded.has(k)).sort();
const missing = records.filter((r) => !r.hires && !r.char168 && !r.oneX);
const onlyOneX = records.filter((r) => !r.hasHires && r.oneX);
const onlyHires = records.filter((r) => r.hasHires && !r.oneX);

// ── 分包量測 ─────────────────────────────────────────────────────
const packNames = ['core', ...new Set(records.map((r) => r.pack).filter((p) => p !== 'core'))];
const packStats = packNames.map((pack) => {
  const rs = records.filter((r) => r.pack === pack);
  const sum = (f) => rs.reduce((s, r) => s + (f(r)?.bytes ?? 0), 0);
  const sumDecoded = (f) => rs.reduce((s, r) => s + (f(r)?.decoded ?? 0), 0);
  return {
    pack,
    keys: rs.length,
    hiresKeys: rs.filter((r) => r.hasHires).length,
    downloadHiresMode: sum((r) => r.loadHiresMode),
    downloadOneXMode: sum((r) => r.loadOneXMode),
    decodedHiresMode: sumDecoded((r) => r.loadHiresMode),
    decodedOneXMode: sumDecoded((r) => r.loadOneXMode),
  };
});

// ── 超寬影格表（>8192，執行期折列打包）──────────────────────────
const oversized = [];
for (const dir of [HIRES_DIR, SPRITES, CHAR168_DIR]) {
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.png') || f.endsWith('.webp'))) {
    const dim = f.endsWith('.webp') ? webpSize(join(dir, f)) : pngSize(join(dir, f));
    if (dim && (dim.w > MAX_TEXTURE || dim.h > MAX_TEXTURE)) oversized.push({ file: relative(ROOT, join(dir, f)), ...dim });
  }
}

// ── 程式繪製清單 ─────────────────────────────────────────────────
const procedural = [];
(function scanSrc(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) scanSrc(p);
    else if (e.name.endsWith('.ts')) {
      const src = readFileSync(p, 'utf8');
      const calls = [...src.matchAll(/(createCanvas|addCanvas|generateTexture)\(([^,)]*)/g)];
      if (calls.length) {
        procedural.push({
          file: relative(ROOT, p),
          calls: calls.length,
          literalKeys: [...new Set(calls.map((c) => /^'([^']+)'$/.exec(c[2].trim())?.[1]).filter(Boolean))],
        });
      }
    }
  }
})(join(ROOT, 'src'));

// 執行期合成（動態 key，受 textureBudget 管理或有界）
const runtimeComposites = [
  ['zb_<外觀>（含 ~arm／~crawl／~parts 衍生）', 'ZombieComposer／ZombieGore', 'textureBudget LRU（64MiB）'],
  ['civ_<tag>_<seed>', 'CrewArt.civilianTexture', 'textureBudget LRU（64MiB）'],
  ['crew_<id>', 'CrewArt.ensureCrewTexture', 'textureBudget LRU（64MiB）'],
  ['hero_<id>／hero_lucky_new 等立繪', 'HeroArt／LuckyArt', '有界（主角 3 人）'],
  ['animal_<kind>_<v>（hires=0 時）', 'AnimalArt 程式畫 fallback', '有界（種類×變體）'],
];

// 首屏估算：core 圖＋core json（握把／槍枝）＋JS bundle（dist 存在時；可能是舊的建置）
const coreJsonBytes = ['grip', 'weapons']
  .flatMap((d) => readdirSync(join(SPRITES, d)).filter((f) => f.endsWith('.json')).map((f) => statSync(join(SPRITES, d, f)).size))
  .reduce((a, b) => a + b, 0);
const distJs = existsSync(join(ROOT, 'dist/assets'))
  ? readdirSync(join(ROOT, 'dist/assets')).filter((f) => f.endsWith('.js')).reduce((sum, f) => sum + statSync(join(ROOT, 'dist/assets', f)).size, 0)
  : 0;
// 平鋪副本 __full 的潛在重複解碼量（現在 lazy 建立，只有真的平鋪的 scenery 圖才付）
const fullDuplicateDecoded = records
  .filter((r) => r.key.startsWith('scenery_') && r.hires)
  .reduce((sum, r) => sum + r.hires.decoded, 0);

const summary = {
  coreJsonBytes,
  distJsBytes: distJs,
  fullDuplicateDecoded,
  loadedKeys: records.length,
  hiresKeys: records.filter((r) => r.hasHires).length,
  onlyOneX: onlyOneX.length,
  onlyHires: onlyHires.length,
  missing: missing.map((r) => r.key),
  orphanHires,
  warnings,
  packStats,
  oversized,
  procedural,
  runtimeComposites,
  onlyOneXKeys: onlyOneX.map((r) => r.key),
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  const total = (f) => packStats.reduce((s, p) => s + p[f], 0);
  console.log('# 2 倍素材覆蓋率稽核\n');
  console.log(`載入 key 總數 ${summary.loadedKeys}：有 2 倍版 ${summary.hiresKeys}、只有 1 倍 ${summary.onlyOneX}、只有 2 倍 ${summary.onlyHires}、缺檔 ${missing.length}、孤兒 hires ${orphanHires.length}`);
  console.log('\n## 分包載入量（下載 bytes／解碼後 RGBA）\n');
  console.log('| 包 | key | 有2倍 | hires 模式下載 | 1倍模式下載 | hires 解碼 | 1倍解碼 |');
  console.log('|---|---:|---:|---:|---:|---:|---:|');
  for (const p of packStats) {
    console.log(`| ${p.pack} | ${p.keys} | ${p.hiresKeys} | ${mib(p.downloadHiresMode)} MiB | ${mib(p.downloadOneXMode)} MiB | ${mib(p.decodedHiresMode)} MiB | ${mib(p.decodedOneXMode)} MiB |`);
  }
  console.log(`| **全部** | **${summary.loadedKeys}** | **${summary.hiresKeys}** | **${mib(total('downloadHiresMode'))} MiB** | **${mib(total('downloadOneXMode'))} MiB** | **${mib(total('decodedHiresMode'))} MiB** | **${mib(total('decodedOneXMode'))} MiB** |`);
  const core = packStats.find((p) => p.pack === 'core');
  console.log(`\n首屏估算（hires 模式）＝core 圖 ${mib(core.downloadHiresMode)} MiB＋json ${mib(coreJsonBytes)} MiB＋JS bundle ${mib(distJs)} MiB（dist 現有建置）＝ **${mib(core.downloadHiresMode + coreJsonBytes + distJs)} MiB**；其餘包進章前延遲載入。`);
  console.log(`平鋪副本 __full 潛在重複解碼上限 ${mib(fullDuplicateDecoded)} MiB（lazy 建立，實際只有被平鋪的 scenery 圖）。`);
  console.log('解碼量是全部載完同時駐留的上限估算，實際同時駐留看玩家進過哪些章節。');
  console.log(`\n## 只有 1 倍版的 key（${onlyOneX.length}）\n`);
  console.log(onlyOneX.map((r) => `\`${r.key}\``).join('、') || '（無）');
  console.log(`\n## 只有 2 倍版的 key（${onlyHires.length}，hires=0 時程式繪製或缺圖）\n`);
  console.log(onlyHires.map((r) => `\`${r.key}\``).join('、') || '（無）');
  if (missing.length) console.log(`\n## ⚠️ 缺檔（清單有 key 但 1 倍／2 倍都沒檔案）\n\n${missing.map((r) => `- \`${r.key}\`（${r.source}）`).join('\n')}`);
  if (orphanHires.length) console.log(`\n## ⚠️ 孤兒 hires（有 2 倍清單但沒被載入）\n\n${orphanHires.map((k) => `- \`${k}\``).join('\n')}`);
  console.log(`\n## 影格表邊長 > ${MAX_TEXTURE}（執行期折列打包，HiResAssets／HiResPixels）\n`);
  console.log(oversized.length ? oversized.map((o) => `- \`${o.file}\` ${o.w}×${o.h}`).join('\n') : '（無）');
  console.log('\n## 程式繪製貼圖（createCanvas／addCanvas／generateTexture 呼叫點）\n');
  for (const p of procedural) console.log(`- \`${p.file}\` ×${p.calls}${p.literalKeys.length ? `（字面 key：${p.literalKeys.join('、')}）` : ''}`);
  console.log('\n## 執行期合成貼圖（動態 key）\n');
  console.log('| key 樣式 | 來源 | 上限 |');
  console.log('|---|---|---|');
  for (const [k, s, cap] of runtimeComposites) console.log(`| \`${k}\` | ${s} | ${cap} |`);
  if (warnings.length) console.log(`\n## ⚠️ 解析警告\n\n${warnings.map((w) => `- ${w}`).join('\n')}`);
}

if (process.argv.includes('--check') && (missing.length || orphanHires.length || warnings.length)) process.exit(1);
