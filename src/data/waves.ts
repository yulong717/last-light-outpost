import { MUTATIONS, PROFESSIONS, mutationChance, secondMutationChance } from './zombies';
export interface SpawnGroup {
  enemy: string;
  count: number;
  /** 同組兩隻之間的間隔（秒） */
  interval: number;
  /** 這波開始後過幾秒才出第一隻（菁英晚一點登場） */
  startDelay?: number;
}

export interface WaveDef {
  groups: SpawnGroup[];
  /** 這一波開始前的休息秒數 */
  delayBefore: number;
  /**
   * 屍潮：整夜的壓力高峰。數量更多、出得更密、混進狂奔屍；
   * 開始前幾秒會先有「遠方嘶吼」預警，讓玩家補彈、站位。
   */
  horde?: boolean;
}

/** 屍潮的調整：預算倍率、出怪間隔倍率、開始前預警秒數、屍潮後那一波的喘息倍率 */
export const HORDE = { budgetMul: 1.6, intervalMul: 0.45, warn: 4, breather: 0.75, delayBefore: 8 };

/**
 * 第一個夜晚的波次：開局只有主角一人（M1911＋匕首），
 * 所以比照「教學夜」調得溫和，沒有重型霧屍。
 */
export const NIGHT_ONE: WaveDef[] = [
  { delayBefore: 2, groups: [{ enemy: 'basic', count: 8, interval: 1.4 }] },
  {
    delayBefore: 5,
    groups: [
      { enemy: 'basic', count: 10, interval: 1.0 },
      { enemy: 'runner', count: 3, interval: 2.4, startDelay: 3 },
      // 第一次見到狂奔屍：單獨一隻，讓玩家看清楚嘶吼→蓄力→衝刺
      { enemy: 'sprinter', count: 1, interval: 1, startDelay: 7 },
    ],
  },
  {
    // 第一夜的屍潮：數量一口氣拉高、出得很密，再混兩隻狂奔屍
    delayBefore: HORDE.delayBefore,
    horde: true,
    groups: [
      { enemy: 'basic', count: 16, interval: 0.55 },
      { enemy: 'runner', count: 4, interval: 1.4, startDelay: 2 },
      { enemy: 'sprinter', count: 2, interval: 4, startDelay: 4 },
    ],
  },
];

/**
 * 隊伍人數對夜晚強度的倍率：單人 0.6，三人以上 1。
 * 開局一個人時不會被跟三人小隊一樣的屍潮淹沒，救到夥伴後才逐步拉回原本的難度。
 */
export function squadScale(readyCrew: number): number {
  return Math.min(1, 0.6 + 0.14 * Math.max(0, readyCrew));
}

/**
 * 整夜總預算（有效威脅，含變異期望值）：以第 2 天為基準、每天 +20% 平滑成長。
 * 96 是舊公式第 2 天三人隊的整夜總量（base 25 × 波次係數和 3.84），
 * 第 3 天一人隊員時約 96×1.2×0.74≈85，接在手調第一夜（威脅約 52）之後不跳升。
 * 舊公式把「天數、波數、每波係數、屍潮倍率」全疊乘，總量第 2 天 71→第 3 天 135（+90%）、
 * 第 7 天 643；改成先定整夜總量再分波後，波數與屍潮只影響節奏、不再放大總量。
 * 試算：node tools/balance/night-curve.mjs
 */
export const NIGHT_BUDGET = { day2: 96, growth: 1.2 };

/**
 * 每隻霧屍的變異期望威脅：變異機率 × 已解鎖變異的加權平均威脅（再乘第二變異的期望）。
 * 出怪挑選時每隻的成本 = 職業威脅 + 這個值，變異率隨天數上升就自動少出幾隻抵銷，
 * 不再是預算外疊加的強度。
 */
export function expectedMutationThreat(day: number): number {
  const avail = Object.values(MUTATIONS).filter((m) => m.unlockDay <= day);
  if (!avail.length) return 0;
  const avg = avail.reduce((a, m) => a + m.threat * m.weight, 0) / avail.reduce((a, m) => a + m.weight, 0);
  return mutationChance(day) * avg * (1 + secondMutationChance(day));
}

/**
 * 據點倍率（雙面／多樓層／單軸的數量倍率，見 scenery.ts outpostWaveMul）
 * 換算成有效威脅倍率：取平方根。高倍率據點還是比較難（後巷 1.45→約 1.20），
 * 但 buildNight 先把預算除掉數量倍率、DefenseScene 再把隻數乘回去，
 * 淨效果只有平方根，不會跟天數成長疊乘失控；出怪間隔照舊除以倍率，
 * 所以高倍率據點的「密度感」還在，只是總量被抵銷一部分。
 */
export function outpostThreatMul(waveMul: number): number {
  return Math.sqrt(Math.max(1, waveMul));
}

/** 整夜有效威脅總預算（分波前、據點數量倍率抵銷前）。 */
export function nightBudget(day: number, readyCrew = 3, waveMul = 1): number {
  return NIGHT_BUDGET.day2 * Math.pow(NIGHT_BUDGET.growth, Math.max(0, day - 2)) * squadScale(readyCrew) * outpostThreatMul(waveMul);
}

