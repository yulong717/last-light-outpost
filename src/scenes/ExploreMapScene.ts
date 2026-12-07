import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { AudioManager } from '../audio/AudioManager';
import { ensureCrewTexture } from '../art/CrewArt';
import { ensureZoneIcons, ZONE_ICON_KEY, zoneIconFrame } from '../art/MapArt';
import { ensureWorldMap } from '../art/WorldMapArt';
import { COMPANION_ROLES, crewReady, type CrewMember } from '../data/companions';
import { EXPLORE_TIME, INTEL, SUPPLIES, getZone, type SpotDef, type SupplyId } from '../data/explore';
import {
  DAY_HOURS,
  ROUTE_EDGES,
  ROUTE_NODES,
  STAGES,
  WORLD_H,
  WORLD_W,
  canExplore,
  clockText,
  edgePath,
  exploreHours,
  getNode,
  heroStartNode,
  nodeArt,
  nearestOutpost,
  travelHours,
  type RouteNode,
} from '../data/route';
import { getOutpostMap } from '../data/scenery';
import { Expedition, describeLoot } from '../explore/Expedition';
import { stars, uiButton, uiPanel, uiTopBar } from '../explore/ui';
import { GameState } from '../state/GameState';
import { pixelText } from '../utils/text';
import { RENDER_SCALE, addUiCamera, setViewZoom, toLogical } from '../render/RenderScale';
import type { DefenseSceneData } from './DefenseScene';

const MAP_X = 8;
const MAP_Y = 32;
const MAP_W = 392;
const MAP_H = 320;
const PANEL_X = 408;
const PANEL_W = GAME_WIDTH - PANEL_X - 8;
/** 地圖放大倍率：畫面只看得到目前這一段附近，可以拖曳看其他地方 */
const ZOOM = 2;
/** 世界裡的文字：抵銷放大倍率，維持原本字級 */
const WT = 1 / ZOOM;
/** 小地圖 */
const MINI_S = 0.1;
const MINI_W = WORLD_W * MINI_S;
const MINI_H = WORLD_H * MINI_S;
const MINI_X = MAP_X + MAP_W - MINI_W - 6;
const MINI_Y = MAP_Y + MAP_H - MINI_H - 6;

export interface ExploreMapData {
  /** 剛逃出學校：還沒有據點可回（序章結束時帶入） */
  forced?: boolean;
}

/** 這一區還沒搜過、有特殊物品的搜刮點 */
function pendingSpecials(zoneId: string): SpotDef[] {
  const z = getZone(zoneId);
  if (!z) return [];
  const done = GameState.exploredSpots(zoneId);
  return z.spots.filter((s) => s.special && !done.includes(s.id));
}

/**
 * 路線圖：主角帶著隊伍沿路線移動，一邊搜刮、一邊找能過夜的據點。
 * 城市分成 7 段（STAGE），畫面放大鎖定在目前這一段，可以拖曳或點右下的小地圖看別段；
 * 還沒開放的段蓋著霧。上方是今天的時間條（08:00～18:00）。
 * 資料在 src/data/route.ts，說明見 docs/ROUTE.md。
 *
 * 兩台攝影機：主攝影機只拍地圖（視窗限在左邊的地圖框），ui 攝影機拍其他所有東西、疊在上面。
 * 建地圖時 building = true，那段時間建的物件都只給主攝影機看。
 */
export class ExploreMapScene extends Phaser.Scene {
  private selected: RouteNode | null = null;
  private squad: string[] = [];
  private panel!: Phaser.GameObjects.Container;
  private markers = new Map<string, Phaser.GameObjects.Container>();
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private building = false;
  private miniView!: Phaser.GameObjects.Rectangle;
  /** 拖曳中：按下時的指標位置與當時畫面中心 */
  private drag: { x: number; y: number; sx: number; sy: number; moved: boolean } | null = null;

  constructor() {
    super('ExploreMap');
  }

