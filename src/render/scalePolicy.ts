/**
 * 1280×720 渲染規格的決策邏輯（純函式，不碰 Phaser／window，方便單元測試）。
 *
 * 規格（docs/ART_STYLE_SPEC.md §0）：
 * - 邏輯世界座標永遠 640×360，版面、物理、觸控判斷都不變。
 * - 預設畫布至少 1280×720（RENDER_SCALE ≥ 2）；桌機大螢幕用更高的偶數倍
 *   （4＝2560×1440、6＝3840×2160）。只用偶數倍的原因：素材是 2 倍密度，
 *   偶數倍時 1 個素材像素對到整數個畫布像素，不會出現 1.5 倍的不均勻像素。
 * - 低階裝置降級：?scale=1（畫布 640×360）或 ?hires=0（素材改 1 倍，
 *   畫布維持 ≥2 倍、文字仍清晰）；自動偵測到低階手機／省流量時也會降級，
 *   但明確的網址參數永遠優先（?hires=1／?scale=2 可強制開回來）。
 */

export const LOGICAL_WIDTH = 640;
export const LOGICAL_HEIGHT = 360;
/** 預設畫布下限：1280×720 */
export const MIN_DEFAULT_SCALE = 2;
/** 畫布倍率上限（6＝3840×2160，再大 fill-rate 與貼圖上傳都不划算） */
export const MAX_SCALE = 6;
/** 素材密度：2 倍素材對邏輯像素的倍率，畫布倍率必須是它的整數倍 */
export const ASSET_DENSITY = 2;

export interface ScaleEnv {
  /** 視窗 CSS 寬高 */
  innerWidth: number;
  innerHeight: number;
  /** 螢幕 CSS 寬高（視窗之後被拉大也不糊；沒有就給 0） */
  screenWidth?: number;
  screenHeight?: number;
  devicePixelRatio?: number;
  /** 粗指標（手指）且有觸控點 */
  coarsePointer?: boolean;
  maxTouchPoints?: number;
  /** navigator.deviceMemory（GB，Chrome Android 才有；iOS 沒有） */
  deviceMemory?: number;
  hardwareConcurrency?: number;
  /** navigator.connection.saveData／effectiveType */
  saveData?: boolean;
  effectiveType?: string;
  /** 網址 query（不含 ?），例如 "hires=0&scale=1" */
  search?: string;
  /** localStorage 的 llo_hires（'0' 表示玩家自己關掉 2 倍素材） */
  storedHires?: string | null;
  /** localStorage 的 llo_scale（'1'／'2'／'4'／'6'） */
  storedScale?: string | null;
}

export interface ScaleDecision {
  /** 畫布實際像素對邏輯像素的倍率（1 只出現在明確降級或自動低階降級） */
  scale: number;
  /** 是否載入 2 倍素材 */
  hires: boolean;
  /** 決策原因（除錯／載入畫面顯示用） */
  reason: string;
  canvasWidth: number;
  canvasHeight: number;
}

function parseScaleParam(v: string | null | undefined): number | null {
  if (v == null) return null;
  const n = Number(v);
  // 只接受 1（降級）與偶數倍（2 倍素材整數對齊）；3、5 這種奇數倍會讓素材像素不均，直接忽略
  if (n === 1 || (Number.isInteger(n) && n % ASSET_DENSITY === 0 && n >= MIN_DEFAULT_SCALE && n <= MAX_SCALE)) return n;
  return null;
}

/** 自動低階判定：只看有把握的訊號，避免誤傷 iPhone（iOS 不給 deviceMemory）。 */
export function isLowEndDevice(env: ScaleEnv): boolean {
  if (!env.coarsePointer) return false;
  const mem = env.deviceMemory;
  if (mem !== undefined && mem <= 2) return true;
  // 記憶體 ≤4GB 且核心 ≤4：低階 Android 典型規格；單一訊號不夠（中階機也會是 4GB）
  if (mem !== undefined && mem <= 4 && (env.hardwareConcurrency ?? 99) <= 4) return true;
  return false;
}

/** 省流量／極慢網路：只降素材（下載量），畫布維持 2 倍讓文字清晰。 */
export function isDataSaver(env: ScaleEnv): boolean {
  return !!env.saveData || env.effectiveType === 'slow-2g' || env.effectiveType === '2g';
}

