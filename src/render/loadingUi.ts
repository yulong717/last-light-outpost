import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { drawPanel, hazardStripe, lighten, PAL } from '../ui/theme';
import { pixelText } from '../utils/text';

/**
 * 載入畫面：進度條＋百分比＋像素風提示文字，載入失敗時換成錯誤訊息與重試／繼續按鈕。
 * BootScene 開機與各章節延遲載入包（assetPacks.ts）共用；不再黑畫面等載入。
 */

const TIPS = [
  '提示：霧屍怕光，路燈與探照燈能拖慢牠們的腳步。',
  '提示：爆頭傷害最高，但戴頭盔的霧屍要先打飛頭盔。',
  '提示：屍潮來之前會有遠方嘶吼，先補彈、站好位置。',
  '提示：白天搜刮到的廢料，晚上拿來修路障與蓋建築。',
  '提示：狂奔屍嘶吼蓄力時側移，就能躲開牠的衝刺。',
  '提示：變異霧屍頭上有彩色標記，掉落的廢料也比較多。',
];

export interface LoadingUi {
  setProgress(value: number): void;
  showError(files: string[], onRetry: () => void, onContinue: () => void): void;
  destroy(): void;
}

export function showLoading(scene: Phaser.Scene, label: string): LoadingUi {
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;
  const depth = 10000;
  const objs: Phaser.GameObjects.GameObject[] = [];
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
    const g = o as T & { setDepth(d: number): T; setScrollFactor(x: number): T };
    g.setDepth(depth);
    g.setScrollFactor(0);
    objs.push(o);
    return o;
  };

  // 遮罩同時擋住底下場景的點擊，載入中不會誤觸
  add(scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x111318).setOrigin(0).setInteractive());
  // 材質（168 密度，版面不變）：夜色漸層＋遠方剪影＋鏽鐵面板承載標題與進度條
  const bg = add(scene.add.graphics());
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    bg.fillStyle(Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0x0b1016), Phaser.Display.Color.ValueToColor(0x1a222b), 11, i,
    ).color, 1).fillRect(0, (GAME_HEIGHT / 12) * i, GAME_WIDTH, GAME_HEIGHT / 12 + 1);
    void t;
  }
  bg.fillStyle(0x0d1218, 0.9); // 廢墟剪影帶
  const sil: [number, number, number][] = [[0, 46, 70], [64, 30, 52], [120, 58, 44], [430, 40, 64], [500, 62, 50], [566, 34, 74]];
  for (const [sx, sh, sw] of sil) bg.fillRect(sx, GAME_HEIGHT - sh, sw, sh);
  bg.fillStyle(0xf2c14e, 0.5); // 剪影零星燈窗
  for (const [wx, wy] of [[28, 330], [140, 316], [462, 326], [592, 338], [522, 310]] as const) bg.fillRect(wx, wy, 3, 4);
  bg.fillStyle(0xe8e0cc, 0.85).fillCircle(GAME_WIDTH - 72, 52, 13); // 月
  bg.fillStyle(0x10161e, 1).fillCircle(GAME_WIDTH - 66, 48, 11);
  drawPanel(bg, cx - 210, cy - 96, 420, 228, { alpha: 0.94, tone: 'amber' });
  hazardStripe(bg, cx - 196, cy - 102, 52, 5);
  add(pixelText(scene, cx, cy - 64, '殘光據點', 22, '#e8e0cc').setOrigin(0.5).setStroke('#000000', 4));
  add(pixelText(scene, cx, cy - 34, label, 10, '#9aa3ad').setOrigin(0.5));

  const barW = 320;
  const barH = 12;
  const barG = add(scene.add.graphics());
  const drawBar = (v: number, col: number) => {
    barG.clear();
    const bx = cx - barW / 2;
    const by = cy - 6;
    barG.fillStyle(PAL.ink, 1).fillRect(bx, by, barW, barH);
    barG.fillStyle(PAL.frameHi, 0.85).fillRect(bx, by, barW, 0.5).fillRect(bx, by, 0.5, barH);
    barG.fillStyle(PAL.frameLo, 1).fillRect(bx, by + barH - 0.5, barW, 0.5).fillRect(bx + barW - 0.5, by, 0.5, barH);
    barG.fillStyle(0x1c1a17, 1).fillRect(bx + 2, by + 2, barW - 4, barH - 4);
    barG.fillStyle(0x000000, 0.4).fillRect(bx + 2, by + 2, barW - 4, 1);
    const fw = Math.round((barW - 4) * v);
    if (fw > 0) {
      barG.fillStyle(col, 1).fillRect(bx + 2, by + 2, fw, barH - 4);
      barG.fillStyle(lighten(col, 0.4), 0.9).fillRect(bx + 2, by + 2, fw, 2.5);
      barG.fillStyle(lighten(col, 0.65), 1).fillRect(bx + 2, by + 2, fw, 0.5);
      barG.fillStyle(0x8a6a2a, 0.55).fillRect(bx + 2, by + barH - 4, fw, 2);
      barG.fillStyle(0xffffff, 0.85).fillRect(bx + 2 + fw - 1, by + 2, 1, barH - 4); // 前端亮緣
    }
    barG.fillStyle(PAL.ink, 0.55); // 分格刻度
    for (let sx = bx + 2 + 32; sx < bx + barW - 2; sx += 32) barG.fillRect(sx, by + 2, 1, barH - 4);
  };
  drawBar(0, 0xf5d76e);
  let barCol = 0xf5d76e;
  let barV = 0;
  const pct = add(pixelText(scene, cx, cy + 22, '0%', 11, '#f5d76e').setOrigin(0.5));
  const tip = add(pixelText(scene, cx, cy + 58, TIPS[Math.floor(Math.random() * TIPS.length)], 9, '#8a929c').setOrigin(0.5));
  const tipTimer = scene.time.addEvent({
    delay: 2800,
    loop: true,
    callback: () => tip.setText(TIPS[Math.floor(Math.random() * TIPS.length)]),
  });

  let destroyed = false;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    tipTimer.remove();
    objs.forEach((o) => o.destroy());
  };

  return {
    setProgress(value: number): void {
      const v = Phaser.Math.Clamp(value, 0, 1);
      barV = v;
      drawBar(barV, barCol);
      pct.setText(`${Math.round(v * 100)}%`);
    },
    showError(files: string[], onRetry: () => void, onContinue: () => void): void {
      tipTimer.remove();
      barCol = 0xc0392b;
      drawBar(barV, barCol);
      pct.setText('載入失敗').setColor('#ff8a80');
      const shown = files.slice(0, 3).join('、');
      tip
        .setText(`${files.length} 個檔案沒載到（${shown}${files.length > 3 ? '…' : ''}）\n檢查網路後重試，或先繼續遊戲（缺圖會用替代圖）`)
        .setColor('#ffb0a0')
        .setAlign('center')
        .setLineSpacing(6);
      const button = (x: number, text: string, cb: () => void) => {
        const bg = add(
          scene.add
            .rectangle(x, cy + 104, 128, 30, 0x232a33)
            .setStrokeStyle(1, 0xf5d76e)
            .setInteractive({ useHandCursor: true }),
        );
        add(pixelText(scene, x, cy + 104, text, 11, '#f5d76e').setOrigin(0.5));
        bg.on('pointerdown', () => {
          // 重試：把錯誤畫面收回進度條，交給呼叫端重新排載入；繼續：整個收掉
          if (cb === onRetry) {
            barCol = 0xf5d76e;
            drawBar(barV, barCol);
            pct.setColor('#f5d76e');
            tip.setColor('#8a929c').setText(TIPS[0]);
            objs.splice(objs.indexOf(bg)).forEach((o) => o.destroy());
          }
          cb();
        });
      };
      button(cx - 76, '重試載入', onRetry);
      button(cx + 76, '先繼續', () => {
        destroy();
        onContinue();
      });
    },
    destroy,
  };
}
