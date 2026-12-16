import { SFX, renderSfx } from './SfxBank';
import { LOOP_RATE, renderCricket, renderLoop, type LoopName } from './MusicBank';

/**
 * 音效總管（單例）：
 * - 主音量／音效／音樂／環境音 四條音量匯流排，設定存在 localStorage
 * - 靜音（M 鍵或 HUD 按鈕）
 * - 每次播放隨機挑變體 + 微調音高，避免重複感
 * - 依世界 x 座標做左右聲道（StereoPanner）與遠距衰減
 * - 同種音效限制同時發聲數與最短間隔，霰彈槍不會爆音
 * - 手機自動播放限制：第一次觸控／按鍵時才建立並 resume AudioContext
 * - 切到背景分頁時暫停，回來再繼續
 *
 * 不依賴 Phaser 的 sound 系統，所以任何場景都能直接 import 使用。
 */

export interface AudioSettings {
  master: number;
  sfx: number;
  music: number;
  ambient: number;
  muted: boolean;
}

export interface PlayOptions {
  /** -1（左）～ 1（右） */
  pan?: number;
  /** 額外音量倍率 */
  volume?: number;
  /** 額外音高（半音） */
  semitones?: number;
  /** 延遲幾秒再播 */
  delay?: number;
}

/** 之後若想換成真實錄音（CC0），在這裡把音效名稱對到 public/ 底下的檔案即可 */
const SAMPLE_OVERRIDES: Partial<Record<string, string[]>> = {
  // shot_pistol: ['assets/audio/pistol_1.ogg', 'assets/audio/pistol_2.ogg'],
};

const SETTINGS_KEY = 'llo-audio';
const DEFAULTS: AudioSettings = { master: 0.8, sfx: 0.9, music: 0.5, ambient: 0.6, muted: false };

/** menu 選單、day 白天布置／大地圖、explore 白天探索（緊張層隨霧屍淡入）、night 夜晚防守／室內 */
export type Mood = 'off' | 'menu' | 'day' | 'explore' | 'night';

/** 每種 mood 的兩層循環與底層音量（第二層由 setIntensity 控制） */
const MOOD_LAYERS: Record<Exclude<Mood, 'off'>, { base: LoopName; tension: LoopName; baseLevel: number }> = {
  menu: { base: 'music_calm', tension: 'music_tension', baseLevel: 0.8 },
  day: { base: 'music_day', tension: 'music_day_drive', baseLevel: 0.9 },
  explore: { base: 'music_day', tension: 'music_day_drive', baseLevel: 0.95 },
  night: { base: 'music_calm', tension: 'music_tension', baseLevel: 1 },
};

interface Voice {
  src: AudioBufferSourceNode;
  started: number;
}

class AudioManagerImpl {
  settings: AudioSettings = { ...DEFAULTS };
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<'sfx' | 'music' | 'ambient', GainNode>;
  private buffers = new Map<string, AudioBuffer[]>();
  private voices = new Map<string, Voice[]>();
  private lastPlay = new Map<string, number>();
  private loops = new Map<LoopName, AudioBuffer>();
  private crickets: AudioBuffer[] = [];
  private musicNodes: { base: GainNode; tension: GainNode; baseLevel: number; baseName: LoopName; tensionName: LoopName; sources: AudioBufferSourceNode[] } | null = null;
  private windNode: { gain: GainNode; src: AudioBufferSourceNode } | null = null;
  private mood: Mood = 'off';
  private intensity = 0;
  private cricketTimer: number | null = null;
  private listeners: ((s: AudioSettings) => void)[] = [];
  private warmQueue: [string, number][] = [];
  private warming = false;
  /** 換成真實錄音的音效：不再用程式生成 */
  private overridden = new Set<string>();

  constructor() {
    this.loadSettings();
  }

