import Phaser from 'phaser';
import { preloadAssetPacks } from '../render/assetPacks';
import { uiButton, uiPanel } from '../explore/ui';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { AudioManager } from '../audio/AudioManager';
import {
  AMMO,
  FIREARMS,
  companionGunFor,
  MELEE,
  fullReloadTime,
  getFirearm,
  getWeapon,
  gunSlot,
  type AmmoType,
  type FirearmDef,
  type MeleeDef,
} from '../data/weapons';
import { SUPPLIES, SUPPLY_PRICE, type SupplyId } from '../data/explore';
import { registerUIRect } from '../input/InputManager';
import { GameState, carriedGuns } from '../state/GameState';
import { pixelText, wrapCJK } from '../utils/text';

export interface ArmoryData {
  /** 買東西、換配置後通知白天介面更新 */
  onChange: () => void;
}

type Tab = 'rack' | 'shop';

const PX = 20;
const PY = 30;
const PW = GAME_WIDTH - 40;
const PH = GAME_HEIGHT - 40;
/** 右邊說明欄寬 */
const DETAIL_W = 196;
/** 下方「身上」欄：主武器、副武器、近戰三格 */
const CARRY_H = 46;
const CARRY_Y = PY + PH - 8 - CARRY_H;
/** 陳列牆（洞洞板）的範圍 */
const RACK_X = PX + 8;
const RACK_Y = PY + 30;
const RACK_W = PW - DETAIL_W - 30;
const RACK_H = CARRY_Y - 4 - RACK_Y;
/** 長槍兩欄、每格高度；下面一排是手槍與近戰 */
const GUN_COLS = 2;
const GUN_SLOT_H = 32;
const SLOT_NAME = { primary: '主武器', secondary: '副武器' } as const;

const TAG = { pierce: 0x6a3aa0, crowd: 0xa04a2a, control: 0x2a5a9a, power: 0x8a2a2a, speed: 0x2a7a4a, warn: 0x5a4a1a, neutral: 0x3a3f4a, special: 0x8a6a1a } as const;

/**
 * 武器在軍械庫用的圖：有 Meta 展示圖（wall＝牆上與身上欄、big＝詳細頁）就用它、照原尺寸顯示（不再放大）；
 * 沒有就退回遊戲裡的小圖示，可以整數倍放大。
 */
function artOf(scene: Phaser.Scene, id: string, size: 'disp' | 'big'): { key: string; maxScale: number } | null {
  if (scene.textures.exists(`wpn_${id}_${size}`)) return { key: `wpn_${id}_${size}`, maxScale: 1 };
  if (scene.textures.exists(`wpn_${id}_icon`)) return { key: `wpn_${id}_icon`, maxScale: size === 'big' ? 4 : 2 };
  return null;
}

/** 槍的特性標籤（從數值推出來，不用另外寫） */
function gunTags(d: FirearmDef): [string, number][] {
  const t: [string, number][] = [];
  if (d.scope) t.push(['狙擊鏡・全圖視野', TAG.special]);
  if (d.silent) t.push(['無聲', TAG.special]);
  if (d.recoverable) t.push(['箭可回收', TAG.special]);
  if (d.pellets > 1) t.push(['散射', TAG.crowd]);
  if (d.pierce >= 2) t.push([`貫穿 ${d.pierce} 隻`, TAG.pierce]);
  if (d.stopping >= 0.5) t.push(['擊退・解圍', TAG.control]);
  if (d.action === 'auto') t.push(['連射', TAG.speed]);
  if (d.infiniteReserve) t.push(['子彈無限', TAG.speed]);
  if (d.penetration >= 0.5) t.push(['穿甲', TAG.pierce]);
  if (d.reload === 'single') t.push(['逐發裝填', TAG.warn]);
  if (d.moveMul < 0.85) t.push(['笨重', TAG.warn]);
  if (d.swapTime <= 0.3) t.push(['換槍快', TAG.speed]);
  return t.slice(0, 5);
}

