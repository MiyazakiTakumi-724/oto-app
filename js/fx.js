// 音質・加工の設定と Web Audio の処理グラフ
// 曲(<audio>) → 音量補正 → フェード → ボーカル/伴奏 → ステレオ拡張 → イコライザー → ナイトモード(コンプレッサー)
//   → 立体音響(8D・バーチャルサラウンド) → リバーブ → ビジュアライザー用の解析 → スピーカー

const KEY = 'oto.fx';

// 帯域は、スマホのスピーカーやイヤホンでも違いが分かる位置に置く(60Hz や 14kHz の端だと効きが分かりにくい)
export const BANDS = [
  { f: 80, type: 'lowshelf', label: '80Hz' },
  { f: 250, type: 'peaking', label: '250Hz' },
  { f: 1000, type: 'peaking', label: '1kHz' },
  { f: 3500, type: 'peaking', label: '3.5kHz' },
  { f: 10000, type: 'highshelf', label: '10kHz' },
];
export const EQ_RANGE = 15; // イコライザーで上げ下げできる幅(dB)

export const PRESETS = {
  flat: { name: 'フラット', eq: [0, 0, 0, 0, 0] },
  bass: { name: '低音強調', eq: [9, 5, 0, 0, 1] },
  dance: { name: 'ダンス', eq: [8, 3, -2, 2, 6] },
  rock: { name: 'ロック', eq: [6, 2, -3, 3, 6] },
  pop: { name: 'ポップ', eq: [-1, 2, 4, 3, 1] },
  vocal: { name: 'ボーカル', eq: [-3, -2, 3, 6, 2] },
  clear: { name: 'クリア', eq: [-1, -1, 0, 4, 8] },
  acoustic: { name: 'アコースティック', eq: [4, 2, 0, 2, 4] },
  lofi: { name: 'Lo-Fi', eq: [3, 2, -1, -4, -8] },
  latenight: { name: '深夜', eq: [2, 1, 0, -2, -3] },
};

export const REVERB_TYPES = {
  studio: {
    name: 'スタジオ', seconds: 0.9, predelay: 0.010, rt60: 0.65, damping: 3.4, wetScale: 0.28,
    reflections: [[6, 0.42], [11, 0.35], [16, 0.28], [23, 0.22], [31, 0.16]],
  },
  hall: {
    name: 'ホール', seconds: 2.6, predelay: 0.022, rt60: 1.8, damping: 2.2, wetScale: 0.34,
    reflections: [[11, 0.5], [19, 0.42], [27, 0.36], [36, 0.3], [48, 0.25], [61, 0.2], [77, 0.16]],
  },
  cathedral: {
    name: '大聖堂', seconds: 4.2, predelay: 0.036, rt60: 3.2, damping: 1.5, wetScale: 0.40,
    reflections: [[16, 0.48], [29, 0.42], [43, 0.38], [62, 0.32], [84, 0.27], [110, 0.22]],
  },
  plate: {
    name: 'プレート', seconds: 2.0, predelay: 0.004, rt60: 1.5, damping: 1.2, wetScale: 0.32,
    reflections: [[3, 0.55], [7, 0.48], [12, 0.42], [18, 0.36], [25, 0.3]],
  },
};

const DEFAULTS = {
  volume: 70,          // 音量 % (0〜100)。100で元の大きさ
  crossfade: 0,        // 秒。0 でオフ
  trimSilence: false,  // 曲の最初と最後の無音を飛ばす
  normalize: false,    // 曲ごとの音量差をならす
  preset: 'flat',
  eq: [0, 0, 0, 0, 0], // dB
  bassBoost: 0,        // クリアベース（倍音ベースブースト）0〜100
  warmth: 0,           // アナログの温かみ (Lo-Fi) 0〜100
  night: false,        // 小さい音を持ち上げ、大きい音を抑える
  reverb: 0,           // 0〜100
  reverbType: 'hall',  // studio | hall | cathedral | plate
  speed: 1,            // 再生速度
  keepPitch: true,     // 速度を変えても音程はそのまま(false で、速くすると高く・遅くすると低くなる)
  vocal: 100,          // ボーカルの音量 % (0〜200)
  inst: 100,           // 伴奏の音量 % (0〜200)
  width: 0,            // ステレオ拡張 0〜100
  spatial: 'off',      // off | 8d | surround
  spatialAmount: 80,   // 立体音響の強さ % (0〜100)
  rotation: 8,         // 8Dオーディオが1周する秒数
  balance: 0,          // 左右バランス -100〜100
  mono: false,         // モノラル統合（片耳モード）
  vizMode: 'off',      // off | bars | wave | orb
  visualizer: false,   // 後方互換用
};

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    const merged = { ...DEFAULTS, ...s, eq: Array.isArray(s.eq) && s.eq.length === 5 ? s.eq : DEFAULTS.eq.slice() };
    if (!s.vizMode && merged.visualizer) merged.vizMode = 'bars';
    merged.visualizer = merged.vizMode !== 'off';
    if (!REVERB_TYPES[merged.reverbType]) merged.reverbType = DEFAULTS.reverbType;
    return merged;
  } catch {
    return { ...DEFAULTS, eq: DEFAULTS.eq.slice() };
  }
}

export const settings = loadSettings();

const listeners = [];
export const onChange = (fn) => listeners.push(fn);

export function update(patch) {
  Object.assign(settings, patch);
  if ('vizMode' in patch && !('visualizer' in patch)) settings.visualizer = settings.vizMode !== 'off';
  else if ('visualizer' in patch && !('vizMode' in patch)) settings.vizMode = settings.visualizer ? 'bars' : 'off';
  if (!REVERB_TYPES[settings.reverbType]) settings.reverbType = DEFAULTS.reverbType;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 保存できなくても今回は反映する */ }
  apply();
  listeners.forEach((fn) => fn());
}

