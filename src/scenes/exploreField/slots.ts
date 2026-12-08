// 好運姐篇第二章地下賭場的老虎機（docs/INTERIOR.md「第二章」）：
// 拉桿＝中獎音樂響一陣子，把霧屍引過去（走收音機的引怪 rt.radio）；
// 壞掉的機台（trap）在有電、房間燈開著時，主角一走到前面就自己狂響（噪音陷阱，房裡霧屍一起警覺）。
// 關燈連機台一起斷電：陷阱不會響，但也拉不動。
import Phaser from 'phaser';
import { AudioManager } from '../../audio/AudioManager';
import type { Fixture } from '../../data/interiors';
import type { ExploreFieldScene } from '../ExploreFieldScene';
import { say } from './room';

/** 中獎音樂響幾秒 */
const SLOT_SECS = 8;
/** 走到壞機台前面多近就會響 */
const TRAP_NEAR = 22;
/** 陷阱響起來時房裡霧屍的警覺 */
const TRAP_ALERT = 0.45;

function wallY(self: ExploreFieldScene): number {
  return self.groundY + 1;
}

/** 機台螢幕：亮著的機台會閃，壞掉的閃得特別亂（給玩家看的預警） */
export function drawSlot(self: ExploreFieldScene, f: Fixture): Phaser.GameObjects.Rectangle {
  // mount＝背景圖裡機台螢幕離地的高度
  const y = wallY(self) - (f.mount ?? 34);
  const scr = self.add.rectangle(f.x, y, 26, 14, f.trap ? 0xff6ad5 : 0x6ae0ff, 0.6).setDepth(3).setBlendMode(Phaser.BlendModes.ADD);
  scr.setData('slot', f);
  self.tweens.add({
    targets: scr,
    alpha: f.trap ? 0.15 : 0.55,
    duration: f.trap ? 140 : 700,
    yoyo: true,
    repeat: -1,
    repeatDelay: f.trap ? 220 : 0,
  });
  return scr;
}

/** 燈一切換：機台螢幕跟著亮／滅 */
export function applySlotLights(self: ExploreFieldScene): void {
  const rt = self.roomRt;
  if (!rt || !self.room) return;
  const on = self.room.run.lit();
  for (const { f, mark } of rt.fixtures) if (f.kind === 'slot' && mark) (mark as Phaser.GameObjects.Rectangle).setVisible(on);
}

/** 按 F 拉桿 */
export function pullSlot(self: ExploreFieldScene, f: Fixture): void {
  const { run } = self.room!;
  if (!run.lit()) {
    AudioManager.play('reload_in', { semitones: -6, volume: 0.3 });
    return say(self, '機台沒電，拉不動', '#90caf9');
  }
  jackpot(self, f);
  say(self, '中獎音樂響了：霧屍會被吵過去', '#90caf9');
}

/** 每格：走到壞機台前面就自己響（一台只響一次，記在房間的 used） */
export function updateSlots(self: ExploreFieldScene): void {
  const rt = self.roomRt;
  if (!rt || !self.room || rt.luckBusy) return;
  const { run, room } = self.room;
  if (!run.lit() || !self.player.alive) return;
  for (const f of room.fixtures) {
    if (f.kind !== 'slot' || !f.trap || run.isUsed(f.id)) continue;
    if (Math.abs(self.player.footX - f.x) > TRAP_NEAR) continue;
    run.use(f.id);
    jackpot(self, f);
    for (const s of self.sleepers) s.alert = Math.min(0.95, s.alert + TRAP_ALERT);
    self.camFeel.addTrauma(0.15);
    say(self, '老虎機突然自己狂響！快躲起來', '#ff8a80', 3000);
  }
}

function jackpot(self: ExploreFieldScene, f: Fixture): void {
  const rt = self.roomRt!;
  rt.radio = { x: f.x, t: SLOT_SECS };
  // 叮叮叮：連續幾聲高音
  for (let i = 0; i < 6; i++) {
    self.time.delayedCall(i * 140, () => AudioManager.play('reload_in', { semitones: 18 + (i % 3) * 4, volume: 0.55 }));
  }
  self.fx.popText(f.x, wallY(self) - (f.mount ?? 34) - 22, '叮叮叮——頭獎！', '#ff6ad5');
}