function meleeTags(m: MeleeDef): [string, number][] {
  const swing = m.windup + m.active + m.recovery;
  const t: [string, number][] = [];
  if (m.charge) t.push(['邊走邊蓄力・一閃', TAG.special]);
  if (m.maxTargets >= 3) t.push([`一次掃 ${m.maxTargets} 隻`, TAG.crowd]);
  else t.push(['單體', TAG.neutral]);
  if (m.knockback >= 24) t.push(['擊飛', TAG.control]);
  if (m.stagger >= 0.6) t.push(['打暈', TAG.control]);
  if (m.penetration >= 0.5) t.push(['破頭盔', TAG.pierce]);
  if ((m.gore ?? 0) >= 2) t.push(['砍斷手腳', TAG.power]);
  if (m.staggerBonus > 1) t.push(['處決暈眩', TAG.power]);
  if (m.steps) t.push([`${m.steps.length} 段連擊`, TAG.speed]);
  if (swing <= 0.4) t.push(['出手快', TAG.speed]);
  if (swing >= 0.9) t.push(['起手慢', TAG.warn]);
  return t.slice(0, 6);
}

/** 能力條的上限（用全名單的最大值正規化；巴雷特單發太誇張，威力上限壓在 100） */
const MAX = {
  dmg: 100,
  dps: Math.max(...FIREARMS.map((d) => dps(d))),
  range: 900,
  melee: Math.max(...MELEE.map((m) => m.damage)),
};

function dps(d: FirearmDef): number {
  // 打完一匣（含換彈）的平均每秒傷害
  const t = d.magazine / d.fireRate + fullReloadTime(d, 0);
  return (d.damage * d.pellets * d.magazine) / t;
}

/** 操控：後座與散布越小越高（0..1） */
function control(d: FirearmDef): number {
  return Phaser.Math.Clamp(1 - (d.climbMax * 0.6 + d.bloomMax * 0.5 + d.spread * 0.6 + d.moveSpread * 0.3) / 16, 0.05, 1);
}

/**
 * 軍械庫（白天）：
 * - 陳列牆：每把武器在牆上有固定位置（所見即所得）。撿到的掛在原位；主角帶在身上或隊員拿走的，
 *   牆上那格就空著（只剩掛鉤和一塊比較乾淨的印子）；還沒撿到的只剩黑色剪影，選了會說在哪裡找得到。
 *   主角身上只有三格：主武器（長槍）、副武器（手槍）、近戰，畫在下方「身上」欄。
 *   武器不能買，只能去指定地點撿（見 src/data/weapons.ts 的 found）。
 * - 商店：只賣彈藥和物資。
 * 疊在白天介面上方；Esc 或右上角關閉。
 */
export class ArmoryScene extends Phaser.Scene {
  private onChange!: () => void;
  private tab: Tab = 'rack';
  private selected = 'm1911';
  private root!: Phaser.GameObjects.Container;
  private rects: (() => void)[] = [];
  /** 滑過牆上武器時在標題列顯示名稱 */
  private hoverName?: Phaser.GameObjects.Text;

  constructor() {
    super('Armory');
  }

  preload(): void {
    preloadAssetPacks(this, ['armoryDisplay'], '打開軍械庫…');
  }

  init(data: ArmoryData): void {
    this.onChange = data.onChange;
  }

