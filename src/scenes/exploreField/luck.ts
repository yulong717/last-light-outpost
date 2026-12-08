// 好運姐篇的「好運巧合」（docs/CAMPAIGNS.md §2.3）：被逼到絕境時場景裡的巧合救你一命。
// 流程：車燈從路口照過來 → 停住房間、播一段漫畫格（ComicScene）→ 回到房間，車子衝過去把路上的霧屍撞飛、撞進攤位停住，
// 之後車子警報一直響，把剩下的霧屍引過去。資料在 src/data/interiors.ts 的 LuckSpot。
import { AudioManager } from '../../audio/AudioManager';
import { propKey } from '../../art/PropArt';
import type { ComicScript } from '../../comic/types';
import type { LuckSpot } from '../../data/interiors';
import { playComic } from '../ComicScene';
import type { ExploreFieldScene } from '../ExploreFieldScene';
import { say } from './room';

/** 霧屍貼到身邊多近算「被逼到絕境」 */
const CORNERED = 70;
/** 車頭最少停在主角前面多遠（不會撞到主角） */
const SAFE_GAP = 46;
/** 撞爛的車警報響幾秒（把剩下的霧屍引過去） */
const ALARM_SECS = 9;

function groundY(self: ExploreFieldScene): number {
  return self.groundY + 1;
}

/** 車子壓在馬路上（主角走的那條線稍微後面一點），畫在角色後面 */
function carY(self: ExploreFieldScene): number {
  return self.player.footY - 6;
}

/** 每格檢查：走到巧合點，或被發現而且霧屍貼上來 */
export function updateLuck(self: ExploreFieldScene): void {
  const rt = self.roomRt;
  if (!rt || rt.luckBusy || self.ended || !self.room) return;
  const { run, room } = self.room;
  const p = self.player;
  if (!p.alive) return;
  for (const l of room.luck ?? []) {
    if (run.isUsed(`luck:${l.id}`)) continue;
    // 往車子來的方向走過 at
    const reached = (p.footX - l.at) * l.from >= 0;
    const near = Math.abs(p.footX - l.at) <= (l.range ?? 200);
    const cornered = self.alerted && self.zombies.some((z) => !z.dead && Math.abs(z.footX - p.footX) < CORNERED);
    if (reached || (near && cornered)) return trigger(self, l);
  }
}

function trigger(self: ExploreFieldScene, l: LuckSpot): void {
  const rt = self.roomRt!;
  const { run } = self.room!;
  const p = self.player;
  run.use(`luck:${l.id}`);
  rt.luckBusy = true;
  self.paused = true;
  const front = l.from > 0 ? Math.max(l.stopX, p.footX + SAFE_GAP) : Math.min(l.stopX, p.footX - SAFE_GAP);
  // 車燈先從路口照過來、喇叭一聲
  const cam = self.cameras.main;
  const edge = l.from > 0 ? cam.worldView.right : cam.worldView.left;
  const glow = self.add.graphics().setDepth(60);
  const y = groundY(self);
  const beam = { a: 0 };
  const drawGlow = () => {
    glow.clear();
    glow.fillStyle(0xfff6d0, beam.a * 0.22);
    glow.fillTriangle(edge, y - 30, edge - l.from * 260, y - 70, edge - l.from * 260, y + 10);
    glow.fillStyle(0xffffff, beam.a * 0.5).fillCircle(edge, y - 30, 10);
  };
  AudioManager.play('car_alarm', { volume: 0.5, semitones: 5 });
  self.tweens.add({ targets: beam, a: 1, duration: 450, onUpdate: drawGlow });
  self.time.delayedCall(550, () => {
    self.scene.pause();
    playComic(self, {
      script: luckComic(l),
      zone: run.b.zone,
      onDone: () => {
        self.scene.resume();
        glow.destroy();
        driveThrough(self, l, front);
      },
    });
  });
}

