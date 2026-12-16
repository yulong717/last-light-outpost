import Phaser from 'phaser';
import { depthForY } from '../config';
import { AudioManager } from '../audio/AudioManager';
import { DROP_TUNING, ZOMBIE_DROPS, type DropEntry, type DropIcon } from '../data/drops';
import type { Loot } from '../data/explore';
import type { Zombie } from '../entities/Zombie';
import { describeLoot } from '../explore/Expedition';
import { Fx } from '../fx/Fx';
import { GameState } from '../state/GameState';
import { iconGrid, renderIcon } from '../art/Painter';
import { CHAR168_K, HIRES, shrinkTexture } from '../render/HiResAssets';

/**
 * 職業霧屍的掉落物（夜晚防守）。數值在 src/data/drops.ts。
 *
 *   const drops = new ZombieDrops(scene, { heal, repair });
 *   drops.onZombieDown(z);           // 霧屍倒下那一幀呼叫一次
 *   drops.update(dt, px, py);        // 每幀；主角靠近就吸過去
 *   drops.collectAll(px, py);        // 撐過一夜：地上剩的自動收回
 */
export interface DropHost {
  /** 回血，回傳實際補了多少 */
  heal: (amount: number) => number;
  /** 修路障，回傳實際修了多少 */
  repair: (amount: number) => number;
}

interface GroundDrop {
  entry: DropEntry;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Ellipse;
  x: number;
  y: number;
  t: number;
  flying: boolean;
}

/**
 * 掉落圖示：10×10 字元圖置中在統一的 12×12 格子，selout 外框＋左上光
 * 由 Painter.renderIcon 統一處理（同 UI／事件卡圖示規格，ART_STYLE_SPEC §2）。
 */
const ICONS: Record<DropIcon, { rows: string[]; colors: Record<string, number> }> = {
  ammo: {
    rows: ['.y..y..y..', '.y..y..y..', '.o..o..o..', 'oooooooooo', 'oKKKKKKKKo', 'oKKKKKKKKo', 'oKKKKKKKKo', 'oooooooooo', '..........', '..........'],
    colors: { y: 0xf0d060, o: 0x6b5a2a, K: 0x8a7a3a },
  },
  shells: {
    rows: ['.r..r..r..', '.r..r..r..', '.r..r..r..', '.y..y..y..', 'oooooooooo', 'oKKKKKKKKo', 'oKKKKKKKKo', 'oooooooooo', '..........', '..........'],
    colors: { r: 0xc8402e, y: 0xd8a838, o: 0x5a4a2a, K: 0x7a6a3a },
  },
  rifle: {
    rows: ['..y..y....', '..y..y....', '..y..y....', '..y..y....', 'gggggggggg', 'gGGGGGGGGg', 'gGGGGGGGGg', 'gggggggggg', '..........', '..........'],
    colors: { y: 0xe0c058, g: 0x3a4a2a, G: 0x55663a },
  },
  med: {
    rows: ['wwwwwwwwww', 'wwwwrrwwww', 'wwwwrrwwww', 'wwwwrrwwww', 'wrrrrrrrrw', 'wrrrrrrrrw', 'wwwwrrwwww', 'wwwwrrwwww', 'wwwwrrwwww', 'wwwwwwwwww'],
    colors: { w: 0xe8e6da, r: 0xc83028 },
  },
  heal: {
    rows: ['...gggg...', '...gggg...', '...gggg...', 'gggggggggg', 'gggggggggg', 'gggggggggg', '...gggg...', '...gggg...', '...gggg...', '..........'],
    colors: { g: 0x6ec878 },
  },
  tool: {
    rows: ['sssss.....', 'ssssss....', 'ssss......', '..bb......', '..bb......', '..bb......', '..bb......', '..bb......', '..bb......', '..bb......'],
    colors: { s: 0xaab2aa, b: 0x8a6234 },
  },
  pick: {
    rows: ['.......ss.', '......ss..', '.....ss...', '....ss....', '...ss.....', '..yy......', '.yyy......', 'yyy.......', 'yy........', '..........'],
    colors: { s: 0xc2cbc2, y: 0xc09c3c },
  },
  gun: {
    rows: ['..........', 'kkkkkkkkkk', 'kkkkkkkkkk', 'kkkk......', 'kkk.......', 'kkk.......', 'kk........', 'kk........', '..........', '..........'],
    colors: { k: 0x33383a },
  },
  scrap: {
    rows: ['...s..s...', '.ssssssss.', 'ssddddddss', 'sd......ds', 'sd..ss..ds', 'sd..ss..ds', 'sd......ds', 'ssddddddss', '.ssssssss.', '...s..s...'],
    colors: { s: 0xa8a894, d: 0x6a6a5c },
  },
};

function iconKey(icon: DropIcon): string {
  return `drop_${icon}`;
}

/** 第一次用到時把圖示畫成 12×12 貼圖（統一規格：selout 外框、左上光） */
function ensureIcon(scene: Phaser.Scene, icon: DropIcon): string {
  const key = iconKey(icon);
  if (scene.textures.exists(key)) return key;
  const { rows, colors } = ICONS[icon];
  const k = HIRES ? CHAR168_K : 1; // 物件批次3：掉落圖示升 3 倍密度
  const tex = scene.textures.createCanvas(key, 12 * k, 12 * k);
  if (!tex) return key;
  renderIcon(tex.getContext(), iconGrid(rows, colors, ''), 0, 0, k);
  tex.refresh();
  if (k > 1) shrinkTexture(tex, k);
  return key;
}