// 音量はそのままにして、ほかの設定を元に戻す
export function reset() {
  update({ ...DEFAULTS, eq: DEFAULTS.eq.slice(), volume: settings.volume });
}

// 「元の音と比べる」を押している間は、音色や速さを変える効果をすべて止める(音量と曲ごとの音量補正はそのまま)
let bypass = false;
const NEUTRAL = { eq: [0, 0, 0, 0, 0], bassBoost: 0, warmth: 0, night: false, reverb: 0, vocal: 100, inst: 100, width: 0, spatial: 'off', speed: 1, keepPitch: true };
const live = () => (bypass ? { ...settings, ...NEUTRAL } : settings);

export function setBypass(on) {
  if (bypass === on) return;
  bypass = on;
  apply();
  listeners.forEach((fn) => fn());
}

export const playbackRate = () => live().speed;
export const keepsPitch = () => live().keepPitch !== false;

// 元の音と比べて違いのある効果を使っているか
export const hasEffects = () => settings.eq.some((g) => g !== 0) || settings.bassBoost > 0 || settings.warmth > 0 ||
  settings.night || settings.reverb > 0 || settings.vocal !== 100 || settings.inst !== 100 || settings.width > 0 ||
  settings.spatial !== 'off' || settings.speed !== 1 || settings.balance !== 0 || settings.mono;

// スライダーの位置(%)を音量の倍率にする。耳の感じ方に合わせて2乗のカーブにする(70%で約−6dB)
export const volumeGain = (v = settings.volume) => Math.pow(Math.max(0, Math.min(100, v)) / 100, 2);

// <audio> の volume が効くか(iPhone・iPadでは無視されるので、音声処理の側で下げる)
export const nativeVolume = (() => {
  try {
    const a = new Audio();
    a.volume = 0.5;
    return Math.abs(a.volume - 0.5) < 0.01;
  } catch {
    return false;
  }
})();

// <audio> に設定する音量。音声処理を使っているときは処理の最後で下げるので 1
export const elementVolume = () => (graph || !nativeVolume ? 1 : volumeGain());

// 音声処理グラフが必要な設定か(再生速度と無音カットは <audio> だけで実現できる)
export const needsGraph = () => !!graph || settings.crossfade > 0 || settings.normalize ||
  settings.night || settings.reverb > 0 || settings.eq.some((g) => g !== 0) ||
  settings.bassBoost > 0 || settings.warmth > 0 || settings.balance !== 0 || settings.mono ||
  settings.vocal !== 100 || settings.inst !== 100 || settings.width > 0 ||
  settings.spatial !== 'off' || settings.vizMode !== 'off' || settings.visualizer || (!nativeVolume && settings.volume !== 100);

export const hasGraph = () => !!graph;

const dbToGain = (db) => Math.pow(10, db / 20);
const LIMITER_MAKEUP = dbToGain(-0.8);

let graph = null;

// 残響のインパルス応答: 初期反射(壁からの最初の跳ね返り)と、高音ほど早く消える残響を作る
function makeImpulse(ctx, { seconds, predelay, rt60, reflections, damping }) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  const pre = Math.floor(rate * predelay);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    // 初期反射: 左右で少しずつ違う時間・強さにする
    reflections.forEach(([ms, g], k) => {
      const i = Math.floor(rate * (ms + (ch ? 1.7 : 0) * ((k % 3) - 1)) / 1000);
      if (i >= 0 && i < len) d[i] += g * (k % 2 ? -1 : 1);
    });
    // 残響: 指数的に減衰するノイズを、時間とともに強くなるローパスに通す
    let y = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / rate;
      const env = Math.pow(10, (-3 * t) / rt60);
      const fade = Math.min(1, t / 0.03); // 立ち上がりを滑らかに
      const a = Math.max(0.08, 0.85 * Math.exp(-t * damping));
      y += a * ((Math.random() * 2 - 1) - y);
      d[i] += y * env * fade * 0.6;
    }
    // 終わりを滑らかに
    const tail = Math.floor(rate * 0.05);
    for (let i = 0; i < tail; i++) d[len - 1 - i] *= i / tail;
  }
  // 残響の大きさを一定にする(エネルギーを1に)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let e = 0;
    for (let i = 0; i < len; i++) e += d[i] * d[i];
    const k = 1 / Math.sqrt(e || 1);
    for (let i = 0; i < len; i++) d[i] *= k;
  }
  return buf;
}

const ROOM = {
  seconds: 0.6, predelay: 0.008, rt60: 0.3, damping: 4,
  reflections: [[7, 0.32], [10.5, 0.27], [13, 0.24], [17, 0.2], [22, 0.17], [28, 0.14], [35, 0.11]],
};