  create(): void {
    this.selected = null;
    this.squad = [];
    this.markers.clear();
    this.drag = null;
    AudioManager.setMood('menu');
    const st = GameState.data;
    if (!st.route) {
      const start = heroStartNode(st.hero);
      st.route = { node: start, hours: DAY_HOURS, lastOutpost: getNode(start)?.kind === 'outpost' ? start : undefined };
    }
    // 預設帶上能出戰的前兩位
    this.squad = st.crew.filter((c) => crewReady(c) && !c.standby).slice(0, EXPLORE_TIME.maxSquad).map((c) => c.id);

    this.setupCameras();
    this.building = true;
    this.drawWorld();
    this.building = false;

    this.drawFrame();
    this.drawTopBar();
    this.drawStageBanner();
    this.drawMinimap();
    this.panel = this.add.container(0, 0).setDepth(100);
    this.selected = getNode(st.route.node) ?? null;
    this.refresh();
    this.setupDrag();
    const here = getNode(st.route.node)!;
    if (!st.stagesSeen.includes(here.stage)) this.stageTitle(here.stage);
    else if (st.route.hours <= 0) this.time.delayedCall(400, () => this.nightfall());
  }

  update(): void {
    const cam = this.cameras.main;
    this.miniView?.setPosition(MINI_X + cam.worldView.x * MINI_S, MINI_Y + cam.worldView.y * MINI_S).setSize(cam.worldView.width * MINI_S, cam.worldView.height * MINI_S);
  }

  private get route() {
    return GameState.data.route!;
  }

  private get hereNode(): RouteNode {
    return getNode(this.route.node)!;
  }

  // ── 攝影機與拖曳 ──