/**
 * 依天數產生一整夜的波次。第一場防守（firstNight，見 GameState flags.firstNightDone）
 * 沿用上面手調的 NIGHT_ONE——不能靠天數判斷：序章結束就第 2 天了，第一場防守在第 2 天夜裡。
 * 之後先定整夜總預算（nightBudget，含變異期望與據點倍率抵銷）再依波次權重分波：
 * 後段波次權重較高、屍潮權重 ×1.6、屍潮後一波 ×0.75 喘息，但總和正規化回總預算。
 * 新解鎖的職業在解鎖當天和隔天權重加倍，讓玩家先認識牠。
 * 每一波的第一組永遠是平民霧屍，最後一波保證有一組菁英（威脅 ≥ 5）。
 * waveMul 是據點的數量倍率（DefenseScene 之後會把每組隻數乘上它）：
 * 這裡先除掉，淨威脅只剩 outpostThreatMul 的平方根倍率。
 */
export function buildNight(day: number, rand: () => number = Math.random, readyCrew = 3, firstNight = false, waveMul = 1): WaveDef[] {
  if (firstNight || day <= 1) return NIGHT_ONE;
  const waves = Math.min(6, 3 + Math.floor((day - 1) / 2));
  // 每隻的變異期望成本：挑怪時一併扣，變異率上升自動換成少幾隻
  const mutCost = expectedMutationThreat(day);
  const cost = (id: string) => PROFESSIONS[id].threat + mutCost;
  // 分波前的預算：整夜總量除以據點數量倍率（DefenseScene 會把隻數乘回去）
  const total = nightBudget(day, readyCrew, waveMul) / Math.max(1, waveMul);
  const out: WaveDef[] = [];
  const unlocked = Object.values(PROFESSIONS).filter((p) => p.unlockDay <= day);
  // 節奏：最後一波一定是屍潮；五波以上的夜晚中段再來一次。屍潮後那一波稍微放鬆，給玩家喘口氣
  const hordes = new Set([waves - 1]);
  if (waves >= 5) hordes.add(Math.floor(waves / 2));
  const weights = Array.from({ length: waves }, (_, w) =>
    (0.6 + 0.4 * w) * (hordes.has(w) ? HORDE.budgetMul : hordes.has(w - 1) ? HORDE.breather : 1),
  );
  const weightSum = weights.reduce((a, b) => a + b, 0);
  for (let w = 0; w < waves; w++) {
    const horde = hordes.has(w);
    let budget = (total * weights[w]) / weightSum;
    const counts: Record<string, number> = {};
    const add = (id: string) => {
      counts[id] = (counts[id] ?? 0) + 1;
      budget -= cost(id);
    };
    // 平民墊底：約三分之一預算
    const civ = Math.max(3, Math.round((budget * 0.35) / cost('basic')));
    for (let i = 0; i < civ; i++) add('basic');
    if (w === waves - 1) {
      const elites = unlocked.filter((p) => p.threat >= 5);
      if (elites.length) add(elites[Math.floor(rand() * elites.length)].id);
    }
    // 屍潮保證有狂奔屍，天數越大越多
    if (horde) for (let i = 0; i < 1 + Math.floor(day / 3); i++) add('sprinter');
    // 第一波不出重型
    const pool = unlocked.filter((p) => p.id !== 'basic' && (w > 0 || p.threat <= 3));
    let guard = 400;
    while (budget > 0.5 && guard-- > 0 && pool.length) {
      const poolWeights = pool.map((p) => p.weight * (day - p.unlockDay <= 1 ? 2 : 1));
      const poolTotal = poolWeights.reduce((a, b) => a + b, 0);
      let r = rand() * poolTotal;
      let chosen = pool[pool.length - 1];
      for (let i = 0; i < pool.length; i++) {
        r -= poolWeights[i];
        if (r <= 0) {
          chosen = pool[i];
          break;
        }
      }
      // 成群的動物整群計價；預算不夠整群（或單隻太貴）時改補便宜的，避免一群把整波預算爆掉
      if (cost(chosen.id) * (chosen.pack ?? 1) > budget + 1) {
        add('basic');
        continue;
      }
      // 屍犬、屍鴉成群出現
      for (let k = 0; k < (chosen.pack ?? 1); k++) add(chosen.id);
    }
    const speedUp = 1 + day * 0.05;
    const groups: SpawnGroup[] = [];
    for (const [enemy, count] of Object.entries(counts)) {
      const def = PROFESSIONS[enemy];
      if (def.pack) {
        // 成群的動物：一群一組，群與群之間隔幾秒
        for (let k = 0, left = count; left > 0; k++, left -= def.pack) {
          groups.push({ enemy, count: Math.min(def.pack, left), interval: 0.35, startDelay: (3 + k * 6) * (horde ? 0.6 : 1) });
        }
        continue;
      }
      const interval = Math.max(0.5, def.threat * 0.9) / speedUp + (enemy === 'basic' ? 0.4 : 0.8);
      groups.push({
        enemy,
        count,
        interval: +(interval * (horde ? HORDE.intervalMul : 1)).toFixed(2),
        startDelay: (def.threat >= 5 ? 4 : def.threat >= 3 ? 2 : 0) * (horde ? 0.5 : 1),
      });
    }
    // 平民先出、菁英最後
    groups.sort((a, b) => PROFESSIONS[a.enemy].threat - PROFESSIONS[b.enemy].threat);
    out.push({ delayBefore: horde ? HORDE.delayBefore : w === 0 ? 2 : 5, groups, horde });
  }
  return out;
}
