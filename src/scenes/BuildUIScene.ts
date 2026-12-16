import Phaser from 'phaser';
import { uiButton, uiPanel } from '../explore/ui';
import { PAL } from '../ui/theme';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { BARRICADE_LEVELS, BUILDINGS, ECONOMY, LAMP, SPIKES, TURRET, type BuildingKind } from '../data/buildings';
import type { BuildMode } from '../build/BuildMode';
import type { Quote } from '../build/Outpost';
import { registerUIRect } from '../input/InputManager';
import { GameState } from '../state/GameState';
import { barricadeFloors, getOutpostMap } from '../data/scenery';
import { ensureCrewTexture } from '../art/CrewArt';
import { COMPANION_ROLES, MAX_DEPLOYED, deployedCrew } from '../data/companions';
import { ATTRS, TRAIT_BY_ID } from '../data/crewTraits';
import { BACKGROUND_BY_ID, BODIES, PROF_NAMES, profSummary } from '../data/crewBody';
import { crewStats } from '../data/crewLoadout';
import { getWeapon } from '../data/weapons';
import { pixelText } from '../utils/text';
import { EXPLORE_TIME, getZone } from '../data/explore';
import { crewReady } from '../data/companions';
import type { ArmoryData } from './ArmoryScene';
import { installPause } from './PauseScene';

export interface BuildUIData {
  mode: BuildMode;
  onStartNight: () => void;
  /** 打開城市地圖出門探索 */
  onExplore: () => void;
}

const PANEL_X = 150;
const PANEL_Y = 34;
const PANEL_W = 340;

/**
 * 白天布置的介面：左上一行天數與資源，左下出發探索／軍械庫／隊伍，右下「開始夜晚」，
 * 選到槽位／路障／外牆時在天空區域跳出操作面板。
 * 面板放在天空那一塊，不會蓋住地面上的槽位。
 */
export class BuildUIScene extends Phaser.Scene {
  private mode!: BuildMode;
  private onStartNight!: () => void;
  private onExplore!: () => void;
  private scrapText!: Phaser.GameObjects.Text;
  private panel!: Phaser.GameObjects.Container;
  private hint!: Phaser.GameObjects.Text;
  private objective?: Phaser.GameObjects.Text;
  /** 操作提示（只有第一次進布置顯示，旗標存檔；序章結束就第 2 天，不能看天數） */
  private hintOn = true;
  private drawInfoPlate: () => void = () => {};
  private panelRects: (() => void)[] = [];
  private fixedRects: (() => void)[] = [];
  /** 隊伍名冊面板是否打開 */
  private rosterOpen = false;
  private rosterPage = 0;
  /** 換武器失敗時的提示 */
  private rosterNote = '';

  constructor() {
    super('BuildUI');
  }

  init(data: BuildUIData): void {
    this.mode = data.mode;
    this.onStartNight = data.onStartNight;
    this.onExplore = data.onExplore;
  }

