import { Biquad, env, rng, type Rng } from './dsp';

/**
 * 程式化的環境音與背景音樂。全部在瀏覽器裡算出可無縫循環的波形，
 * 用較低的取樣率（22050Hz）省下計算時間，低頻為主的聲音聽不出差別。
 *
 * 音樂分兩層、長度相同、同時開始播放：
 *   夜晚 music_calm    陰暗的合成器長音 + 零星鐘聲（選單／波次間）
 *        music_tension 心跳鼓 + 八分音符低音脈衝（霧屍多時淡入）
 *   白天 music_day        明亮長音 + 撥弦琶音（布置／大地圖／探索）
 *        music_day_drive  輕敲擊 + 跳動低音（探索中霧屍多時淡入，取代心跳鼓）
 * AudioManager 依場上霧屍數量調整第二層的音量，做出動態配樂。
 * 白天用 A 小調的關係大調（C 大調）與同一組音高材料、同一循環長度與速度，
 * 只是調式轉亮、音色開闊、節奏從「停滯」變「往前走」，和夜晚是同一種音樂語言。
 */
export const LOOP_RATE = 22050;

export interface Stereo {
  left: Float32Array;
  right: Float32Array;
}

const BPM = 120;
const BEAT = 60 / BPM;
/** 4 個和弦，每個 2 小節（8 拍） */
const CHORD_BEATS = 8;
/** A 小調：Am – F – Dm – E，低八度 */
const CHORDS: number[][] = [
  [57, 60, 64],
  [53, 57, 60],
  [50, 53, 57],
  [52, 56, 59],
];
const ROOTS = [33, 29, 26, 28];
const LOOP_SECONDS = CHORDS.length * CHORD_BEATS * BEAT;

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

/** 長度 loop + tail 的聲音，把尾巴疊回開頭，得到完美無縫的循環 */
function wrap(data: Float32Array, loopLen: number): Float32Array {
  const out = data.slice(0, loopLen);
  for (let i = loopLen; i < data.length; i++) out[i - loopLen] += data[i];
  return out;
}

function normalizeStereo(s: Stereo, peak: number): Stereo {
  let max = 0;
  for (const ch of [s.left, s.right]) for (let i = 0; i < ch.length; i++) max = Math.max(max, Math.abs(ch[i]));
  const k = max > 0 ? peak / max : 1;
  for (const ch of [s.left, s.right]) for (let i = 0; i < ch.length; i++) ch[i] *= k;
  return s;
}

function renderPad(r: Rng, fs: number, side: number): Float32Array {
  const loopLen = Math.floor(LOOP_SECONDS * fs);
  const tail = Math.floor(3 * fs);
  const out = new Float32Array(loopLen + tail);
  const chordLen = CHORD_BEATS * BEAT;
  CHORDS.forEach((chord, ci) => {
    const start = Math.floor(ci * chordLen * fs);
    const n = Math.floor((chordLen + 2.5) * fs);
    const lp = new Biquad('lp', fs, 600, 0.9);
    const voices = chord.flatMap((note) =>
      [-1, 1].map((d) => ({ f: midi(note) * (1 + d * 0.004 + side * 0.002), ph: r() })),
    );
    // 和弦根音再低八度，讓畫面底下有重量
    voices.push({ f: midi(chord[0] - 12), ph: r() });
    for (let i = 0; i < n && start + i < out.length; i++) {
      const t = i / fs;
      if (i % 64 === 0) lp.set(380 + 260 * Math.sin((2 * Math.PI * (ci * chordLen + t)) / 7 + side));
      let s = 0;
      for (const v of voices) {
        v.ph = (v.ph + v.f / fs) % 1;
        s += v.ph * 2 - 1;
      }
      // 慢起慢收的長音
      const amp = Math.min(1, t / 1.2) * Math.min(1, Math.max(0, (chordLen + 2.5 - t) / 2.5));
      out[start + i] += lp.run(s / voices.length) * amp * 0.5;
    }
  });

  // 零星的高音鐘聲：A 小調五聲音階，固定種子所以每次一樣
  const scale = [69, 72, 74, 76, 79, 81];
  for (let k = 0; k < 7; k++) {
    if (r() < 0.35) continue;
    const at = Math.floor((k * 4 + 1 + Math.floor(r() * 3)) * BEAT * fs);
    const f = midi(scale[Math.floor(r() * scale.length)]);
    const n = Math.floor(3 * fs);
    for (let i = 0; i < n && at + i < out.length; i++) {
      const t = i / fs;
      const bell = Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2.76 * t) * env(t, 0.3);
      out[at + i] += bell * env(t, 1.1, 0.005) * 0.12 * (side > 0 ? 0.7 : 1);
    }
  }
  return wrap(out, loopLen);
}

