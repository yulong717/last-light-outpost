/**
 * P1 第 8–11 項試算：廢料經濟、支配性選項、退款、護理師治療量。
 * 直接編譯 src/data 的模組來算，不複製公式（沿用 night-curve.mjs 慣例）。
 * 用法：node tools/balance/economy-dominance.mjs
 *
 * 經濟模型假設（粗估，看數量級與曲線形狀）：
 * - 第 2–8 天、隊員 3 人、標準據點，200 次隨機平均（固定種子可重現）。
 * - 每隻霧屍期望廢料 = 職業 scrap ＋ 變異期望（機率 × 加權平均 scrap，含第二變異）。
 *   遞減依同夜擊殺序號套 ECONOMY.killTiers，用平均廢料乘分段隻數（順序不影響總量級）。
 * - 守夜獎勵以路障完整度 70% 為基準情境，另列 100%／40%／0%。
 * - 維護費情境：第 2–3 天 1 砲塔 Lv1＋1 燈 Lv1；第 4–5 天 2 砲塔 Lv2＋2 燈 Lv2；
 *   第 6 天後 2 砲塔 Lv3＋3 燈 Lv3（接近全滿）。
 * - 彈藥支出粗估：HP 池 × 40% 由付費彈藥打掉 ÷ 每發 10 傷 × 每發 0.4 廢料（5.56 盒價），
 *   其餘靠無限手槍、近戰、隊員隨身槍、陷阱與砲塔。實際依玩家打法浮動很大，只當下限參考。
 * - 不含白天探索收入（主要收入來源之一），所以這裡的淨額是保守值。
 */
import { execSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const root = new URL('../..', import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), 'llo-balance-'));
execSync(
  `npx tsc src/data/waves.ts src/data/buildings.ts src/data/weapons.ts src/data/crewTraits.ts src/data/companions.ts --outDir ${out} --module commonjs --target es2022 --moduleResolution node --skipLibCheck`,
  { cwd: root, stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const waves = require(join(out, 'data', 'waves.js'));
const zombies = require(join(out, 'data', 'zombies.js'));
const buildings = require(join(out, 'data', 'buildings.js'));
const weapons = require(join(out, 'data', 'weapons.js'));
const crewTraits = require(join(out, 'data', 'crewTraits.js'));
const companions = require(join(out, 'data', 'companions.js'));
const { buildNight } = waves;
const { PROFESSIONS, MUTATIONS, mutationChance, secondMutationChance, HEAL_AURA } = zombies;
const { BUILDINGS, ECONOMY, SPIKES, LAMP, investedCost, refundFor, killScrapMul, nightBonusFor, combineSlows } = buildings;
const { FIREARMS, AMMO, companionGunFor, companionDps, COMPANION_DPS_CAP, fullReloadTime } = weapons;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let failures = 0;
function check(name, ok, detail) {
  console.log(`  ${ok ? '✓' : '✗ FAIL'} ${name}${detail ? `（${detail}）` : ''}`);
  if (!ok) failures++;
}

/** 每隻霧屍的變異期望廢料 */
function expectedMutationScrap(day) {
  const avail = Object.values(MUTATIONS).filter((m) => m.unlockDay <= day);
  if (!avail.length) return 0;
  const avg = avail.reduce((a, m) => a + m.scrap * m.weight, 0) / avail.reduce((a, m) => a + m.weight, 0);
  return mutationChance(day) * avg * (1 + secondMutationChance(day));
}

function upkeepFor(day) {
  if (day <= 3) return ECONOMY.upkeep.turretPerLevel + ECONOMY.upkeep.lampPerLevel;
  if (day <= 5) return 2 * ECONOMY.upkeep.turretPerLevel * 2 + 2 * ECONOMY.upkeep.lampPerLevel * 2;
  return 2 * ECONOMY.upkeep.turretPerLevel * 3 + 3 * ECONOMY.upkeep.lampPerLevel * 3;
}

console.log('=== 8. 廢料經濟：第 2–8 天單夜收入（隊員 3 人，200 次平均）===');
console.log('天 怪數 HP池 擊殺(舊無遞減) 擊殺(遞減後) 守夜獎勵@70% 撿拾 維護 彈藥估 淨額@70%');
const rows = {};
for (let day = 2; day <= 8; day++) {
  const rand = rng(2000 + day);
  let kills = 0;
  let hp = 0;
  let scrapOld = 0;
  const RUNS = 200;
  for (let i = 0; i < RUNS; i++) {
    const night = buildNight(day, rand, 3, false, 1);
    for (const w of night)
      for (const g of w.groups) {
        kills += g.count / RUNS;
        hp += (g.count * PROFESSIONS[g.enemy].hp) / RUNS;
        scrapOld += (g.count * (PROFESSIONS[g.enemy].scrap + expectedMutationScrap(day))) / RUNS;
      }
  }
  const avg = scrapOld / kills;
  let scrapNew = 0;
  for (let i = 1; i <= Math.round(kills); i++) scrapNew += avg * killScrapMul(i);
  const bonus = nightBonusFor(0.7);
  const upkeep = upkeepFor(day);
  const ammo = (hp * 0.4) / 10 * (AMMO['556'].price / AMMO['556'].box);
  const net = scrapNew + bonus + ECONOMY.dailySalvage - upkeep - ammo;
  rows[day] = { kills, hp, scrapOld, scrapNew, bonus, upkeep, ammo, net };
  console.log(
    `${day}  ${kills.toFixed(0).padStart(4)} ${hp.toFixed(0).padStart(5)} ${scrapOld.toFixed(0).padStart(12)} ${scrapNew.toFixed(0).padStart(11)} ` +
      `${String(bonus).padStart(11)} ${String(ECONOMY.dailySalvage).padStart(4)} ${String(upkeep).padStart(4)} ${ammo.toFixed(0).padStart(5)} ${net.toFixed(0).padStart(8)}`,
  );
}
console.log(
  `守夜獎勵：完整度 100% +${nightBonusFor(1)}、70% +${nightBonusFor(0.7)}、40% +${nightBonusFor(0.4)}、路障倒塌 +${nightBonusFor(0)}（舊制固定 +20）`,
);

console.log('\n建造／修理成本參照：');
const fullSet = [
  ['turret', 3], ['turret', 3],
  ['sandbag', 3], ['sandbag', 3], ['sandbag', 3],
  ['spikes', 3], ['spikes', 3], ['spikes', 3],
  ['lamp', 3], ['lamp', 3],
];
const fullCost = fullSet.reduce((a, [k, lv]) => a + investedCost(k, lv), 0);
console.log(`  據點全滿（2 砲塔＋3 沙包＋3 尖刺＋2 燈，全 Lv3）投入 ${fullCost}；Lv1 全蓋 ${fullSet.reduce((a, [k]) => a + BUILDINGS[k].cost, 0)}`);
console.log(`  單座 Lv1→Lv3：砲塔 ${investedCost('turret', 3)}、沙包 ${investedCost('sandbag', 3)}、尖刺 ${investedCost('spikes', 3)}、燈 ${investedCost('lamp', 3)}；路障強化 25＋45`);
console.log(
  `  修理補滿：沙包 Lv3 ${Math.ceil(investedCost('sandbag', 3) * ECONOMY.repairRatio)}、尖刺 Lv3 ${Math.ceil(investedCost('spikes', 3) * ECONOMY.repairRatio)}、主路障全毀重修約 66（660HP÷10）`,
);
console.log(`  醫療包 ${15}、.50 BMG 一盒 ${AMMO['50'].price}（${AMMO['50'].box} 發）`);

console.log('\n累積試算（開局 80，不含探索收入；每天淨額照上表，建造支出另計）：');
let bal = ECONOMY.startScrap;
for (let day = 2; day <= 8; day++) {
  bal += rows[day].net;
  console.log(`  第 ${day} 夜後累積 ${bal.toFixed(0)}（全滿據點要 ${fullCost}，還差 ${Math.max(0, fullCost - bal).toFixed(0)}）`);
}
check('前期不缺：第 2 夜淨額夠蓋 2 座 Lv1 建築（燈+尖刺 20+20）', rows[2].net >= 40, `淨額 ${rows[2].net.toFixed(0)}`);
check('前期不缺：第 2–3 夜累積淨額＋開局夠 Lv1 全蓋一排（沙包+尖刺+燈=60）', ECONOMY.startScrap + rows[2].net + rows[3].net >= 60);
check('後期有取捨：第 8 夜淨額不到全滿據點的 1/4', rows[8].net < fullCost / 4, `淨額 ${rows[8].net.toFixed(0)} vs ${fullCost}`);
check('遞減有感：第 8 天擊殺收入比無遞減少 ≥25%', rows[8].scrapNew <= rows[8].scrapOld * 0.75,
  `${rows[8].scrapOld.toFixed(0)} → ${rows[8].scrapNew.toFixed(0)}`);
check('前期遞減輕：第 2 天擊殺收入保留 ≥75% 且淨額仍 >100', rows[2].scrapNew >= rows[2].scrapOld * 0.75 && rows[2].net > 100,
  `${rows[2].scrapOld.toFixed(0)} → ${rows[2].scrapNew.toFixed(0)}`);
check('路障守得好有差：完整度 100% vs 0% 獎勵差 ≥25', nightBonusFor(1) - nightBonusFor(0) >= 25);

console.log('\n=== 9a. 隊員配重武器：期望持續 DPS（打完一匣含換彈、含爆頭期望）===');
console.log('武器        類型     舊隊員版 新隊員版 上限  傷害折扣 單發傷害');
const shooter = companions.COMPANION_ROLES.shooter;
console.log(`預設隨身槍  shooter  ${companionDps(shooter.gun).toFixed(1).padStart(7)} ${companionDps(shooter.gun).toFixed(1).padStart(8)}   -        -    ${shooter.gun.damage}`);
for (const d of FIREARMS) {
  const old = {
    damage: Math.round(d.damage * d.pellets * 0.8 * 10) / 10,
    fireRate: d.action === 'auto' ? d.fireRate * 0.6 : d.fireRate * 0.85,
    magazine: d.magazine,
    reloadTime: fullReloadTime(d, 0),
    headChance: d.cls === 'sniper' ? 0.45 : d.cls === 'shotgun' ? 0.05 : 0.18,
  };
  const g = companionGunFor(d.id);
  console.log(
    `${d.name.padEnd(10)} ${d.cls.padEnd(8)} ${companionDps(old).toFixed(1).padStart(7)} ${companionDps(g).toFixed(1).padStart(8)} ` +
      `${String(COMPANION_DPS_CAP[d.cls]).padStart(4)}  ×${(g.damageScale ?? 1).toFixed(2).padStart(5)}    ${g.damage}`,
  );
  check(`${d.name} 隊員版 ≤ 上限`, companionDps(g) <= COMPANION_DPS_CAP[d.cls] + 0.6, companionDps(g).toFixed(1));
}
// 特質疊滿也不能穿上限
const maxed = crewTraits.resolveCrewStats(
  shooter,
  { attrs: { vit: 5, agi: 5, aim: 5, hand: 5, nerve: 5 }, traits: ['heavyhitter', 'triggerhappy', 'deadeye', 'sharpshooter'] },
  'barrett',
);
console.log(`  巴雷特＋全滿屬性＋傷害/射速/爆頭特質疊滿：${companionDps(maxed.gun).toFixed(1)} DPS（上限 ${COMPANION_DPS_CAP.sniper}）`);
check('特質疊滿不穿上限', companionDps(maxed.gun) <= COMPANION_DPS_CAP.sniper + 0.6);
const barrett = companionGunFor('barrett');
check('巴雷特仍是最強隊員槍且單發能殺平民（30HP）', companionDps(barrett) >= 40 && barrett.damage >= 30, `單發 ${barrett.damage}`);

console.log('\n=== 9b. 減速疊加（速度倍率）===');
const combos = [
  ['單燈 Lv3', [LAMP.slow[2]]],
  ['2 燈 Lv3', [LAMP.slow[2], LAMP.slow[2]]],
  ['燈 Lv3＋尖刺 Lv3', [LAMP.slow[2], SPIKES.slow[2]]],
  ['3 燈 Lv3＋尖刺 Lv3', [LAMP.slow[2], LAMP.slow[2], LAMP.slow[2], SPIKES.slow[2]]],
  ['3 燈 Lv1＋尖刺 Lv1', [LAMP.slow[0], LAMP.slow[0], LAMP.slow[0], SPIKES.slow[0]]],
];
for (const [name, slows] of combos) {
  const oldMul = slows.reduce((a, s) => a * s, 1);
  console.log(`  ${name.padEnd(18)} 舊全乘 ×${oldMul.toFixed(3)} → 新 ×${combineSlows(slows).toFixed(3)}`);
}
check('最強組合不低於下限 0.30', combineSlows(combos[3][1]) >= 0.3 - 1e-9);
check('第二盞燈仍有邊際價值', combineSlows(combos[1][1]) < combineSlows(combos[0][1]) - 0.05);

console.log('\n=== 9c. 尖刺耐久依命中隻數扣 ===');
for (let lv = 1; lv <= 3; lv++) {
  const hp = Math.round(BUILDINGS.spikes.hp * (1 + 0.5 * (lv - 1)));
  const hits = hp / SPIKES.wearPerHit;
  const secs = (n) => ((hits / n) * SPIKES.interval).toFixed(1);
  console.log(
    `  Lv${lv} 耐久 ${hp}：共 ${hits} 次命中；1 隻站著 ${secs(1)} 秒、3 隻 ${secs(3)} 秒、6 隻 ${secs(6)} 秒踩壞；` +
      `壞掉前總傷害 ${hits * SPIKES.damage[lv - 1]}（舊制：不論幾隻都撐 ${(hp / 1) * SPIKES.interval} 秒）`,
  );
}

console.log('\n=== 10. 拆除／換據點退款（80%）===');
for (const [k, lv] of [['turret', 3], ['sandbag', 3], ['spikes', 2], ['lamp', 1]]) {
  console.log(`  ${BUILDINGS[k].name} Lv${lv} 投入 ${investedCost(k, lv)} → 退 ${refundFor(k, lv)}（舊 50% 退 ${Math.floor(investedCost(k, lv) / 2)}）`);
}
console.log(`  全滿據點換據點退 ${fullSet.reduce((a, [k, lv]) => a + refundFor(k, lv), 0)}，另賠路障強化 70 歸零`);

console.log('\n=== 11. 護理師治療量（每秒總回血）===');
for (const n of [3, 6, 10]) {
  const oldRate = (HEAL_AURA.amount * n) / HEAL_AURA.interval;
  const newRate = (HEAL_AURA.amount * Math.min(n, HEAL_AURA.maxTargets)) / HEAL_AURA.interval;
  console.log(`  半徑內 ${n} 隻受傷：舊 ${oldRate.toFixed(1)} HP/s → 新 ${newRate.toFixed(1)} HP/s（只治最傷 ${HEAL_AURA.maxTargets} 隻）`);
}
check('治療總量有上限', (HEAL_AURA.amount * HEAL_AURA.maxTargets) / HEAL_AURA.interval <= 10.01);

console.log(failures ? `\n✗ ${failures} 項檢查失敗` : '\n✓ 全部檢查通過');
process.exit(failures ? 1 : 0);
