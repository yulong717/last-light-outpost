/**
 * 隊員總覽用：每個底圖用遊戲的 crewPaint 換色 3 個隨機版本（含配件、體型）。
 * crew_overview.py 先把底圖、遮罩存成 raw RGBA，這支（esbuild 打包後用 node 跑）畫完再存回 raw。
 */
import { readFileSync, writeFileSync } from 'fs';
import { cropFrame, paintCrewSheet } from '../../../src/art/crewPaint';
import { CREW_BASES } from '../../../src/data/crewBases';
import { generateCrewProfile } from '../../../src/data/crewGen';
import type { CompanionRole } from '../../../src/data/companions';

const [dir, wS, hS, nS] = process.argv.slice(2);
const W = Number(wS);
const H = Number(hS);
const N = Number(nS);
const src = { width: W, height: H, data: new Uint8ClampedArray(readFileSync(`${dir}/bases.bin`)) };
const mask = { width: W, height: H, data: new Uint8ClampedArray(readFileSync(`${dir}/mask.bin`)) };
const roles: CompanionRole[] = ['shooter', 'medic', 'engineer'];
const out = new Uint8ClampedArray(W * H * N * 4);
const info: string[] = [];
CREW_BASES.forEach((b, i) => {
  for (let k = 0; k < N; k++) {
    const seed = 1000 + i * 37 + k * 7919;
    const prof = generateCrewProfile(roles[(i + k) % roles.length], seed);
    const r = (seed * 2654435761) >>> 0;
    const look = {
      ...prof.look,
      base: b.id,
      recolor: { hair: !b.hat && !b.keepHair && k !== 0, top: !b.uniform && k !== 1, bottom: !b.uniform && k === 2 },
      head: b.hat ? null : k === 0 ? prof.look.head ?? 'cap' : prof.look.head,
      face: k === 1 && prof.look.face.length === 0 ? ['glasses' as const] : prof.look.face,
      band: null,
      belly: b.belly ?? (r % 3 === 0 ? 1 : 0),
      hunch: b.old ? 1 + (r % 2) : 0,
    };
    const p = paintCrewSheet(cropFrame(src, i), cropFrame(mask, i), look, { frameSize: 64 });
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const s = (y * 64 + x) * 4;
        const d = ((k * H + y) * W + i * 64 + x) * 4;
        for (let c = 0; c < 4; c++) out[d + c] = p.data[s + c];
      }
    info.push(`${b.id}#${k}: head=${look.head} face=${look.face.join('+')} body=${look.body.join('+')} belly=${look.belly} hunch=${look.hunch} widen=${look.widen ?? 0}`);
  }
});
writeFileSync(`${dir}/painted.bin`, out);
writeFileSync(`${dir}/painted.txt`, info.join('\n'));
