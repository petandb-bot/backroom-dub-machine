"use strict";

const byId = id => document.getElementById(id);
const statusText = message => byId('status').textContent = message;
let state,
  clockId,
  stepIndex,
  nextTime,
  playRng,
  epoch = 0;
let frames = [],
  meterTimer = 0;
function recalcInterval() {
  state.bpm = clamp(Number(byId('bpm').value) || 60, 20, 240);
  byId('bpm').value = state.bpm;
  state.seconds = 15 / state.bpm;
}
async function wake() {
  if (state.audioCtx.state !== 'running') await state.audioCtx.resume();
}
async function startTransport() {
  if (state.isPlaying) {
    await wake();
    return;
  }
  if (!state.tracks.some(t => t.samples.length)) return statusText('Load a sample first.');
  const id = ++epoch;
  await wake();
  if (id !== epoch) return;
  recalcInterval();
  stepIndex = 0;
  nextTime = state.audioCtx.currentTime + .035;
  playRng = mulberry32(state.currentSeed);
  state.isPlaying = true;
  byId('btnStart').textContent = 'Playing';
  statusText('Playing · ' + state.bpm + ' BPM');
  schedule();
  clockId = startClock();
  meters();
}
// タイマーが遅延しても、過去の音をまとめて鳴らさない。
function schedule() {
  const now = state.audioCtx.currentTime;
  if (nextTime < now) nextTime = now + .01;
  while (nextTime < now + .1) {
    sequenceStep(state, stepIndex, nextTime, state.seconds, playRng);
    if (frames.length >= 8) frames.shift();
    frames.push({
      time: nextTime,
      step: stepIndex++
    });
    nextTime += state.seconds;
  }
}
function stopTransport() {
  epoch++;
  clockId?.();
  clockId = null;
  state.isPlaying = false;
  frames = [];
  for (const t of state.tracks) {
    silence(t);
    state.playheadEls[t.index][t.stepPos]?.classList.remove('playhead');
    t.stepPos = -1;
  }
  byId('btnStart').textContent = 'Start';
  statusText('Stopped · FX tails remain active');
}
async function previewTrack(i) {
  const t = state.tracks[i],
    sample = t.samples[t.selectedSample];
  if (!sample || t.mute) return statusText('Load a sample and unmute the track.');
  await wake();
  sound(t, sample.buffer, 1, t.ctx.currentTime);
  meters();
}
function toggleMute(i, btn) {
  const t = state.tracks[i];
  t.mute = !t.mute;
  if (t.mute) silence(t);
  btn.textContent = t.mute ? 'Unmute' : 'Mute';
}
function meters() {
  if (meterTimer) return;
  meterTimer = setInterval(() => {
    let frame;
    while (frames.length && frames[0].time <= state.audioCtx.currentTime) frame = frames.shift();
    const active = state.isPlaying || state.tracks.some(t => t.pending.size);
    for (const t of state.tracks) {
      if (frame) {
        const row = state.playheadEls[t.index];
        row[t.stepPos]?.classList.remove('playhead');
        t.stepPos = frame.step % t.seqLen;
        row[t.stepPos].classList.add('playhead');
      }
      let peak = 0;
      if (active && !document.hidden) {
        t.analyser.getFloatTimeDomainData(t.data);
        for (const x of t.data) peak = Math.max(peak, Math.abs(x));
      }
      t.meter.style.height = clamp(peak * 100, 2, 100) + '%';
    }
    if (!active) {
      clearInterval(meterTimer);
      meterTimer = 0;
    }
  }, 40);
}

// 描画側のタイマーが間引かれた場合にも音声予約を進める。時刻の基準は常に AudioContext。
function startClock() {
  let timer, worker;
  function fallback() {
    worker?.terminate();
    worker = null;
    if (state.isPlaying) timer = setInterval(schedule, 25);
  }
  try {
    const url = URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),25)"], {
      type: "text/javascript"
    }));
    try {
      worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    worker.onmessage = () => {
      if (state.isPlaying) schedule();
    };
    worker.onerror = fallback;
  } catch {
    fallback();
  }
  return () => {
    worker?.terminate();
    clearInterval(timer);
  };
}