  create(): void {
    this.rects = [];
    this.root = this.add.container(0, 0);
    // 一打開先選身上的第一把槍
    this.selected = carriedGuns(GameState.data.armory)[0] ?? GameState.data.armory.melee;
    this.input.keyboard?.on('keydown-ESC', this.close, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown-ESC', this.close, this);
      this.clear();
    });
    this.redraw();
  }

  private close(): void {
    AudioManager.ui('back');
    this.scene.stop();
  }

  private clear(): void {
    this.rects.forEach((fn) => fn());
    this.rects = [];
    this.root?.removeAll(true);
  }

  private changed(): void {
    GameState.save();
    this.onChange();
    this.redraw();
  }

  private redraw(): void {
    this.clear();
    const st = GameState.data;
    // 擋住後面的白天介面
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.55).setOrigin(0).setInteractive();
    this.root.add(dim);
    this.rects.push(registerUIRect({ x: 0, y: 0, w: GAME_WIDTH, h: GAME_HEIGHT }));
    this.root.add(uiPanel(this, PX, PY, PW, PH));

    this.text(PX + 10, PY + 7, '軍械庫', 11, '#f5d76e');
    const found = [...FIREARMS, ...MELEE].filter((w) => GameState.owns(w.id)).length;
    this.text(PX + 70, PY + 9, `廢料 ${st.scrap}　第 ${st.day} 天　收集 ${found}/${FIREARMS.length + MELEE.length}`, 8, '#e8e8e8');
    this.button(PX + PW - 30, PY + 4, 26, 20, '✕', true, () => this.close());
    this.hoverName = this.text(PX + 372, PY + 9, '', 8, '#ffd180');

    const tabs: [Tab, string][] = [
      ['rack', '陳列牆'],
      ['shop', '商店'],
    ];
    tabs.forEach(([t, label], i) => {
      this.button(PX + 236 + i * 64, PY + 4, 60, 20, label, true, () => {
        this.tab = t;
        this.redraw();
      }, this.tab === t ? 0x5a4a1a : 0x2a2f3a);
    });

    if (this.tab === 'rack') {
      this.drawRack();
      const w = getWeapon(this.selected) ?? FIREARMS[0];
      if (w.kind === 'firearm') this.gunDetail(w);
      else this.meleeDetail(w);
      this.drawCarry();
    } else this.drawShop();
  }

  // ── 陳列牆 ──────────────────────────────────────────

  private drawRack(): void {
    const g = this.add.graphics();
    this.root.add(g);
    // 洞洞板：木框、深色板面、整齊的小洞
    g.fillStyle(0x4a3524, 1).fillRect(RACK_X, RACK_Y, RACK_W, RACK_H);
    g.fillStyle(0x2b2f36, 1).fillRect(RACK_X + 4, RACK_Y + 4, RACK_W - 8, RACK_H - 8);
    g.fillStyle(0x1b1e23, 1);
    for (let y = RACK_Y + 9; y < RACK_Y + RACK_H - 6; y += 8) for (let x = RACK_X + 9; x < RACK_X + RACK_W - 6; x += 8) g.fillRect(x, y, 1, 1);
    // 頂燈
    g.fillStyle(0xf5d76e, 0.05).fillRect(RACK_X + 4, RACK_Y + 4, RACK_W - 8, 40);

    const inner = RACK_W - 16;
    const left = RACK_X + 8;
    const slotW = Math.floor((inner - (GUN_COLS - 1) * 6) / GUN_COLS);
    this.text(left, RACK_Y + 6, '長槍（主武器）', 7, '#b0bec5');
    FIREARMS.filter((d) => gunSlot(d) === 'primary').forEach((d, i) => {
      const x = left + (i % GUN_COLS) * (slotW + 6);
      const y = RACK_Y + 16 + Math.floor(i / GUN_COLS) * (GUN_SLOT_H + 1);
      this.hang(x, y, slotW, GUN_SLOT_H, d.id, d.name, false);
    });
    const primaries = FIREARMS.filter((d) => gunSlot(d) === 'primary').length;
    const by = RACK_Y + 16 + Math.ceil(primaries / GUN_COLS) * (GUN_SLOT_H + 1) + 4;
    // 下排的橫木：左邊手槍、右邊近戰（刀刃朝上直掛）
    g.fillStyle(0x4a3524, 1).fillRect(RACK_X + 4, by - 3, RACK_W - 8, 2);
    const bh = RACK_Y + RACK_H - 6 - (by + 10);
    const pistols = FIREARMS.filter((d) => gunSlot(d) === 'secondary');
    const pw = 46;
    this.text(left, by + 1, '手槍（副武器）', 7, '#b0bec5');
    pistols.forEach((d, i) => this.hang(left + i * (pw + 4), by + 10, pw, bh, d.id, d.name, false));
    const mx = left + pistols.length * (pw + 4) + 8;
    g.fillStyle(0x4a3524, 1).fillRect(mx - 6, by - 1, 2, RACK_Y + RACK_H - 4 - by);
    this.text(mx, by + 1, '近戰', 7, '#b0bec5');
    const mw = Math.floor((left + inner - mx - (MELEE.length - 1) * 4) / MELEE.length);
    MELEE.forEach((m, i) => this.hang(mx + i * (mw + 4), by + 10, mw, bh, m.id, m.name, true));
  }

  /**
   * 陳列牆上的一格（所見即所得，不寫狀態字）：
   * - 掛在牆上：兩根掛鉤＋武器＋影子
   * - 主角帶著或隊員拿走：只剩掛鉤和一塊比較乾淨的印子
   * - 還沒撿到：黑色剪影和問號
   * upright：近戰武器刀刃朝上直掛。
   */
  private hang(x: number, y: number, w: number, h: number, id: string, name: string, upright: boolean): void {
    const owned = GameState.owns(id);
    const away = owned && GameState.weaponHolder(id) !== null;
    const active = id === this.selected;
    const zone = this.add
      .rectangle(x, y, w, h, 0xffffff, active ? 0.08 : 0)
      .setOrigin(0)
      .setStrokeStyle(1, active ? 0xf5d76e : 0xffffff, active ? 0.8 : 0.05)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => {
      if (!active) zone.setFillStyle(0xffffff, 0.04);
      this.hoverName?.setText(owned ? name : '？？？');
    });
    zone.on('pointerout', () => {
      if (!active) zone.setFillStyle(0xffffff, 0);
      this.hoverName?.setText('');
    });
    zone.on('pointerdown', (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      AudioManager.ui('tap');
      this.time.delayedCall(0, () => {
        this.selected = id;
        this.redraw();
      });
    });
    this.root.add(zone);

    const art = artOf(this, id, 'disp');
    if (!art) return;
    const key = art.key;
    const tex = this.textures.getFrame(key); // 顯示尺寸（2 倍貼圖也是邏輯尺寸）
    const tw = upright ? tex.height : tex.width;
    const th = upright ? tex.width : tex.height;
    const s = Math.max(1, Math.min(art.maxScale, Math.floor((w - 6) / tw), Math.floor((h - 6) / th)));
    const cx = x + w / 2;
    const cy = y + h / 2 + 1;
    const angle = upright ? -90 : 0;
    const img = (dx: number, dy: number) => {
      const im = this.add.image(cx + dx, cy + dy, key).setScale(s).setAngle(angle);
      this.root.add(im);
      return im;
    };
    if (!owned) {
      img(0, 0).setTintFill(0x0e1014).setAlpha(0.9);
      this.text(cx, cy - 5, '？', 9, '#5a606b').setOrigin(0.5, 0);
      return;
    }
    // 掛鉤：長的東西掛兩根、直掛的掛一根
    const g = this.add.graphics();
    g.fillStyle(0x8d9097, 1);
    if (upright) g.fillRect(cx - 1, cy - (th * s) / 2 + 2, 2, 4);
    else {
      g.fillRect(cx - (tw * s) / 4, cy - (th * s) / 2 - 2, 2, 4);
      g.fillRect(cx + (tw * s) / 4, cy - (th * s) / 2 - 2, 2, 4);
    }
    if (away) {
      // 拿走了：洞洞板上留一塊比較乾淨的印子
      this.root.add(img(0, 0).setTintFill(0x5a6270).setAlpha(0.22));
      this.root.add(g);
      return;
    }
    img(1, 2).setTintFill(0x000000).setAlpha(0.4);
    this.root.add(g);
    img(0, 0);
  }

  /** 右側：展示大圖、名稱、說明 */
  private detailHeader(id: string, name: string, sub: string, desc: string): { x: number; y: number; w: number } {
    const x = PX + PW - DETAIL_W - 8;
    const w = DETAIL_W;
    this.root.add(this.add.rectangle(x - 6, PY + 28, w + 10, PH - 36, 0x13161d, 0.95).setOrigin(0).setStrokeStyle(1, 0xffffff, 0.08));
    let y = PY + 32;
    const owned = GameState.owns(id);
    y += this.showcase(x + w, y, id, w, !owned) + 6;
    const nm = this.text(x, y, name, 11, owned ? '#ffffff' : '#9aa0aa');
    this.text(x + nm.width + 6, y + 4, sub, 7, '#90a4ae');
    y += 17;
    const t = wrapCJK(this.text(x, y, desc, 8, owned ? '#c8c8c8' : '#8a9099').setLineSpacing(2), w);
    y += t.height + 6;
    return { x, y, w };
  }

  /** 星等：●●●○○，一眼看出強弱 */
  private pips(x: number, y: number, label: string, ratio: number): void {
    this.text(x, y, label, 7, '#b0bec5');
    const n = Math.max(1, Math.min(5, Math.round(Phaser.Math.Clamp(ratio, 0, 1) * 5)));
    const g = this.add.graphics();
    this.root.add(g);
    for (let i = 0; i < 5; i++) {
      g.fillStyle(i < n ? 0xf5d76e : 0x2e323c, 1).fillRect(x + 30 + i * 9, y + 2, 7, 6);
    }
  }

  /** 特性標籤：彩色小方塊，最多一行半 */
  private chips(x: number, y: number, w: number, list: [string, number][]): number {
    let cx = x;
    let cy = y;
    for (const [label, color] of list) {
      const t = pixelText(this, 0, 0, label, 7, '#ffffff');
      const cw = t.width + 8;
      if (cx + cw > x + w) {
        cx = x;
        cy += 14;
      }
      this.root.add(this.add.rectangle(cx, cy, cw, 12, color, 0.85).setOrigin(0));
      t.setPosition(cx + 4, cy + 1);
      this.root.add(t);
      cx += cw + 4;
    }
    return cy + 14;
  }

  /** 還沒撿到：按鈕位置改成「在哪裡撿得到」 */
  private whereHint(x: number, y: number, w: number, where: string): void {
    this.root.add(this.add.rectangle(x, y, w, 24, 0x1d2027, 1).setOrigin(0).setStrokeStyle(1, 0xffd180, 0.35));
    wrapCJK(this.text(x + 6, y + 3, `在「${where}」撿得到`, 7, '#ffd180'), w - 12);
  }

  private gunDetail(d: FirearmDef): void {
    const st = GameState.data;
    let { x, y, w } = this.detailHeader(d.id, d.name, `${SLOT_NAME[gunSlot(d)]}　${d.model}`, d.desc);
    this.pips(x, y, '威力', (d.damage * d.pellets) / MAX.dmg);
    this.pips(x + w / 2, y, '火力', dps(d) / MAX.dps);
    this.pips(x, y + 12, '射程', Math.min(d.range, d.falloffEnd) / MAX.range);
    this.pips(x + w / 2, y + 12, '好控', control(d));
    y += 28;
    const reserve = d.infiniteReserve && !st.armory.finitePistol ? '無限' : `${st.armory.ammo[d.ammo]}`;
    y = this.chips(x, y, w, gunTags(d));
    this.text(x, y + 2, `彈匣 ${d.magazine}　${AMMO[d.ammo].name}　備彈 ${reserve}`, 7, '#90a4ae');
    // 隊員版有類型火力上限（重武器折扣最深），配槍前先講清楚，免得巴雷特給隊員不如預期
    const cg = companionGunFor(d.id);
    const scale = cg.damageScale ?? 1;
    this.text(x, y + 14, `隊員使用：傷害 ×${scale.toFixed(2)}，持續火力上限 ${cg.dpsCap}/秒`, 7, scale < 0.6 ? '#ffcc80' : '#90a4ae');
    if (d.scope) this.text(x, y + 26, this.sys.game.device.input.touch ? '「瞄準」鍵開鏡，游標推到畫面邊緣看整張地圖' : 'Z 鍵開鏡，游標推到畫面邊緣看整張地圖', 7, '#ffd180');
    const by = PY + PH - 38;
    if (!GameState.owns(d.id)) {
      this.whereHint(x, by, w, d.found.where);
      return;
    }
    const a = st.armory;
    const slot = gunSlot(d);
    const carried = a.primary === d.id || a.secondary === d.id;
    const crewHolder = GameState.crewHolder(d.id);
    const current = a[slot] ? getFirearm(a[slot]!) : undefined;
    const last = carriedGuns(a).length <= 1;
    const label = carried
      ? last ? '身上至少要留一把槍' : '掛回牆上'
      : crewHolder ? `${crewHolder.name} 拿著，先到名冊收回`
      : current ? `帶上，換下 ${current.name}` : `帶上當${SLOT_NAME[slot]}`;
    this.button(x, by, w, 24, label, carried ? !last : !crewHolder, () => {
      if (carried) GameState.unequipGun(d.id);
      else GameState.equipGun(d.id);
      AudioManager.ui('confirm');
      this.changed();
    });
  }

  private meleeDetail(m: MeleeDef): void {
    const st = GameState.data;
    const swing = m.windup + m.active + m.recovery;
    let { x, y, w } = this.detailHeader(m.id, m.name, m.damageType === 'blunt' ? '鈍器' : '刀刃', m.desc);
    this.pips(x, y, '傷害', m.damage / MAX.melee);
    this.pips(x + w / 2, y, '出手', Phaser.Math.Clamp(1 - (swing - 0.25) / 0.9, 0.05, 1));
    this.pips(x, y + 12, '範圍', m.arc / 160);
    this.pips(x + w / 2, y + 12, '省力', 1 - m.stamina / 45);
    y += 28;
    y = this.chips(x, y, w, meleeTags(m));
    const touch = this.sys.game.device.input.touch;
    const how = m.charge
      ? touch ? '按住「近戰」蓄力、放開一閃；點一下是一般連段' : '按住右鍵／V／E 蓄力、放開一閃；點一下是一般連段'
      : touch ? '「近戰」鍵快揮，「持刀」切成近戰模式，按住連續揮' : '右鍵／V／E 快揮，4／X 切成近戰模式，按住連續揮';
    wrapCJK(this.text(x, y + 2, how, 7, '#90a4ae'), w);
    const by = PY + PH - 38;
    if (!GameState.owns(m.id)) {
      this.whereHint(x, by, w, m.found.where);
      return;
    }
    const eq = st.armory.melee === m.id;
    const holder = GameState.crewHolder(m.id);
    this.button(x, by, w, 24, eq ? '帶在身上（換一把才會掛回牆上）' : holder ? `${holder.name} 拿著，先到名冊收回` : `帶上，換下 ${MELEE.find((k) => k.id === st.armory.melee)?.name ?? '近戰'}`, !eq && !holder, () => {
      GameState.equipMelee(m.id);
      AudioManager.ui('confirm');
      this.changed();
    });
  }

  // ── 商店：只賣彈藥和物資 ─────────────────────────────

  private drawShop(): void {
    const st = GameState.data;
    const x = PX + 12;
    const colW = (PW - 36) / 2;
    this.text(x, PY + 32, '商店只賣彈藥和物資。武器要自己去找，撿到的會掛上陳列牆。', 8, '#90a4ae');
    this.text(x, PY + 46, '彈藥', 9, '#f5d76e');
    (Object.keys(AMMO) as AmmoType[]).forEach((t, i) => {
      const a = AMMO[t];
      const y = PY + 60 + i * 30;
      const have = st.armory.ammo[t];
      const users = FIREARMS.filter((d) => d.ammo === t && (!d.infiniteReserve || st.armory.finitePistol)).map((d) => (GameState.owns(d.id) ? d.name : '？？？'));
      this.root.add(this.add.rectangle(x, y, colW, 27, 0x1a1d24, 0.9).setOrigin(0));
      this.text(x + 6, y + 2, a.name, 8, '#ffffff');
      this.text(x + 6, y + 15, users.join('、'), 7, '#90a4ae');
      this.text(x + 110, y + 8, `${have}/${a.max}`, 8, have === 0 ? '#ff6b6b' : '#e8e8e8');
      const full = have >= a.max;
      const ok = !full && st.scrap >= a.price;
      this.button(x + colW - 104, y + 3, 100, 21, full ? '已滿' : `${a.box} 發　${a.price} 廢料`, ok, () => {
        if (GameState.buyAmmo(t) > 0) AudioManager.ui('confirm');
        this.changed();
      });
    });

    const sx = x + colW + 12;
    this.text(sx, PY + 46, '物資', 9, '#f5d76e');
    (Object.keys(SUPPLIES) as SupplyId[]).forEach((id, i) => {
      const s = SUPPLIES[id];
      const price = SUPPLY_PRICE[id];
      const y = PY + 60 + i * 44;
      const have = st.supplies[id];
      this.root.add(this.add.rectangle(sx, y, colW, 40, 0x1a1d24, 0.9).setOrigin(0));
      this.text(sx + 6, y + 3, `${s.name}　${have}/${GameState.supplyMax(s.id)}`, 8, '#ffffff');
      wrapCJK(this.text(sx + 6, y + 16, s.desc, 7, '#90a4ae'), colW - 118);
      const full = have >= GameState.supplyMax(s.id);
      const ok = !full && st.scrap >= price;
      this.button(sx + colW - 104, y + 9, 100, 21, full ? '已滿' : `買 1 個　${price} 廢料`, ok, () => {
        if (GameState.buySupply(id)) AudioManager.ui('confirm');
        this.changed();
      });
    });
  }

  /** 下方「身上」欄：主武器、副武器、近戰三格，畫出實際帶著的武器（點了選取） */
  private drawCarry(): void {
    const a = GameState.data.armory;
    const y = CARRY_Y;
    this.root.add(this.add.rectangle(RACK_X, y, RACK_W, CARRY_H, 0x15181e, 1).setOrigin(0).setStrokeStyle(1, 0xffffff, 0.08));
    this.text(RACK_X + 6, y + 4, '身上', 8, '#f5d76e');
    const slots: [string, string | null, number][] = [
      ['主武器', a.primary, 150],
      ['副武器', a.secondary, 66],
      ['近戰', a.melee, 98],
    ];
    let x = RACK_X + 36;
    for (const [label, id, w] of slots) {
      const h = CARRY_H - 8;
      const active = !!id && id === this.selected;
      const box = this.add
        .rectangle(x, y + 4, w, h, 0x0c0e12, 1)
        .setOrigin(0)
        .setStrokeStyle(1, active ? 0xf5d76e : 0x3a3f4a, active ? 0.9 : 1);
      this.root.add(box);
      this.text(x + 3, y + 5, label, 7, '#6f7782');
      const art = id ? artOf(this, id, 'disp') : null;
      if (id && art) {
        box.setInteractive({ useHandCursor: true }).on('pointerdown', (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation();
          AudioManager.ui('tap');
          this.time.delayedCall(0, () => {
            this.selected = id;
            this.redraw();
          });
        });
        const tex = this.textures.getFrame(art.key);
        // 身上欄比牆上格子小：展示圖放不下就退回小圖示
        const fits = tex.width <= w - 8 && tex.height <= h - 10;
        const key = fits ? art.key : `wpn_${id}_icon`;
        const fr = this.textures.getFrame(key);
        const s = fits ? 1 : Math.max(1, Math.min(2, Math.floor((w - 8) / fr.width), Math.floor((h - 12) / fr.height)));
        this.root.add(this.add.image(x + w / 2 + 1, y + 4 + h / 2 + 5, key).setScale(s).setTintFill(0x000000).setAlpha(0.4));
        this.root.add(this.add.image(x + w / 2, y + 4 + h / 2 + 3, key).setScale(s));
      } else {
        this.text(x + w / 2, y + 4 + h / 2, '空', 8, '#3f4550').setOrigin(0.5);
      }
      x += w + 6;
    }
  }

  // ── 小元件 ────────────────────────────────────────────

  /**
   * 詳細頁右上的展示框：深色泡棉襯底＋洞洞板，武器大圖、底下有影子（右上角對齊 x, y）。回傳框高。
   * silhouette：還沒撿到，只畫黑色剪影。
   */
  private showcase(x: number, y: number, id: string, boxW: number, silhouette: boolean): number {
    const art = artOf(this, id, 'big');
    if (!art) return 44;
    const key = art.key;
    const tex = this.textures.getFrame(key); // 顯示尺寸（2 倍貼圖也是邏輯尺寸）
    const s = Math.max(1, Math.min(art.maxScale, Math.floor((boxW - 16) / tex.width), Math.floor(30 / tex.height)));
    const w = boxW;
    const h = Math.max(44, tex.height * s + 12);
    const left = x - w;
    const g = this.add.graphics();
    this.root.add(g);
    g.fillStyle(0x3a3e46, 1).fillRect(left, y, w, h);
    g.fillStyle(0x2a2e36, 1).fillRect(left + 3, y + 3, w - 6, h - 6);
    g.fillStyle(0x1c1e24, 1);
    for (let yy = y + 6; yy < y + h - 4; yy += 6) for (let xx = left + 6; xx < x - 4; xx += 6) g.fillRect(xx, yy, 1, 1);
    g.lineStyle(1, 0xf5d76e, 0.35).strokeRect(left + 0.5, y + 0.5, w - 1, h - 1);
    // 頂燈打下來的光
    g.fillStyle(0xf5d76e, 0.05).fillRect(left + 3, y + 3, w - 6, Math.round(h / 3));
    const cx = left + w / 2;
    const cy = y + h / 2;
    if (silhouette) {
      this.root.add(this.add.image(cx, cy, key).setScale(s).setTintFill(0x0e1014));
      return h;
    }
    this.root.add(this.add.image(cx + 2, cy + 3, key).setScale(s).setTintFill(0x000000).setAlpha(0.45));
    this.root.add(this.add.image(cx, cy, key).setScale(s));
    return h;
  }

  private text(x: number, y: number, s: string, size: number, color: string): Phaser.GameObjects.Text {
    const t = pixelText(this, x, y, s, size, color);
    this.root.add(t);
    return t;
  }

  private button(x: number, y: number, w: number, h: number, label: string, enabled: boolean, onPress: () => void, fill?: number): void {
    // 動作會重建整個面板：uiButton 會等這次點擊處理完再做
    this.root.add(uiButton(this, x, y, w, h, label, onPress, { enabled, fill }));
  }
}