// 5バンドイコライザーの特定周波数における合成ゲイン (dB) を算出する
export function eqResponseAt(eqGains, freqHz, sampleRate = 48000) {
  let totalDb = 0;
  const w = (2 * Math.PI * freqHz) / sampleRate;
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cos2W = 2 * cosW * cosW - 1;
  const sin2W = 2 * sinW * cosW;

  for (let i = 0; i < BANDS.length; i++) {
    const gainDb = eqGains?.[i] || 0;
    if (Math.abs(gainDb) < 1e-4) continue;
    const band = BANDS[i];
    const w0 = (2 * Math.PI * band.f) / sampleRate;
    const cos0 = Math.cos(w0);
    const sin0 = Math.sin(w0);
    const A = Math.pow(10, gainDb / 40);
    let b0, b1, b2, a0, a1, a2;

    if (band.type === 'peaking') {
      const alpha = sin0 / (2 * 0.9);
      b0 = 1 + alpha * A;
      b1 = -2 * cos0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cos0;
      a2 = 1 - alpha / A;
    } else if (band.type === 'lowshelf') {
      const alpha = sin0 / Math.SQRT2;
      const twoSqrt = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cos0 + twoSqrt);
      b1 = 2 * A * (A - 1 - (A + 1) * cos0);
      b2 = A * (A + 1 - (A - 1) * cos0 - twoSqrt);
      a0 = A + 1 + (A - 1) * cos0 + twoSqrt;
      a1 = -2 * (A - 1 + (A + 1) * cos0);
      a2 = A + 1 + (A - 1) * cos0 - twoSqrt;
    } else {
      const alpha = sin0 / Math.SQRT2;
      const twoSqrt = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cos0 + twoSqrt);
      b1 = -2 * A * (A - 1 + (A + 1) * cos0);
      b2 = A * (A + 1 + (A - 1) * cos0 - twoSqrt);
      a0 = A + 1 - (A - 1) * cos0 + twoSqrt;
      a1 = 2 * (A - 1 - (A + 1) * cos0);
      a2 = A + 1 - (A - 1) * cos0 - twoSqrt;
    }

    const numRe = b0 + b1 * cosW + b2 * cos2W;
    const numIm = -b1 * sinW - b2 * sin2W;
    const denRe = a0 + a1 * cosW + a2 * cos2W;
    const denIm = -a1 * sinW - a2 * sin2W;
    const mag2 = (numRe * numRe + numIm * numIm) / Math.max(1e-18, denRe * denRe + denIm * denIm);
    totalDb += 10 * Math.log10(Math.max(1e-12, mag2));
  }
  return totalDb;
}

function biquad(ctx, type, f, q) {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  if (q !== undefined) b.Q.value = q;
  return b;
}

// 2次バターワースを2段重ねた急な(24dB/oct)フィルター。低域側と高域側を足すと、位相だけが回る素通しになる
function lr4(ctx, type, f) {
  const a = biquad(ctx, type, f, Math.SQRT1_2);
  const b = biquad(ctx, type, f, Math.SQRT1_2);
  a.connect(b);
  return { in: a, out: b };
}

// ---------- ボーカル/伴奏 ----------
// すぐ使える方法: 左右の中央にある声の帯域(120Hz〜8kHz)をボーカルとみなし、残りを伴奏として音量を分ける。
// 出力 = 位相をそろえた入力 × 伴奏 + 中央の声帯域 × (ボーカル − 伴奏)。
// 声帯域を取り出すフィルターと同じだけ入力側の位相も回すので、引き算しても音がにごらない。
// 使えるブラウザでは、周波数ごとに中央の音を見分ける方法(center-worklet.js)に切り替える。こちらの方がはっきり分かれる
const VOCAL_LO = 120;
const VOCAL_HI = 8000;

function buildVocalStage(ctx, input) {
  const out = ctx.createGain();
  const inst = ctx.createGain();
  const ap1 = biquad(ctx, 'allpass', VOCAL_LO, Math.SQRT1_2);
  const ap2 = biquad(ctx, 'allpass', VOCAL_HI, Math.SQRT1_2);
  input.connect(ap1).connect(ap2).connect(inst).connect(out);
  // ボーカルと伴奏が同じ音量なら、位相を回さずにそのまま通す
  const direct = ctx.createGain();
  input.connect(direct).connect(out);

  const split = ctx.createChannelSplitter(2);
  const mid = ctx.createGain();
  mid.gain.value = 0.5;
  input.connect(split);
  split.connect(mid, 0);
  split.connect(mid, 1);
  const hp = lr4(ctx, 'highpass', VOCAL_LO);
  const lp = lr4(ctx, 'lowpass', VOCAL_HI);
  mid.connect(hp.in);
  hp.out.connect(lp.in);
  const merge = ctx.createChannelMerger(2);
  lp.out.connect(merge, 0, 0);
  lp.out.connect(merge, 0, 1);
  const diff = ctx.createGain();
  merge.connect(diff).connect(out);
  return { input, out, inst, diff, direct, worklet: null, wet: null, loading: false, on: false };
}

// 周波数ごとの分け方は、ボーカルと伴奏の音量を変えたときに初めて読み込む(使わない人の処理を増やさない)
function loadCenterWorklet(ctx, stage) {
  if (stage.loading || !ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return;
  stage.loading = true;
  ctx.audioWorklet.addModule(new URL('center-worklet.js', import.meta.url).href)
    .then(() => {
      const node = new AudioWorkletNode(ctx, 'oto-center', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: 'explicit',
        channelInterpretation: 'speakers',
      });
      const wet = ctx.createGain();
      wet.gain.value = 0;
      stage.input.connect(node).connect(wet).connect(stage.out);
      stage.worklet = node;
      stage.wet = wet;
      apply();
    })
    .catch((e) => console.warn('周波数ごとのボーカル分離を使えないため、フィルターで分けます', e));
}

// ステレオ拡張: 左右の差(サイド成分 (L−R)/2)のうち 200Hz より上を強める。低音は中央のままなので自然に広がる
function buildWidthStage(ctx, input) {
  const out = ctx.createChannelMerger(2);
  const split = ctx.createChannelSplitter(2);
  input.connect(split);
  const side = ctx.createGain();
  const l = ctx.createGain();
  const r = ctx.createGain();
  l.gain.value = 0.5;
  r.gain.value = -0.5;
  split.connect(l, 0).connect(side);
  split.connect(r, 1).connect(side);
  const hp = biquad(ctx, 'highpass', 200, Math.SQRT1_2);
  const amount = ctx.createGain();
  amount.gain.value = 0;
  const neg = ctx.createGain();
  neg.gain.value = -1;
  side.connect(hp).connect(amount);
  amount.connect(out, 0, 0);
  amount.connect(neg).connect(out, 0, 1);
  split.connect(out, 0, 0);
  split.connect(out, 1, 1);
  // 広げた分だけ音が大きく聞こえるので、少し下げる
  const level = ctx.createGain();
  out.connect(level);
  return { out: level, amount, level };
}

