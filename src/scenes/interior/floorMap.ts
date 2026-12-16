// 室內關卡的樓層平面圖：換房間時的轉場畫面（去過的房間、相鄰的門、目前位置、道具欄）。
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../../config';
import { INTERIOR_ITEMS, type InteriorRoom, getRoom } from '../../data/interiors';
import type { InteriorRun } from '../../explore/InteriorRun';
import { pixelText } from '../../utils/text';

const CELL_W = 96;
const CELL_H = 46;
const GAP_X = 26;
const GAP_Y = 30;

/** 畫平面圖，回傳所有物件（呼叫端負責淡出與銷毀） */
export function drawFloorMap(scene: Phaser.Scene, run: InteriorRun, note?: string): Phaser.GameObjects.GameObject[] {
  const b = run.b;
  const objs: Phaser.GameObjects.GameObject[] = [];
  const floors = [...new Set(b.rooms.map((r) => r.floor))].sort((a, z) => z - a);
  const cols = Math.max(...b.rooms.map((r) => r.col)) + 1;
  const w = cols * CELL_W + (cols - 1) * GAP_X;
  const x0 = (GAME_WIDTH - w) / 2 + 20;
  // 三層以上（地下賭場 1F／B1／B2）把格子壓扁一點，底下的目標與道具欄才放得下；四層以上（百貨）再壓
  const tall = floors.length >= 3;
  const cellH = floors.length >= 4 ? 30 : tall ? 38 : CELL_H;
  const gapY = floors.length >= 4 ? 12 : tall ? 18 : GAP_Y;
  const y0 = floors.length >= 4 ? 64 : tall ? 74 : 92;
  const pos = (r: InteriorRoom) => ({
    x: x0 + r.col * (CELL_W + GAP_X),
    y: y0 + floors.indexOf(r.floor) * (cellH + gapY),
  });
  // 看得到的房間：去過的＋和去過的房間相連的
  const known = new Set(run.seen);
  for (const id of run.seen) for (const p of getRoom(b, id).passages) if (p.to) known.add(p.to.room);

  objs.push(pixelText(scene, GAME_WIDTH / 2, 30, b.name, 18, '#f5d76e').setOrigin(0.5).setStroke('#000000', 4));
  floors.forEach((f, i) => {
    objs.push(pixelText(scene, x0 - 24, y0 + i * (cellH + gapY) + cellH / 2, f < 0 ? `B${-f}` : `${f}F`, 9, '#6a7078').setOrigin(0.5));
  });

  const g = scene.add.graphics();
  objs.push(g);
  // 通道：同層畫橫線、樓梯畫直線、通風管畫虛線
  const drawn = new Set<string>();
  for (const r of b.rooms) {
    if (!known.has(r.id)) continue;
    for (const p of r.passages) {
      if (!p.to || !known.has(p.to.room)) continue;
      const key = [r.id, p.to.room].sort().join('|') + p.kind;
      if (drawn.has(key)) continue;
      drawn.add(key);
      const a = pos(r);
      const t = pos(getRoom(b, p.to.room));
      const ax = a.x + CELL_W / 2;
      const ay = a.y + cellH / 2;
      const tx = t.x + CELL_W / 2;
      const ty = t.y + cellH / 2;
      const locked = p.lock && !run.isUsed(p.id, r.id);
      const color = p.kind === 'vent' ? 0x6a7078 : locked ? 0xb04040 : 0x9a8a70;
      g.lineStyle(p.kind === 'stairs' ? 4 : 3, color, 1);
      if (p.kind === 'vent') {
        const n = 8;
        for (let k = 0; k < n; k += 2) {
          g.lineBetween(Phaser.Math.Linear(ax, tx, k / n), Phaser.Math.Linear(ay, ty, k / n) + 14, Phaser.Math.Linear(ax, tx, (k + 1) / n), Phaser.Math.Linear(ay, ty, (k + 1) / n) + 14);
        }
      } else g.lineBetween(ax, ay, tx, ty);
    }
  }
  for (const r of b.rooms) {
    const { x, y } = pos(r);
    const here = r.id === run.room;
    const seen = run.seen.has(r.id);
    if (!known.has(r.id)) {
      g.lineStyle(1, 0x2a2e34, 1).strokeRect(x, y, CELL_W, cellH);
      continue;
    }
    g.fillStyle(here ? 0x3a3020 : seen ? 0x1e2024 : 0x121418, 1).fillRect(x, y, CELL_W, cellH);
    g.lineStyle(2, here ? 0xf5d76e : seen ? 0x6a6058 : 0x3a3e44, 1).strokeRect(x, y, CELL_W, cellH);
    objs.push(pixelText(scene, x + CELL_W / 2, y + cellH / 2 - (seen ? 5 : 0), seen ? r.name : '？', 8, here ? '#f5d76e' : seen ? '#c8c0b0' : '#4a4e54').setOrigin(0.5));
    if (seen) {
      const left = r.sleepers.length - run.mem(r.id).dead.length;
      const tag = left > 0 ? `霧屍 ${left}` : '安全';
      objs.push(pixelText(scene, x + CELL_W / 2, y + cellH / 2 + 9, tag, 7, left > 0 ? '#ff8a80' : '#9ad17a').setOrigin(0.5));
    }
    if (r.checkpoint && seen) objs.push(pixelText(scene, x + CELL_W - 4, y + 3, '存', 7, '#90caf9').setOrigin(1, 0));
    if (here) {
      const dot = scene.add.circle(x + 8, y + 8, 3, 0xf5d76e);
      scene.tweens.add({ targets: dot, alpha: 0.2, duration: 400, yoyo: true, repeat: -1 });
      objs.push(dot);
    }
  }
  const bottom = y0 + floors.length * (cellH + gapY) + 6;
  const goal = run.hasGoal ? b.escapeText : b.goalText;
  objs.push(pixelText(scene, GAME_WIDTH / 2, bottom, `目標：${goal}`, 9, '#ffd24a').setOrigin(0.5));
  const items = [...run.items].map((id) => INTERIOR_ITEMS[id]?.name ?? id);
  objs.push(pixelText(scene, GAME_WIDTH / 2, bottom + 18, items.length ? `道具：${items.join('、')}` : '道具：（無）', 8, '#c8c0b0').setOrigin(0.5));
  const fogNote = b.fogRise ? `・霧已漲 ${run.fogStage} 層` : '';
  objs.push(pixelText(scene, GAME_WIDTH / 2, bottom + 34, (run.power ? '整棟有電' : '整棟停電') + fogNote, 7, run.power ? '#9ad17a' : '#90caf9').setOrigin(0.5));
  if (note) objs.push(pixelText(scene, GAME_WIDTH / 2, 56, note, 9, '#ff8a80').setOrigin(0.5).setStroke('#000000', 3));
  objs.push(pixelText(scene, GAME_WIDTH / 2, GAME_HEIGHT - 18, '點一下或按空白鍵繼續', 7, '#6a7078').setOrigin(0.5));
  return objs;
}