export function decideScale(env: ScaleEnv): ScaleDecision {
  const q = new URLSearchParams(env.search ?? '');
  const touch = !!env.coarsePointer && (env.maxTouchPoints ?? 0) > 0;

  // ── 素材倍率 ──
  let hires: boolean;
  let hiresReason: string;
  if (q.has('hires')) {
    hires = q.get('hires') !== '0';
    hiresReason = hires ? '?hires 強制開啟' : '?hires=0 降級';
  } else if (env.storedHires === '0') {
    hires = false;
    hiresReason = 'llo_hires=0';
  } else if (isLowEndDevice(env)) {
    hires = false;
    hiresReason = '自動低階降級（記憶體／核心）';
  } else if (isDataSaver(env)) {
    hires = false;
    hiresReason = '省流量／慢速網路，素材降 1 倍';
  } else {
    hires = true;
    hiresReason = '預設 2 倍素材';
  }

  // ── 畫布倍率 ──
  const explicit = parseScaleParam(q.get('scale')) ?? parseScaleParam(env.storedScale);
  let scale: number;
  let scaleReason: string;
  if (explicit !== null) {
    scale = explicit;
    scaleReason = `明確指定 ${explicit} 倍`;
  } else if (isLowEndDevice(env) && !q.has('hires')) {
    // 自動低階：畫布也降到 640×360 省 fill-rate；但玩家用 ?hires=1 明確要求高畫質時不降畫布
    scale = 1;
    scaleReason = '自動低階降級（畫布 640×360）';
  } else if (touch) {
    // 手機／平板固定 2 倍（1280×720）：素材密度就是 2 倍，再高只有文字更銳、fill-rate 翻倍
    scale = MIN_DEFAULT_SCALE;
    scaleReason = '觸控裝置固定 2 倍';
  } else {
    const dpr = env.devicePixelRatio || 1;
    // 用螢幕較長邊估計：視窗之後被拉大／全螢幕也不會糊掉
    const w = Math.max(env.innerWidth, env.screenWidth ?? 0, env.screenHeight ?? 0) * dpr;
    const h = Math.max(env.innerHeight, Math.min(env.screenWidth ?? 0, env.screenHeight ?? 0)) * dpr;
    const fit = Math.min(w / LOGICAL_WIDTH, h / LOGICAL_HEIGHT);
    // 偶數倍階梯：fit > 2.5 才上 4 倍（1080p 螢幕縮小顯示平滑、文字最銳），fit > 5 上 6 倍（4K）
    scale = fit > 5 ? 6 : fit > 2.5 ? 4 : MIN_DEFAULT_SCALE;
    scaleReason = `桌機 fit=${fit.toFixed(2)}`;
  }

  return {
    scale,
    hires,
    reason: `${scaleReason}；${hiresReason}`,
    canvasWidth: LOGICAL_WIDTH * scale,
    canvasHeight: LOGICAL_HEIGHT * scale,
  };
}

/** 從瀏覽器環境收集決策輸入（測試與非瀏覽器環境不要呼叫這個）。 */
export function browserScaleEnv(): ScaleEnv {
  if (typeof window === 'undefined') return { innerWidth: LOGICAL_WIDTH, innerHeight: LOGICAL_HEIGHT };
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  let storedHires: string | null = null;
  let storedScale: string | null = null;
  try {
    storedHires = window.localStorage?.getItem('llo_hires') ?? null;
    storedScale = window.localStorage?.getItem('llo_scale') ?? null;
  } catch {
    /* localStorage 被擋就當沒設定 */
  }
  return {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    screenWidth: window.screen?.width ?? 0,
    screenHeight: window.screen?.height ?? 0,
    devicePixelRatio: window.devicePixelRatio || 1,
    coarsePointer: !!window.matchMedia?.('(pointer: coarse)').matches,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: navigator.hardwareConcurrency,
    saveData: nav.connection?.saveData,
    effectiveType: nav.connection?.effectiveType,
    search: window.location.search.replace(/^\?/, ''),
    storedHires,
    storedScale,
  };
}

/** 全遊戲唯一的渲染決策（模組載入時算一次；改參數要重新整理頁面）。 */
export const SCALE_DECISION: ScaleDecision = decideScale(browserScaleEnv());
