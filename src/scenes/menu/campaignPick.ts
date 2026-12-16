import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../../config';
import { AudioManager } from '../../audio/AudioManager';
import { ensureHeroTexture, heroBuild } from '../../art/HeroArt';
import { HEROES, type HeroId } from '../../data/heroes';
import { pixelText, wrapCJK } from '../../utils/text';
import type { CampaignId } from '../../state/GameState';

/** 開新遊戲時選哪一篇（docs/CAMPAIGNS.md）：阿凱篇＝主線、好運姐篇＝同一夜在夜市的獨立大關 */
export type { CampaignId };

interface CampaignCard {
  id: CampaignId;
  hero: HeroId;
  name: string;
  sub: string;
  desc: string;
  note: string;
}

const CARDS: CampaignCard[] = [
  {
    id: 'akai',
    hero: 'student',
    name: '阿凱篇',
    sub: '主線・學校',
    desc: '霧爆發那天，阿凱被困在學校。逃出去，找人、找據點，白天布置，晚上守住它。',
    note: '探索・防守・隊員',
  },
  {
    id: 'lucky',
    hero: 'lucky',
    name: '好運姐篇',
    sub: '同一夜・夜市',
    desc: '同一晚，彩券攤的老闆娘空著手困在夜市裡。躲藏、引開霧屍、撞昏牠們，穿過彩券行、地下賭場、神明廳、百貨與捷運站，和隊伍會合。',
    note: '單人潛行・室內關卡（序章～第五章全開放）',
  },
  {
    id: 'mark',
    hero: 'soldier',
    name: '馬克篇',
    sub: '進攻・鬧區街區',
    desc: '特種兵帶著兩名隊員，往霧最濃的街區推進。拔掉據點、穿過車陣，清剿霧巢，把街搶回來。',
    note: '小隊進攻・骨架版一關三段（G 指令、C 戰術擊倒）',
  },
];

const CARD_W = 196;
const CARD_H = 258;
const GAP = 16;

/**
 * 標題畫面上的「選擇篇章」面板。←→／A D／1 2 3 選，空白鍵／Enter 或再點一次卡片開始，Esc 或「返回」關掉。
 * onPick／onCancel 只會呼叫其中一個、一次。
 */
