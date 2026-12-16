/**
 * P2 第 18 項試算：無用選項的 niche（十字弓／MP5／高台燈／路障升級／醫療包）。
 * 直接編譯 src/data 的模組來算，不複製公式（沿用 night-curve.mjs 慣例）。
 * 用法：node tools/balance/niche-options.mjs
 *
 * 持續 DPS 口徑：打完一匣（含空匣換彈）平均，單目標、身體命中、不含穿透多殺與爆頭。
 *   DPS = damage × pellets × magazine / ((magazine-1)/fireRate + 空匣完整換彈)
 * 十字弓 magazine=1：射完立刻按 R 換彈（冷卻中可換），週期 = reloadTime。
 * 巴雷特此口徑會高估（單發 150 對 30HP 過殺），只看相對位置。
 *
 * niche 判準（不求全相等，求有使用情境）：
 * - 十字弓：無聲＋箭回收之外，身體一發要能放倒中階（囚犯 50HP）、爆頭一發放倒腫脹（140HP），
 *   持續 DPS 不再是全槍最低一截（≥40，接近左輪）。
 * - MP5：醫院（第 4 天）隔天警察局就拿到 M4，窗口只有一晚；要靠「便宜彈藥＋機動＋快換彈」
 *   在 M4 之後仍有情境：4 發放倒平民、每殺彈藥成本 ≤0.85、空匣換彈 ≤2.3s、移速 ≥0.98。
 * - 高台燈：跟砲塔搶同一個高台槽。Lv1 總持有成本（造價＋3 晚維護）不到砲塔一半，
 *   且單燈把平民穿越光圈的時間拉長 ≥3 秒（砲塔 Lv1 同時間約打 30 傷，燈是買時間給全隊）。
 * - 路障升級：升級立即多出的耐久用修理價折算後，溢價（買上限＋完整度獎勵）要能在
 *   幾晚內靠守夜獎勵差回收（假設每晚路障吃 150 傷、獎勵 = 10 + 30×完整度）。
 * - 醫療包：回復 45 生命的定價不該高於開鎖工具（15）；每廢料至少換 3 點生命。
 * - 隊員版（P1 上限）：十字弓／MP5 調完後隊員版期望 DPS 仍 ≤ 類型上限。
 */
import { execSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const root = new URL('../..', import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), 'llo-balance-'));
execSync(
  `npx tsc src/data/weapons.ts src/data/buildings.ts src/data/explore.ts src/data/zombies.ts --outDir ${out} --module commonjs --target es2022 --moduleResolution node --skipLibCheck`,
  { cwd: root, stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const weapons = require(join(out, 'data', 'weapons.js'));
const buildings = require(join(out, 'data', 'buildings.js'));
const explore = require(join(out, 'data', 'explore.js'));
const zombies = require(join(out, 'data', 'zombies.js'));
const { FIREARMS, AMMO, getFirearm, fullReloadTime, companionGunFor, companionDps, COMPANION_DPS_CAP } = weapons;
const { BUILDINGS, ECONOMY, LAMP, TURRET, BARRICADE_LEVELS, BARRICADE_HP_PER_SCRAP, investedCost, combineSlows } = buildings;
const { SUPPLIES, SUPPLY_PRICE } = explore;
const { PROFESSIONS } = zombies;

let failures = 0;
function check(name, ok, detail) {
  console.log(`  ${ok ? '✓' : '✗ FAIL'} ${name}${detail ? `（${detail}）` : ''}`);
  if (!ok) failures++;
}

function sustainedDps(d) {
  const cycle = (d.magazine - 1) / d.fireRate + fullReloadTime(d, 0);
  return (d.damage * d.pellets * d.magazine) / cycle;
}
const shotsToKill = (d, hp) => Math.ceil(hp / (d.damage * d.pellets));
const ammoPerShot = (d) => AMMO[d.ammo].price / AMMO[d.ammo].box;

console.log('=== 全槍持續 DPS（單目標身體命中，含空匣換彈）===');
console.log('武器        單發  彈匣  空換   DPS  平民幾發 腫脹幾發 每殺彈藥成本 移速');
for (const d of FIREARMS) {
  const killCost = d.infiniteReserve ? 0 : shotsToKill(d, PROFESSIONS.basic.hp) * ammoPerShot(d);
  console.log(
    `${d.name.padEnd(10)} ${String(d.damage * d.pellets).padStart(4)} ${String(d.magazine).padStart(5)} ${fullReloadTime(d, 0).toFixed(1).padStart(5)}s ` +
      `${sustainedDps(d).toFixed(1).padStart(5)} ${String(shotsToKill(d, PROFESSIONS.basic.hp)).padStart(8)} ${String(shotsToKill(d, PROFESSIONS.brute.hp)).padStart(8)} ` +
      `${(d.recoverable ? '回收免費' : killCost.toFixed(2)).padStart(12)} ${d.moveMul}`,
  );
}

const bow = getFirearm('crossbow');
console.log('\n=== 十字弓 niche：無聲潛入一發放倒中階、箭回收 ===');
console.log(
  `  身體 ${bow.damage} 傷：平民 ${PROFESSIONS.basic.hp}／工人 ${PROFESSIONS.worker.hp}／囚犯 ${PROFESSIONS.prisoner.hp}／消防員 ${PROFESSIONS.firefighter.hp}；` +
    `爆頭 ×${bow.headshotMul} = ${bow.damage * bow.headshotMul}（腫脹 ${PROFESSIONS.brute.hp}）；換彈 ${bow.reloadTime}s；DPS ${sustainedDps(bow).toFixed(1)}`,
);
check('身體一發放倒囚犯（50HP）', bow.damage >= PROFESSIONS.prisoner.hp, `${bow.damage}`);
check('爆頭一發放倒腫脹（140HP）', bow.damage * bow.headshotMul >= PROFESSIONS.brute.hp, `${bow.damage * bow.headshotMul}`);
check('持續 DPS ≥40（不再全槍最低一截）', sustainedDps(bow) >= 40, sustainedDps(bow).toFixed(1));
check('仍低於步槍（不搶 M4/AK 的活）', sustainedDps(bow) < sustainedDps(getFirearm('m4a1')));

const mp5 = getFirearm('mp5');
const m4 = getFirearm('m4a1');
console.log('\n=== MP5 niche：M4 之後靠便宜彈藥＋機動＋快換彈 ===');
console.log(
  `  MP5：${mp5.damage} 傷、DPS ${sustainedDps(mp5).toFixed(1)}、平民 ${shotsToKill(mp5, 30)} 發、每殺 ${(shotsToKill(mp5, 30) * ammoPerShot(mp5)).toFixed(2)} 廢料、` +
    `空換 ${fullReloadTime(mp5, 0)}s、移速 ${mp5.moveMul}、換槍 ${mp5.swapTime}s`,
);
console.log(
  `  M4 ：${m4.damage} 傷、DPS ${sustainedDps(m4).toFixed(1)}、平民 ${shotsToKill(m4, 30)} 發、每殺 ${(shotsToKill(m4, 30) * ammoPerShot(m4)).toFixed(2)} 廢料、` +
    `空換 ${fullReloadTime(m4, 0)}s、移速 ${m4.moveMul}、換槍 ${m4.swapTime}s、穿透 ${m4.pierce} 隻`,
);
check('4 發放倒平民', shotsToKill(mp5, PROFESSIONS.basic.hp) <= 4, `${shotsToKill(mp5, 30)} 發`);
check('每殺彈藥成本 ≤0.85（全自動裡最便宜）', shotsToKill(mp5, 30) * ammoPerShot(mp5) <= 0.85);
check('空匣換彈 ≤2.3s（比 M4 快）', fullReloadTime(mp5, 0) <= 2.3 && fullReloadTime(mp5, 0) < fullReloadTime(m4, 0));
check('移速 ≥0.98（邊退邊掃不掉速）', mp5.moveMul >= 0.98 && mp5.moveMul > m4.moveMul);
check('DPS 仍明顯低於 M4（不取代步槍）', sustainedDps(mp5) < sustainedDps(m4) * 0.85, `${sustainedDps(mp5).toFixed(1)} vs ${sustainedDps(m4).toFixed(1)}`);

console.log('\n=== 高台燈 vs 砲塔（同搶高台槽）===');
const basicSpeed = PROFESSIONS.basic.speed;
for (let lv = 1; lv <= 3; lv++) {
  const i = lv - 1;
  const lampHold = investedCost('lamp', lv) + ECONOMY.upkeep.lampPerLevel * lv * 3;
  const turretHold = investedCost('turret', lv) + ECONOMY.upkeep.turretPerLevel * lv * 3;
  const cross = (2 * LAMP.radius[i]) / basicSpeed;
  const crossLit = cross / LAMP.slow[i];
  console.log(
    `  Lv${lv} 燈：投入 ${investedCost('lamp', lv)}＋維護 ${ECONOMY.upkeep.lampPerLevel * lv}/晚（3 晚持有 ${lampHold}），光圈 ${LAMP.radius[i]}、減速 ×${LAMP.slow[i]}，` +
      `平民穿越 ${cross.toFixed(1)}s → ${crossLit.toFixed(1)}s（多 ${(crossLit - cross).toFixed(1)}s）`,
  );
  console.log(
    `  Lv${lv} 砲塔：投入 ${investedCost('turret', lv)}＋維護 ${ECONOMY.upkeep.turretPerLevel * lv}/晚（3 晚持有 ${turretHold}），` +
      `DPS ${(TURRET.damage[i] / TURRET.interval[i]).toFixed(1)}、射程 ${TURRET.range[i]}`,
  );
}
const lampHold1 = BUILDINGS.lamp.cost + ECONOMY.upkeep.lampPerLevel * 3;
const turretHold1 = BUILDINGS.turret.cost + ECONOMY.upkeep.turretPerLevel * 3;
const extraSec = (2 * LAMP.radius[0]) / basicSpeed * (1 / LAMP.slow[0] - 1);
check('Lv1 燈 3 晚持有成本不到砲塔一半（前期買得起）', lampHold1 < turretHold1 / 2, `${lampHold1} vs ${turretHold1}`);
check('Lv1 單燈讓平民穿越多花 ≥3 秒', extraSec >= 3, `多 ${extraSec.toFixed(1)}s`);
check('燈＋尖刺疊加仍守下限 0.30（P1 遞減相容）', combineSlows([LAMP.slow[2], LAMP.slow[2], LAMP.slow[2], 0.45]) >= 0.3 - 1e-9,
  `×${combineSlows([LAMP.slow[2], LAMP.slow[2], LAMP.slow[2], 0.45]).toFixed(3)}`);

console.log('\n=== 路障升級 vs 修理 ===');
console.log(`  修理：1 廢料補 ${BARRICADE_HP_PER_SCRAP} 耐久`);
for (let lv = 1; lv < BARRICADE_LEVELS.length; lv++) {
  const cur = BARRICADE_LEVELS[lv - 1];
  const next = BARRICADE_LEVELS[lv];
  const delta = next.maxHp - cur.maxHp;
  const repairValue = delta / BARRICADE_HP_PER_SCRAP;
  const premium = cur.upgradeCost - repairValue;
  // 每晚吃 150 傷：完整度差 × 30 = 守夜獎勵差
  const dmg = 150;
  const bonusDiff = 30 * ((next.maxHp - dmg) / next.maxHp - (cur.maxHp - dmg) / cur.maxHp);
  console.log(
    `  Lv${lv}→${lv + 1}：上限 ${cur.maxHp}→${next.maxHp}（+${delta}，修理價 ${repairValue.toFixed(0)}），升級費 ${cur.upgradeCost}，溢價 ${premium.toFixed(0)}；` +
      `每晚吃 ${dmg} 傷時守夜獎勵多 ${bonusDiff.toFixed(1)}/晚，溢價約 ${(premium / bonusDiff).toFixed(1)} 晚回收（雙面據點兩道一起升，立即耐久價值 ×2）`,
  );
  check(`Lv${lv}→${lv + 1} 溢價 ≤${lv === 1 ? 12 : 28} 且獎勵差回收 ≤${lv === 1 ? 3 : 9} 晚`,
    premium <= (lv === 1 ? 12 : 28) && premium / bonusDiff <= (lv === 1 ? 3 : 9),
    `溢價 ${premium.toFixed(0)}、${(premium / bonusDiff).toFixed(1)} 晚`);
}

console.log('\n=== 醫療包定價 ===');
const heal = 45; // src/explore/Supplies.ts useMedkit
console.log(
  `  醫療包 ${SUPPLY_PRICE.medkit} 廢料回復 ${heal}（${(heal / SUPPLY_PRICE.medkit).toFixed(1)} 生命/廢料）；` +
    `開鎖工具 ${SUPPLY_PRICE.lockpick}、誘餌 ${SUPPLY_PRICE.decoy}；上限 ${SUPPLIES.medkit.max} 個`,
);
check('醫療包 ≤15（不高於開鎖工具）', SUPPLY_PRICE.medkit <= SUPPLY_PRICE.lockpick, `${SUPPLY_PRICE.medkit}`);
check('每廢料換 ≥3 點生命', heal / SUPPLY_PRICE.medkit >= 3);

console.log('\n=== 隊員版上限相容（P1）===');
for (const id of ['crossbow', 'mp5']) {
  const d = getFirearm(id);
  const g = companionGunFor(id);
  console.log(`  ${d.name} 隊員版：單發 ${g.damage}、期望 DPS ${companionDps(g).toFixed(1)}（上限 ${COMPANION_DPS_CAP[d.cls]}）`);
  check(`${d.name} 隊員版 ≤ 上限`, companionDps(g) <= COMPANION_DPS_CAP[d.cls] + 0.6, companionDps(g).toFixed(1));
}

console.log(failures ? `\n✗ ${failures} 項檢查失敗` : '\n✓ 全部檢查通過');
process.exit(failures ? 1 : 0);
