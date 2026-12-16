/**
 * 執行期合成貼圖的記憶體預算（純邏輯，不碰 Phaser，方便單元測試）。
 *
 * 背景：霧屍換裝（zb_*）、路人（civ_*）、隊員（crew_*）都是執行期合成的
 * canvas 貼圖，key 帶隨機 seed／外觀參數，原本只進不出、沒有上限。
 * 2 倍素材下每張 zb_ 霧屍約 4.4MiB（69 格 × 128×128，GPU 與 canvas 各一份），
 * 打一晚累積幾十種外觀就是幾百 MiB，手機瀏覽器會直接被系統回收。
 *
 * 這裡只管「哪些可以淘汰」的決策：LRU＋byte 預算＋使用中保護。
 * 真正的貼圖移除在 installTextureBudget.ts（render 層，不改角色程式）。
 */

/**
 * 「邏輯上還在用、但當下沒有場景物件引用」的貼圖提供者（例如霧屍外觀池：
 * 擲好外觀、還沒生成，或霧中人影借用的外觀）。淘汰時一併保護，
 * 否則貼圖＋動畫被回收後，生成當下會跳 Missing animation／定格。
 */
const protectedProviders = new Set<() => Iterable<string>>();

export function registerProtectedTextures(fn: () => Iterable<string>): void {
  protectedProviders.add(fn);
}

export function collectProtectedTextures(): Set<string> {
  const out = new Set<string>();
  for (const fn of protectedProviders) for (const k of fn()) out.add(k);
  return out;
}

/** 受預算管理的合成貼圖 key（底圖 crew_bases* 是載入素材，不在此列） */
export function isManagedTexture(key: string): boolean {
  if (key === 'crew_bases' || key === 'crew_bases_regions') return false;
  return /^(zb_|civ_|crew_)/.test(key);
}

/**
 * 合成貼圖預算：GPU 貼圖 byte 上限（canvas 背景約再一份同等大小）。
 * 64MiB ≈ 14 張 zb_ 霧屍或 27 張 civ_／crew_；使用中的貼圖永遠不淘汰，
 * 所以同屏怪很多時可以暫時超額，怪死光／換場景後下一次合成時回收。
 */
export const COMPOSITE_TEXTURE_BUDGET_BYTES = 64 * 1024 * 1024;
export const COMPOSITE_TEXTURE_MAX_COUNT = 48;

interface Entry {
  bytes: number;
  lastUsed: number;
}

export class TextureBudget {
  private entries = new Map<string, Entry>();
  private clock = 0;
  evictedTotal = 0;
  evictedBytesTotal = 0;

  constructor(
    readonly maxBytes: number = COMPOSITE_TEXTURE_BUDGET_BYTES,
    readonly maxCount: number = COMPOSITE_TEXTURE_MAX_COUNT,
  ) {}

  /** 登記一張合成貼圖（重複登記＝更新大小並視為剛用過） */
  track(key: string, bytes: number): void {
    this.entries.set(key, { bytes: Math.max(0, bytes), lastUsed: ++this.clock });
  }

  /** 標記使用中（LRU 排序往後推）；沒登記過的 key 忽略 */
  touch(key: string): void {
    const e = this.entries.get(key);
    if (e) e.lastUsed = ++this.clock;
  }

  forget(key: string): void {
    this.entries.delete(key);
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get count(): number {
    return this.entries.size;
  }

  get totalBytes(): number {
    let sum = 0;
    for (const e of this.entries.values()) sum += e.bytes;
    return sum;
  }

  /**
   * 挑出要淘汰的 key：由最久沒用的開始，直到回到預算內。
   * inUse 裡的永遠不挑；全部都在使用中就回傳空陣列（允許暫時超額，不弄壞畫面）。
   * 挑出的 key 會同時從預算表移除。
   */
  evictCandidates(inUse: ReadonlySet<string>): string[] {
    if (this.totalBytes <= this.maxBytes && this.count <= this.maxCount) return [];
    const sorted = [...this.entries.entries()]
      .filter(([k]) => !inUse.has(k))
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    const out: string[] = [];
    let bytes = this.totalBytes;
    let count = this.count;
    for (const [key, e] of sorted) {
      if (bytes <= this.maxBytes && count <= this.maxCount) break;
      out.push(key);
      bytes -= e.bytes;
      count--;
      this.entries.delete(key);
      this.evictedTotal++;
      this.evictedBytesTotal += e.bytes;
    }
    return out;
  }

  stats(): { count: number; bytes: number; maxBytes: number; maxCount: number; evictedTotal: number; evictedBytesTotal: number } {
    return {
      count: this.count,
      bytes: this.totalBytes,
      maxBytes: this.maxBytes,
      maxCount: this.maxCount,
      evictedTotal: this.evictedTotal,
      evictedBytesTotal: this.evictedBytesTotal,
    };
  }
}

/** 貼圖的 GPU 記憶體估算（RGBA8，未計 mipmap；pixelArt 模式通常不開 mipmap） */
export function textureBytes(width: number, height: number): number {
  return Math.max(0, width) * Math.max(0, height) * 4;
}
