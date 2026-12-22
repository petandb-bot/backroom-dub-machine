function freqToX(freq, canvas) {
  const f = Math.max(20, Math.min(20000, freq));
  const logMin = Math.log10(20),
    logMax = Math.log10(20000);
  const x = (Math.log10(f) - logMin) / (logMax - logMin) * (canvas.clientWidth - 24) + 12;
  return x;
}
function xToFreq(x, canvas) {
  const w = canvas.clientWidth - 24;
  const t = Math.max(0, Math.min(1, (x - 12) / w));
  const logMin = Math.log10(20),
    logMax = Math.log10(20000);
  const lf = logMin + t * (logMax - logMin);
  return Math.pow(10, lf);
}
function drawEQCanvas(trackIndex) {
  const t = state.tracks[trackIndex];
  const cv = document.getElementById(`eqcv${trackIndex}`);
  if (!cv || !t) return;
  const ctx = cv.getContext('2d');
  const W = cv.clientWidth,
    H = cv.clientHeight;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0b0c13';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#1a1c28';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const freqs = [20, 40, 80, 160, 320, 640, 1250, 2500, 5000, 10000, 20000];
  for (const f of freqs) {
    const x = freqToX(f, cv);
    ctx.moveTo(x, 6);
    ctx.lineTo(x, H - 6);
  }
  ctx.stroke();
  const xHP = freqToX(t.eq.hpFreq, cv);
  const xLP = freqToX(t.eq.lpFreq, cv);
  ctx.fillStyle = 'rgba(120,140,255,0.12)';
  ctx.fillRect(xHP, 8, Math.max(0, xLP - xHP), H - 16);
  ctx.fillStyle = '#c9ccff';
  ctx.strokeStyle = '#6a71ff';
  ctx.lineWidth = 2;
  const r = 7;
  ctx.beginPath();
  ctx.arc(xHP, H / 2, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(xLP, H / 2, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#a9abc2';
  ctx.font = '12px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(t.eq.hpFreq)} Hz`, xHP, H - 10);
  ctx.fillText(`${Math.round(t.eq.lpFreq)} Hz`, xLP, H - 10);
}
function hitHandle(x, trackIndex) {
  const t = state.tracks[trackIndex];
  const cv = document.getElementById(`eqcv${trackIndex}`);
  if (!cv) return null;
  const xHP = freqToX(t.eq.hpFreq, cv);
  const xLP = freqToX(t.eq.lpFreq, cv);
  const distHP = Math.abs(x - xHP),
    distLP = Math.abs(x - xLP);
  const tol = 12;
  if (distHP < tol && distHP <= distLP) return 'hp';
  if (distLP < tol) return 'lp';
  return null;
}
function onEQPointerDown(e, trackIndex) {
  const cv = e.currentTarget;
  const rect = cv.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const target = hitHandle(x, trackIndex);
  if (!target) return;
  state.eqDrag = {
    active: true,
    track: trackIndex,
    target
  };
  cv.setPointerCapture?.(e.pointerId);
}
function onEQPointerMove(e) {
  if (!state.eqDrag.active) return;
  const ti = state.eqDrag.track;
  const cv = document.getElementById(`eqcv${ti}`);
  const rect = cv.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const f = Math.max(20, Math.min(20000, xToFreq(x, cv)));
  const t = state.tracks[ti];
  if (state.eqDrag.target === 'hp') {
    t.eq.hpFreq = Math.min(f, t.eq.lpFreq - 20);
    t.eq.hp.frequency.value = t.eq.hpFreq;
    const n = document.querySelectorAll('.eqHP')[ti];
    if (n) n.value = Math.round(t.eq.hpFreq);
  } else {
    t.eq.lpFreq = Math.max(f, t.eq.hpFreq + 20);
    t.eq.lp.frequency.value = t.eq.lpFreq;
    const n = document.querySelectorAll('.eqLP')[ti];
    if (n) n.value = Math.round(t.eq.lpFreq);
  }
  drawEQCanvas(ti);
}
function onEQPointerUp(e) {
  if (!state.eqDrag.active) return;
  state.eqDrag = {
    active: false,
    track: null,
    target: null
  };
}
function buildTracksUI() {
  const container = document.getElementById('tracks');
  container.innerHTML = '';
  state.playheadEls = [];
  const colors = ['#ff9968', '#68e2c4', '#aebaff', '#ffda71'];
  for (let i = 0; i < TRACKS; i++) {
    const t = state.tracks[i];
    const div = document.createElement('div');
    div.className = 'track panel';
    div.style.setProperty('--accent', colors[i]);
    div.innerHTML = `
      <div class="track-header">
        <strong>Track 0${i+1}</strong>
        <div class="meter"><div class="meter-fill" id="meterfill${i}"></div></div>
        <button class="load">+ Load</button>
        <input type="file" accept="audio/*" multiple hidden class="file-input">
        <button class="btnPlay">Preview</button>
        <button class="btnMute" aria-pressed="false">Mute</button>
      </div>
      <canvas id="wave${i}" class="wavecanvas" aria-label="Sample waveform"></canvas>
      <div class="slots">
        <label>Load mode<select class="sampleMode" data-track="${i}">
          <option value="replace">Replace</option><option value="stack">Stack</option>
        </select></label>
        <label>Sample slot<select class="slotSel" data-track="${i}"></select></label>
        <button class="btnReplace">Swap</button><button class="btnRemove">Remove</button>
      </div>
      <div class="filelist" id="filelist${i}"></div>
      <div class="line">
        <label>Steps<select class="seqLenSel" data-track="${i}">
          <option>15</option><option selected>16</option><option>17</option><option>19</option>
        </select></label>
        <label>Playback<select class="playmode" data-track="${i}">
          <option value="stack">Stack</option><option value="syncStretch">Sync stretch</option>
        </select></label>
        <span id="selInfo${i}">Select a step</span>
      </div>
      <div class="seq" id="seq${i}"></div>
      <div class="row edit">
        <label>Velocity<input type="range" min="0" max="1" step="0.01" class="velSlider" value="0.8" disabled></label>
        <label>Probability<input type="range" min="0" max="1" step="0.01" class="probSlider" value="0.85" disabled></label>
      </div>
      <div class="row">
        <label>Reverb send<input type="range" class="sendIr" data-track="${i}" min="0" max="1" step="0.01" value="${t.sendIR.gain.value}"></label>
        <label>Dub send<input type="range" class="sendDub" data-track="${i}" min="0" max="1" step="0.01" value="${t.sendDub.gain.value}"></label>
      </div>
      <div class="effects">
      <details class="section">
        <summary>Equalizer</summary>
        <div class="grid-row">
          <label class="meta">Enabled <input type="checkbox" class="eqOn" data-track="${i}" checked></label>
          <label class="meta">Position <select class="eqPos" data-track="${i}"><option value="pre" selected>Pre</option><option value="post">Post</option></select></label>
          <label class="meta">HP Hz <input type="number" class="eqHP" data-track="${i}" value="20" min="10" max="1000"></label>
          <label class="meta">LP Hz <input type="number" class="eqLP" data-track="${i}" value="18000" min="500" max="20000"></label>
          <label class="meta">Peak Hz <input type="number" class="eqPF" data-track="${i}" value="500" min="60" max="8000"></label>
          <label class="meta">Gain dB <input type="number" class="eqPG" data-track="${i}" value="0" min="-12" max="12"></label>
          <label class="meta">Q <input type="number" class="eqPQ" data-track="${i}" value="1.0" min="0.1" max="10" step="0.1"></label>
        </div>
      <canvas class="eqcanvas" id="eqcv${i}"></canvas>
      </details>

      <details class="section">
        <summary>Distortion + LFO</summary>
        <div class="grid-row">
          <label class="meta">Enabled <input type="checkbox" class="distOn" data-track="${i}"></label>
          <label class="meta">Position <select class="distPos" data-track="${i}"><option value="pre">Pre</option><option value="post" selected>Post</option></select></label>
          <label class="meta">Type <select class="distType" data-track="${i}"><option value="saturator" selected>Saturator</option><option value="hardclip">HardClip</option><option value="fold">Fold</option></select></label>
          <label class="meta">Drive <input type="range" class="distDrive" data-track="${i}" min="0.5" max="6" step="0.01" value="1.0"></label>
          <label class="meta">Mix <input type="range" class="distMix" data-track="${i}" min="0" max="1" step="0.01" value="0.0"></label>
          <label class="meta">LFO Hz <input type="number" class="lfoRate" data-track="${i}" value="0.2" min="0.01" max="5" step="0.01"></label>
          <label class="meta">Depth <input type="range" class="lfoDepth" data-track="${i}" min="0" max="1" step="0.01" value="0.0"></label>
        </div>
      </details>

      </div>
    `;
    container.appendChild(div);
    rebuildSeqButtons(i);

    // Files
    const fileInput = div.querySelector('.file-input');
    fileInput.dataset.track = i;
    div.querySelector('.load').onclick = () => fileInput.click();
    fileInput.addEventListener('change', () => {
      handleFiles(fileInput.files, i);
      fileInput.value = '';
    });
    div.querySelector('.sampleMode').addEventListener('change', ev => {
      state.tracks[parseInt(ev.target.dataset.track)].sampleMode = ev.target.value;
    });
    div.querySelector('.slotSel').addEventListener('change', ev => {
      const ti = parseInt(ev.target.dataset.track);
      state.tracks[ti].selectedSample = parseInt(ev.target.value) || 0;
      drawWaveform(ti);
    });
    div.querySelector('.btnReplace').addEventListener('click', () => replaceSlotPrompt(i));
    div.querySelector('.btnRemove').addEventListener('click', () => removeSlot(i));

    // Play/Mute
    div.querySelector('.btnPlay').addEventListener('click', () => previewTrack(i));
    div.querySelector('.btnMute').addEventListener('click', ev => {toggleMute(i, ev.currentTarget);ev.currentTarget.setAttribute('aria-pressed',String(t.mute))});

    // Sequence & Sends
    div.querySelector('.seqLenSel').addEventListener('change', onSeqLenChange);
    div.querySelector('.sendIr').addEventListener('input', ev => {
      const ti = parseInt(ev.target.dataset.track);
      state.tracks[ti].sendIR.gain.value = parseFloat(ev.target.value);
    });
    div.querySelector('.sendDub').addEventListener('input', ev => {
      const ti = parseInt(ev.target.dataset.track);
      state.tracks[ti].sendDub.gain.value = parseFloat(ev.target.value);
    });
    div.querySelector('.playmode').addEventListener('change', ev => {
      const ti = parseInt(ev.target.dataset.track);
      state.tracks[ti].playMode = ev.target.value;
    });

    // EQ
    div.querySelector('.eqOn').addEventListener('change', ev => state.tracks[i].eq.enabled = ev.target.checked);
    div.querySelector('.eqPos').addEventListener('change', ev => state.tracks[i].eq.pos = ev.target.value);
    div.querySelector('.eqHP').addEventListener('change', ev => {
      const v = clamp(parseFloat(ev.target.value) || 20, 10, 1000);
      const t = state.tracks[i];
      t.eq.hpFreq = v;
      t.eq.hp.frequency.value = v;
      drawEQCanvas(i);
    });
    div.querySelector('.eqLP').addEventListener('change', ev => {
      const v = clamp(parseFloat(ev.target.value) || 18000, 500, 20000);
      const t = state.tracks[i];
      t.eq.lpFreq = v;
      t.eq.lp.frequency.value = v;
      drawEQCanvas(i);
    });
    div.querySelector('.eqPF').addEventListener('change', ev => {
      const v = clamp(parseFloat(ev.target.value) || 500, 60, 8000);
      const t = state.tracks[i];
      t.eq.pkFreq = v;
      t.eq.pk.frequency.value = v;
    });
    div.querySelector('.eqPG').addEventListener('change', ev => {
      const v = clamp(parseFloat(ev.target.value) || 0, -12, 12);
      const t = state.tracks[i];
      t.eq.pkGain = v;
      t.eq.pk.gain.value = v;
    });
    div.querySelector('.eqPQ').addEventListener('change', ev => {
      const v = clamp(parseFloat(ev.target.value) || 1.0, 0.1, 10);
      const t = state.tracks[i];
      t.eq.pkQ = v;
      t.eq.pk.Q.value = v;
    });

    // Dist
    div.querySelector('.distOn').addEventListener('change', ev => state.tracks[i].dist.enabled = ev.target.checked);
    div.querySelector('.distPos').addEventListener('change', ev => state.tracks[i].dist.pos = ev.target.value);
    div.querySelector('.distType').addEventListener('change', ev => {
      const t = state.tracks[i];
      t.dist.type = ev.target.value;
      t.dist.shaper.curve = makeCurve(t.dist.type);
    });
    div.querySelector('.distDrive').addEventListener('input', ev => {
      const t = state.tracks[i];
      t.dist.drive = t.dist.preGain.gain.value = Number(ev.target.value);
      t.dist.lfoGain.gain.value = t.dist.lfoDepth * (t.dist.drive - 1);
    });
    div.querySelector('.distMix').addEventListener('input', ev => {
      const t = state.tracks[i];
      const v = clamp(parseFloat(ev.target.value) || 0, 0, 1);
      t.dist.mix = v;
      t.dist.distMix.gain.value = v;
      t.dist.distDry.gain.value = 1.0 - v;
    });
    div.querySelector('.lfoRate').addEventListener('change', ev => {
      const t = state.tracks[i];
      t.dist.lfoRate = clamp(parseFloat(ev.target.value) || 0.2, 0.01, 5);
      t.dist.lfo.frequency.setValueAtTime(t.dist.lfoRate, state.audioCtx.currentTime);
    });
    div.querySelector('.lfoDepth').addEventListener('input', ev => {
      const t = state.tracks[i];
      t.dist.lfoDepth = clamp(parseFloat(ev.target.value) || 0, 0, 1);
      t.dist.lfoGain.gain.value = t.dist.lfoDepth * (t.dist.drive - 1.0);
    });
    for (const field of div.querySelectorAll('.eqOn,.eqPos,.distOn,.distPos')) field.addEventListener('change', () => route(t));
    new ResizeObserver(() => drawWaveform(i)).observe(div.querySelector('.wavecanvas'));
    // Step editor
    const vel = div.querySelector('.velSlider');
    const prb = div.querySelector('.probSlider');
    vel.addEventListener('input', ev => applyStepParam(i, 'vel', parseFloat(ev.target.value)));
    prb.addEventListener('input', ev => applyStepParam(i, 'prob', parseFloat(ev.target.value)));
    drawWaveform(i);
    refreshSlotUI(i);

    // === EQカーブCanvas初期化 ===
    const eqcv = div.querySelector(`#eqcv${i}`);
    if (eqcv) {
      const resizeEQ = () => {
        eqcv.width = eqcv.clientWidth * devicePixelRatio;
        eqcv.height = eqcv.clientHeight * devicePixelRatio;
        const ctx = eqcv.getContext('2d');
        ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
        drawEQCanvas(i);
      };
      resizeEQ();
      new ResizeObserver(resizeEQ).observe(eqcv);
      eqcv.addEventListener('pointerdown', e => onEQPointerDown(e, i));
      window.addEventListener('pointermove', onEQPointerMove);
      window.addEventListener('pointerup', onEQPointerUp);
      window.addEventListener('pointercancel', onEQPointerUp);
    }
  }
}
function rebuildSeqButtons(trackIndex) {
  const t = state.tracks[trackIndex];
  const seqNode = document.getElementById('seq' + trackIndex);
  seqNode.innerHTML = '';
  if (t.seq.length !== t.seqLen) {
    const old = t.seq;
    t.seq = new Array(t.seqLen).fill(0).map((_, k) => old[k] ? old[k] : {
      on: false,
      prob: 0.8,
      vel: 0.8
    });
    if (t.stepPos >= t.seqLen) t.stepPos = -1;
  }
  const row = [];
  for (let s = 0; s < t.seqLen; s++) {
    const btn = document.createElement('button');
    btn.setAttribute('aria-label', 'Step ' + (s + 1));
    btn.className = 'step' + (t.seq[s].on ? ' on' : '');
    btn.dataset.track = trackIndex;
    btn.dataset.step = s;
    btn.setAttribute('aria-pressed',String(t.seq[s].on));
    btn.textContent = String(s+1).padStart(2,'0');
    btn.addEventListener('click', toggleStep);
    const prob = document.createElement('div');
    prob.className = 'prob';
    prob.textContent = Math.round(t.seq[s].prob * 100)+'%';
    const bar = document.createElement('div');
    bar.className = 'bar';
    const fill = document.createElement('div');
    fill.className = 'barfill';
    fill.style.width = t.seq[s].vel * 100 + '%';
    bar.appendChild(fill);
    btn.appendChild(prob);
    btn.appendChild(bar);
    seqNode.appendChild(btn);
    row.push(btn);
  }
  state.playheadEls[trackIndex] = row;
}
function toggleStep(ev) {
  const ti = parseInt(ev.currentTarget.dataset.track);
  const st = parseInt(ev.currentTarget.dataset.step);
  const tr = state.tracks[ti];
  tr.seq[st].on = !tr.seq[st].on;
  updateSeqViz(ti,st);
  resetEditor();
  state.sel = {track:ti,step:st};
  ev.currentTarget.classList.add('selected');
  byId('selInfo'+ti).textContent = 'Step '+(st+1)+(tr.seq[st].on?' · On':' · Off');
  const panel=ev.currentTarget.closest('.track');
  for(const [key,slider] of [['vel','.velSlider'],['prob','.probSlider']]){
    const control=panel.querySelector(slider);
    control.disabled=false;
    control.value=tr.seq[st][key];
    showValue(control);
  }
}
function resetEditor(){
  const i=state.sel.track;
  if(i===null)return;
  byId('selInfo'+i).textContent='Select a step';
  const panel=byId('seq'+i).closest('.track');
  panel.querySelector('.selected')?.classList.remove('selected');
  for(const control of panel.querySelectorAll('.edit input')){
    control.disabled=true;
    showValue(control);
  }
  state.sel={track:null,step:null};
}
function showValue(control){
  const value=control.disabled?'—':control.classList.contains('distDrive')?Number(control.value).toFixed(2)+'×':Math.round(Number(control.value)*100)+'%';
  control.parentElement.dataset.value=value;
}
function applyStepParam(trackIndex, key, val) {
  const sel = state.sel;
  if (sel.track === null || sel.step === null) return;
  if (sel.track !== trackIndex) return;
  const t = state.tracks[trackIndex];
  if (!t.seq[sel.step]) return;
  t.seq[sel.step][key] = val;
  updateSeqViz(trackIndex,sel.step);
}
function bindSidebarControls() {
  document.getElementById('btnStart').addEventListener('click', () => startTransport());
  document.getElementById('btnStop').addEventListener('click', () => stopTransport());
  document.getElementById('bpm').addEventListener('change', e => {
    state.bpm = parseFloat(e.target.value) || 60;
    recalcInterval();
  });
  document.getElementById('seed').addEventListener('change', e => state.currentSeed = parseInt(e.target.value));
  document.getElementById('btnSeedApply').addEventListener('click', () => setSeed(state.currentSeed));
  document.getElementById('btnRand').addEventListener('click', () => randomizeSequencesWithSeed(state.currentSeed));
  document.getElementById('btnRandNew').addEventListener('click', () => {
    const s = Math.floor(Math.random() * 0xffffffff);
    randomizeSequencesWithSeed(s);
    document.getElementById('seed').value = s;
  });
  document.getElementById('chkSyncStretch').addEventListener('change', e => state.syncStretch = e.target.checked);
  document.getElementById('irPreset').addEventListener('change', onIRPresetChange);
  document.getElementById('irFile').addEventListener('change', onIRFileLoad);
  document.getElementById('irPredelay').addEventListener('change', updateIRParams);
  document.getElementById('irWet').addEventListener('input', updateIRParams);
  document.getElementById('irToneLP').addEventListener('change', updateIRParams);
  document.getElementById('irToneHP').addEventListener('change', updateIRParams);
  document.getElementById('btnClearIR').addEventListener('click', () => {
    state.irPreset = "off";
    state.conv.buffer = null;
    state.irBuffer = null;
    document.getElementById('irPreset').value = 'off';
    updateIRParams();
  });
  document.getElementById('dubTime').addEventListener('change', () => {
    state.dubDelay.delayTime.value = clamp(Number(document.getElementById('dubTime').value), 0, 5);
  });
  document.getElementById('dubFb').addEventListener('input', () => {
    const v = clamp(Number(document.getElementById('dubFb').value), 0, 0.98);
    state.dubFb.gain.value = v;
    state.dubFbSaved = v;
  });
  document.getElementById('btnDubBurst').addEventListener('click', dubBurst);
  document.getElementById('masterVol').addEventListener('input', e => {
    state.masterOut.gain.value = Number(e.target.value);
  });
  document.getElementById('btnRec').addEventListener('click', startRecording);
  document.getElementById('btnRecStop').addEventListener('click', stopRecordingAndDownload);
  document.getElementById('btnExportOffline').addEventListener('click', exportOfflineWav);
}

// IR handlers & generators
async function onIRFileLoad(ev) {
  const f = ev.target.files[0];
  if (!f) return;
  ev.target.value = '';
  try {
    const ab = await f.arrayBuffer();
    const decoded = await state.audioCtx.decodeAudioData(ab);
    state.conv.buffer = decoded;
    state.irBuffer = decoded;
    state.irPreset = 'custom';
    document.getElementById('irPreset').value = 'custom';
  } catch (e) {
    alert('IR decode failed');
  }
}
function onIRPresetChange() {
  const v = document.getElementById('irPreset').value;
  if (v === 'custom') {
    document.getElementById('irPreset').value = state.irPreset;
    document.getElementById('irFile').click();
    return;
  }
  state.irPreset = v;
  if (v === 'off') {
    state.irBuffer = null;
    state.conv.buffer = null;
    return;
  }
  state.irBuffer = createIRPreset(v, state.audioCtx);
  state.conv.buffer = state.irBuffer;
  updateIRParams();
}
function updateIRParams() {
  const ms = parseFloat(document.getElementById('irPredelay').value) || 0;
  state.convPredelay.delayTime.value = clamp(ms / 1000, 0, 1);
  const wet = parseFloat(document.getElementById('irWet').value) || 0;
  state.convWetGain.gain.value = clamp(wet, 0, 1);
  const lpHz = clamp(parseFloat(document.getElementById('irToneLP').value) || 12000, 1000, 20000);
  const hpHz = clamp(parseFloat(document.getElementById('irToneHP').value) || 120, 20, 2000);
  state.irToneLP.frequency.value = lpHz;
  state.irToneHP.frequency.value = hpHz;
}
function dubBurst() {
  const time = clamp(Number(document.getElementById('dubTime').value), 0, 5);
  if (state.dubBurstTimer) {
    clearTimeout(state.dubBurstTimer);
  }
  state.dubDelay.delayTime.value = time;
  state.dubFb.gain.value = 0.97;
  state.dubBurstTimer = setTimeout(() => {
    state.dubFb.gain.value = state.dubFbSaved;
    document.getElementById('dubFb').value = state.dubFbSaved;
  }, 1500);
}
async function handleFiles(fileList, trackIndex) {
  const arr = Array.from(fileList);
  const t = state.tracks[trackIndex];
  for (const f of arr) {
    if (t.sampleMode === "stack" && t.samples.length >= VOICES) {
      statusText("Stack limit · " + VOICES + " samples per track");
      break;
    }
    try {
      const ab = await f.arrayBuffer();
      const buf = await state.audioCtx.decodeAudioData(ab);
      if (t.sampleMode === 'replace') {
        t.samples = [{
          file: f,
          buffer: buf
        }];
        t.selectedSample = 0;
      } else {
        t.samples.push({
          file: f,
          buffer: buf
        });
        t.selectedSample = t.samples.length - 1;
      }
      updateFileListUI(trackIndex);
      drawWaveform(trackIndex);
      refreshSlotUI(trackIndex);
      statusText("Loaded · " + f.name);
    } catch (e) {
      statusText('Could not decode ' + f.name);
    }
  }
}
function refreshSlotUI(trackIndex) {
  const t = state.tracks[trackIndex];
  const sel = document.querySelector(`.slotSel[data-track="${trackIndex}"]`);
  if (!sel) return;
  sel.innerHTML = '';
  const empty=!t.samples.length;
  sel.disabled=empty;
  if(empty)sel.add(new Option('Empty',''));
  for(const el of sel.closest('.track').querySelectorAll('.btnReplace,.btnRemove,.btnPlay'))el.disabled=empty;
  t.samples.forEach((s, idx) => {
    const opt = document.createElement('option');
    opt.value = idx;
    opt.textContent = `${idx+1}: ${s.file.name}`;
    if (idx === t.selectedSample) opt.selected = true;
    sel.appendChild(opt);
  });
}
function updateFileListUI(trackIndex) {
  const el = document.getElementById('filelist' + trackIndex);
  const t = state.tracks[trackIndex];
  if (!el) return;
  el.textContent = t.samples.map((s, i) => `${i+1}: ${s.file.name} (${s.buffer.duration.toFixed(2)}s)`).join('\n');
}
function replaceSlotPrompt(trackIndex) {
  const t = state.tracks[trackIndex];
  if (t.samples.length === 0) {
    alert('No slot to replace. Load a file first.');
    return;
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'audio/*';
  input.onchange = async ev => {
    const f = ev.target.files[0];
    if (!f) return;
    try {
      const ab = await f.arrayBuffer();
      const buf = await state.audioCtx.decodeAudioData(ab);
      const idx = t.selectedSample || 0;
      t.samples[idx] = {
        file: f,
        buffer: buf
      };
      updateFileListUI(trackIndex);
      drawWaveform(trackIndex);
      refreshSlotUI(trackIndex);
      statusText("Loaded · " + f.name);
    } catch (e) {
      alert('decode failed');
    }
  };
  input.click();
}
function removeSlot(trackIndex) {
  const t = state.tracks[trackIndex];
  if (t.samples.length === 0) return;
  t.samples.splice(t.selectedSample, 1);
  if (t.selectedSample >= t.samples.length) t.selectedSample = Math.max(0, t.samples.length - 1);
  updateFileListUI(trackIndex);
  drawWaveform(trackIndex);
  refreshSlotUI(trackIndex);
}

// Waveform
function drawWaveform(trackIndex) {
  const canvas = document.getElementById('wave' + trackIndex);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = canvas.clientWidth * devicePixelRatio;
  canvas.height = canvas.clientHeight * devicePixelRatio;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  ctx.fillStyle = '#101517';
  ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  const t = state.tracks[trackIndex];
  if (t.samples.length === 0){
    ctx.fillStyle='#9cacae';
    ctx.font='11px monospace';
    ctx.textAlign='center';
    ctx.fillText('NO SAMPLE',canvas.clientWidth/2,canvas.clientHeight/2+4);
    return;
  }
  const buf = t.samples[t.selectedSample]?.buffer || t.samples[0].buffer;
  const data = buf.getChannelData(0);
  if (!canvas.clientWidth) return;
  const step = Math.ceil(data.length / canvas.clientWidth);
  ctx.strokeStyle = canvas.closest('.track').style.getPropertyValue('--accent');
  ctx.lineWidth = 1;
  ctx.beginPath();
  const mid = canvas.clientHeight / 2;
  for (let i = 0, x = 0; i < data.length; i += step, x++) {
    const y = mid + data[i] * mid * 0.9;
    if (x === 0) ctx.moveTo(x, y);else ctx.lineTo(x, y);
  }
  ctx.stroke();
}
function setSeed(s) {
  state.currentSeed = s | 0;
  state.seededRng = mulberry32(state.currentSeed);
  if (state.isPlaying) playRng = mulberry32(state.currentSeed);
}
function randomizeSequencesWithSeed(seed) {
  resetEditor();
  setSeed(seed);
  for (const t of state.tracks) {
    for (let j = 0; j < t.seqLen; j++) {
      t.seq[j].on = state.seededRng() > 0.5;
      t.seq[j].prob = 0.5 + state.seededRng() * 0.5;
      t.seq[j].vel = 0.5 + state.seededRng() * 0.5;
      updateSeqViz(t.index, j);
    }
  }
}
function updateSeqViz(trackIndex, stepIndex) {
  const btn = state.playheadEls[trackIndex]?.[stepIndex];
  const st = state.tracks[trackIndex].seq[stepIndex];
  if (!btn || !st) return;
  btn.classList.toggle('on', st.on);
  btn.setAttribute('aria-pressed',String(st.on));
  const fill = btn.querySelector('.barfill');
  if (fill) fill.style.width = st.vel * 100 + '%';
  const prob = btn.querySelector('.prob');
  if (prob) prob.textContent = Math.round(st.prob * 100)+'%';
}
function onSeqLenChange(ev) {
  const ti = parseInt(ev.target.dataset.track);
  const len = parseInt(ev.target.value);
  const t = state.tracks[ti];
  if (!t) return;
  if (state.sel.track === ti) resetEditor();
  t.seqLen = Math.max(1, len | 0);
  rebuildSeqButtons(ti);
}
function syncMaster(mix = state) {
  applyLimiterParams(byId('limiterOn').checked, clamp(Number(byId('limThresh').value), -24, 0), clamp(Number(byId('limRatio').value), 1, 20), mix);
}
function init() {
  state = makeMixer(new (window.AudioContext || window.webkitAudioContext)());
  Object.assign(state, {
    sel: {
      track: null,
      step: null
    },
    eqDrag: {
      active: false
    },
    dubFbSaved: .6,
    irPreset: 'off',
    irBuffer: null
  });
  setSeed(12345);
  state.dubDelay.delayTime.value = .75;
  syncMaster();
  updateIRParams();
  recalcInterval();
  buildTracksUI();
  bindSidebarControls();
  for (const t of state.tracks) {
    route(t);
    t.data = new Float32Array(t.analyser.fftSize);
    t.meter = byId('meterfill' + t.index);
  }
  for (const id of ['limiterOn', 'limThresh', 'limRatio']) byId(id).addEventListener('change', () => syncMaster());
  byId('bpm').addEventListener('change', () => {
    if (state.isPlaying) statusText('Playing · ' + state.bpm + ' BPM');
  });
  state.audioCtx.onstatechange = () => {
    if (!state.isPlaying) return;
    const paused = state.audioCtx.state !== 'running';
    byId('btnStart').textContent = paused ? 'Resume' : 'Playing';
    statusText(paused ? 'Audio interrupted · press Resume' : 'Playing · ' + state.bpm + ' BPM');
  };
}
init();

// 元の Dub / Calm の密度とセンド量を保ち、表示と音声設定を同時に更新する。
function patternMacro(dub) {
  resetEditor();
  const random = mulberry32(state.currentSeed);
  state.sel = {track:null,step:null};
  for (const t of state.tracks) {
    const i = t.index;
    const panel = document.querySelectorAll('.track')[i];
    t.playMode = panel.querySelector('.playmode').value = 'stack';
    t.seqLen = dub ? [15,16,17,19][Math.floor(random()*4)] : 16;
    panel.querySelector('.seqLenSel').value = t.seqLen;
    t.seq = Array.from({length:t.seqLen}, () => ({
      on:random() > (dub ? .76 : .88),
      prob:dub ? .6+random()*.35 : .7,
      vel:dub ? .65+random()*.35 : .6
    }));
    t.sendIR.gain.value = panel.querySelector('.sendIr').value = dub ? (i ? .5 : .15) : .3;
    t.sendDub.gain.value = panel.querySelector('.sendDub').value = dub ? (i ? .6 : .12) : .25;
    for(const c of panel.querySelectorAll('input[type=range]'))showValue(c);
    rebuildSeqButtons(i);
  }
}
byId('dubPattern').onclick = () => patternMacro(true);
byId('calmPattern').onclick = () => patternMacro(false);

byId('loadIR').onclick=()=>byId('irFile').click();
for(const control of document.querySelectorAll('input[type=range]')){
  control.parentElement.classList.add('fader');
  showValue(control);
  control.addEventListener('input',()=>showValue(control));
}
for(const control of document.querySelectorAll('input[type=checkbox]'))control.parentElement.classList.add('switch');