// 発振器の値(-1〜1)を、曲線 fn で変換した信号にする
function shaper(ctx, fn) {
  const ws = ctx.createWaveShaper();
  const n = 1025;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) curve[i] = fn((i / (n - 1)) * 2 - 1);
  ws.curve = curve;
  return ws;
}

// ---------- 立体音響 ----------
// 何もしない経路・8Dオーディオ・バーチャルサラウンドを用意して、音量で切り替える。
// 使っていない経路は入力から外して、処理を休ませる
const SP_XOVER = 160;      // これより下の低音は回したり仮想スピーカーを通したりしない(向きが分かりにくく、痩せるため)
const HRTF_MAKEUP = 0.85;  // HRTFで変わった音量の補正
// HRTFを通すと200Hz付近がふくらみ、高音が少しこもるので、元の音色に近づける補正
const HRTF_EQ = [['peaking', 160, 1, -14], ['peaking', 420, 1, -2], ['peaking', 1400, 1, 3.5], ['peaking', 6500, 1.5, 2.5], ['peaking', 10500, 1.2, 4.5]];

// 頭や耳の形による聞こえ方の違い(HRTF)で、決まった向きから鳴らす音源
function hrtfPanner(ctx) {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF';
  p.distanceModel = 'linear';
  p.rolloffFactor = 0; // 距離で小さくしない
  p.channelCount = 1;
  p.channelCountMode = 'explicit';
  return p;
}

// 正面を0°、右回りを+として、頭から1の距離に置く
function placeAt(p, deg) {
  const a = (deg * Math.PI) / 180;
  if (p.positionX) {
    p.positionX.value = Math.sin(a);
    p.positionY.value = 0;
    p.positionZ.value = -Math.cos(a);
  } else {
    p.setPosition(Math.sin(a), 0, -Math.cos(a));
  }
}

// HRTFを通した音の音色を直す(入口と出口)
function hrtfTone(ctx) {
  const inp = ctx.createGain();
  let node = inp;
  HRTF_EQ.forEach(([type, f, q, gain]) => {
    const b = biquad(ctx, type, f, q);
    b.gain.value = gain;
    node = node.connect(b);
  });
  const out = ctx.createGain();
  out.gain.value = HRTF_MAKEUP;
  node.connect(out);
  return { in: inp, out };
}

// 入力を低音とそれより上に分ける(足すと元に戻る)
function splitLow(ctx, input) {
  const lo = lr4(ctx, 'lowpass', SP_XOVER);
  const hi = lr4(ctx, 'highpass', SP_XOVER);
  input.connect(lo.in);
  input.connect(hi.in);
  return { low: lo.out, high: hi.out };
}

// 小さな部屋の響き(頭の外で鳴っている感じを出す)
function roomReverb(ctx) {
  const conv = ctx.createConvolver();
  conv.normalize = false;
  conv.buffer = makeImpulse(ctx, ROOM);
  return conv;
}

// 一定パワーのパン: sin の値(−1〜1)× depth で、左右の音量を振る(中央で左右とも1、片側に寄り切ると √2 と 0)
function panByLevel(ctx, sin, depth, left, right) {
  const d = ctx.createGain();
  d.gain.value = depth;
  sin.connect(d);
  const gainL = shaper(ctx, (p) => Math.SQRT2 * Math.cos(((p + 1) * Math.PI) / 4));
  const gainR = shaper(ctx, (p) => Math.SQRT2 * Math.sin(((p + 1) * Math.PI) / 4));
  d.connect(gainL);
  d.connect(gainR);
  const vl = ctx.createGain();
  const vr = ctx.createGain();
  vl.gain.value = 0;
  vr.gain.value = 0;
  gainL.connect(vl.gain);
  gainR.connect(vr.gain);
  const merge = ctx.createChannelMerger(2);
  left.connect(vl).connect(merge, 0, 0);
  right.connect(vr).connect(merge, 0, 1);
  return merge;
}