/** 依掉落表抽一項；武器已擁有就排除，全排除就不掉 */
export function rollDrop(professionId: string, mutations: number, rng = Math.random): DropEntry | null {
  const table = ZOMBIE_DROPS[professionId];
  if (!table) return null;
  if (rng() >= table.chance + mutations * DROP_TUNING.mutationBonus) return null;
  const pool = table.entries.filter((e) => !(e.loot?.weapons ?? []).some((id) => GameState.owns(id)));
  const total = pool.reduce((s, e) => s + e.weight, 0);
  let r = rng() * total;
  for (const e of pool) {
    r -= e.weight;
    if (r <= 0) return e;
  }
  return pool[pool.length - 1] ?? null;
}

export class ZombieDrops {
  private drops: GroundDrop[] = [];
  /** 這一夜撿到的東西（結算畫面可以用） */
  readonly picked: string[] = [];

  constructor(private scene: Phaser.Scene, private host: DropHost) {}

  /** 霧屍倒下：擲骰，掉了就在屍體旁彈出來 */
  onZombieDown(z: Zombie): void {
    const entry = rollDrop(z.spec.profession.id, z.spec.mutations.length);
    if (entry) this.spawn(entry, z.footX, z.footY);
  }

  spawn(entry: DropEntry, x: number, y: number): void {
    const key = ensureIcon(this.scene, entry.icon);
    const tx = x + Phaser.Math.Between(-10, 10);
    const ty = y + Phaser.Math.Between(-4, 4);
    const rare = !!entry.loot?.weapons?.length;
    const glow = this.scene.add
      .ellipse(tx, ty, 14, 5, rare ? 0xffd54f : 0xfff59d, rare ? 0.55 : 0.3)
      .setDepth(depthForY(ty) - 0.2);
    const img = this.scene.add.image(x, y - 20, key).setOrigin(0.5, 1).setDepth(depthForY(ty) + 0.1);
    // 從屍體上彈出來、落地
    this.scene.tweens.add({ targets: img, x: tx, duration: 380 });
    this.scene.tweens.add({ targets: img, y: { from: y - 28, to: ty - 1 }, duration: 380, ease: 'Bounce.easeOut' });
    this.scene.tweens.add({ targets: glow, alpha: { from: glow.alpha, to: glow.alpha * 0.3 }, duration: 600, yoyo: true, repeat: -1 });
    if (rare) {
      Fx.of(this.scene)?.popText(tx, ty - 30, '掉了一把武器！', '#ffd54f');
      AudioManager.play('ui_confirm', { semitones: 12, volume: 0.5 });
    }
    this.drops.push({ entry, img, glow, x: tx, y: ty, t: 0, flying: false });
  }

  update(dt: number, px: number, py: number, alive = true): void {
    for (const d of this.drops) {
      d.t += dt;
      if (d.flying) {
        const tx = px;
        const ty = py - 24;
        const dx = tx - d.img.x;
        const dy = ty - d.img.y;
        const dist = Math.hypot(dx, dy);
        const v = Math.min(dist, (220 + d.t * 200) * dt);
        d.img.x += (dx / (dist || 1)) * v;
        d.img.y += (dy / (dist || 1)) * v;
        if (dist < 6) this.take(d, tx, ty);
        continue;
      }
      // 落地後才能撿
      if (d.t > 0.4 && alive && Math.hypot(px - d.x, (py - d.y) * 1.6) < DROP_TUNING.magnet) {
        d.flying = true;
        d.t = 0;
        this.scene.tweens.killTweensOf([d.glow, d.img]);
        d.glow.destroy();
        d.img.setDepth(depthForY(py) + 1);
        continue;
      }
      const left = DROP_TUNING.lifetime - d.t;
      if (left <= 0) {
        this.remove(d);
      } else if (left < DROP_TUNING.blinkFrom) {
        const on = Math.floor(left * (left < 1.5 ? 10 : 5)) % 2 === 0;
        d.img.setAlpha(on ? 1 : 0.25);
      }
    }
    this.drops = this.drops.filter((d) => d.img.active);
  }

  /** 撐過一夜：地上剩的東西都收回據點（不跳字，結算時一起算） */
  collectAll(px: number, py: number): void {
    for (const d of this.drops) this.take(d, px, py, true);
    this.drops = [];
  }

  get count(): number {
    return this.drops.length;
  }

  private take(d: GroundDrop, x: number, y: number, quiet = false): void {
    const e = d.entry;
    const parts: string[] = [];
    if (e.heal) {
      const got = this.host.heal(e.heal);
      if (!e.label) parts.push(`生命 +${got}`);
    }
    if (e.repair) {
      const got = this.host.repair(e.repair);
      if (!e.label) parts.push(`路障 +${got}`);
    }
    if (e.loot) {
      const loot: Loot = e.loot;
      GameState.addLoot(loot);
      if (!e.label) parts.push(...describeLoot(loot));
    }
    const text = e.label ?? parts.join(' ');
    this.picked.push(text);
    this.remove(d);
    if (quiet) return;
    Fx.of(this.scene)?.popText(x, y - 12, text, e.loot?.weapons?.length ? '#ffd54f' : '#c5e1a5');
    AudioManager.play('ui_confirm', { semitones: 7, volume: 0.6 });
  }

  private remove(d: GroundDrop): void {
    this.scene.tweens.killTweensOf([d.glow, d.img]);
    d.img.destroy();
    if (d.glow.active) d.glow.destroy();
  }
}