  /** 在遊戲啟動時呼叫一次：掛上解鎖與分頁切換的監聽 */
  install(): void {
    const unlock = () => {
      this.ensureContext();
      if (!this.paused) void this.ctx?.resume();
    };
    for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { capture: true, passive: true });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat) this.toggleMute();
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else if (!this.paused) void this.ctx.resume();
    });
  }

  get unlocked(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** 暫停選單開著：整個 AudioContext 凍結（音樂、環境音、進行中的音效都停在原地） */
  private paused = false;

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else if (!document.hidden) void this.ctx.resume();
  }

  // ── 設定 ─────────────────────────────────────────────

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) this.settings = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<AudioSettings>) };
    } catch {
      // 讀不到就用預設值
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // 隱私模式寫不進去，忽略
    }
  }

  set(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    for (const k of ['master', 'sfx', 'music', 'ambient'] as const) {
      this.settings[k] = Math.min(1, Math.max(0, Math.round(this.settings[k] * 10) / 10));
    }
    this.saveSettings();
    this.applyVolumes();
    this.listeners.forEach((fn) => fn(this.settings));
  }

  toggleMute(): void {
    this.set({ muted: !this.settings.muted });
  }

  /** 設定改變時通知（給 HUD 的喇叭圖示）；回傳取消函式 */
  onChange(fn: (s: AudioSettings) => void): () => void {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((f) => f !== fn));
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const s = this.settings;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, now, 0.03);
    this.buses.sfx.gain.setTargetAtTime(s.sfx, now, 0.03);
    this.buses.music.gain.setTargetAtTime(s.music, now, 0.05);
    this.buses.ambient.gain.setTargetAtTime(s.ambient, now, 0.05);
  }

  // ── 初始化 ───────────────────────────────────────────

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor();
    this.ctx = ctx;
    // 主匯流排後面接一個壓縮器，很多聲音疊在一起時不會破音
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    this.buses = {
      sfx: ctx.createGain(),
      music: ctx.createGain(),
      ambient: ctx.createGain(),
    };
    Object.values(this.buses).forEach((g) => g.connect(this.master));
    this.applyVolumes();
    // 解鎖後利用空檔預先算好所有音效，之後第一次播放就不會卡。
    // 戰鬥中一定會用到的（揮擊、命中、死亡、槍聲）排前面；一次只算一個變體，不會一口氣卡住好幾幀
    const names = Object.keys(SFX);
    const hot = (n: string) => (/^(melee|flesh|zombie_|headshot|shot|barricade_|armor_|ui)/.test(n) ? 0 : 1);
    names.sort((a, b) => hot(a) - hot(b));
    // 先把每種音效的第一個變體算好，再回頭補其他變體
    const maxV = Math.max(...names.map((n) => SFX[n].variants));
    for (let v = 0; v < maxV; v++) for (const n of names) if (v < SFX[n].variants) this.warmQueue.push([n, v]);
    this.warmUp();
    this.loadOverrides();
    if (this.mood !== 'off') this.startMood(this.mood);
    return ctx;
  }

  private warmUp(): void {
    if (this.warming) return;
    this.warming = true;
    const ric = (window as unknown as { requestIdleCallback?: (cb: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const step = (budget: number) => {
      const end = performance.now() + budget;
      // 至少算一個，之後在預算內能算幾個算幾個
      do {
        const next = this.warmQueue.shift();
        if (!next) {
          this.warming = false;
          return;
        }
        this.renderVariant(next[0], next[1]);
      } while (performance.now() < end);
      if (ric) ric((d) => step(Math.max(1, d.timeRemaining() - 2)), { timeout: 200 });
      else setTimeout(() => step(4), 20);
    };
    step(4);
  }

  private loadOverrides(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const [name, urls] of Object.entries(SAMPLE_OVERRIDES)) {
      if (!urls?.length) continue;
      Promise.all(urls.map((u) => fetch(u).then((r) => r.arrayBuffer()).then((ab) => ctx.decodeAudioData(ab))))
        .then((bufs) => {
          this.buffers.set(name, bufs);
          this.overridden.add(name);
        })
        .catch(() => {
          // 載入失敗就繼續用程式生成的版本
        });
    }
  }

  private toBuffer(data: Float32Array, rate: number, right?: Float32Array): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(right ? 2 : 1, data.length, rate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    if (right) buf.copyToChannel(right as Float32Array<ArrayBuffer>, 1);
    return buf;
  }

  /** 算出某個音效的第 v 個變體（已經算過就直接回傳） */
  private renderVariant(name: string, v: number): AudioBuffer | undefined {
    const def = SFX[name];
    if (!def || !this.ctx) return undefined;
    let list = this.buffers.get(name);
    if (!list) this.buffers.set(name, (list = []));
    if (this.overridden.has(name)) return list[v % list.length];
    if (!list[v]) list[v] = this.toBuffer(renderSfx(name, v, this.ctx.sampleRate), this.ctx.sampleRate);
    return list[v];
  }

  /**
   * 挑一個已經算好的變體。還沒預熱到的音效只當場算一個變體（以前會一次算完全部變體，
   * 打擊瞬間第一次播某個音效時手機會頓一下），其他變體交給背景慢慢補。
   */
  private pickBuffer(name: string): AudioBuffer | undefined {
    const ready = (this.buffers.get(name) ?? []).filter(Boolean);
    if (ready.length) return ready[Math.floor(Math.random() * ready.length)];
    return this.renderVariant(name, Math.floor(Math.random() * SFX[name].variants));
  }

  // ── 播放音效 ─────────────────────────────────────────

  /** 介面音效 */
  ui(kind: 'tap' | 'confirm' | 'back' = 'tap'): void {
    this.play(`ui_${kind}`);
  }

  has(name: string): boolean {
    return name in SFX;
  }

  play(name: string, opts: PlayOptions = {}): void {
    const ctx = this.ctx;
    const def = SFX[name];
    if (!ctx || !def || ctx.state !== 'running' || this.settings.muted) return;
    const nowMs = performance.now();
    if (nowMs - (this.lastPlay.get(name) ?? -1e9) < def.minGapMs) return;
    this.lastPlay.set(name, nowMs);

    const buffer = this.pickBuffer(name);
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const semis = (Math.random() * 2 - 1) * def.pitch + (opts.semitones ?? 0);
    src.playbackRate.value = 2 ** (semis / 12);

    const gain = ctx.createGain();
    gain.gain.value = def.volume * (opts.volume ?? 1);
    let node: AudioNode = src;
    node.connect(gain);
    node = gain;
    if (opts.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, opts.pan));
      node.connect(p);
      node = p;
    }
    node.connect(this.buses.sfx);

    // 超過同時發聲上限：把最舊的那個淡掉
    const active = (this.voices.get(name) ?? []).filter((v) => v.started + (v.src.buffer?.duration ?? 0) * 1000 > nowMs);
    if (active.length >= def.maxVoices) {
      const oldest = active.shift()!;
      try {
        oldest.src.stop(ctx.currentTime + 0.02);
      } catch {
        // 已經停了
      }
    }
    active.push({ src, started: nowMs });
    this.voices.set(name, active);
    src.start(ctx.currentTime + (opts.delay ?? 0));
  }

  // ── 音樂與環境音 ─────────────────────────────────────

  /** 目前的音樂氛圍（除錯／自動化驗證用） */
  get currentMood(): Mood {
    return this.mood;
  }

  /** AudioContext 狀態（還沒解鎖回 'none'；暫停凍結時是 'suspended'） */
  get contextState(): string {
    return this.ctx?.state ?? 'none';
  }

  /**
   * 切換整體氛圍：menu 只有平靜音樂；day 白天布置／大地圖用明亮配樂；
   * explore 同白天配樂但緊張層（輕敲擊＋跳動低音）隨霧屍數量淡入；
   * night 加上夜風、蟲鳴與心跳鼓動態配樂。切換一律交叉淡化（舊層 1.5 秒淡出、
   * 新層慢淡入），不爆音；暫停凍結（setPaused suspend）期間切換也只是排程，
   * resume 後照樣淡入。
   */
  setMood(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    if (this.ctx) this.startMood(mood);
  }

  /** 0..1：戰鬥緊張度，決定第二層配樂（夜晚心跳鼓／白天輕敲擊）的音量；menu/day 不吃緊張度 */
  setIntensity(v: number): void {
    this.intensity = Math.max(0, Math.min(1, v));
    if (!this.ctx || !this.musicNodes) return;
    const eff = this.mood === 'night' || this.mood === 'explore' ? this.intensity : 0;
    const t = this.ctx.currentTime;
    this.musicNodes.tension.gain.setTargetAtTime(eff * 0.9, t, 1.2);
    this.musicNodes.base.gain.setTargetAtTime(this.musicNodes.baseLevel * (1 - eff * 0.35), t, 1.5);
  }

  private getLoop(name: LoopName): AudioBuffer {
    let b = this.loops.get(name);
    if (!b) {
      const s = renderLoop(name);
      b = this.toBuffer(s.left, LOOP_RATE, s.right);
      this.loops.set(name, b);
    }
    return b;
  }

  private startMood(mood: Mood): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    if (mood !== 'off') {
      const def = MOOD_LAYERS[mood];
      const cur = this.musicNodes;
      // 同一組循環（day↔explore、menu↔night）：不重啟樂句，只調音量與環境音，拍子不跳
      if (cur && cur.baseName === def.base && cur.tensionName === def.tension) {
        cur.baseLevel = def.baseLevel;
        this.setIntensity(mood === 'night' || mood === 'explore' ? this.intensity : 0);
        if (mood === 'night' && !this.windNode) this.startAmbient(t + 0.1);
        if (mood !== 'night' && this.windNode) this.stopAmbient(2);
        return;
      }
    }
    // 先淡出舊的
    this.stopMusic(1.5);
    this.stopAmbient(2);
    if (mood === 'off') return;

    // 音樂：兩層同時開始，保持拍子對齊；增益從 0 慢淡入，和舊層的淡出交叉
    const def = MOOD_LAYERS[mood];
    const base = ctx.createGain();
    const tension = ctx.createGain();
    base.gain.value = 0;
    tension.gain.value = 0;
    base.connect(this.buses.music);
    tension.connect(this.buses.music);
    const layers: [LoopName, GainNode][] = [
      [def.base, base],
      [def.tension, tension],
    ];
    const start = t + 0.1;
    const sources = layers.map(([name, g]) => {
      const src = ctx.createBufferSource();
      src.buffer = this.getLoop(name);
      src.loop = true;
      src.connect(g);
      src.start(start);
      return src;
    });
    base.gain.setTargetAtTime(def.baseLevel, start, 1.5);
    this.musicNodes = { base, tension, baseLevel: def.baseLevel, baseName: def.base, tensionName: def.tension, sources };
    this.setIntensity(mood === 'night' || mood === 'explore' ? this.intensity : 0);

    if (mood === 'night') this.startAmbient(start);
  }

  /** 夜風＋蟲鳴（只有 night） */
  private startAmbient(start: number): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(this.buses.ambient);
    const src = ctx.createBufferSource();
    src.buffer = this.getLoop('ambient_wind');
    src.loop = true;
    src.connect(g);
    src.start(start);
    g.gain.setTargetAtTime(0.7, start, 2);
    this.windNode = { gain: g, src };
    this.scheduleCricket();
  }

  private stopMusic(fade: number): void {
    const m = this.musicNodes;
    if (!m || !this.ctx) return;
    const t = this.ctx.currentTime;
    m.base.gain.cancelScheduledValues(t);
    m.tension.gain.cancelScheduledValues(t);
    m.base.gain.setTargetAtTime(0, t, fade / 4);
    m.tension.gain.setTargetAtTime(0, t, fade / 4);
    m.sources.forEach((s) => s.stop(t + fade + 0.1));
    this.musicNodes = null;
  }

  private stopAmbient(fade: number): void {
    if (this.cricketTimer !== null) {
      clearTimeout(this.cricketTimer);
      this.cricketTimer = null;
    }
    const w = this.windNode;
    if (!w || !this.ctx) return;
    const t = this.ctx.currentTime;
    w.gain.gain.cancelScheduledValues(t);
    w.gain.gain.setTargetAtTime(0, t, fade / 4);
    w.src.stop(t + fade + 0.1);
    this.windNode = null;
  }

  /** 蟲鳴：隨機間隔、隨機左右，戰鬥越激烈越安靜（蟲也會怕） */
  private scheduleCricket(): void {
    const wait = 1500 + Math.random() * 4000;
    this.cricketTimer = window.setTimeout(() => {
      const ctx = this.ctx;
      if (!ctx || this.mood !== 'night') return;
      if (ctx.state === 'running' && !this.settings.muted && Math.random() > this.intensity) {
        if (this.crickets.length === 0) {
          for (let i = 0; i < 4; i++) this.crickets.push(this.toBuffer(renderCricket(500 + i, LOOP_RATE), LOOP_RATE));
        }
        const src = ctx.createBufferSource();
        src.buffer = this.crickets[Math.floor(Math.random() * this.crickets.length)];
        src.playbackRate.value = 0.95 + Math.random() * 0.1;
        const g = ctx.createGain();
        g.gain.value = 0.06 + Math.random() * 0.06;
        const p = ctx.createStereoPanner();
        p.pan.value = Math.random() * 1.6 - 0.8;
        src.connect(g).connect(p).connect(this.buses.ambient);
        src.start();
      }
      this.scheduleCricket();
    }, wait);
  }
}

export const AudioManager = new AudioManagerImpl();