// 8D: 左右の音を、頭のまわりを回る2つの音源にする。HRTFで前後の違いも付けるので、後ろを通るのが分かる。
// 位置は発振器で動かすので、画面を閉じても滑らかに回る。低音は回さず、中央に残す
const D8_MAKEUP = 1.35; // 回すと少し小さく聞こえる(約−3dB)ので、その分を戻す
function build8D(ctx, sin, cos) {
  const input = ctx.createGain();
  const out = ctx.createGain();
  out.gain.value = 0;
  const { low, high } = splitLow(ctx, input);
  low.connect(out);
  const plain = ctx.createGain(); // 回さない成分(強さが100%未満のとき)
  high.connect(plain).connect(out);
  const split = ctx.createChannelSplitter(2);
  high.connect(split);
  const moving = ctx.createGain();

  if (ctx.createPanner().positionX) {
    // 左の音は回る位置の35°左、右の音は35°右に置く: x = sin(θ+φ), z = −cos(θ+φ)
    const tone = hrtfTone(ctx);
    const drive = (osc, k, param) => {
      const g = ctx.createGain();
      g.gain.value = k;
      osc.connect(g).connect(param);
    };
    [[0, -35], [1, 35]].forEach(([ch, deg]) => {
      const phi = (deg * Math.PI) / 180;
      const p = hrtfPanner(ctx);
      p.positionX.value = 0;
      p.positionY.value = 0;
      p.positionZ.value = 0;
      drive(sin, Math.cos(phi), p.positionX);
      drive(cos, Math.sin(phi), p.positionX);
      drive(cos, -Math.cos(phi), p.positionZ);
      drive(sin, Math.sin(phi), p.positionZ);
      split.connect(p, ch).connect(tone.in);
    });
    // HRTFだけだと真横での左右の音量差が小さめ(約12dB)なので、左右の音量でも振って動きをはっきりさせる
    const toneSplit = ctx.createChannelSplitter(2);
    tone.out.connect(toneSplit);
    const l = ctx.createGain();
    const r = ctx.createGain();
    toneSplit.connect(l, 0);
    toneSplit.connect(r, 1);
    panByLevel(ctx, sin, 0.6, l, r).connect(moving);
  } else {
    // 位置を動かせない古いブラウザ: 左右の音量だけで振る。
    // 元のステレオを少し中央に寄せてから振る(左右が逆になっても違和感が出ないように)
    const narrow = (a, b) => {
      const g = ctx.createGain();
      const ga = ctx.createGain();
      const gb = ctx.createGain();
      ga.gain.value = 0.75;
      gb.gain.value = 0.25;
      split.connect(ga, a).connect(g);
      split.connect(gb, b).connect(g);
      return g;
    };
    panByLevel(ctx, sin, 1, narrow(0, 1), narrow(1, 0)).connect(moving);
  }

  // 後ろにあるときは高音を落として、遠く・後ろにある感じを強める(正面で 0dB、真後ろで −6dB)
  const behind = biquad(ctx, 'highshelf', 3000);
  behind.gain.value = -3;
  const shelfMod = ctx.createGain();
  shelfMod.gain.value = 3;
  cos.connect(shelfMod).connect(behind.gain);
  const orbit = ctx.createGain(); // 回る成分
  moving.connect(behind).connect(orbit).connect(out);
  const room = ctx.createGain();
  behind.connect(roomReverb(ctx)).connect(room).connect(out);
  return { input, out, plain, orbit, room, live: false, idle: 0 };
}

// バーチャルサラウンド: 頭のまわりに仮想のスピーカーを置き、そこから鳴っているように聞かせる(HRTF)。
// 前の2本に元の左右、後ろの2本(左右110°)に左右の差(響きや広がりの成分)を少し遅らせて送る
function buildSurround(ctx) {
  const input = ctx.createGain();
  const out = ctx.createGain();
  out.gain.value = 0;
  const { low, high } = splitLow(ctx, input);
  // 仮想スピーカーとの境目(160Hz付近)で低音が少しふくらむので抑える
  const lowTrim = biquad(ctx, 'peaking', 120, 0.8);
  lowTrim.gain.value = -3;
  low.connect(lowTrim).connect(out);

  const split = ctx.createChannelSplitter(2);
  high.connect(split);
  const tone = hrtfTone(ctx);
  const speaker = (src, srcOut, deg) => {
    const p = hrtfPanner(ctx);
    placeAt(p, deg);
    const g = ctx.createGain();
    src.connect(g, srcOut).connect(p).connect(tone.in);
    return { p, g };
  };
  const front = [speaker(split, 0, -30), speaker(split, 1, 30)];
  // 後ろ: 左右の差を取り出し、左右で遅れをずらして(15ms / 21ms)前の音と混ざらないようにする
  const side = ctx.createGain();
  side.gain.value = 0.5;
  const invR = ctx.createGain();
  invR.gain.value = -1;
  split.connect(side, 0);
  split.connect(invR, 1).connect(side);
  const rear = [[15, 1, -110], [21, -1, 110]].map(([ms, sign, deg]) => {
    const d = ctx.createDelay(0.05);
    d.delayTime.value = ms / 1000;
    const lp = biquad(ctx, 'lowpass', 7000);
    const s = ctx.createGain();
    s.gain.value = sign;
    side.connect(d).connect(lp).connect(s);
    return speaker(s, 0, deg);
  });
  tone.out.connect(out);
  // 部屋の反射を足して、スピーカーに囲まれている感じを出す
  const room = ctx.createGain();
  tone.out.connect(roomReverb(ctx)).connect(room).connect(out);
  return { input, out, front, rear, room, live: false, idle: 0 };
}

function buildSpatialStage(ctx, input) {
  const out = ctx.createGain();
  const dry = ctx.createGain();
  input.connect(dry).connect(out);
  const sin = ctx.createOscillator();
  const cos = ctx.createOscillator();
  cos.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0])));
  const d8 = build8D(ctx, sin, cos);
  const sur = buildSurround(ctx);
  d8.out.connect(out);
  sur.out.connect(out);
  sin.start();
  cos.start();
  return { input, out, dry, d8, sur, osc: [sin, cos] };
}

// 使う経路だけ入力につなぐ。使わなくなった経路は、音が消えきってから外す
function setLive(stage, path, on) {
  clearTimeout(path.idle);
  if (on) {
    if (!path.live) {
      stage.input.connect(path.input);
      path.live = true;
    }
  } else if (path.live) {
    path.idle = setTimeout(() => {
      try {
        stage.input.disconnect(path.input);
        path.live = false;
      } catch { /* 外せないブラウザでは、つないだままにする */ }
    }, 400);
  }
}

// クリアベース: 120Hz以下の低域にソフトサチュレーション倍音と深みのある低音ブーストを加えて輪郭を出す
function buildBassStage(ctx, input) {
  const out = ctx.createGain();
  const dry = ctx.createGain();
  input.connect(dry).connect(out);

  const lp = biquad(ctx, 'lowpass', 120, Math.SQRT1_2);
  const sat = shaper(ctx, (x) => Math.tanh(2.4 * x) / Math.tanh(2.4));
  const shelf = biquad(ctx, 'lowshelf', 62);
  shelf.gain.value = 4.5;
  const wet = ctx.createGain();
  wet.gain.value = 0;
  input.connect(lp).connect(sat).connect(shelf).connect(wet).connect(out);

  const level = ctx.createGain();
  out.connect(level);
  return { out: level, dry, wet, level };
}