  private setupCameras(): void {
    // ui 攝影機要在主攝影機改視窗之前建（它照主攝影機的大小建）
    this.uiCam = addUiCamera(this);
    const cam = this.cameras.main;
    const R = RENDER_SCALE;
    cam.setViewport(MAP_X * R, MAP_Y * R, MAP_W * R, MAP_H * R).setBounds(0, 0, WORLD_W, WORLD_H).setBackgroundColor(0x111318);
    setViewZoom(cam, ZOOM);
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, (o: Phaser.GameObjects.GameObject) => {
      if (this.building) this.uiCam.ignore(o);
      else cam.ignore(o);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE));
    this.centerOn(this.hereNode.x, this.hereNode.y);
  }

  private centerOn(x: number, y: number, pan = false): void {
    const cam = this.cameras.main;
    if (pan) cam.pan(x, y, 350, 'Sine.easeInOut');
    // 加一點零頭：高解析度鏡頭用「scrollX 有沒有變」判斷外部改過捲動，
    // 剛好算出和上一幀同一個整數時會被當成沒改（例如 Phaser 版 scrollX 正好是 0）
    else cam.centerOn(x + 0.001, y + 0.001);
  }

  private inMap(ptr: Phaser.Input.Pointer): boolean {
    const p = toLogical(ptr.x, ptr.y);
    return p.x >= MAP_X && p.x < MAP_X + MAP_W && p.y >= MAP_Y && p.y < MAP_Y + MAP_H && !this.inMini(ptr);
  }

  private inMini(ptr: Phaser.Input.Pointer): boolean {
    const p = toLogical(ptr.x, ptr.y);
    return p.x >= MINI_X && p.x < MINI_X + MINI_W && p.y >= MINI_Y && p.y < MINI_Y + MINI_H;
  }

  private setupDrag(): void {
    const cam = this.cameras.main;
    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      const p = toLogical(ptr.x, ptr.y);
      if (this.inMini(ptr)) {
        this.centerOn((p.x - MINI_X) / MINI_S, (p.y - MINI_Y) / MINI_S, true);
        return;
      }
      if (this.inMap(ptr)) this.drag = { x: p.x, y: p.y, sx: cam.worldView.centerX, sy: cam.worldView.centerY, moved: false };
    });
    this.input.on('pointermove', (ptr: Phaser.Input.Pointer) => {
      const d = this.drag;
      if (!d || !ptr.isDown) return;
      const p = toLogical(ptr.x, ptr.y);
      if (Math.abs(p.x - d.x) + Math.abs(p.y - d.y) > 4) d.moved = true;
      // centerOn 走 Phaser 的捲動（scrollX 被高解析度鏡頭換算過，不能直接拿來 setScroll）
      if (d.moved) this.centerOn(d.sx - (p.x - d.x) / ZOOM, d.sy - (p.y - d.y) / ZOOM);
    });
    this.input.on('pointerup', () => this.time.delayedCall(0, () => (this.drag = null)));
  }

  private fadeOut(then: () => void): void {
    this.uiCam.fadeOut(300, 0, 0, 0);
    this.cameras.main.fadeOut(300, 0, 0, 0);
    this.uiCam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, then);
  }

  // ── 上方：天數、時間條、用品 ──

  /** 地圖框以外的底色（不能整片鋪，會蓋住地圖） */
  private drawFrame(): void {
    const c = 0x111318;
    this.add.rectangle(0, 0, GAME_WIDTH, MAP_Y, c).setOrigin(0);
    this.add.rectangle(0, MAP_Y + MAP_H, GAME_WIDTH, GAME_HEIGHT - MAP_Y - MAP_H, c).setOrigin(0);
    this.add.rectangle(0, MAP_Y, MAP_X, MAP_H, c).setOrigin(0);
    this.add.rectangle(MAP_X + MAP_W, MAP_Y, GAME_WIDTH - MAP_X - MAP_W, MAP_H, c).setOrigin(0);
    this.add.rectangle(MAP_X, MAP_Y, MAP_W, MAP_H).setOrigin(0).setStrokeStyle(1, 0xf5d76e, 0.4);
  }

  private drawTopBar(): void {
    const st = GameState.data;
    const r = this.route;
    uiTopBar(this, 26);
    pixelText(this, 8, 6, `第 ${st.day} 天`, 9, '#f5d76e');
    const x0 = 64;
    const w = 220;
    pixelText(this, x0, 7, '08:00', 7, '#9aa3ad');
    const bx = x0 + 34;
    const bw = w - 68;
    const used = (DAY_HOURS - r.hours) / DAY_HOURS;
    this.add.rectangle(bx, 8, bw, 9, 0x000000).setOrigin(0).setDepth(99);
    this.add.rectangle(bx + 1, 9, (bw - 2) * (1 - used), 7, r.hours <= 2 ? 0xef6c3a : 0xf5d76e).setOrigin(0).setDepth(99);
    for (let h = 1; h < DAY_HOURS; h++) this.add.rectangle(bx + (bw * h) / DAY_HOURS, 9, 1, 7, 0x000000, 0.5).setOrigin(0).setDepth(99);
    pixelText(this, bx + bw + 4, 7, '18:00', 7, '#9aa3ad');
    pixelText(this, x0 + w + 6, 6, `${clockText(r.hours)}・剩 ${r.hours} 小時`, 9, r.hours <= 2 ? '#ff8a65' : '#e8e8e8');
    pixelText(this, 420, 7, this.suppliesLine(), 8, '#b0bec5');
  }

  private suppliesLine(): string {
    return (Object.keys(SUPPLIES) as SupplyId[]).map((id) => `${SUPPLIES[id].name}${GameState.data.supplies[id]}`).join(' ');
  }

  private locked(n: RouteNode): boolean {
    return !GameState.stageOpen(n.stage);
  }

  /** 這一段的探索度（段內所有搜刮點合計） */
  private stageProgress(stage: number): number {
    let done = 0;
    let all = 0;
    for (const n of ROUTE_NODES) {
      if (n.stage !== stage) continue;
      const z = getZone(n.zone)!;
      all += z.spots.length;
      done += GameState.exploredSpots(z.id).filter((id) => z.spots.some((s) => s.id === id)).length;
    }
    return all ? done / all : 0;
  }

  // ── 地圖（世界座標，只有主攝影機看得到） ──

  private drawWorld(): void {
    this.add.image(0, 0, ensureWorldMap(this)).setOrigin(0);
    ensureZoneIcons(this);
    const here = this.route.node;

    // 還沒開放的段：蓋霧，只看得到建築的剪影
    STAGES.forEach((s, i) => {
      const [x, y, w, h] = s.rect;
      if (GameState.stageOpen(i)) {
        if (i === this.hereNode.stage) this.add.rectangle(x, y, w, h).setOrigin(0).setStrokeStyle(1, 0xf5d76e, 0.35);
        return;
      }
      this.add.rectangle(x, y, w, h, 0x0b0d12, 0.78).setOrigin(0).setDepth(5);
      for (let k = 0; k < 3; k++) this.add.rectangle(x - 4 - k * 4, y - 4 - k * 4, w + 8 + k * 8, h + 8 + k * 8, 0x0b0d12, 0.12).setOrigin(0).setDepth(5);
      pixelText(this, x + w / 2, y + h / 2 - 6, `STAGE ${i + 1}  ${s.name}`, 9, '#6b7280').setOrigin(0.5).setScale(WT).setDepth(6);
      pixelText(this, x + w / 2, y + h / 2 + 4, `主線第 ${s.afterChapters} 章完成後開放`, 7, '#565c66').setOrigin(0.5).setScale(WT).setDepth(6);
    });

    // 路線：主線實線、岔路虛線；從目前位置出去的路是金色＋時數
    const g = this.add.graphics().setDepth(7);
    for (const e of ROUTE_EDGES) {
      const a = getNode(e.a)!;
      const b = getNode(e.b)!;
      if (this.locked(a) || this.locked(b)) continue;
      const pts = edgePath(e);
      const mine = e.a === here || e.b === here;
      const color = mine ? 0xf5d76e : 0xe8dcb0;
      const alpha = mine ? 0.95 : 0.55;
      if (e.branch) this.dashed(g, pts, color, alpha);
      else {
        g.lineStyle(1.5, color, alpha).beginPath().moveTo(pts[0][0], pts[0][1]);
        for (const [x, y] of pts.slice(1)) g.lineTo(x, y);
        g.strokePath();
      }
      if (mine) {
        const [mx, my] = this.alongPath(e.a === here ? pts : [...pts].reverse(), 0.55);
        this.add.rectangle(mx, my, 12, 7, 0x000000, 0.8).setStrokeStyle(0.5, 0xf5d76e, 0.8).setDepth(8);
        pixelText(this, mx, my, `${e.hours}h`, 7, '#f5d76e').setOrigin(0.5).setScale(WT).setDepth(8);
      }
    }

    for (const n of ROUTE_NODES) this.drawMarker(n);

    // 目前位置：主角的小旗子
    const hp = this.hereNode;
    const me = this.add.container(hp.x, hp.y - 10).setDepth(12);
    me.add([this.add.rectangle(0, 0, 1.5, 8, 0xe8e8e8).setOrigin(0.5, 0), this.add.triangle(3, 1.5, 0, 0, 5, 2, 0, 4, 0xef5350)]);
    this.tweens.add({ targets: me, y: me.y - 1.5, duration: 500, yoyo: true, repeat: -1 });
  }

  private dashed(g: Phaser.GameObjects.Graphics, pts: [number, number][], color: number, alpha: number): void {
    g.fillStyle(color, alpha);
    let carry = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      for (let d = carry; d < len; d += 5) {
        const t = d / len;
        g.fillRect(x0 + (x1 - x0) * t - 1, y0 + (y1 - y0) * t - 1, 2, 2);
        carry = d + 5 - len;
      }
    }
  }

  /** 折線上走到 t（0～1）的位置 */
  private alongPath(pts: [number, number][], t: number): [number, number] {
    const segs = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    let d = segs.reduce((a, b) => a + b, 0) * t;
    for (let i = 0; i < segs.length; i++) {
      if (d <= segs[i]) {
        const k = segs[i] ? d / segs[i] : 0;
        return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
      }
      d -= segs[i];
    }
    return pts[pts.length - 1];
  }

  private drawMarker(n: RouteNode): void {
    const st = GameState.data;
    const locked = this.locked(n);
    const z = getZone(n.zone)!;
    const progress = GameState.exploreProgress(z.id);
    const doneToday = st.exploredToday.includes(z.id);
    const c = this.add.container(n.x, n.y).setDepth(locked ? 6 : 10);
    const ring = this.add.circle(0, 0, 9).setStrokeStyle(1, 0xffffff, 0.9).setVisible(false);
    c.add(ring);
    let hit: Phaser.GameObjects.Shape;
    if (n.kind === 'outpost') {
      // 據點：方形圍牆＋燈光；最後經過的據點多一圈光
      if (this.route.lastOutpost === n.id) c.add(this.add.circle(0, 0, 11, 0xf5d76e, 0.15));
      hit = this.add.rectangle(0, 0, 10, 10, locked ? 0x2a2d33 : 0x2e4a2a).setStrokeStyle(1, locked ? 0x000000 : 0x9ad17a, 0.95);
      c.add([hit, this.add.rectangle(0, 0, 3, 3, locked ? 0x4a4d55 : 0xf5d76e)]);
    } else {
      const r = z.time === 2 ? 7 : 6;
      hit = this.add.circle(0, 0, r, locked ? 0x3a3d44 : z.color, doneToday ? 0.4 : 0.95).setStrokeStyle(1, locked ? 0x000000 : 0xffffff, 0.75);
      c.add(hit);
      const icon = zoneIconFrame(z.id);
      if (icon >= 0) c.add(this.add.image(0, 0, ZONE_ICON_KEY, icon).setScale(WT * 1.2).setAlpha(locked ? 0.4 : doneToday ? 0.6 : 1));
    }
    if (!locked) {
      if (st.intel?.zone === z.id) {
        const bang = pixelText(this, 6, -14, '!', 12, '#ffd24a').setScale(WT);
        c.add(bang);
        this.tweens.add({ targets: bang, y: bang.y - 1.5, duration: 500, yoyo: true, repeat: -1 });
      }
      if (GameState.isStoryZone(z.id) && !doneToday) {
        const flag = pixelText(this, -7, -14, '★主線', 8, '#f5d76e').setOrigin(1, 0).setScale(WT);
        c.add(flag);
        this.tweens.add({ targets: flag, alpha: 0.4, duration: 600, yoyo: true, repeat: -1 });
      }
    }
    const color = locked ? '#6b7280' : n.kind === 'outpost' ? '#9ad17a' : doneToday ? '#8a8f99' : '#ffffff';
    const name = pixelText(this, 0, 8, n.name, 7, color).setOrigin(0.5, 0).setScale(WT);
    c.add([this.add.rectangle(0, 8, name.displayWidth + 3, name.displayHeight + 1, 0x000000, 0.65).setOrigin(0.5, 0), name]);
    if (!locked) {
      // 探索度與還沒拿到的特殊物品（✦）
      const left = pendingSpecials(z.id).length;
      const pct = progress >= 1 ? '探索完成' : `${Math.round(progress * 100)}%${left ? `  ✦${left}` : ''}`;
      const pt = pixelText(this, 0, 9 + name.displayHeight, pct, 7, progress >= 1 ? '#9ad17a' : left ? '#ffd180' : '#b0bec5').setOrigin(0.5, 0).setScale(WT);
      c.add([this.add.rectangle(0, 9 + name.displayHeight, pt.displayWidth + 3, pt.displayHeight, 0x000000, 0.55).setOrigin(0.5, 0), pt]);
    }
    c.setData('ring', ring);
    hit.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      if (this.drag?.moved) return;
      AudioManager.ui('tap');
      this.selected = n;
      this.refresh();
    });
    this.markers.set(n.id, c);
  }

  // ── 左上：STAGE 標題；右下：小地圖 ──

  private drawStageBanner(): void {
    const i = this.hereNode.stage;
    const s = STAGES[i];
    const x = MAP_X + 4;
    const y = MAP_Y + 4;
    const pct = Math.round(this.stageProgress(i) * 100);
    const t1 = pixelText(this, x + 6, y + 3, `STAGE ${i + 1}`, 8, '#f5d76e').setDepth(102);
    const t2 = pixelText(this, x + 6 + t1.width + 6, y + 3, s.name, 9, '#ffffff').setDepth(102);
    const t3 = pixelText(this, x + 6, y + 17, `本段探索 ${pct}%`, 7, pct >= 100 ? '#9ad17a' : '#b0bec5').setDepth(102);
    const w = Math.max(t2.x + t2.width - x + 8, t3.width + 12);
    this.add
      .rectangle(x, y, w, 32, 0x000000, 0.7)
      .setOrigin(0)
      .setStrokeStyle(1, 0xf5d76e, 0.6)
      .setDepth(101)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.centerOn(this.hereNode.x, this.hereNode.y, true));
  }

  private drawMinimap(): void {
    this.add.rectangle(MINI_X - 2, MINI_Y - 2, MINI_W + 4, MINI_H + 4, 0x000000, 0.8).setOrigin(0).setStrokeStyle(1, 0xf5d76e, 0.5).setDepth(101);
    this.add.image(MINI_X, MINI_Y, ensureWorldMap(this)).setOrigin(0).setScale(MINI_S).setDepth(101);
    STAGES.forEach((s, i) => {
      const [x, y, w, h] = s.rect;
      if (!GameState.stageOpen(i)) this.add.rectangle(MINI_X + x * MINI_S, MINI_Y + y * MINI_S, w * MINI_S, h * MINI_S, 0x000000, 0.7).setOrigin(0).setDepth(101);
    });
    const hp = this.hereNode;
    this.add.circle(MINI_X + hp.x * MINI_S, MINI_Y + hp.y * MINI_S, 2, 0xef5350).setDepth(102);
    this.miniView = this.add.rectangle(MINI_X, MINI_Y, 10, 10).setOrigin(0).setStrokeStyle(1, 0xffffff, 0.9).setDepth(102);
  }

  /** 第一次走進這一段：大標題 */
  private stageTitle(stage: number): void {
    const st = GameState.data;
    st.stagesSeen.push(stage);
    GameState.save();
    const cx = MAP_X + MAP_W / 2;
    const cy = MAP_Y + MAP_H / 2;
    // A2 插圖（300×200）＋下緣的標題帶
    const dim = this.add.rectangle(MAP_X, MAP_Y, MAP_W, MAP_H, 0x000000, 0.55).setOrigin(0).setDepth(149);
    const art = this.add.image(cx, cy - 6, `stage_${STAGES[stage].art}`).setDepth(150);
    const frame = this.add.rectangle(cx, cy - 6, 302, 202).setStrokeStyle(1, 0xf5d76e, 0.8).setDepth(150);
    const band = this.add.rectangle(cx, cy + 74, 302, 44, 0x000000, 0.8).setDepth(151);
    const t1 = pixelText(this, cx, cy + 62, `STAGE ${stage + 1}`, 10, '#f5d76e').setOrigin(0.5).setDepth(152);
    const t2 = pixelText(this, cx, cy + 82, STAGES[stage].name, 12, '#ffffff').setOrigin(0.5).setDepth(152);
    const all = [dim, art, frame, band, t1, t2];
    for (const o of all) o.setAlpha(0);
    this.tweens.add({ targets: all, alpha: 1, duration: 300 });
    this.tweens.add({
      targets: all,
      alpha: 0,
      delay: 2000,
      duration: 400,
      onComplete: () => {
        for (const o of all) o.destroy();
        if (this.route.hours <= 0) this.nightfall();
      },
    });
  }

  // ── 右側面板 ──

  private refresh(): void {
    this.panel.removeAll(true);
    for (const [id, c] of this.markers) (c.getData('ring') as Phaser.GameObjects.Arc).setVisible(this.selected?.id === id);
    const add = (o: Phaser.GameObjects.GameObject | Phaser.GameObjects.GameObject[]) => this.panel.add(o);
    const r = this.route;
    const y0 = MAP_Y;
    add(uiPanel(this, PANEL_X, y0, PANEL_W, MAP_H));
    const n = this.selected;
    if (!n) return;
    const here = n.id === r.node;
    const hours = here ? 0 : travelHours(r.node, n.id);
    const locked = this.locked(n);
    const kindLabel = n.kind === 'outpost' ? '據點・小搜刮' : '探索點';
    add(pixelText(this, PANEL_X + 10, y0 + 8, n.name, 10, n.kind === 'outpost' ? '#9ad17a' : '#f5d76e'));
    add(pixelText(this, PANEL_X + PANEL_W - 10, y0 + 10, here ? '目前位置' : hours === null ? '不相鄰' : `${kindLabel}・路程 ${hours} 小時`, 8, '#c8c8c8').setOrigin(1, 0));
    // 地點插圖（A2）
    add(this.add.image(PANEL_X + 8, y0 + 24, `stagebn_${nodeArt(n)}`).setOrigin(0).setDepth(100));
    add(this.add.rectangle(PANEL_X + 8, y0 + 24, PANEL_W - 16, 40).setOrigin(0).setStrokeStyle(1, 0xf5d76e, 0.35).setDepth(100));
    let y = y0 + 68;
    const text = (t: string, color = '#c8c8c8', size = 8) => {
      const o = pixelText(this, PANEL_X + 10, y, t, size, color).setWordWrapWidth(PANEL_W - 20, true);
      add(o);
      y += o.height + 4;
    };

    if (n.kind === 'outpost') {
      const map = getOutpostMap(n.map);
      text(map.blurb);
      for (const p of map.perks) text(`・${p}`, '#9ad17a', 7);
      if (GameState.data.outpostMap !== map.id && GameState.data.buildings.length) text('換到這裡過夜：舊據點的建築拆掉，退回一半廢料。', '#ffcc80', 7);
    }
    if (canExplore(n)) {
      const z = getZone(n.zone)!;
      if (n.kind === 'outpost' && z.name !== n.name) text(`也能搜刮：${z.name}`, '#f5d76e', 8);
      if (n.kind !== 'outpost') text(z.blurb);
      text(`風險 ${stars(z.risk)}　搜刮 ${exploreHours(z)} 小時　每趟 ${z.nodes} 站`, '#ff8a6a');
      text(`可能找到：${z.tags.join('、')}`, '#9ad17a');
      // 搜刮點：搜過打勾；有特殊物品的搜到就一定拿到（探索度 100% = 全部到手）
      const explored = GameState.exploredSpots(z.id);
      const spots = z.spots.map((sp) => `${sp.name}${explored.includes(sp.id) ? '✓' : sp.special ? '✦' : ''}`);
      text(`探索度 ${explored.length}/${z.spots.length}（${Math.round(GameState.exploreProgress(z.id) * 100)}%）`, '#f5d76e', 7);
      text(spots.join('、'), '#b0bec5', 7);
      const left = pendingSpecials(z.id).flatMap((sp) => describeLoot(sp.special!));
      text(left.length ? `還沒拿到：${left.join('、')}` : '這裡的特殊物品都拿到了', left.length ? '#ffd180' : '#90a4ae', 7);
      if (GameState.isStoryZone(z.id)) text(`★主線　${GameState.chapter!.title}：${GameState.chapter!.objective}`, '#f5d76e', 7);
      const st = GameState.data;
      if (st.intel?.zone === z.id) text(`情報：${INTEL[st.intel.kind].name}　${INTEL[st.intel.kind].desc}`, '#ffd24a', 7);
    }

    // 動作按鈕（由下往上排）
    const bw = PANEL_W - 16;
    let by = y0 + MAP_H - 34;
    const button = (label: string, why: string, fn: () => void, fill = 0x7a2a22) => {
      add(uiButton(this, PANEL_X + 8, by, bw, 26, why || label, fn, { enabled: !why, fill, size: 9 }));
      by -= 32;
    };
    if (!here && hours === null) {
      text('要從相鄰的地點過去（金色虛線是現在能走的路）。', '#90a4ae', 7);
      return;
    }
    const left = r.hours;
    if (n.kind === 'outpost') {
      if (here) button('在這裡過夜 ▶', '', () => this.settle(n), 0x2e4a2a);
      else button(`前往（${hours} 小時）`, hours! > left ? '時間不夠' : '', () => this.move(n, hours!), 0x2a3a5a);
    }
    if (canExplore(n)) {
      const z = getZone(n.zone)!;
      const cost = (hours ?? 0) + exploreHours(z);
      const done = GameState.data.exploredToday.includes(z.id);
      const why = locked ? `主線第 ${STAGES[n.stage].afterChapters} 章完成後開放` : done ? '今天已經搜過' : cost > left ? `時間不夠（要 ${cost} 小時）` : '';
      button(here ? `搜刮（${exploreHours(z)} 小時）▶` : `前往並搜刮（共 ${cost} 小時）▶`, why, () => this.explore(n, hours ?? 0));
      // 據點本來就能「前往」，不用再多一顆「路過」
      if (!here && n.kind !== 'outpost') button(`只是路過（${hours} 小時）`, locked ? '主線推進後開放' : hours! > left ? '時間不夠' : '', () => this.move(n, hours!), 0x2a3a5a);
      // 同行隊員
      // 面板放不下就不列隊員（據點的說明比較長）
      if (!locked && !done && by + 26 - y >= 40) {
        add(pixelText(this, PANEL_X + 10, y + 2, `同行隊員（最多 ${EXPLORE_TIME.maxSquad} 位）`, 8, '#f5d76e'));
        const crew = GameState.data.crew.slice(0, Math.max(0, Math.floor((by + 26 - (y + 18)) / 22)));
        if (crew.length === 0) add(pixelText(this, PANEL_X + 10, y + 16, '沒有隊員，只能獨自出發。', 8, '#90a4ae'));
        crew.forEach((m, i) => this.crewRow(m, PANEL_X + 8, y + 16 + i * 22));
      }
    }
  }

  private crewRow(m: CrewMember, x: number, y: number): void {
    const ready = crewReady(m);
    const on = this.squad.includes(m.id);
    const w = PANEL_W - 16;
    const bg = this.add
      .rectangle(x, y, w, 20, on ? 0x3a4a2a : 0x1c2029, 0.95)
      .setOrigin(0)
      .setStrokeStyle(1, on ? 0x9ad17a : 0xffffff, on ? 0.8 : 0.12);
    this.panel.add(bg);
    const key = ensureCrewTexture(this, m) ?? 'player';
    const img = this.add.image(x - 16, y - 4, key, 0).setOrigin(0, 0).setCrop(18, 4, 26, 20);
    if (key === 'player') img.setTint(COMPANION_ROLES[m.role].tint);
    this.panel.add(img);
    this.panel.add(pixelText(this, x + 36, y + 4, m.name, 8, ready ? '#ffffff' : '#6b7280'));
    this.panel.add(pixelText(this, x + 90, y + 4, COMPANION_ROLES[m.role].title, 8, ready ? '#c8c8c8' : '#6b7280'));
    const attrs = `腳${m.attrs.agi} 手${m.attrs.hand} 膽${m.attrs.nerve}`;
    this.panel.add(pixelText(this, x + w - 6, y + 4, ready ? attrs : `負傷・休養 ${m.injuredDays} 天`, 7, ready ? '#b0bec5' : '#ef9a9a').setOrigin(1, 0));
    if (!ready) return;
    bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      AudioManager.ui('tap');
      if (on) this.squad = this.squad.filter((id) => id !== m.id);
      else if (this.squad.length < EXPLORE_TIME.maxSquad) this.squad.push(m.id);
      this.refresh();
    });
  }

  // ── 動作 ──

  /** 沿路線移動到相鄰地點 */
  private move(n: RouteNode, hours: number): void {
    AudioManager.ui('confirm');
    GameState.travel(n.id, hours);
    GameState.save();
    this.scene.restart();
  }

  /** 走過去（如果不在那裡）並搜刮這一區：時數先扣，打完回到路線圖 */
  private explore(n: RouteNode, hours: number): void {
    AudioManager.ui('confirm');
    const z = getZone(n.zone)!;
    GameState.travel(n.id, hours + exploreHours(z));
    const squad = GameState.data.crew.filter((c) => this.squad.includes(c.id));
    Expedition.start(z, squad);
    this.fadeOut(() => this.scene.start('Expedition'));
  }

  /** 在這個據點過夜：換據點就拆舊建築退一半廢料，然後進入據點的白天布置 → 入夜 */
  private settle(n: RouteNode): void {
    AudioManager.ui('confirm');
    const refund = GameState.settleAt(n.id);
    GameState.data.dayTime = 0;
    GameState.save();
    const d: DefenseSceneData = refund > 0 ? { refund } : {};
    this.fadeOut(() => this.scene.start('Defense', d));
  }

  /** 天黑了：只能退回最後經過的據點（今天還沒經過據點就去最近的一個） */
  private nightfall(): void {
    const r = this.route;
    const to = getNode(r.lastOutpost) ?? nearestOutpost(r.node);
    if (!to) return;
    const w = 340;
    const x = (GAME_WIDTH - w) / 2;
    const y = 120;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.6).setOrigin(0).setDepth(200).setInteractive();
    const panel = uiPanel(this, x, y, w, 110, 0xef6c3a).setDepth(201);
    void panel;
    pixelText(this, GAME_WIDTH / 2, y + 14, '天黑了', 12, '#ff8a65').setOrigin(0.5, 0).setDepth(202);
    pixelText(this, GAME_WIDTH / 2, y + 40, `來不及再找地方。你們退回「${to.name}」守夜。`, 8, '#e0e0e0').setOrigin(0.5, 0).setDepth(202);
    for (const o of uiButton(this, GAME_WIDTH / 2 - 70, y + 72, 140, 26, '守住今晚 ▶', () => this.settle(to), { fill: 0x7a2a22, size: 9 })) {
      (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(203);
    }
  }
}
