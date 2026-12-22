function encodeWAV(audioBuffer) {
  const numCh = Math.min(2, audioBuffer.numberOfChannels);
  const sr = audioBuffer.sampleRate;
  const buffer = new ArrayBuffer(44 + audioBuffer.length * numCh * 2);
  const view = new DataView(buffer);
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + audioBuffer.length * numCh * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, audioBuffer.length * numCh * 2, true);
  let offset = 44;
  const chD = [];
  for (let ch = 0; ch < numCh; ch++) chD.push(audioBuffer.getChannelData(ch));
  for (let i = 0; i < audioBuffer.length; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      let s = Math.max(-1, Math.min(1, chD[ch][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
  }
  return new Blob([view], {
    type: 'audio/wav'
  });
}
function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
}

// 実時間と同じミキサーに設定値だけを移す。AudioNode はコンテキストをまたいで共有できない。
function renderMix(ctx, live) {
  const mix = makeMixer(ctx);
  mix.syncStretch = live.syncStretch;
  syncMaster(mix);
  mix.masterOut.gain.value = live.masterOut.gain.value;
  if (live.irBuffer) mix.conv.buffer = live.irBuffer;
  for (const [node, key] of [['convPredelay', 'delayTime'], ['convWetGain', 'gain'], ['irToneHP', 'frequency'], ['irToneLP', 'frequency'], ['dubDelay', 'delayTime'], ['dubFb', 'gain']]) mix[node][key].value = live[node][key].value;
  for (const t of mix.tracks) {
    const source = live.tracks[t.index];
    t.samples = source.samples.slice();
    t.seq = source.seq.map(s => ({
      ...s
    }));
    for (const key of ['seqLen', 'mute', 'playMode']) t[key] = source[key];
    for (const key of ['sendIR', 'sendDub']) t[key].gain.value = source[key].gain.value;
    for (const key of ['eq', 'dist']) {
      for (const [k, v] of Object.entries(source[key])) if (typeof v !== 'object') t[key][k] = v;
    }
    const e = t.eq,
      d = t.dist;
    e.hp.frequency.value = e.hpFreq;
    e.lp.frequency.value = e.lpFreq;
    e.pk.frequency.value = e.pkFreq;
    e.pk.gain.value = e.pkGain;
    e.pk.Q.value = e.pkQ;
    d.shaper.curve = makeCurve(d.type);
    d.preGain.gain.value = d.drive;
    d.distDry.gain.value = 1 - d.mix;
    d.distMix.gain.value = d.mix;
    d.lfo.frequency.value = d.lfoRate;
    d.lfoGain.gain.value = d.lfoDepth * (d.drive - 1);
    route(t);
  }
  return mix;
}
function download(blob, extension) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'backroom-' + Date.now() + '.' + extension;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function exportOfflineWav() {
  const button = byId('btnExportOffline');
  button.disabled = true;
  try {
    recalcInterval();
    const bars = clamp(Math.floor(Number(byId('renderBars').value) || 4), 1, 64);
    byId('renderBars').value = bars;
    const rate = state.audioCtx.sampleRate,
      steps = bars * 16;
    const length = Math.ceil(steps * state.seconds * rate);
    if (length > 24000000) throw Error('Reduce bars for this tempo and sample rate.');
    statusText('Rendering ' + bars + ' bars…');
    const ctx = new OfflineAudioContext(2, length, rate);
    const mix = renderMix(ctx, state),
      rng = mulberry32(state.currentSeed);
    const result = await renderSteps(ctx, mix, steps, state.seconds, rng);
    download(encodeWAV(result), 'wav');
    statusText('WAV ready');
  } catch (e) {
    statusText('Export failed · ' + e.message);
  } finally {
    button.disabled = false;
  }
}
let recorder;
async function startRecording() {
  if (recorder) return;
  byId('btnRec').disabled = true;
  let dest;
  function cleanup() {
    if (dest) {
      state.masterOut.disconnect(dest);
      dest.stream.getTracks().forEach(track => track.stop());
    }
    recorder = null;
    byId('btnRec').disabled = false;
    byId('btnRec').textContent = 'Start Rec';
  }
  try {
    await wake();
    dest = state.audioCtx.createMediaStreamDestination();
    state.masterOut.connect(dest);
    const chunks = [];
    recorder = new MediaRecorder(dest.stream);
    recorder.ondataavailable = e => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const type = chunks[0]?.type || recorder.mimeType;
      cleanup();
      if (!chunks.length) return statusText('No recorded audio.');
      download(new Blob(chunks, {
        type
      }), type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm');
      statusText('Recording saved');
    };
    recorder.start(1000);
    byId('btnRec').textContent = '● Recording';
  } catch (e) {
    cleanup();
    statusText('Recording unavailable · ' + e.message);
  }
}
function stopRecordingAndDownload() {
  if (recorder?.state === 'recording') recorder.stop();
}

// 長い書き出しでも、全小節分の発音ノードを一度に作らない。
async function renderSteps(ctx, mix, steps, seconds, rng) {
  const size = typeof ctx.suspend === 'function' && typeof ctx.resume === 'function' ? 32 : steps;
  let result;
  for (let start = 0; start < steps; start += size) {
    const end = Math.min(start + size, steps);
    for (let i = start; i < end; i++) sequenceStep(mix, i, i * seconds, seconds, rng, true);
    const pause = end < steps ? ctx.suspend((end - .25) * seconds) : null;
    if (!result) result = ctx.startRendering();else await ctx.resume();
    if (pause) await Promise.race([pause, result]);
  }
  return result;
}