// アナログの温かみ (Lo-Fi): 高域の角を丸めつつ、中低域に柔らかな厚みと微細な倍音を加える
function buildWarmthStage(ctx, input) {
  const lp = biquad(ctx, 'lowpass', 20000, 0.65);
  const shelf = biquad(ctx, 'lowshelf', 220);
  shelf.gain.value = 0;
  const out = ctx.createGain();
  const dry = ctx.createGain();
  const sat = shaper(ctx, (x) => Math.tanh(1.8 * x) / Math.tanh(1.8));
  const wet = ctx.createGain();
  wet.gain.value = 0;

  input.connect(lp).connect(shelf);
  shelf.connect(dry).connect(out);
  shelf.connect(sat).connect(wet).connect(out);
  return { out, lp, shelf, dry, wet };
}

// 出力段: モノラル統合（片耳モード）と左右バランス
function buildOutputStage(ctx, input) {
  const monoOut = ctx.createChannelMerger(2);
  const direct = ctx.createGain();
  direct.gain.value = 1;
  input.connect(direct);
  const directSplit = ctx.createChannelSplitter(2);
  direct.connect(directSplit);
  directSplit.connect(monoOut, 0, 0);
  directSplit.connect(monoOut, 1, 1);

  const inSplit = ctx.createChannelSplitter(2);
  input.connect(inSplit);
  const sum = ctx.createGain();
  sum.gain.value = 0.7071;
  inSplit.connect(sum, 0);
  inSplit.connect(sum, 1);
  const monoGain = ctx.createGain();
  monoGain.gain.value = 0;
  sum.connect(monoGain);
  monoGain.connect(monoOut, 0, 0);
  monoGain.connect(monoOut, 0, 1);

  if (ctx.createStereoPanner) {
    const pan = ctx.createStereoPanner();
    monoOut.connect(pan);
    return { out: pan, direct, monoGain, pan, lGain: null, rGain: null };
  }
  const balSplit = ctx.createChannelSplitter(2);
  const lGain = ctx.createGain();
  const rGain = ctx.createGain();
  const balMerge = ctx.createChannelMerger(2);
  monoOut.connect(balSplit);
  balSplit.connect(lGain, 0).connect(balMerge, 0, 0);
  balSplit.connect(rGain, 1).connect(balMerge, 0, 1);
  return { out: balMerge, direct, monoGain, pan: null, lGain, rGain };
}

// decks: [{ el: HTMLAudioElement }, ...]。ユーザー操作の中で呼ぶこと(AudioContext の起動制限のため)
export function ensureGraph(decks) {
  if (!graph) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      const ctx = new AC();
      const input = ctx.createGain();
      const preamp = ctx.createGain();
      const eq = BANDS.map((b) => {
        const f = biquad(ctx, b.type, b.f);
        if (b.type === 'peaking') f.Q.value = 0.9;
        return f;
      });
      const comp = ctx.createDynamicsCompressor();
      const makeup = ctx.createGain();
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const revHp = biquad(ctx, 'highpass', 180, Math.SQRT1_2);
      const conv = ctx.createConvolver();
      conv.normalize = false;
      const mix = ctx.createGain();
      // 最後の安全装置: 加工で音が大きくなりすぎたときだけ、割れないように抑える
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.15;
      const volume = ctx.createGain();

      const vocal = buildVocalStage(ctx, input);
      const width = buildWidthStage(ctx, vocal.out);
      const bass = buildBassStage(ctx, width.out);
      const warmth = buildWarmthStage(ctx, bass.out);
      let node = warmth.out.connect(preamp);
      eq.forEach((f) => { node.connect(f); node = f; });
      node.connect(comp).connect(makeup);
      const spatial = buildSpatialStage(ctx, makeup);
      spatial.out.connect(dry).connect(mix);
      spatial.out.connect(revHp).connect(conv).connect(wet).connect(mix);
      const output = buildOutputStage(ctx, mix);
      output.out.connect(volume).connect(limiter).connect(ctx.destination);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.8;
      mix.connect(analyser);

      graph = {
        ctx, input, preamp, eq, comp, makeup, dry, wet, conv,
        vocal, width, bass, warmth, spatial, output, analyser, volume,
        irCache: new Map(), reverbType: null, reverbSwapTimer: 0,
      };
      decks.forEach((d) => {
        d.src = ctx.createMediaElementSource(d.el);
        d.norm = ctx.createGain();
        d.fade = ctx.createGain();
        d.src.connect(d.norm).connect(d.fade).connect(input);
        d.el.volume = 1;
      });
      apply();
    } catch (e) {
      console.warn(e);
      graph = null;
      return false;
    }
  }
  if (graph.ctx.state !== 'running') graph.ctx.resume().catch(() => {});
  return true;
}

export function resume() {
  if (graph && graph.ctx.state !== 'running') graph.ctx.resume().catch(() => {});
}

function getReverbBuffer(ctx, type) {
  const key = REVERB_TYPES[type] ? type : 'hall';
  if (!graph.irCache.has(key)) {
    graph.irCache.set(key, makeImpulse(ctx, REVERB_TYPES[key]));
  }
  return graph.irCache.get(key);
}

