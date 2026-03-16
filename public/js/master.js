// ════════════════════════════════════════════
//  master.js — Master Audio Tab
// ════════════════════════════════════════════

const socket = io();

// ── Audio state ──
let audioContext    = null;
let masterGain      = null;
let reverbConvolver = null;
let audioReady      = false;

// Loaded soundfont players: { instrumentId: Soundfont.Player }
const sfPlayers = {};

// Per-instrument effects buses: { instrumentId: GainNode }
const instrBuses = {};

// Active source nodes: { "userId:note": AudioBufferSourceNode }
const activeNodes = {};

// Active note dedup: { "userId:note": true }
const noteActive = {};

// Per-user volume (0–1.5)
const userVolumes = {};

// Now-playing: { userId: { note, instrument } }
const userCurrentNote = {};

// VU meter state: { userId: { level, rafId } }
const vuState = {};

let users = {};

// ── DOM ──
const $ = id => document.getElementById(id);
const startBtn       = $('start-audio-btn');
const audioDot       = $('audio-dot');
const audioStatusTxt = $('audio-status-text');
const mixerList      = $('mixer-list');
const nowPlayingEl   = $('now-playing');
const masterChatEl   = $('master-chat-messages');
const masterLog      = $('master-log');
const sheetEditor    = $('sheet-editor');
const sheetPreview   = $('sheet-preview');

// ════════════════════════════════════════════
//  AUDIO INIT
// ════════════════════════════════════════════
startBtn.addEventListener('click', async () => {
  startBtn.disabled = true;
  audioStatusTxt.textContent = 'Inicializando…';
  try {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    await audioContext.resume();

    masterGain = audioContext.createGain();
    masterGain.gain.value = 1.0;
    masterGain.connect(audioContext.destination);

    await buildReverb();
    await loadPlayer('acoustic_grand_piano');

    audioReady = true;
    audioDot.classList.add('on');
    audioStatusTxt.textContent = 'Activo — escuchando';
    startBtn.textContent = '✓ Audio activo';
    log('Audio activado. FluidR3_GM cargando instrumentos bajo demanda.');

    for (const u of Object.values(users)) {
      if (u.instrument !== 'drums') loadPlayer(u.instrument).catch(() => {});
    }
  } catch (err) {
    console.error(err);
    audioStatusTxt.textContent = 'Error: ' + err.message;
    startBtn.disabled = false;
  }
});

async function buildReverb() {
  const ac  = audioContext;
  const len = Math.floor(ac.sampleRate * 2.2);
  const buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++)
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.0);
  }
  const conv = ac.createConvolver();
  conv.buffer = buf;
  const wet = ac.createGain();
  wet.gain.value = 1.0;
  conv.connect(wet);
  wet.connect(masterGain);
  reverbConvolver = conv;
}

// ── Per-instrument effects bus ──
function getInstrBus(instrument) {
  if (instrBuses[instrument]) return instrBuses[instrument];
  const ac = audioContext;
  const fx = INSTRUMENT_FX[instrument] || { reverb: 0.15, delay: 0 };

  const dry = ac.createGain();
  dry.gain.value = 1.0;
  dry.connect(masterGain);

  if (fx.reverb > 0 && reverbConvolver) {
    const send = ac.createGain();
    send.gain.value = fx.reverb;
    dry.connect(send);
    send.connect(reverbConvolver);
  }

  if (fx.delay > 0) {
    const del = ac.createDelay(1.0);
    del.delayTime.value = fx.delay;
    const fb  = ac.createGain(); fb.gain.value = 0.30;
    const dwet = ac.createGain(); dwet.gain.value = 0.22;
    dry.connect(del);
    del.connect(fb); fb.connect(del);
    del.connect(dwet); dwet.connect(masterGain);
  }

  instrBuses[instrument] = dry;
  return dry;
}

// ════════════════════════════════════════════
//  SOUNDFONT LOADER  (FluidR3_GM)
// ════════════════════════════════════════════
async function loadPlayer(instrument) {
  if (sfPlayers[instrument]) return sfPlayers[instrument];
  console.log('[SF] loading', instrument);
  const player = await Soundfont.instrument(audioContext, instrument, {
    format: 'mp3',
    soundfont: 'FluidR3_GM',
    nameToUrl: (name, sf, fmt) =>
      `https://gleitz.github.io/midi-js-soundfonts/${sf}/${name}-${fmt}.js`,
  });
  sfPlayers[instrument] = player;
  console.log('[SF] ready', instrument);
  return player;
}