export function openCampaignPick(scene: Phaser.Scene, onPick: (id: CampaignId) => void, onCancel: () => void): void {
  const objs: Phaser.GameObjects.GameObject[] = [];
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
    objs.push(o);
    return o;
  };
  let pick: CampaignId = 'akai';
  let done = false;

  // 整片遮罩吃掉點擊，避免點到標題畫面本身
  add(scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05070a, 0.92).setOrigin(0).setDepth(200).setInteractive());
  add(pixelText(scene, GAME_WIDTH / 2, 30, '選擇篇章', 14, '#f5d76e').setOrigin(0.5).setDepth(201));

  const x0 = (GAME_WIDTH - (CARD_W * CARDS.length + GAP * (CARDS.length - 1))) / 2;
  const y0 = 50;
  const frames = new Map<CampaignId, Phaser.GameObjects.Rectangle>();
  CARDS.forEach((c, i) => {
    const x = x0 + i * (CARD_W + GAP);
    const h = HEROES[c.hero];
    const color = '#' + h.color.toString(16).padStart(6, '0');
    const bg = add(scene.add.rectangle(x, y0, CARD_W, CARD_H, 0x13161d, 0.96).setOrigin(0).setDepth(201));
    bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => (pick === c.id ? start() : select(c.id)));
    frames.set(c.id, bg);
    add(scene.add.rectangle(x, y0, CARD_W, 3, h.color).setOrigin(0).setDepth(202));
    // 主角立繪站在主色小聚光燈裡（三人皆 char168 影格表衍生，見 HeroArt／LuckyArt）
    const g = add(scene.add.graphics().setDepth(202));
    g.fillStyle(h.color, 0.18).fillEllipse(x + CARD_W / 2, y0 + 110, 90, 14);
    g.fillStyle(h.color, 0.07).fillRect(x + CARD_W / 2 - 50, y0 + 10, 100, 100);
    const key = ensureHeroTexture(scene, c.hero);
    if (key) {
      const b = heroBuild(c.hero);
      add(scene.add.image(x + CARD_W / 2, y0 + 111, key, 0).setOrigin(0.5, 1).setScale(b.w * 1.45, b.h * 1.45).setDepth(203));
    }
    add(pixelText(scene, x + CARD_W / 2, y0 + 120, c.name, 14, '#ffffff').setOrigin(0.5, 0).setDepth(203));
    add(pixelText(scene, x + CARD_W / 2, y0 + 140, `${h.name}・${c.sub}`, 8, color).setOrigin(0.5, 0).setDepth(203));
    // 描述用逐字換行（避頭點：句號不孤行）；綠字說明限寬換行置中，不溢出卡片、不壓描述
    const desc = add(pixelText(scene, x + 14, y0 + 158, c.desc, 8, '#c8c8c8').setLineSpacing(2).setDepth(203));
    wrapCJK(desc, CARD_W - 28);
    const note = add(
      pixelText(scene, x + CARD_W / 2, y0 + CARD_H - 8, c.note, 7, '#9ad17a').setOrigin(0.5, 1).setAlign('center').setLineSpacing(1).setDepth(203),
    );
    wrapCJK(note, CARD_W - 24);
  });

  const hint = scene.sys.game.device.input.touch ? '點卡片選擇，再點一次開始' : '←→ 選擇　空白鍵／Enter 開始　Esc 返回';
  add(pixelText(scene, GAME_WIDTH / 2, y0 + CARD_H + 16, hint, 8, '#9aa3ad').setOrigin(0.5).setDepth(201));
  const back = add(pixelText(scene, 16, 26, '◀ 返回', 10, '#9aa3ad').setOrigin(0, 0.5).setDepth(201));
  back.setInteractive(new Phaser.Geom.Rectangle(-8, -8, back.width + 16, back.height + 16), Phaser.Geom.Rectangle.Contains);
  back.on('pointerdown', () => cancel());

  const refresh = () => {
    for (const [id, r] of frames) {
      const on = id === pick;
      r.setStrokeStyle(on ? 2 : 1, on ? 0xf5d76e : 0xffffff, on ? 1 : 0.15);
      r.setFillStyle(on ? 0x1c2230 : 0x13161d, 0.96);
    }
  };
  const select = (id: CampaignId) => {
    if (done || pick === id) return;
    AudioManager.ui('tap');
    pick = id;
    refresh();
  };
  const move = (dir: 1 | -1) => {
    const i = CARDS.findIndex((c) => c.id === pick);
    select(CARDS[(i + dir + CARDS.length) % CARDS.length].id);
  };

  const kb = scene.input.keyboard;
  const keys: [string, () => void][] = [
    ['keydown-LEFT', () => move(-1)],
    ['keydown-RIGHT', () => move(1)],
    ['keydown-A', () => move(-1)],
    ['keydown-D', () => move(1)],
    ['keydown-ONE', () => select('akai')],
    ['keydown-TWO', () => select('lucky')],
    ['keydown-THREE', () => select('mark')],
    ['keydown-SPACE', () => start()],
    ['keydown-ENTER', () => start()],
    ['keydown-ESC', () => cancel()],
  ];
  // 開面板的那一下空白鍵不要直接觸發開始
  scene.time.delayedCall(0, () => {
    if (!done) for (const [ev, fn] of keys) kb?.on(ev, fn);
  });

  const close = () => {
    done = true;
    for (const [ev, fn] of keys) kb?.off(ev, fn);
    objs.forEach((o) => o.destroy());
  };
  function start(): void {
    if (done) return;
    AudioManager.ui('confirm');
    const id = pick;
    close();
    onPick(id);
  }
  function cancel(): void {
    if (done) return;
    AudioManager.ui('tap');
    close();
    onCancel();
  }
  refresh();
}