function apply() {
  if (!graph) return;
  const { ctx, eq, comp, makeup, wet, dry, conv } = graph;
  const now = ctx.currentTime;
  const glide = (p, v, t = 0.05) => p.setTargetAtTime(v, now, t);
  // 今鳴らす値(比べている間は効果なし)。処理を休ませるかどうかは、実際の設定 settings で決める
  // (比べている間も止めずにおき、離したときに途切れないようにする)
  const st = live();

  // ブラウザのリミッターは常に少し(約0.8dB)持ち上げるので、その分を差し引く
  glide(graph.volume.gain, volumeGain() * LIMITER_MAKEUP, 0.03);

  // クリアベース
  const bAmt = Math.max(0, Math.min(1, (st.bassBoost || 0) / 100));
  glide(graph.bass.wet.gain, bAmt * 0.65);
  glide(graph.bass.level.gain, dbToGain(-bAmt * 2.4));

  // アナログの温かみ (Lo-Fi)
  const wAmt = Math.max(0, Math.min(1, (st.warmth || 0) / 100));
  const cutoff = 20000 * Math.pow(2600 / 20000, wAmt);
  glide(graph.warmth.lp.frequency, cutoff, 0.04);
  glide(graph.warmth.shelf.gain, wAmt * 2.5);
  glide(graph.warmth.dry.gain, 1 - wAmt * 0.16);
  glide(graph.warmth.wet.gain, wAmt * 0.16);

  // イコライザーで持ち上げた分の音割れ対策。音量を下げているときはその余裕を使い、足りない分だけ先に下げる
  // (全体を下げすぎると、持ち上げたのに効きが弱く感じるため。音量を上げたときに大きくなる向きは保つ)
  const boost = Math.max(0, ...st.eq);
  const headroom = -20 * Math.log10(Math.max(1e-4, volumeGain()));
  glide(graph.preamp.gain, dbToGain(-Math.max(0, boost * 0.7 - headroom * 0.5)));
  eq.forEach((f, i) => glide(f.gain, st.eq[i] || 0));

  // ナイトモード: 滑らかに補間してON/OFF時のクリック音を防ぐ
  comp.attack.value = 0.02;
  comp.release.value = 0.35;
  if (st.night) {
    glide(comp.threshold, -26, 0.04);
    glide(comp.knee, 18, 0.04);
    glide(comp.ratio, 3, 0.04);
    glide(makeup.gain, dbToGain(-2));
  } else {
    glide(comp.threshold, 0, 0.04);
    glide(comp.knee, 0, 0.04);
    glide(comp.ratio, 1, 0.04);
    glide(makeup.gain, 1);
  }

  // リバーブ（空間タイプ変更時は一時的にwetを絞って音切れ・クリックを防ぐ）
  const revType = REVERB_TYPES[st.reverbType] ? st.reverbType : 'hall';
  const revSpec = REVERB_TYPES[revType];
  const r = Math.max(0, Math.min(1, (st.reverb || 0) / 100));
  const targetWet = r * revSpec.wetScale;
  glide(dry.gain, 1 - r * 0.2);

  if (settings.reverb > 0 || graph.reverbType) {
    if (!graph.reverbType) {
      conv.buffer = getReverbBuffer(ctx, revType);
      graph.reverbType = revType;
      glide(wet.gain, targetWet);
    } else if (graph.reverbType !== revType) {
      clearTimeout(graph.reverbSwapTimer);
      glide(wet.gain, 0, 0.015);
      graph.reverbSwapTimer = setTimeout(() => {
        if (!graph) return;
        conv.buffer = getReverbBuffer(ctx, revType);
        graph.reverbType = revType;
        const liveR = Math.max(0, Math.min(1, (live().reverb || 0) / 100));
        wet.gain.setTargetAtTime(liveR * REVERB_TYPES[revType].wetScale, ctx.currentTime, 0.03);
      }, 45);
    } else {
      glide(wet.gain, targetWet);
    }
  } else {
    glide(wet.gain, 0);
  }

  // モノラル統合と左右バランス
  const out = graph.output;
  glide(out.direct.gain, st.mono ? 0 : 1, 0.04);
  glide(out.monoGain.gain, st.mono ? 1 : 0, 0.04);
  const panVal = Math.max(-1, Math.min(1, (st.balance || 0) / 100));
  if (out.pan) {
    glide(out.pan.pan, panVal, 0.03);
  } else if (out.lGain && out.rGain) {
    glide(out.lGain.gain, panVal > 0 ? 1 - panVal : 1, 0.03);
    glide(out.rGain.gain, panVal < 0 ? 1 + panVal : 1, 0.03);
  }

  const { vocal, width, spatial } = graph;
  const v = st.vocal / 100;
  const i = st.inst / 100;
  const same = v === i;
  const split = settings.vocal !== settings.inst;
  if (split) loadCenterWorklet(ctx, vocal);
  glide(vocal.direct.gain, same ? i : 0);
  if (vocal.worklet) {
    const p = vocal.worklet.parameters;
    glide(p.get('vocal'), settings.vocal / 100);
    glide(p.get('inst'), settings.inst / 100);
    glide(vocal.wet.gain, same ? 0 : 1);
    glide(vocal.inst.gain, 0);
    glide(vocal.diff.gain, 0);
    // ボーカルと伴奏を同じ音量に戻したら、フェードし終わってから分ける処理を休ませる
    const active = p.get('active');
    active.cancelScheduledValues(now);
    if (!split) active.setValueAtTime(0, now + (vocal.on ? 0.5 : 0));
    else active.setValueAtTime(1, now);
    vocal.on = split;
  } else {
    glide(vocal.inst.gain, same ? 0 : i);
    glide(vocal.diff.gain, same ? 0 : v - i);
  }

  glide(width.amount.gain, (st.width / 100) * 1.4);
  glide(width.level.gain, dbToGain((-st.width / 100) * 3));

  const mode = st.spatial;
  const s = Math.max(0, Math.min(1, (settings.spatialAmount ?? DEFAULTS.spatialAmount) / 100));
  setLive(spatial, spatial.d8, settings.spatial === '8d');
  setLive(spatial, spatial.sur, settings.spatial === 'surround');
  glide(spatial.dry.gain, mode === 'off' ? 1 : 0, 0.08);
  glide(spatial.d8.out.gain, mode === '8d' ? 1 : 0, 0.08);
  glide(spatial.sur.out.gain, mode === 'surround' ? 1 : 0, 0.08);
  spatial.osc.forEach((o) => o.frequency.setValueAtTime(1 / Math.max(2, settings.rotation), now));
  // 8D: 回る音の割合と、部屋の響き
  glide(spatial.d8.orbit.gain, s * D8_MAKEUP);
  glide(spatial.d8.plain.gain, 1 - s);
  glide(spatial.d8.room.gain, 0.22 * s);
  // サラウンド: 前のスピーカーの開き(30°〜42°)、後ろのスピーカーの音量、部屋の響き
  spatial.sur.front.forEach(({ p }, k) => placeAt(p, (k ? 1 : -1) * (30 + 12 * s)));
  spatial.sur.rear.forEach(({ g }) => glide(g.gain, 0.4 + 0.7 * s));
  glide(spatial.sur.room.gain, 0.06 + 0.26 * s);
}