// ── Nearest-sample fallback (fixes "missing E4" on some instruments) ──
// soundfont-player only has samples every 2-3 semitones for some instruments.
// If buffers[note] is undefined, find the closest recorded sample and transpose.
function playNote(player, note, when, opts) {
  // Exact match
  if (player.buffers && player.buffers[note]) {
    return player.play(note, when, opts);
  }
  // Search outward (up to ±12 semitones)
  if (player.buffers) {
    for (let d = 1; d <= 12; d++) {
      for (const candidate of [note + d, note - d]) {
        if (player.buffers[candidate]) {
          const ratio = Math.pow(2, (note - candidate) / 12);
          const node = player.play(candidate, when, opts);
          if (node) { node.playbackRate.value = ratio; return node; }
        }
      }
    }
  }
  // buffers not accessible or empty — fall back to direct call
  return player.play(note, when, opts);
}

// ════════════════════════════════════════════
//  SYNTHETIC DRUM ENGINE
// ════════════════════════════════════════════
function playDrumSynth(note, vol) {
  if (!audioContext) return;
  const ac   = audioContext;
  const dest = masterGain;
  const now  = ac.currentTime;

  switch (note) {
    // ── Core kit ──
    case 35: return drumKick(ac, dest, vol * 0.75, now);        // Kick 2
    case 36: return drumKick(ac, dest, vol, now);                // Kick 1
    case 38: return drumSnare(ac, dest, vol, now);               // Snare
    case 40: return drumSnareElec(ac, dest, vol, now);           // Electric Snare
    case 39: return drumClap(ac, dest, vol, now);                // Clap
    case 42: return drumHiHatClosed(ac, dest, vol, now);         // HH Closed
    case 44: return drumHiHatFoot(ac, dest, vol, now);           // HH Foot
    case 46: return drumHiHatOpen(ac, dest, vol, now);           // HH Open
    case 41: return drumTom(ac, dest, vol, 58,  now);            // Floor Tom
    case 45: return drumTom(ac, dest, vol, 80,  now);            // Tom Low
    case 47: return drumTom(ac, dest, vol, 110, now);            // Tom Mid
    case 48: return drumTom(ac, dest, vol, 155, now);            // Tom Hi
    case 49: return drumCymbal(ac, dest, vol, 1.4, now);         // Crash
    case 51: return drumCymbal(ac, dest, vol, 0.7, now);         // Ride
    case 54: return drumTambourine(ac, dest, vol, now);          // Tambourine
    case 56: return drumCowbell(ac, dest, vol, now);             // Cowbell
    default: return drumKick(ac, dest, vol * 0.5, now);
  }
}