function renderTension(r: Rng, fs: number, side: number): Float32Array {
  const loopLen = Math.floor(LOOP_SECONDS * fs);
  const out = new Float32Array(loopLen + Math.floor(1 * fs));
  const totalBeats = CHORDS.length * CHORD_BEATS;
  // 心跳鼓：每拍「咚—咚」
  for (let b = 0; b < totalBeats; b++) {
    for (const [off, gain] of [
      [0, 1],
      [0.22, 0.6],
    ] as const) {
      const at = Math.floor((b * BEAT + off) * fs);
      let ph = 0;
      const n = Math.floor(0.35 * fs);
      for (let i = 0; i < n && at + i < out.length; i++) {
        const t = i / fs;
        ph += (2 * Math.PI * (48 + 70 * Math.exp(-t / 0.03))) / fs;
        out[at + i] += Math.sin(ph) * env(t, 0.09, 0.002) * 0.55 * gain;
      }
    }
  }
  // 八分音符低音脈衝，跟著和弦根音走
  const lp = new Biquad('lp', fs, 400, 2);
  for (let e = 0; e < totalBeats * 2; e++) {
    const root = ROOTS[Math.floor(e / (CHORD_BEATS * 2))];
    const f = midi(root + 12) * (1 + side * 0.003);
    const at = Math.floor(e * (BEAT / 2) * fs);
    const n = Math.floor((BEAT / 2) * fs);
    let ph = r();
    const accent = e % 4 === 0 ? 1 : 0.65;
    for (let i = 0; i < n && at + i < out.length; i++) {
      const t = i / fs;
      ph = (ph + f / fs) % 1;
      if (i % 32 === 0) lp.set(200 + 900 * env(t, 0.05));
      out[at + i] += lp.run(ph * 2 - 1) * env(t, 0.12, 0.003) * 0.35 * accent;
    }
  }
  // 遠處的金屬敲擊（每 2 小節一下，左右聲道錯開）
  for (let bar = 0; bar < totalBeats / 4; bar += 2) {
    const at = Math.floor((bar * 4 + 3.5) * BEAT * fs + side * 0.01 * fs);
    const n = Math.floor(1.2 * fs);
    const partials = [311, 467, 702].map((f) => f * (0.98 + r() * 0.04));
    for (let i = 0; i < n && at + i < out.length; i++) {
      const t = i / fs;
      let s = 0;
      for (const p of partials) s += Math.sin(2 * Math.PI * p * t);
      out[at + i] += s * env(t, 0.35, 0.002) * 0.05;
    }
  }
  return wrap(out, loopLen);
}

/** 白天和弦：C – G – Am – F（A 小調的關係大調，同音高材料轉亮），比夜晚高一個八度區間 */
const DAY_CHORDS: number[][] = [
  [60, 64, 67],
  [55, 59, 62],
  [57, 60, 64],
  [53, 57, 60],
];
const DAY_ROOTS = [36, 31, 33, 29];