// ビジュアライザー用: 周波数ごとの大きさ(0〜255)を buf に入れる。音声処理を使っていなければ false
export function readSpectrum(buf) {
  if (!graph) return false;
  graph.analyser.getByteFrequencyData(buf);
  return true;
}

// ビジュアライザー用: 時間領域の波形(0〜255)を buf に入れる。音声処理を使っていなければ false
export function readWaveform(buf) {
  if (!graph) return false;
  graph.analyser.getByteTimeDomainData(buf);
  return true;
}

export const spectrumSize = () => (graph ? graph.analyser.frequencyBinCount : 0);

// 曲ごとの音量補正: 平均の大きさを目標にそろえる。小さい曲を持ち上げるのは控えめにし、音が割れない範囲にとどめる
const NORM_TARGET = -20;
function normGain(a) {
  if (!a || typeof a.loud !== 'number') return 0;
  return Math.max(-12, Math.min(6, NORM_TARGET - a.loud, -1 - a.peakDb));
}
// 曲ごとの音量補正(解析結果の dB)
export function setNorm(deck, track) {
  if (!graph || !deck.norm) return;
  const db = settings.normalize ? normGain(track?.analysis) : 0;
  deck.norm.gain.setTargetAtTime(dbToGain(db), graph.ctx.currentTime, 0.15);
}

export function setFade(deck, v) {
  if (!graph || !deck.fade) return;
  const p = deck.fade.gain;
  p.cancelScheduledValues(graph.ctx.currentTime);
  p.setValueAtTime(v, graph.ctx.currentTime);
}

// 一定パワーのカーブでフェードする(直線だと重なりの真ん中で音が痩せて聞こえる)
export function rampFade(deck, to, seconds) {
  if (!graph || !deck.fade) return;
  const p = deck.fade.gain;
  const now = graph.ctx.currentTime;
  const from = p.value;
  p.cancelScheduledValues(now);
  const n = 64;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const shape = to > from ? Math.sin((x * Math.PI) / 2) : 1 - Math.cos((x * Math.PI) / 2);
    curve[i] = from + (to - from) * shape;
  }
  try {
    p.setValueCurveAtTime(curve, now, seconds);
  } catch {
    p.setValueAtTime(from, now);
    p.linearRampToValueAtTime(to, now + seconds);
  }
}

// ---------- 解析(音量と無音区間) ----------
const ANALYSIS_VERSION = 2;

export const needsAnalysis = (t) => t?.type === 'file' && t.analysis?.v !== ANALYSIS_VERSION;

export async function analyze(blob) {
  const rate = 22050;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new OAC(1, 1, rate);
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  const chans = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  const block = Math.floor(buf.sampleRate * 0.05);
  const blocks = Math.floor(buf.length / block);
  const levels = new Float32Array(blocks);
  let peak = 0;
  for (let b = 0; b < blocks; b++) {
    let sum = 0;
    for (const d of chans) {
      for (let i = b * block, e = i + block; i < e; i++) {
        const x = d[i];
        sum += x * x;
        const a = x < 0 ? -x : x;
        if (a > peak) peak = a;
      }
    }
    levels[b] = sum / (block * chans.length);
  }
  const toDb = (p) => 10 * Math.log10(p + 1e-12);
  let first = 0;
  while (first < blocks && toDb(levels[first]) < -60) first++;
  let last = blocks - 1;
  while (last > first && toDb(levels[last]) < -60) last--;

  // 平均の大きさ(ゲート付き): まず -70dB 以上の区間の平均を出し、それより 20dB 以上小さい区間は除いて測り直す
  const gatedMean = (gateDb) => {
    let sum = 0;
    let n = 0;
    for (let b = first; b <= last; b++) {
      if (toDb(levels[b]) > gateDb) { sum += levels[b]; n++; }
    }
    return n ? toDb(sum / n) : null;
  };
  const rough = gatedMean(-70);
  const loud = rough === null ? -18 : (gatedMean(rough - 20) ?? rough);
  const peakDb = 20 * Math.log10(peak + 1e-9);

  const sec = (b) => (b * block) / buf.sampleRate;
  return {
    v: ANALYSIS_VERSION,
    loud: Math.round(loud * 10) / 10,
    peakDb: Math.round(peakDb * 10) / 10,
    start: Math.max(0, sec(first) - 0.05),
    end: Math.min(buf.duration, sec(last + 1) + 0.15),
    duration: buf.duration,
  };
}
