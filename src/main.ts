import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { DefenseScene } from './scenes/DefenseScene';
import { UIScene } from './scenes/UIScene';
import { BuildUIScene } from './scenes/BuildUIScene';
import { ArmoryScene } from './scenes/ArmoryScene';
import { GameOverScene } from './scenes/GameOverScene';
import { BestiaryScene } from './scenes/BestiaryScene';
import { ExploreMapScene } from './scenes/ExploreMapScene';
import { PrologueScene } from './scenes/PrologueScene';
import { ExpeditionScene } from './scenes/ExpeditionScene';
import { QteScene } from './scenes/QteScene';
import { LockScene } from './scenes/LockScene';
import { WiringScene } from './scenes/WiringScene';
import { SiegeScene } from './scenes/SiegeScene';
import { ExploreFieldScene } from './scenes/ExploreFieldScene';
import { ComicScene } from './scenes/ComicScene';
import { HeroSelectScene } from './scenes/HeroSelectScene';
import { InteriorScene } from './scenes/InteriorScene';
import { AssaultScene } from './scenes/AssaultScene';
import { PauseScene } from './scenes/PauseScene';
import { GameState } from './state/GameState';
import { AudioManager } from './audio/AudioManager';
import { HiResPlugin, RENDER_INFO, syncCanvasSmoothing } from './render/RenderScale';
import { textureBudgetStats } from './render/installTextureBudget';

// 音效：第一次點擊／按鍵時解鎖（手機瀏覽器的自動播放限制），M 鍵靜音
AudioManager.install();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  // 畫布預設至少 1280×720（邏輯 640×360 × RENDER_SCALE），鏡頭再放大回來：
  // 版面仍是 640×360，但文字與 2 倍素材都以實際像素繪製（src/render/scalePolicy.ts）
  width: RENDER_INFO.canvasWidth,
  height: RENDER_INFO.canvasHeight,
  backgroundColor: '#111318',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { activePointers: 3 },
  physics: {
    default: 'arcade',
    arcade: { debug: false },
  },
  plugins: {
    scene: [{ key: 'HiResPlugin', plugin: HiResPlugin, mapping: 'hiRes' }],
  },
  // Pause 放最後：共用暫停覆蓋層永遠在所有玩法場景上面（launch 後仍 bringToTop）
  scene: [BootScene, MenuScene, DefenseScene, UIScene, BuildUIScene, ArmoryScene, GameOverScene, BestiaryScene, ExploreMapScene, ExpeditionScene, QteScene, LockScene, WiringScene, SiegeScene, ExploreFieldScene, ComicScene, HeroSelectScene, PrologueScene, InteriorScene, AssaultScene, PauseScene],
});

syncCanvasSmoothing(game);

// 開發模式下掛到 window，方便在主控台或自動化測試裡操作場景與量測渲染／貼圖預算
if (import.meta.env.DEV)
  Object.assign(window, { __game: game, __state: GameState, __audio: AudioManager, __render: RENDER_INFO, __textureBudget: textureBudgetStats });
