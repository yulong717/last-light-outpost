import Phaser from 'phaser';
import { TextureBudget, collectProtectedTextures, isManagedTexture, textureBytes } from './textureBudget';

/**
 * 把 TextureBudget 接上 Phaser（render 層，不改 ZombieComposer／CrewArt）：
 * 監聽貼圖加入事件登記 zb_／civ_／crew_ 合成貼圖，超額時淘汰
 * 「沒有任何場景物件正在用」的最舊貼圖，連同它的動畫一起移除；
 * 之後同外觀再出現時，合成程式會照舊重畫（key 不存在就重建）。
 */

let installed: TextureBudget | null = null;

/** 目前合成貼圖預算狀態（除錯／量測用）；還沒安裝回傳 null */
export function textureBudgetStats(): ReturnType<TextureBudget['stats']> | null {
  return installed?.stats() ?? null;
}

/** 收集所有場景（含容器內）正在使用的貼圖 key */
function inUseKeys(game: Phaser.Game): Set<string> {
  const used = new Set<string>();
  const visit = (list: Phaser.GameObjects.GameObject[]) => {
    for (const o of list) {
      const tex = (o as Phaser.GameObjects.Image).texture;
      if (tex?.key) used.add(tex.key);
      const inner = (o as Phaser.GameObjects.Container).list;
      if (Array.isArray(inner)) visit(inner);
    }
  };
  for (const scene of game.scene.scenes) {
    if (scene.children) visit(scene.children.list);
  }
  return used;
}

/** 合成貼圖衍生的動畫 key（霧屍三招＋撲倒、隊員走路／倒地／射擊） */
const ANIM_SUFFIXES = ['_walk', '_attack', '_death', '_death_fwd', '_shoot'];

export function installTextureBudget(scene: Phaser.Scene): TextureBudget {
  if (installed) return installed;
  const budget = new TextureBudget();
  installed = budget;
  const game = scene.game;
  const textures = scene.textures;

  // 安裝前就存在的合成貼圖也登記（BootScene.create 的隊員圖在安裝後才建，這裡是保險）
  for (const key of textures.getTextureKeys()) {
    if (!isManagedTexture(key)) continue;
    const src = textures.get(key).source[0];
    if (src) budget.track(key, textureBytes(src.width, src.height));
  }

  textures.on('addtexture', (key: string) => {
    if (!isManagedTexture(key)) return;
    const src = textures.get(key)?.source[0];
    if (!src) return;
    budget.track(key, textureBytes(src.width, src.height));
    // 使用中的先 touch 成最近使用，LRU 才不會誤殺同屏的怪／隊員；
    // 剛建好的這張還沒被任何物件引用，也要保護（呼叫端馬上要用）
    const used = inUseKeys(game);
    used.add(key);
    for (const k of collectProtectedTextures()) used.add(k);
    for (const k of used) budget.touch(k);
    for (const victim of budget.evictCandidates(used)) {
      for (const suffix of ANIM_SUFFIXES) {
        if (scene.anims.exists(`${victim}${suffix}`)) scene.anims.remove(`${victim}${suffix}`);
      }
      if (textures.exists(victim)) textures.remove(victim);
    }
  });

  // 外部移除（場景清理等）時同步預算表
  textures.on('removetexture', (key: string) => budget.forget(key));
  return budget;
}