// ── Kick ──
function drumKick(ac, dest, vol, now) {
  const osc = ac.createOscillator(), g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(160, now);
  osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
  g.gain.setValueAtTime(vol * 2.2, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
  osc.connect(g); g.connect(dest); osc.start(now); osc.stop(now + 0.5);
}

// ── Acoustic Snare ──
function drumSnare(ac, dest, vol, now) {
  const len = Math.floor(ac.sampleRate * 0.22);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d   = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(); src.buffer = buf;
  const flt = ac.createBiquadFilter(); flt.type = 'highpass'; flt.frequency.value = 1200;
  const g   = ac.createGain();
  g.gain.setValueAtTime(vol * 0.9, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
  src.connect(flt); flt.connect(g); g.connect(dest); src.start(now); src.stop(now + 0.22);
  // Body tone
  const osc = ac.createOscillator(); osc.type = 'triangle'; osc.frequency.value = 195;
  const og  = ac.createGain();
  og.gain.setValueAtTime(vol * 0.45, now);
  og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  osc.connect(og); og.connect(dest); osc.start(now); osc.stop(now + 0.10);
}

// ── Electric Snare ──
function drumSnareElec(ac, dest, vol, now) {
  const len = Math.floor(ac.sampleRate * 0.10);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d   = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(); src.buffer = buf;
  const flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 2200; flt.Q.value = 0.8;
  const g   = ac.createGain();
  g.gain.setValueAtTime(vol * 1.1, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
  src.connect(flt); flt.connect(g); g.connect(dest); src.start(now); src.stop(now + 0.12);
}

// ── Clap ──
function drumClap(ac, dest, vol, now) {
  for (let i = 0; i < 3; i++) {
    const off = i * 0.011;
    const len = Math.floor(ac.sampleRate * 0.04);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d   = buf.getChannelData(0);
    for (let j = 0; j < len; j++) d[j] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = buf;
    const flt = ac.createBiquadFilter(); flt.type = 'highpass'; flt.frequency.value = 1000;
    const g   = ac.createGain();
    g.gain.setValueAtTime(vol * 0.8, now + off);
    g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.07);
    src.connect(flt); flt.connect(g); g.connect(dest);
    src.start(now + off); src.stop(now + off + 0.09);
  }
}

// ── Hi-Hat Closed ──
function drumHiHatClosed(ac, dest, vol, now) {
  const len = Math.floor(ac.sampleRate * 0.07);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d   = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(); src.buffer = buf;
  const flt = ac.createBiquadFilter(); flt.type = 'highpass'; flt.frequency.value = 9000;
  const g   = ac.createGain();
  g.gain.setValueAtTime(vol * 0.32, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
  src.connect(flt); flt.connect(g); g.connect(dest); src.start(now); src.stop(now + 0.08);
}

// ── Hi-Hat Foot ──
function drumHiHatFoot(ac, dest, vol, now) {
  const len = Math.floor(ac.sampleRate * 0.04);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d   = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(); src.buffer = buf;
  const flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 5000; flt.Q.value = 2;
  const g   = ac.createGain();
  g.gain.setValueAtTime(vol * 0.24, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
  src.connect(flt); flt.connect(g); g.connect(dest); src.start(now); src.stop(now + 0.05);
}

// ── Hi-Hat Open ──
function drumHiHatOpen(ac, dest, vol, now) {
  const len = Math.floor(ac.sampleRate * 0.52);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d   = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(); src.buffer = buf;
  const flt = ac.createBiquadFilter(); flt.type = 'highpass'; flt.frequency.value = 6000;
  const g   = ac.createGain();
  g.gain.setValueAtTime(vol * 0.38, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
  src.connect(flt); flt.connect(g); g.connect(dest); src.start(now); src.stop(now + 0.55);
}

// ── Tom (generic, frequency-driven) ──
function drumTom(ac, dest, vol, freq, now) {
  const osc = ac.createOscillator(), g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.44, now + 0.28);
  g.gain.setValueAtTime(vol * 1.4, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
  osc.connect(g); g.connect(dest); osc.start(now); osc.stop(now + 0.42);
}

// ── Crash / Ride cymbal ──
function drumCymbal(ac, dest, vol, dur, now) {
  const len = Math.floor(ac.sampleRate * (dur + 0.1));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d   = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(); src.buffer = buf;
  const flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 7500; flt.Q.value = 0.8;
  const g   = ac.createGain();
  g.gain.setValueAtTime(vol * 0.45, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + dur);
  src.connect(flt); flt.connect(g); g.connect(dest); src.start(now); src.stop(now + dur + 0.05);
}

// ── Cowbell ──
function drumCowbell(ac, dest, vol, now) {
  for (const freq of [840, 565]) {
    const osc = ac.createOscillator(); osc.type = 'square'; osc.frequency.value = freq;
    const flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 800; flt.Q.value = 1.5;
    const g   = ac.createGain();
    g.gain.setValueAtTime(vol * 0.5, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    osc.connect(flt); flt.connect(g); g.connect(dest); osc.start(now); osc.stop(now + 0.8);
  }
}

// ── Tambourine ──
function drumTambourine(ac, dest, vol, now) {
  for (let i = 0; i < 5; i++) {
    const off = i * 0.013;
    const len = Math.floor(ac.sampleRate * 0.045);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d   = buf.getChannelData(0);
    for (let j = 0; j < len; j++) d[j] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = buf;
    const flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 11000; flt.Q.value = 0.5;
    const g   = ac.createGain();
    g.gain.setValueAtTime(vol * 0.38, now + off);
    g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.055);
    src.connect(flt); flt.connect(g); g.connect(dest);
    src.start(now + off); src.stop(now + off + 0.065);
  }
}

// ════════════════════════════════════════════
//  NOTE ON / OFF
// ════════════════════════════════════════════
async function handleNoteOn({ userId, note, velocity, instrument }) {
  if (!audioReady) return;
  const key = `${userId}:${note}`;
  if (noteActive[key]) return;
  noteActive[key] = true;

  const vol  = userVolumes[userId] ?? 1.0;
  const gain = ((velocity ?? 100) / 127) * vol;

  if (instrument === 'drums') {
    playDrumSynth(note, gain);
  } else {
    try {
      const player = await loadPlayer(instrument);
      const dest   = getInstrBus(instrument);
      const node   = playNote(player, note, audioContext.currentTime, { gain, destination: dest });
      if (node) activeNodes[key] = node;
    } catch (err) {
      console.warn('[note_on]', instrument, note, err);
    }
  }

  updateNowPlaying(userId, note, instrument, true);
  triggerVU(userId);
}

function handleNoteOff({ userId, note }) {
  const key = `${userId}:${note}`;
  delete noteActive[key];
  const node = activeNodes[key];
  if (node) { try { node.stop(); } catch (_) {} delete activeNodes[key]; }
  updateNowPlaying(userId, note, null, false);
}

// ════════════════════════════════════════════
//  SOCKET EVENTS
// ════════════════════════════════════════════
socket.on('room_state', ({ users: list }) => {
  users = {};
  for (const u of list) users[u.userId] = u;
  renderMixer();
  if (audioReady)
    for (const u of list) if (u.instrument !== 'drums') loadPlayer(u.instrument).catch(() => {});
});

socket.on('user_join', ({ userId, name, instrument, octave }) => {
  users[userId] = { userId, name, instrument, octave: octave ?? 4 };
  renderMixer();
  log(`<b style="color:var(--accent)">${name}</b> — ${getInstrument(instrument).name}`);
  if (audioReady && instrument !== 'drums') loadPlayer(instrument).catch(() => {});
});

socket.on('user_leave', ({ userId }) => {
  const u = users[userId];
  if (u) { log(`<b style="color:var(--accent2)">${u.name}</b> salió`); stopAllNotesFor(userId); }
  delete users[userId];
  renderMixer();
});

socket.on('change_instrument', ({ userId, instrument }) => {
  if (!users[userId]) return;
  users[userId].instrument = instrument;
  renderMixer();
  if (audioReady && instrument !== 'drums') loadPlayer(instrument).catch(() => {});
});

socket.on('change_octave', ({ userId, octave }) => { if (users[userId]) users[userId].octave = octave; });

socket.on('note_on',  data => handleNoteOn(data));
socket.on('note_off', data => handleNoteOff(data));

socket.on('chat_message', ({ userId, name, text, timestamp }) =>
  appendChatMsg(userId, name, text, timestamp));

socket.on('sheet_update', ({ content }) => {
  if (sheetEditor && document.activeElement !== sheetEditor) sheetEditor.value = content;
  if (sheetPreview) sheetPreview.innerHTML = renderChordSheet(content);
});

// ════════════════════════════════════════════
//  CHORD SHEET EDITOR
// ════════════════════════════════════════════
let sheetDebounce = null;
if (sheetEditor) {
  sheetEditor.addEventListener('input', () => {
    if (sheetPreview) sheetPreview.innerHTML = renderChordSheet(sheetEditor.value);
    clearTimeout(sheetDebounce);
    sheetDebounce = setTimeout(() => socket.emit('set_sheet', { content: sheetEditor.value }), 400);
  });
}

// ════════════════════════════════════════════
//  MIXER (volume + VU meters)
// ════════════════════════════════════════════
function renderMixer() {
  const list = Object.values(users);
  if (!list.length) { mixerList.innerHTML = '<span class="muted-text">Nadie conectado</span>'; return; }

  mixerList.innerHTML = list.map(u => {
    const color = userColor(u.userId);
    const instr = getInstrument(u.instrument);
    const vol   = Math.round((userVolumes[u.userId] ?? 1.0) * 100);
    return `
    <div class="mixer-row" data-uid="${u.userId}">
      <div class="member-avatar" style="background:${color}22;color:${color};width:28px;height:28px;font-size:0.75rem;flex-shrink:0">${u.name[0].toUpperCase()}</div>
      <div class="mixer-info">
        <div class="mixer-name">${u.name}</div>
        <div class="mixer-instr">${instr.emoji} ${instr.name}</div>
        <div class="vu-track"><div class="vu-bar" id="vu-${u.userId}"></div></div>
      </div>
      <div class="mixer-vol">
        <input type="range" class="vol-slider" min="0" max="150" value="${vol}" data-uid="${u.userId}">
        <span class="vol-label" id="vol-lbl-${u.userId}">${vol}%</span>
      </div>
    </div>`;
  }).join('');

  mixerList.querySelectorAll('.vol-slider').forEach(slider => {
    slider.addEventListener('input', () => {
      const uid = slider.dataset.uid;
      userVolumes[uid] = parseInt(slider.value) / 100;
      const lbl = $(`vol-lbl-${uid}`);
      if (lbl) lbl.textContent = slider.value + '%';
    });
  });
}

// ── VU meter ──
function triggerVU(userId) {
  const bar = $(`vu-${userId}`);
  if (!bar) return;
  if (vuState[userId]?.rafId) cancelAnimationFrame(vuState[userId].rafId);
  vuState[userId] = { level: 1.0 };
  bar.style.width = '100%';
  bar.style.background = 'hsl(120,80%,48%)';
  vuState[userId].rafId = requestAnimationFrame(() => decayVU(userId));
}

function decayVU(userId) {
  const state = vuState[userId];
  if (!state) return;
  state.level *= 0.87;
  const bar = $(`vu-${userId}`);
  if (bar) {
    bar.style.width = Math.max(state.level * 100, 0) + '%';
    bar.style.background = `hsl(${40 + state.level * 80},80%,48%)`;
  }
  if (state.level > 0.015) {
    state.rafId = requestAnimationFrame(() => decayVU(userId));
  } else {
    if (bar) bar.style.width = '0%';
    delete vuState[userId];
  }
}

// ════════════════════════════════════════════
//  NOW PLAYING
// ════════════════════════════════════════════
function updateNowPlaying(userId, note, instrument, on) {
  if (on) { userCurrentNote[userId] = { note, instrument }; }
  else { if (userCurrentNote[userId]?.note === note) delete userCurrentNote[userId]; }

  const entries = Object.entries(userCurrentNote);
  if (!entries.length) { nowPlayingEl.innerHTML = '<span class="muted-text">Silencio…</span>'; return; }
  nowPlayingEl.innerHTML = entries.map(([uid, { note: n, instrument: ins }]) => {
    const color = userColor(uid);
    const instr = getInstrument(ins);
    const nname = ins === 'drums'
      ? ((DRUM_NOTE_MAP[n]?.emoji || '') + ' ' + (DRUM_NOTE_MAP[n]?.name || `#${n}`))
      : midiToName(n);
    return `<div class="playing-line">
      <span style="color:${color};font-weight:600">${users[uid]?.name || uid}</span>
      <span style="color:var(--active)">${nname}</span>
      <span class="muted-text" style="font-size:0.7rem">${instr.emoji}</span>
    </div>`;
  }).join('');
}

// ════════════════════════════════════════════
//  HELPERS
// ════════════════════════════════════════════
function stopAllNotesFor(userId) {
  for (const key of Object.keys(activeNodes)) {
    if (!key.startsWith(`${userId}:`)) continue;
    try { activeNodes[key].stop(); } catch (_) {}
    delete activeNodes[key];
  }
  for (const key of Object.keys(noteActive)) if (key.startsWith(`${userId}:`)) delete noteActive[key];
  delete userCurrentNote[userId];
  updateNowPlaying(null, null, null, false);
}

function appendChatMsg(userId, name, text, timestamp) {
  const color = userColor(userId);
  const time  = new Date(timestamp).toLocaleTimeString('es', { hour:'2-digit', minute:'2-digit' });
  const div   = document.createElement('div');
  div.className = 'chat-msg';
  div.innerHTML = `
    <div class="chat-meta">
      <span class="chat-name" style="color:${color}">${name}</span>
      <span class="chat-time">${time}</span>
    </div>
    <div class="chat-bubble">${escapeHtmlStr(text)}</div>`;
  masterChatEl.appendChild(div);
  masterChatEl.scrollTop = masterChatEl.scrollHeight;
}

function log(html) {
  const line = document.createElement('div');
  line.className = 'activity-line';
  line.style.fontSize = '0.75rem';
  line.innerHTML = html;
  masterLog.prepend(line);
  while (masterLog.children.length > 60) masterLog.lastChild.remove();
}
