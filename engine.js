"use strict";

const TRACKS = 4;
const VOICES = 24;
function makeMixer(ctx) {
  const state = {
    audioCtx: ctx,
    tracks: []
  };
  // Master
  state.masterPre = state.audioCtx.createGain();
  state.masterComp = state.audioCtx.createDynamicsCompressor();
  state.masterOut = state.audioCtx.createGain();
  state.masterOut.gain.value = 0.9;
  state.masterPre.connect(state.masterComp);
  state.masterComp.connect(state.masterOut);
  state.masterOut.connect(state.audioCtx.destination);
  setupIRBus(state);
  setupDubBus(state);
  for (let i = 0; i < TRACKS; i++) state.tracks.push(makeTrack(i, state));
  return state;
}
function setupIRBus(state) {
  const ctx = state.audioCtx;
  state.irInput = ctx.createGain();
  state.convPredelay = ctx.createDelay(1.0);
  state.conv = ctx.createConvolver();
  state.convWetGain = ctx.createGain();
  state.convWetGain.gain.value = 0.45;
  // Wet tone (HP->LP)
  state.irToneHP = ctx.createBiquadFilter();
  state.irToneHP.type = 'highpass';
  state.irToneHP.frequency.value = 120;
  state.irToneLP = ctx.createBiquadFilter();
  state.irToneLP.type = 'lowpass';
  state.irToneLP.frequency.value = 12000;
  state.irInput.connect(state.convPredelay);
  state.convPredelay.connect(state.conv);
  state.conv.connect(state.irToneHP);
  state.irToneHP.connect(state.irToneLP);
  state.irToneLP.connect(state.convWetGain);
  state.convWetGain.connect(state.masterPre);
}
function setupDubBus(state) {
  const ctx = state.audioCtx;
  state.dubInput = ctx.createGain();
  state.dubDelay = ctx.createDelay(5.0);
  state.dubFb = ctx.createGain();
  state.dubFb.gain.value = 0.6;
  state.dubOut = ctx.createGain();
  state.dubOut.gain.value = 0.9;
  state.dubInput.connect(state.dubDelay);
  state.dubDelay.connect(state.dubFb);
  state.dubFb.connect(state.dubDelay);
  state.dubDelay.connect(state.dubOut);
  state.dubOut.connect(state.masterPre);
}
function applyLimiterParams(on, thr, ratio, state) {
  const c = state.masterComp;
  const t = state.audioCtx.currentTime;
  c.threshold.setValueAtTime(on ? thr : 0, t);
  c.knee.setValueAtTime(1, t);
  c.ratio.setValueAtTime(on ? Math.max(1, ratio) : 1, t);
  c.attack.setValueAtTime(0.003, t);
  c.release.setValueAtTime(0.250, t);
}
function makeTrack(idx, state) {
  const ctx = state.audioCtx;
  const dry = ctx.createGain();
  dry.gain.value = 0.7 - idx * 0.06;
  dry.connect(state.masterPre);
  const sendIR = ctx.createGain();
  sendIR.gain.value = idx === 0 ? 0.15 : 0.4;
  sendIR.connect(state.irInput);
  const sendDub = ctx.createGain();
  sendDub.gain.value = idx === 0 ? 0.10 : 0.5;
  sendDub.connect(state.dubInput);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.3;
  dry.connect(analyser);

  // EQ
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 20;
  hp.Q.value = 0.707;
  const pk = ctx.createBiquadFilter();
  pk.type = 'peaking';
  pk.frequency.value = 500;
  pk.gain.value = 0;
  pk.Q.value = 1.0;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 18000;
  lp.Q.value = 0.707;

  // Dist + LFO
  const preGain = ctx.createGain();
  preGain.gain.value = 1.0;
  const shaper = ctx.createWaveShaper();
  shaper.curve = makeCurve('saturator');
  const postGain = ctx.createGain();
  postGain.gain.value = 1.0;
  const distMix = ctx.createGain();
  distMix.gain.value = 0.0;
  const distDry = ctx.createGain();
  distDry.gain.value = 1.0;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.2;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.0;
  lfo.connect(lfoGain);
  lfoGain.connect(preGain.gain);
  try {
    lfo.start();
  } catch (e) {}
  return {
    ctx,
    input: ctx.createGain(),
    voices: [],
    pending: new Set(),
    sum: ctx.createGain(),
    index: idx,
    dry,
    sendIR,
    sendDub,
    analyser,
    eq: {
      hp,
      pk,
      lp,
      enabled: true,
      pos: 'pre',
      hpFreq: 20,
      lpFreq: 18000,
      pkFreq: 500,
      pkGain: 0,
      pkQ: 1.0
    },
    dist: {
      enabled: false,
      type: 'saturator',
      drive: 1.0,
      mix: 0.0,
      preGain,
      shaper,
      postGain,
      distMix,
      distDry,
      lfo,
      lfoGain,
      lfoRate: 0.2,
      lfoDepth: 0.0,
      pos: 'post'
    },
    sampleMode: 'replace',
    samples: [],
    selectedSample: 0,
    seqLen: 16,
    seq: new Array(16).fill(0).map(_ => ({
      on: Math.random() > 0.6,
      prob: 0.85,
      vel: 0.8
    })),
    stepPos: -1,
    mute: false,
    playMode: 'stack'
  };
}
function makeCurve(type) {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * 2 / n - 1;
    let y = 0;
    if (type === 'hardclip') {
      const k = 0.9;
      y = Math.max(-k, Math.min(k, x));
    } else if (type === 'fold') {
      let v = x * 2.5;
      v = Math.abs((v + 1) % 4 - 2) - 1;
      y = Math.max(-1, Math.min(1, v));
    } else {
      const k = 2.0;
      y = Math.tanh(k * x);
    }
    curve[i] = y;
  }
  return curve;
}
function createIRPreset(name, ctx) {
  switch (name) {
    case 'tunnel':
      return makeIRNoise(ctx, 4.8, 3.6, {
        metal: false,
        early: 0.25,
        density: 0.9
      });
    case 'parking':
      return makeIRNoise(ctx, 1.9, 2.4, {
        metal: true,
        early: 0.35,
        density: 0.8
      });
    case 'stairwell':
      return makeIRNoise(ctx, 2.6, 3.0, {
        metal: true,
        early: 0.45,
        comb: 0.008
      });
    case 'warehouse':
      return makeIRNoise(ctx, 3.8, 2.8, {
        metal: false,
        early: 0.2,
        density: 0.7
      });
    case 'subway':
      return makeIRNoise(ctx, 2.4, 2.6, {
        metal: true,
        early: 0.5,
        comb: 0.012
      });
    case 'smallroom':
      return makeIRNoise(ctx, 0.8, 1.8, {
        metal: false,
        early: 0.15,
        density: 0.6
      });
    case 'plate':
      return makeIRPlate(ctx, 2.2, 2.4);
    case 'spring':
      return makeIRSpring(ctx, 1.6);
    default:
      return makeIRNoise(ctx, 2.0, 2.2, {});
  }
}
// Exponential-decay noise with optional early reflections / metallic combing
function makeIRNoise(ctx, duration = 2.0, decay = 2.0, opt = {}) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * duration));
  const buf = ctx.createBuffer(2, len, rate);
  const comb = opt.comb || 0;
  const density = opt.density ?? 0.8;
  const earlyAmt = opt.early ?? 0.3;
  const metal = !!opt.metal;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      let n = Math.random() * 2 - 1;
      if (metal && Math.random() < 0.015) n += (Math.random() < 0.5 ? 1 : -1) * 0.9; // sparse metallic hits
      // simple combing (ring)
      if (comb > 0 && i > Math.floor(rate * comb)) n += d[i - Math.floor(rate * comb)] * 0.4;
      const env = Math.pow(1 - i / len, decay);
      d[i] = n * env * (Math.random() < density ? 1 : 0.7);
      if (i < rate * 0.06 && Math.random() < earlyAmt) {
        d[i] += (Math.random() * 2 - 1) * 0.6;
      }
    }
  }
  return buf;
}
// Synthetic plate: filtered noise with fast dense early reflections
function makeIRPlate(ctx, duration = 2.0, decay = 2.2) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * duration);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const n = (Math.random() * 2 - 1) * 0.6 + last * 0.4; // slight smoothing
      last = n;
      const early = i < rate * 0.02 ? 1 - i / (rate * 0.02) : 0;
      const env = Math.pow(1 - i / len, decay);
      d[i] = (n + early) * env;
    }
  }
  return buf;
}
// Spring-ish: decaying chirp + sparse taps
function makeIRSpring(ctx, duration = 1.6) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * duration);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let phase = 0;
    let freq = 2200;
    const df = (200 - freq) / len; // chirp down
    for (let i = 0; i < len; i++) {
      phase += 2 * Math.PI * freq / rate;
      freq += df;
      const tap = Math.random() < 0.002 ? 1 : 0;
      const env = Math.pow(1 - i / len, 2.3);
      d[i] = (Math.sin(phase) * 0.3 + tap * 0.9) * env;
    }
  }
  return buf;
}
function mulberry32(a) {
  return function () {
    a |= 0;
    a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// 配線は初期化とエフェクトの切替時だけ更新する。送信先のバスには触れない。
function route(t) {
  const {
    input,
    eq: e,
    dist: d,
    sum
  } = t;
  for (const node of [input, e.hp, e.pk, e.lp, d.preGain, d.shaper, d.postGain, d.distMix, d.distDry, sum]) node.disconnect();
  let head = input;
  for (const pos of ['pre', 'post']) {
    if (e.enabled && e.pos === pos) {
      head.connect(e.hp);
      e.hp.connect(e.pk);
      e.pk.connect(e.lp);
      head = e.lp;
    }
    if (d.enabled && d.pos === pos) {
      head.connect(d.distDry);
      d.distDry.connect(sum);
      head.connect(d.preGain);
      d.preGain.connect(d.shaper);
      d.shaper.connect(d.postGain);
      d.postGain.connect(d.distMix);
      d.distMix.connect(sum);
      head = sum;
    }
    if (pos === 'pre') {
      head.connect(t.sendIR);
      head.connect(t.sendDub);
    }
  }
  head.connect(t.dry);
}
function release(v, time) {
  if (time >= v.end) return;
  const p = v.amp.gain;
  p.cancelScheduledValues(time);
  p.setValueAtTime(v.level, time);
  p.linearRampToValueAtTime(0, time + .006);
  v.end = Math.min(v.end, time + .006);
  v.src.stop(v.start >= time ? time : v.end);
}
function silence(t) {
  for (const v of t.pending) release(v, t.ctx.currentTime);
  t.voices.length = 0;
}
// オフラインでも予約時刻を基準に古い声を外す。サンプル本体は全発音で共有。
function sound(t, buffer, velocity, time, rate = 1, offline = false) {
  const src = t.ctx.createBufferSource(),
    amp = t.ctx.createGain();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  amp.gain.value = velocity;
  src.connect(amp);
  amp.connect(t.input);
  const v = {
    src,
    amp,
    level: velocity,
    start: time,
    end: time + buffer.duration / rate
  };
  t.voices = t.voices.filter(old => old.end > time);
  if (t.voices.length >= VOICES) release(t.voices.shift(), time);
  t.voices.push(v);
  if (!offline) {
    t.pending.add(v);
    src.onended = () => {
      src.disconnect();
      amp.disconnect();
      t.pending.delete(v);
      const i = t.voices.indexOf(v);
      if (i >= 0) t.voices.splice(i, 1);
      src.onended = null;
    };
  }
  src.start(time);
}
function sequenceStep(mix, step, time, seconds, rng, offline = false) {
  for (const t of mix.tracks) {
    const s = t.seq[step % t.seqLen];
    if (!s.on || rng() >= s.prob || t.mute || !s.vel) continue;
    const sync = mix.syncStretch || t.playMode === 'syncStretch';
    for (const {
      buffer
    } of t.samples) {
      sound(t, buffer, s.vel, time, sync ? buffer.duration / (seconds * t.seqLen) : 1, offline);
    }
  }
}