/** 白天底層：開闊的長音 + 八分音符撥弦琶音 + 半音符柔和低音 */
function renderDay(r: Rng, fs: number, side: number): Float32Array {
  const loopLen = Math.floor(LOOP_SECONDS * fs);
  const tail = Math.floor(3 * fs);
  const out = new Float32Array(loopLen + tail);
  const chordLen = CHORD_BEATS * BEAT;
  DAY_CHORDS.forEach((chord, ci) => {
    const start = Math.floor(ci * chordLen * fs);
    const n = Math.floor((chordLen + 2) * fs);
    // 低通開得比夜晚高一倍多：同樣的鋸齒長音，白天聽起來是「透光」的
    const lp = new Biquad('lp', fs, 1400, 0.7);
    const voices = chord.flatMap((note) =>
      [-1, 1].map((d) => ({ f: midi(note) * (1 + d * 0.003 + side * 0.002), ph: r() })),
    );
    for (let i = 0; i < n && start + i < out.length; i++) {
      const t = i / fs;
      if (i % 64 === 0) lp.set(1100 + 500 * Math.sin((2 * Math.PI * (ci * chordLen + t)) / 8 + side));
      let s = 0;
      for (const v of voices) {
        v.ph = (v.ph + v.f / fs) % 1;
        s += v.ph * 2 - 1;
      }
      const amp = Math.min(1, t / 0.9) * Math.min(1, Math.max(0, (chordLen + 2 - t) / 2));
      out[start + i] += lp.run(s / voices.length) * amp * 0.32;
    }
    // 柔和低音：每小節根音、第五拍五度，像走路的步伐
    for (const [beat, semi] of [
      [0, 0],
      [4, 7],
    ] as const) {
      const at = start + Math.floor(beat * BEAT * fs);
      const f = midi(DAY_ROOTS[ci] + 12 + semi);
      const m = Math.floor(1.8 * fs);
      for (let i = 0; i < m && at + i < out.length; i++) {
        const t = i / fs;
        out[at + i] += Math.sin(2 * Math.PI * f * t) * env(t, 0.55, 0.01) * 0.22;
      }
    }
    // 撥弦琶音：八分音符在和弦音與九度之間跳，左右聲道錯開半拍做寬度
    const arpNotes = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 12, chord[0] + 14, chord[2] + 12, chord[1] + 12, chord[0] + 12];
    for (let e = 0; e < CHORD_BEATS * 2; e++) {
      if (e % 8 === 6 && r() < 0.5) continue; // 偶爾留一個呼吸口
      const at = start + Math.floor((e * (BEAT / 2) + (side > 0 ? BEAT / 4 : 0)) * fs);
      const f = midi(arpNotes[e % arpNotes.length]);
      const m = Math.floor(0.9 * fs);
      const gain = (e % 2 === 0 ? 0.11 : 0.08) * (side > 0 ? 0.75 : 1);
      for (let i = 0; i < m && at + i < out.length; i++) {
        const t = i / fs;
        // 撥弦：基音 + 快速衰減的泛音
        const pluck = Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * f * 2 * t) * env(t, 0.08) + 0.15 * Math.sin(2 * Math.PI * f * 3 * t) * env(t, 0.04);
        out[at + i] += pluck * env(t, 0.28, 0.003) * gain;
      }
    }
  });
  // 高音點綴：C 大調五聲音階，比夜晚鐘聲更密、更亮，但音量壓低不搶戲
  const scale = [72, 74, 76, 79, 81, 84];
  for (let k = 0; k < 8; k++) {
    if (r() < 0.3) continue;
    const at = Math.floor((k * 4 + Math.floor(r() * 3)) * BEAT * fs);
    const f = midi(scale[Math.floor(r() * scale.length)]);
    const n = Math.floor(2 * fs);
    for (let i = 0; i < n && at + i < out.length; i++) {
      const t = i / fs;
      const bell = Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2.76 * t) * env(t, 0.2);
      out[at + i] += bell * env(t, 0.8, 0.005) * 0.07 * (side > 0 ? 0.7 : 1);
    }
  }
  return wrap(out, loopLen);
}

/**
 * 白天緊張層（探索中霧屍多時淡入）：輕敲擊 + 跳動的八分音符低音。
 * 和夜晚心跳鼓同節奏骨架（每拍一下），但音色是木敲與撥弦，不做恐怖感——
 * 是「快走、警戒」而不是「被追」。
 */