/** 車子衝進房間：車頭經過的霧屍全部撞飛，撞到攤位停住 */
function driveThrough(self: ExploreFieldScene, l: LuckSpot, front: number): void {
  const rt = self.roomRt!;
  const key = propKey(l.prop);
  const cam = self.cameras.main;
  const startFront = l.from > 0 ? cam.worldView.right + 20 : cam.worldView.left - 20;
  const car = self.add.image(0, carY(self), key, 0).setOrigin(0.5, 1).setDepth(2);
  // 高解析貼圖的顯示寬度才是真的車長
  const half = car.displayWidth / 2;
  car.setX(startFront + l.from * half);
  // 車頭朝行進方向（貼圖車頭朝右）
  car.setFlipX(l.from > 0);
  AudioManager.play('swing_heavy', { semitones: -12, volume: 0.8 });
  const hit = new Set<object>();
  self.tweens.add({
    targets: car,
    x: front + l.from * half,
    duration: 520,
    ease: 'Quad.easeOut',
    onUpdate: () => {
      const f = car.x - l.from * half;
      for (const z of self.zombies) {
        if (z.dead || hit.has(z)) continue;
        if ((f - z.footX) * l.from > 8) continue;
        hit.add(z);
        self.fx.blood(z.footX, z.footY - 30, -l.from, z.footY, 10, 1.4);
        if (z.takeDamage(999, 60, { dirX: -l.from, type: 'blunt' })) self.kills++;
      }
    },
    onComplete: () => {
      AudioManager.play('barricade_break', { volume: 1 });
      AudioManager.play('glass_break', { volume: 0.7 });
      self.camFeel.addTrauma(0.6);
      self.fx.dust(front, groundY(self) - 6, 16);
      self.fx.sparks(front, groundY(self) - 20, l.from, groundY(self), 10);
      car.setAngle(-4 * l.from);
      // 警報一直響：剩下的霧屍被吸過去（跟收音機一樣）
      rt.radio = { x: front, t: ALARM_SECS };
      self.time.delayedCall(250, () => AudioManager.play('car_alarm', { volume: 0.7 }));
      const mem = self.room!.run.mem();
      (mem.wrecks ??= {})[l.id] = Math.round(front);
      rt.luckBusy = false;
      self.paused = false;
      say(self, `好運巧合！撞飛 ${hit.size} 隻霧屍。車子警報會把剩下的引過去`, '#f5d76e', 3600);
    },
  });
}

/** 回到發生過巧合的房間：撞爛的車還在攤位裡 */
export function drawLuckWreck(self: ExploreFieldScene, l: LuckSpot, front: number): void {
  const key = propKey(l.prop);
  if (!self.textures.exists(key)) return;
  const car = self.add.image(0, carY(self), key, 0).setOrigin(0.5, 1).setDepth(2).setFlipX(l.from > 0).setAngle(-4 * l.from);
  car.setX(front + (l.from * car.displayWidth) / 2);
}

/** 巧合的漫畫格：車燈竄出來 → 撞擊（砸進畫面）→「好運巧合」標題卡 */
function luckComic(l: LuckSpot): ComicScript {
  const car = propKey(l.prop);
  return {
    id: `luck_${l.id}`,
    skippable: true,
    endTap: false,
    beats: [
      {
        type: 'panel',
        id: 'lights',
        art: 'illus/nightmarket',
        rect: { x: 14, y: 12, w: 612, h: 148 },
        tilt: -0.8,
        enter: 'slide-left',
        fx: ['dash'],
        cam: { from: { zoom: 1.3, x: 0.85, y: 0.6 }, to: { zoom: 1.5, x: 0.75, y: 0.62 }, dur: 1800 },
        texts: [{ text: l.lines[0], x: 10, y: 8, w: 330 }],
        sfx: [{ text: '叭——！', x: 470, y: 70, size: 22, angle: 8, color: '#ffe9a0', delay: 200 }],
        hold: 1500,
      },
      {
        type: 'panel',
        id: 'crash',
        art: 'illus/nightmarket',
        rect: { x: 40, y: 172, w: 560, h: 176 },
        tilt: 1.4,
        enter: 'slam',
        shade: 0.25,
        fx: ['speed', 'flash', 'shake'],
        cam: { from: { zoom: 2, x: 0.5, y: 0.72 } },
        pop: { art: car, x: 300, y: 104, scale: 2.2, from: [l.from * 320, 0], delay: 60 },
        sfx: [
          { text: '砰！！', x: 150, y: 56, size: 32, angle: -10, color: '#ff5a4a', delay: 160 },
          { text: '嘰——', x: 450, y: 36, size: 14, angle: 6, color: '#ffe9a0', delay: 40 },
        ],
        texts: [{ text: l.lines[1], x: 10, y: 136, w: 420, delay: 420 }],
        sound: 'barricade_break',
        hold: 1900,
      },
      { type: 'title', text: '好運巧合', sub: '好運姐的運氣，從來沒讓她失望過', hold: 'tap' },
    ],
  };
}