  create(): void {
    this.panelRects = [];
    this.fixedRects = [];
    const touch = this.sys.game.device.input.touch;

    // 不再鋪滿版頂端列：左上一行天數與資源，左下三個入口，右下一個主要動作
    const H = GAME_HEIGHT;
    const plate = this.add.graphics().setDepth(99);
    pixelText(this, 10, 5, `第 ${GameState.data.day} 天・白天`, 9, '#f5d76e');
    this.scrapText = pixelText(this, 96, 5, '', 9, '#e8e8e8');
    this.drawInfoPlate = () => {
      const w = 96 + this.scrapText.width + 10;
      plate.clear().fillStyle(0x0c0d10, 0.6).fillRect(4, 3, w, 18);
      this.fixedRects.forEach((fn) => fn());
      this.fixedRects = [registerUIRect({ x: 4, y: 3, w, h: 18 }), ...bottomRects.map((r) => registerUIRect(r))];
    };

    const bottomRects: { x: number; y: number; w: number; h: number }[] = [];
    const bottom = (x: number, y: number, w: number, h: number, label: string, enabled: boolean, fn: () => void, fill?: number) => {
      this.button(x, y, w, h, label, enabled, fn, fill);
      bottomRects.push({ x, y, w, h });
    };
    bottom(GAME_WIDTH - 112, H - 30, 106, 24, '開始夜晚 ▶', true, () => this.onStartNight(), 0x7a2a22);
    // 白天出發：回到路線圖（今天還有時間、還沒決定在這裡過夜才能出發）
    const route = GameState.data.route;
    const left = route ? (GameState.data.dayTime > 0 ? route.hours : 0) : GameState.data.dayTime;
    const label = route ? (left > 0 ? `出發（剩 ${route.hours} 小時）` : '今晚在此過夜') : `出發探索 ${'●'.repeat(left)}${'○'.repeat(Math.max(0, EXPLORE_TIME.slotsPerDay - left))}`;
    bottom(6, H - 21, 112, 18, label, left > 0, () => this.onExplore(), 0x2a3a5a);
    // 軍械庫：陳列牆配置上場武器、商店買彈藥和物資
    bottom(122, H - 21, 56, 18, '軍械庫', true, () => this.openArmory(), 0x3a4a2a);
    bottom(182, H - 21, 56, 18, `隊伍 ${GameState.data.crew.length}`, true, () => this.toggleRoster());

    // 操作提示只在第一次進布置出現；看過就記旗標存檔，之後不再跳
    // 提示排在主線目標（y 23）下一行置中，不與目標文字同行重疊
    this.hint = pixelText(
      this,
      GAME_WIDTH / 2,
      40,
      touch ? '點地上的槽位建造　點路障或外牆修理／強化' : '點地上的槽位建造　點路障或外牆修理／強化　右鍵或 Esc 取消　Enter 開始夜晚',
      8,
      '#c8c8c8',
    ).setOrigin(0.5, 0);
    this.hintOn = !GameState.data.flags.buildSeen;
    if (this.hintOn) {
      GameState.data.flags.buildSeen = true;
      GameState.save();
    }
    this.hint.setStroke('#000000', 3);
    this.tweens.add({ targets: this.hint, alpha: 0.4, duration: 900, yoyo: true, repeat: 4 });
    // 看一下就收起來，不一直壓在二樓陽台、天空的槽位上
    this.time.delayedCall(9000, () => {
      this.hintOn = false;
      this.tweens.add({ targets: this.hint, alpha: 0, duration: 500 });
    });
    // 主線目標：左上那一行下面
    const ch = GameState.chapter;
    if (ch) {
      const zn = getZone(ch.zone)?.name ?? '';
      const goal = GameState.chapterReady() ? `★ ${ch.title}：${ch.objective}（${zn}）` : `★ ${ch.title}　第 ${ch.minDay} 天開始`;
      this.objective = pixelText(this, 10, 23, goal, 7, '#f5d76e').setStroke('#000000', 3);
    }

    this.panel = this.add.container(0, 0);
    this.mode.events.on('changed', this.refresh, this);
    // 共用暫停：軍械庫開著時 Esc 先關軍械庫、選著槽位時 Esc 先取消選擇
    installPause(this, {
      mode: 'build',
      title: '白天布置',
      alsoPause: ['Defense'],
      canPause: () => !this.scene.isActive('Armory') && !this.scene.isActive('Comic') && !this.mode.selection && !this.rosterOpen,
    });
    this.input.keyboard?.on('keydown-ENTER', this.onStartNight);
    this.refresh();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.mode.events.off('changed', this.refresh, this);
      this.input.keyboard?.off('keydown-ENTER', this.onStartNight);
      this.clearPanel();
      this.fixedRects.forEach((fn) => fn());
      this.scene.stop('Armory');
    });
  }

  private openArmory(): void {
    if (this.scene.isActive('Armory')) return;
    const data: ArmoryData = { onChange: () => this.mode.events.emit('changed') };
    this.scene.launch('Armory', data);
    this.scene.bringToTop('Armory');
  }

  private refresh(): void {
    const s = GameState.data.supplies;
    this.scrapText.setText(`廢料 ${GameState.data.scrap}　醫療 ${s.medkit}`);
    this.drawInfoPlate();
    this.clearPanel();
    const sel = this.mode.selection;
    if (sel) this.rosterOpen = false;
    this.hint.setVisible(this.hintOn && !sel && !this.rosterOpen);
    this.objective?.setVisible(!sel && !this.rosterOpen);
    if (!sel) {
      if (this.rosterOpen) this.showRoster();
      return;
    }
    const out = this.mode.outpost;

    if (sel.type === 'slot') {
      const slot = out.slot(sel.id)!;
      const b = out.buildings.get(sel.id);
      if (!b) {
        const rows = slot.kinds.length;
        this.frame(28 + rows * 28);
        this.text(PANEL_X + 10, PANEL_Y + 7, '空槽位：選擇要蓋的建築', 9, '#f5d76e');
        slot.kinds.forEach((k: BuildingKind, i) => {
          const def = BUILDINGS[k];
          const q = out.buildQuote(sel.id, k);
          const y = PANEL_Y + 26 + i * 28;
          this.addButton(PANEL_X + 8, y, PANEL_W - 16, 24, '', this.affordable(q), () => this.mode.build(k));
          this.text(PANEL_X + 16, y + 6, def.name, 8, '#ffffff');
          this.text(PANEL_X + 84, y + 6, def.desc, 8, '#c8c8c8');
          this.text(PANEL_X + PANEL_W - 16, y + 6, `${def.cost}`, 8, this.affordable(q) ? '#f5d76e' : '#ff6b6b').setOrigin(1, 0);
        });
        return;
      }
      const def = BUILDINGS[b.kind];
      this.frame(90);
      this.text(PANEL_X + 10, PANEL_Y + 7, `${def.name}　Lv${b.level}${b.level >= def.maxLevel ? '（滿級）' : ''}`, 9, '#f5d76e');
      const status = b.canBreak ? `耐久 ${Math.ceil(b.hp)} / ${b.maxHp}${b.working ? '' : '　已損壞，夜裡不會生效'}` : '不會被破壞';
      this.text(PANEL_X + 10, PANEL_Y + 23, status, 8, b.working ? '#c8c8c8' : '#ff8a80');
      this.text(PANEL_X + 10, PANEL_Y + 38, this.effectLine(b.kind, b.level), 8, '#9ad17a');
      const up = out.upgradeQuote(sel.id);
      const rep = out.repairQuote(sel.id);
      const bw = (PANEL_W - 16 - 8 * 2) / 3;
      const by = PANEL_Y + 58;
      this.actionButton(PANEL_X + 8, by, bw, '升級', up, () => this.mode.upgrade());
      this.actionButton(PANEL_X + 8 + (bw + 8), by, bw, '修理', rep, () => this.mode.repair());
      this.addButton(PANEL_X + 8 + (bw + 8) * 2, by, bw, 24, `拆除 +${out.refund(sel.id)}（80%）`, true, () => this.mode.demolish());
      return;
    }

    if (sel.type === 'barricade') {
      const lv = GameState.data.barricadeLevel;
      const side = sel.side ?? 1;
      const bar = out.barricadeOf(side);
      // 多樓層據點：照那道路障所在的樓層命名
      const omap = getOutpostMap(GameState.data.outpostMap);
      const floorLv = omap.floors?.levels[barricadeFloors(omap)[side < 0 ? 1 : 0]];
      const label = floorLv ? `${floorLv.name} 路障` : out.barricadeL ? (side < 0 ? '左側路障' : '右側路障') : '主路障';
      this.frame(74);
      this.text(PANEL_X + 10, PANEL_Y + 7, `${label}　Lv${lv}${lv >= BARRICADE_LEVELS.length ? '（滿級）' : ''}`, 9, '#f5d76e');
      const nextMax = lv < BARRICADE_LEVELS.length ? `　強化後上限 ${BARRICADE_LEVELS[lv].maxHp}` : '';
      this.text(PANEL_X + 10, PANEL_Y + 24, `耐久 ${bar.hp} / ${bar.maxHp}${nextMax}${bar.alive ? '' : '　已倒塌！'}`, 8, bar.alive ? '#c8c8c8' : '#ff8a80');
      const bw = (PANEL_W - 16 - 8) / 2;
      const by = PANEL_Y + 42;
      this.actionButton(PANEL_X + 8, by, bw, '強化', out.barricadeUpgradeQuote(), () => this.mode.upgrade());
      this.actionButton(PANEL_X + 16 + bw, by, bw, '修理', out.barricadeRepairQuote(side), () => this.mode.repair(), true);
      return;
    }

    // 外牆
    const st = GameState.data;
    this.frame(74);
    this.text(PANEL_X + 10, PANEL_Y + 7, out.barricadeL ? '小店門面' : '據點外牆', 9, '#f5d76e');
    this.text(PANEL_X + 10, PANEL_Y + 24, `耐久 ${st.baseHp} / ${st.baseMaxHp}　歸零霧屍就會湧進來`, 8, '#c8c8c8');
    this.actionButton(PANEL_X + 8, PANEL_Y + 42, PANEL_W - 16, '修理', out.wallRepairQuote(), () => this.mode.repair(), true);
  }

  private toggleRoster(): void {
    this.rosterOpen = !this.rosterOpen;
    // 打開名冊時取消槽位選取（select 會觸發 refresh）
    if (this.rosterOpen && this.mode.selection) this.mode.select(null);
    else this.refresh();
  }

  /**
   * 隊伍名冊：每人一格，顯示換裝後的樣子、職業、特質與五項屬性。
   * 前 MAX_DEPLOYED 位會出戰。
   */
  private showRoster(): void {
    const crew = GameState.data.crew;
    const cols = 2;
    const perPage = 6;
    const cellH = 72;
    const pages = Math.max(1, Math.ceil(crew.length / perPage));
    this.rosterPage = Math.min(this.rosterPage, pages - 1);
    const list = crew.slice(this.rosterPage * perPage, (this.rosterPage + 1) * perPage);
    const rows = Math.max(1, Math.ceil(list.length / cols));
    const x0 = 20;
    const w = GAME_WIDTH - 40;
    const cw = (w - 24) / cols;
    const h = 26 + rows * (cellH + 4);
    const bg = uiPanel(this, x0, PANEL_Y, w, h);
    this.panel.add(bg);
    this.panelRects.push(registerUIRect({ x: x0, y: PANEL_Y, w, h }));
    GameState.normalizeDeploy();
    const nDeployed = deployedCrew(crew).length;
    this.text(x0 + 10, PANEL_Y + 7, `隊伍名冊　出戰 ${nDeployed}/${MAX_DEPLOYED}　點右上切換出戰／待命，點武器列換武器（一把只能一人拿）`, 9, '#f5d76e');
    if (pages > 1) {
      this.addButton(x0 + w - 70, PANEL_Y + 4, 28, 16, '◀', this.rosterPage > 0, () => {
        this.rosterPage--;
        this.refresh();
      });
      this.addButton(x0 + w - 38, PANEL_Y + 4, 28, 16, '▶', this.rosterPage < pages - 1, () => {
        this.rosterPage++;
        this.refresh();
      });
    }
    if (crew.length === 0) {
      this.text(x0 + 10, PANEL_Y + 26, '現在只有你一個人。出門探索、推進主線，就能找到願意跟你走的倖存者。', 8, '#b0bec5');
      return;
    }
    const deployedList = deployedCrew(crew);
    list.forEach((m, i) => {
      const cx = x0 + 8 + (i % cols) * (cw + 8);
      const cy = PANEL_Y + 24 + Math.floor(i / cols) * (cellH + 4);
      this.panel.add(this.add.graphics().fillStyle(PAL.ink, 1).fillRect(cx, cy, cw, cellH).fillStyle(0x221e1a, 0.95).fillRect(cx + 1, cy + 1, cw - 2, cellH - 2).fillStyle(PAL.frameLo, 1).fillRect(cx + 1, cy + 1, cw - 2, 1));
      // 半身像：切出頭到腰，對齊到格子左上
      const key = ensureCrewTexture(this, m) ?? 'player';
      const img = this.add.image(cx - 10, cy + 6, key, 0).setOrigin(0, 0).setCrop(12, 4, 40, 50);
      if (key === 'player') img.setTint(COMPANION_ROLES[m.role].tint);
      this.panel.add(img);
      const isReady = crewReady(m);
      const deployed = deployedList.includes(m);
      const tx0 = cx + 44;
      const nm = this.text(tx0, cy + 3, m.name, 9, '#ffffff');
      this.text(tx0 + nm.width + 6, cy + 4, COMPANION_ROLES[m.role].title, 8, '#cfd8dc');
      // 出戰／待命切換（負傷的不能上場）
      const tag = !isReady ? `負傷 ${m.injuredDays} 天` : deployed ? '★ 出戰' : '待命';
      this.toggleButton(cx + cw - 52, cy + 3, 46, 13, tag, isReady, deployed, () => {
        const res = GameState.setDeployed(m.id, !deployed);
        this.rosterNote = res.ok ? '' : res.reason ?? '';
        GameState.save();
        this.refresh();
      });
      // 體格・出身・擅長
      const body = BODIES[m.body] ?? BODIES.average;
      const bgDef = BACKGROUND_BY_ID[m.background];
      const good = m.prof ? profSummary(m.prof) : '';
      this.text(tx0, cy + 17, `${body.name}・${bgDef?.name ?? '倖存者'}${good ? `　擅長 ${good}` : ''}`, 8, '#cfd8dc');
      const traits = m.traits.map((t) => TRAIT_BY_ID[t]).filter(Boolean);
      let tx = tx0;
      for (const t of traits) {
        const tt = this.text(tx, cy + 30, t.name, 8, t.kind === 'perk' ? '#a5d6a7' : '#ef9a9a');
        tx += tt.width + 6;
      }
      const st = crewStats(m);
      const attrs = ATTRS.map((a) => `${a.name[0]}${m.attrs[a.key]}`).join(' ');
      this.text(tx0, cy + 42, `${attrs}　血 ${st.maxHp}　速 ${Math.round(st.speed)}`, 8, '#b0bec5');
      // 武器列：點一下換下一把能用的
      const wname = this.weaponLabel(m.weaponId, st.weaponId, st.sidearm, !!st.melee);
      const label = `武器：${wname}・${PROF_NAMES[st.proficiency] ?? ''}`;
      this.addButton(tx0, cy + 55, cw - 50, 14, '', true, () => this.cycleCrewWeapon(m.id));
      this.text(tx0 + 4, cy + 56, label, 8, st.sidearm ? '#90a4ae' : '#ffe082');
    });
    if (this.rosterNote) this.text(x0 + 10, PANEL_Y + h + 4, this.rosterNote, 8, '#ff8a80');
  }

  /** 名冊的出戰開關：出戰時亮黃色 */
  private toggleButton(x: number, y: number, w: number, h: number, label: string, enabled: boolean, on: boolean, onPress: () => void): void {
    const objs = this.button(x, y, w, h, '', enabled, onPress, on ? 0x5a4a14 : undefined, on ? PAL.amber : undefined);
    this.panel.add(objs);
    this.text(x + w / 2, y + h / 2, label, 8, !enabled ? '#ef9a9a' : on ? '#f5d76e' : '#90a4ae').setOrigin(0.5);
  }

  private weaponLabel(assigned: string | undefined, actual: string, sidearm: boolean, melee: boolean): string {
    if (sidearm) return '隨身手槍';
    if (!assigned && melee) return '隨身小刀';
    return getWeapon(actual)?.name ?? actual;
  }

  /** 換下一把：隨身 → 能用的武器依序 → 回到隨身 */
  private cycleCrewWeapon(crewId: string): void {
    const m = GameState.data.crew.find((c) => c.id === crewId);
    if (!m) return;
    const options: (string | null)[] = [null, ...GameState.wieldableFor(crewId)];
    let i = options.indexOf(m.weaponId ?? null);
    this.rosterNote = '';
    // 往後找一把配得上的（主角最後一把槍之類的會被拒絕，跳過）
    for (let n = 0; n < options.length; n++) {
      i = (i + 1) % options.length;
      const res = GameState.assignWeapon(crewId, options[i]);
      if (res.ok) break;
      this.rosterNote = res.reason ?? '';
    }
    GameState.save();
    this.refresh();
  }

  private effectLine(kind: BuildingKind, level: number): string {
    const i = level - 1;
    switch (kind) {
      case 'sandbag':
        return '擋住同一排的霧屍';
      case 'spikes':
        return `每 ${SPIKES.interval} 秒刺 ${SPIKES.damage[i]}　減速 ${Math.round((1 - SPIKES.slow[i]) * 100)}%（疊加遞減）　刺中越多壞越快`;
      case 'lamp':
        return `光圈 ${LAMP.radius[i]}　減速 ${Math.round((1 - LAMP.slow[i]) * 100)}%（疊加遞減）　維護 ${ECONOMY.upkeep.lampPerLevel * level}/晚`;
      case 'turret':
        return `傷害 ${TURRET.damage[i]}　每 ${TURRET.interval[i]} 秒一發　射程 ${TURRET.range[i]}　維護 ${ECONOMY.upkeep.turretPerLevel * level}/晚`;
    }
  }

  private affordable(q: Quote): boolean {
    return !q.blocked && q.cost > 0 && GameState.data.scrap >= q.cost;
  }

  /** 升級／修理按鈕；partial 代表錢不夠也能修一部分 */
  private actionButton(x: number, y: number, w: number, label: string, q: Quote, onPress: () => void, partial = false): void {
    if (q.blocked) {
      this.addButton(x, y, w, 24, `${label}（${q.blocked}）`, false, onPress);
      return;
    }
    const ok = partial ? GameState.data.scrap > 0 : this.affordable(q);
    this.addButton(x, y, w, 24, `${label}  ${q.cost}`, ok, onPress);
  }

  private frame(h: number): void {
    const bg = uiPanel(this, PANEL_X, PANEL_Y, PANEL_W, h);
    this.panel.add(bg);
    this.panelRects.push(registerUIRect({ x: PANEL_X, y: PANEL_Y, w: PANEL_W, h }));
  }

  private text(x: number, y: number, s: string, size: number, color: string): Phaser.GameObjects.Text {
    const t = pixelText(this, x, y, s, size, color);
    this.panel.add(t);
    return t;
  }

  private addButton(x: number, y: number, w: number, h: number, label: string, enabled: boolean, onPress: () => void): void {
    const objs = this.button(x, y, w, h, label, enabled, onPress);
    this.panel.add(objs);
  }

  private button(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    enabled: boolean,
    onPress: () => void,
    fill?: number,
    accent?: number,
  ): Phaser.GameObjects.GameObject[] {
    // 等這次點擊處理完再動作（uiButton 內部已延後一幀）：動作會重建面板
    return uiButton(this, x, y, w, h, label, onPress, { enabled, fill, accent });
  }

  private clearPanel(): void {
    this.panelRects.forEach((fn) => fn());
    this.panelRects = [];
    this.panel?.removeAll(true);
  }
}