function renderDayDrive(r: Rng, fs: number, side: number): Float32Array {
  const loopLen = Math.floor(LOOP_SECONDS * fs);
  const out = new Float32Array(loopLen + Math.floor(1 * fs));
  const totalBeats = DAY_CHORDS.length * CHORD_BEATS;
  // 木敲：每拍一下、反拍輕一下（左右錯開）
  for (let b = 0; b < totalBeats; b++) {
    for (const [off, gain] of [
      [0, 1],
      [0.5, 0.45],
    ] as const) {
      const at = Math.floor(((b + off) * BEAT + side * 0.004) * fs);
      const f = 620 + (b % 4 === 0 ? -80 : 40) + r() * 30;
      const n = Math.floor(0.12 * fs);
      for (let i = 0; i < n && at + i < out.length; i++) {
        const t = i / fs;
        out[at + i] += Math.sin(2 * Math.PI * f * t) * env(t, 0.025, 0.001) * 0.16 * gain;
      }
    }
  }
  // 跳動低音：八分音符根音/五度交替，短促撥弦感
  for (let e = 0; e < totalBeats * 2; e++) {
    const root = DAY_ROOTS[Math.floor(e / (CHORD_BEATS * 2))];
    const f = midi(root + 12 + (e % 4 === 2 ? 7 : 0)) * (1 + side * 0.002);
    const at = Math.floor(e * (BEAT / 2) * fs);
    const n = Math.floor((BEAT / 2) * fs);
    const accent = e % 4 === 0 ? 1 : 0.7;
    for (let i = 0; i < n && at + i < out.length; i++) {
      const t = i / fs;
      const s = Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 2 * t) * env(t, 0.05);
      out[at + i] += s * env(t, 0.09, 0.003) * 0.2 * accent;
    }
  }
  return wrap(out, loopLen);
}

/** 夜風：棕色雜訊經過緩慢掃動的低通濾波，忽強忽弱 */
function renderWind(r: Rng, fs: number, side: number): Float32Array {
  const seconds = 14;
  const len = Math.floor(seconds * fs);
  const out = new Float32Array(len + Math.floor(2 * fs));
  const lp = new Biquad('lp', fs, 400, 1.4);
  let brown = 0;
  const gustA = 2 * Math.PI * (1 / seconds) * 2;
  const gustB = 2 * Math.PI * (1 / seconds) * 3;
  for (let i = 0; i < out.length; i++) {
    const t = i / fs;
    brown = (brown + (r() * 2 - 1) * 0.02) * 0.998;
    const gust = 0.55 + 0.3 * Math.sin(gustA * t + side) + 0.15 * Math.sin(gustB * t + side * 2);
    if (i % 64 === 0) lp.set(220 + 500 * gust);
    out[i] = lp.run(brown * 6) * gust;
  }
  // 循環點交叉淡化
  const x = Math.floor(2 * fs);
  for (let i = 0; i < x; i++) {
    const k = i / x;
    out[i] = out[i] * k + out[len + i] * (1 - k);
  }
  return out.slice(0, len);
}

export type LoopName = 'music_calm' | 'music_tension' | 'music_day' | 'music_day_drive' | 'ambient_wind';

const RENDERERS: Record<LoopName, (r: Rng, fs: number, side: number) => Float32Array> = {
  music_calm: renderPad,
  music_tension: renderTension,
  music_day: renderDay,
  music_day_drive: renderDayDrive,
  ambient_wind: renderWind,
};

const PEAK: Record<LoopName, number> = { music_calm: 0.7, music_tension: 0.75, music_day: 0.65, music_day_drive: 0.6, ambient_wind: 0.6 };

export function renderLoop(name: LoopName): Stereo {
  const left = RENDERERS[name](rng(11 + name.length), LOOP_RATE, -1);
  const right = RENDERERS[name](rng(97 + name.length), LOOP_RATE, 1);
  return normalizeStereo({ left, right }, PEAK[name]);
}

/** 蟲鳴：短促的高頻顫音，AudioManager 會隨機時間、隨機左右播放 */
export function renderCricket(seed: number, fs: number): Float32Array {
  const r = rng(seed);
  const f = 4200 + r() * 900;
  const pulses = 3 + Math.floor(r() * 4);
  const len = pulses * 0.055 + 0.1;
  const out = new Float32Array(Math.floor(len * fs));
  for (let p = 0; p < pulses; p++) {
    const at = Math.floor(p * 0.055 * fs);
    const n = Math.floor(0.035 * fs);
    for (let i = 0; i < n && at + i < out.length; i++) {
      const t = i / fs;
      out[at + i] += Math.sin(2 * Math.PI * f * t) * Math.sin((Math.PI * i) / n) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 90 * t));
    }
  }
  return out;
}
