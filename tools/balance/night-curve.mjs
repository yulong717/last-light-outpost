/**
 * 夜晚難度曲線試算：直接編譯 src/data/waves.ts + zombies.ts 來算，不複製公式。
 * 用法：node tools/balance/night-curve.mjs
 *
 * 輸出第 2–8 天（固定三人隊員、標準據點）多次隨機平均：
 * 整夜總預算（有效威脅，含變異期望）、實際威脅+變異期望、怪數、HP 池、估計時長。
 * 另外列一人隊員的預算（接手調第一夜的落點）與高倍率據點的抵銷效果。
 *
 * 時長估計模型（粗估，用來看數量級）：
 * - 波次依序進行，下一波要等場上清空（WaveSpawner）：每波時長 =
 *   delayBefore + max(出怪排程長度, 該波 HP / 團隊有效 DPS) + 清場尾巴 10 秒
 *   （最後幾隻從畫面右緣走進射程、轉火與補槍的時間；平民速度 23px/s）
 * - 團隊有效 DPS：主角 16（M1911 13 傷，含瞄準、換彈與過殺折損）+ 每位隊員 8
 *   （隊員槍原始約 11 DPS，命中率折損後），武器隨天數升級每天 +5%（第 2 天起算）。
 *   HP 池含變異的 HP 倍率期望。
 */
import { execSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const root = new URL('../..', import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), 'llo-balance-'));
execSync(
  `npx tsc src/data/waves.ts --outDir ${out} --module commonjs --target es2022 --moduleResolution node --skipLibCheck`,
  { cwd: root, stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const waves = require(join(out, 'waves.js'));
const zombies = require(join(out, 'zombies.js'));
const { buildNight, nightBudget, expectedMutationThreat, outpostThreatMul, NIGHT_ONE } = waves;
const { PROFESSIONS, MUTATIONS, mutationChance, secondMutationChance } = zombies;

// 固定種子亂數，讓試算可重現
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

/** 變異的 HP 倍率期望（hulking 1.9、hardened 1.25，其餘 1） */
function mutationHpMul(day) {
  const avail = Object.values(MUTATIONS).filter((m) => m.unlockDay <= day);
  if (!avail.length) return 1;
  const avg = avail.reduce((a, m) => a + (m.hpMul ?? 1) * m.weight, 0) / avail.reduce((a, m) => a + m.weight, 0);
  const one = 1 - mutationChance(day) + mutationChance(day) * avg;
  return one * (1 - secondMutationChance(day) * mutationChance(day) + secondMutationChance(day) * mutationChance(day) * avg);
}

function teamDps(day, crew) {
  return (16 + 8 * crew) * Math.pow(1.05, Math.max(0, day - 2));
}

/** 一整夜的統計；waveMul>1 時模擬 DefenseScene 的 scaleNight（隻數乘倍率、間隔除倍率） */
function nightStats(day, crew, waveMul, rand, countMul = waveMul, runnerRatio = 0) {
  const night = buildNight(day, rand, crew, false, waveMul);
  const mut = expectedMutationThreat(day);
  const hpMul = mutationHpMul(day);
  let count = 0;
  let threat = 0;
  let hp = 0;
  let seconds = 0;
  for (const w of night) {
    let waveHp = 0;
    let spawnSpan = 0;
    for (const g of w.groups) {
      // 隨機捨入，同 defense/shared.ts scaledCount
      const exact = g.count * countMul;
      const n = countMul > 1 ? Math.max(1, Math.floor(exact) + (rand() < exact % 1 ? 1 : 0)) : g.count;
      const interval = g.interval / countMul;
      // 單軸據點把一部分平民換成跑者（singleLaneNight）
      const runners = g.enemy === 'basic' ? Math.round(n * runnerRatio) : 0;
      count += n;
      threat += (n - runners) * (PROFESSIONS[g.enemy].threat + mut) + runners * (PROFESSIONS.runner.threat + mut);
      waveHp += ((n - runners) * PROFESSIONS[g.enemy].hp + runners * PROFESSIONS.runner.hp) * hpMul;
      spawnSpan = Math.max(spawnSpan, (g.startDelay ?? 0) + (n - 1) * interval);
    }
    hp += waveHp;
    seconds += w.delayBefore + Math.max(spawnSpan, waveHp / teamDps(day, crew)) + 10;
  }
  return { count, threat, hp, seconds, waves: night.length };
}

const RUNS = 200;
console.log('=== 第 2–8 天（隊員 3 人、標準據點 waveMul=1，200 次平均）===');
console.log('天 波數 總預算 實際威脅(含變異期望) 日增幅 怪數 HP池 變異期望/隻 估計時長');
let prev = null;
for (let day = 2; day <= 8; day++) {
  const rand = rng(1000 + day);
  const acc = { count: 0, threat: 0, hp: 0, seconds: 0, waves: 0 };
  for (let i = 0; i < RUNS; i++) {
    const s = nightStats(day, 3, 1, rand);
    for (const k of Object.keys(acc)) acc[k] += s[k] / RUNS;
  }
  const budget = nightBudget(day, 3, 1);
  const growth = prev ? `+${(((budget / prev) - 1) * 100).toFixed(0)}%` : '  -';
  prev = budget;
  console.log(
    `${day}  ${Math.round(acc.waves)}    ${budget.toFixed(0).padStart(4)}   ${acc.threat.toFixed(0).padStart(4)}               ${growth.padStart(4)}  ` +
      `${acc.count.toFixed(0).padStart(4)} ${acc.hp.toFixed(0).padStart(5)}  ${expectedMutationThreat(day).toFixed(2)}        ${(acc.seconds / 60).toFixed(2)} 分`,
  );
}

const oneThreat = NIGHT_ONE.flatMap((w) => w.groups).reduce((a, g) => a + g.count * PROFESSIONS[g.enemy].threat, 0);
const oneCount = NIGHT_ONE.flatMap((w) => w.groups).reduce((a, g) => a + g.count, 0);
console.log(`\n手調第一夜（第 2 天夜裡）：威脅 ${oneThreat.toFixed(0)}、怪數 ${oneCount}`);
console.log(`第 3 天一人隊員預算：${nightBudget(3, 1, 1).toFixed(0)}（第一夜的 ${(nightBudget(3, 1, 1) / oneThreat).toFixed(2)} 倍，含多一位隊員的火力）`);
console.log(`第 3 天零隊員預算：${nightBudget(3, 0, 1).toFixed(0)}`);

console.log('\n=== 據點倍率抵銷（第 5 天、隊員 3 人，200 次平均）===');
console.log('據點數量倍率 有效威脅倍率(平方根) 實際威脅 怪數 估計時長');
for (const [name, mul, countMul, runnerRatio] of [
  ['標準 1.00', 1, 1, 0],
  ['爛尾樓 1.15', 1.15, 1.15, 0],
  ['孤島小店 1.20', 1.2, 1.2, 0],
  ['透天厝 1.25', 1.25, 1.25, 0],
  ['後巷 1.45（跑者 35%）', 1.45 * (1 + 0.35 * 0.2), 1.45, 0.35],
]) {
  const rand = rng(5000);
  const acc = { count: 0, threat: 0, seconds: 0 };
  for (let i = 0; i < RUNS; i++) {
    const s = nightStats(5, 3, mul, rand, countMul, runnerRatio);
    for (const k of Object.keys(acc)) acc[k] += s[k] / RUNS;
  }
  console.log(
    `${name.padEnd(18)} ×${outpostThreatMul(mul).toFixed(2)}              ${acc.threat.toFixed(0).padStart(4)}    ${acc.count.toFixed(0).padStart(4)}  ${(acc.seconds / 60).toFixed(2)} 分`,
  );
}
