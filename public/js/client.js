// ════════════════════════════════════════════
//  client.js — Band Room
// ════════════════════════════════════════════

const socket = io();

// ── State ──
let myUserId     = null;
let myName       = null;
let myInstrument = null;
let myOctave     = 4;
let users        = {};

// Keyboard tracking
const pressedKeyToNote = new Map(); // key char → MIDI note (for keyup dedup)
const myActiveNotes    = new Set(); // MIDI notes held (prevents re-trigger)

// Sustain pedal (spacebar)
let sustainHeld    = false;
const sustainedNotes = new Set(); // notes still sounding due to sustain

// Touch tracking: touchId → { note, instrument }
const touchNotes = new Map();

// ── DOM ──
const $ = id => document.getElementById(id);
const lobbyEl      = $('lobby');
const roomEl       = $('room');
const memberList   = $('member-list');
const kbContainer  = $('keyboards-container');
const chatMessages = $('chat-messages');
const chatInput    = $('chat-input');
const sheetDisplay = $('sheet-display');

// ── Populate instrument selects ──
function buildInstrumentSelects() {
  const opts = INSTRUMENTS.map(i => `<option value="${i.id}">${i.emoji} ${i.name}</option>`).join('');
  $('instrument-select').innerHTML = opts;
  $('change-instrument').innerHTML = opts;
}
buildInstrumentSelects();

// ════════════════════════════════════════════
//  JOIN / LEAVE
// ════════════════════════════════════════════
$('join-btn').addEventListener('click', () => {
  const name = $('name-input').value.trim();
  if (!name) { $('name-input').focus(); return; }

  myName       = name;
  myInstrument = $('instrument-select').value;
  myOctave     = getDefaultOctave(myInstrument);
  myUserId     = `${name.replace(/\s+/g,'_')}-${Date.now()}`;

  socket.emit('user_join', { userId: myUserId, name: myName, instrument: myInstrument, octave: myOctave });

  $('change-instrument').value = myInstrument;
  updateOctaveUI();

  lobbyEl.style.display = 'none';
  roomEl.style.display  = 'flex';
});

$('leave-btn').addEventListener('click', () => {
  socket.emit('user_leave', { userId: myUserId });
  pressedKeyToNote.clear();
  myActiveNotes.clear();
  touchNotes.clear();
  users = {};
  kbContainer.innerHTML  = '';
  memberList.innerHTML   = '';
  chatMessages.innerHTML = '';
  roomEl.style.display   = 'none';
  lobbyEl.style.display  = 'flex';
});

// ════════════════════════════════════════════
//  INSTRUMENT & OCTAVE CONTROLS
// ════════════════════════════════════════════
$('change-instrument').addEventListener('change', () => {
  myInstrument = $('change-instrument').value;
  myOctave     = getDefaultOctave(myInstrument);
  socket.emit('change_instrument', { userId: myUserId, instrument: myInstrument, octave: myOctave });
  updateOctaveUI();
  if (users[myUserId]) {
    users[myUserId].instrument = myInstrument;
    users[myUserId].octave     = myOctave;
    renderKeyboardCard(myUserId);
  }
});

$('oct-down').addEventListener('click', () => shiftOctave(-1));
$('oct-up').addEventListener('click',   () => shiftOctave(+1));

function shiftOctave(delta) {
  if (myInstrument === 'drums') return;
  const next = Math.max(1, Math.min(7, myOctave + delta));
  if (next === myOctave) return;
  myOctave = next;
  socket.emit('change_octave', { userId: myUserId, octave: myOctave });
  if (users[myUserId]) {
    users[myUserId].octave = myOctave;
    renderKeyboardCard(myUserId);
  }
  updateOctaveUI();
}

function updateOctaveUI() {
  const isDrums = myInstrument === 'drums';
  $('octave-ctrl').style.opacity = isDrums ? '0.3' : '1';
  $('oct-display').textContent   = isDrums ? '—' : `C${myOctave}`;
}

function updateSustainUI() {
  let badge = $('sustain-badge');
  if (!badge) {
    badge = document.createElement('span');
    badge.id = 'sustain-badge';
    badge.className = 'sustain-badge';
    badge.textContent = 'SUSTAIN';
    $('octave-ctrl').after(badge);
  }
  badge.classList.toggle('active', sustainHeld);
}

// ════════════════════════════════════════════
//  SOCKET EVENTS
// ════════════════════════════════════════════
socket.on('room_state', ({ users: list }) => {
  users = {};
  for (const u of list) users[u.userId] = u;
  renderAll();
});

socket.on('user_join', ({ userId, name, instrument, octave }) => {
  users[userId] = { userId, name, instrument, octave: octave ?? 4 };
  renderMembers();
  renderKeyboardCard(userId);
});

socket.on('user_leave', ({ userId }) => {
  delete users[userId];
  $(`kbd-card-${userId}`)?.remove();
  renderMembers();
});

socket.on('change_instrument', ({ userId, instrument, octave }) => {
  if (!users[userId]) return;
  users[userId].instrument = instrument;
  if (octave !== undefined) users[userId].octave = octave;
  renderMembers();
  renderKeyboardCard(userId);
});

socket.on('change_octave', ({ userId, octave }) => {
  if (!users[userId]) return;
  users[userId].octave = octave;
  renderKeyboardCard(userId);
});

socket.on('note_on',  ({ userId, note }) => highlightKey(userId, note, true));
socket.on('note_off', ({ userId, note }) => highlightKey(userId, note, false));

socket.on('chat_message', ({ userId, name, text, timestamp }) =>
  appendChatMsg(userId, name, text, timestamp));

socket.on('sheet_update', ({ content }) => {
  if (sheetDisplay) sheetDisplay.innerHTML = renderChordSheet(content);
});

// ════════════════════════════════════════════
//  KEYBOARD INPUT — physical keyboard
// ════════════════════════════════════════════
document.addEventListener('keydown', e => {
  if (!myUserId) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;

  // Spacebar = sustain pedal
  if (e.key === ' ') {
    e.preventDefault();
    if (!sustainHeld) { sustainHeld = true; updateSustainUI(); }
    return;
  }

  if (e.repeat) return;
  const key = e.key.toLowerCase();

  if (myInstrument === 'drums') {
    const drum = DRUM_MAP.find(d => d.key === key);
    if (!drum) return;
    e.preventDefault();
    if (pressedKeyToNote.has(key)) return;
    pressedKeyToNote.set(key, drum.note);
    socket.emit('note_on', { userId: myUserId, note: drum.note, velocity: 100, instrument: myInstrument });
  } else {
    const noteInfo = KEY_TO_NOTE[key];
    if (!noteInfo) return;
    e.preventDefault();
    const effectiveOctave = Math.max(1, Math.min(7, myOctave + noteInfo.octaveOffset));
    const note = semitoneToMidi(noteInfo.semitone, effectiveOctave);
    if (myActiveNotes.has(note)) return;
    myActiveNotes.add(note);
    pressedKeyToNote.set(key, note);
    socket.emit('note_on', { userId: myUserId, note, velocity: 100, instrument: myInstrument });
  }
});

document.addEventListener('keyup', e => {
  if (!myUserId) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;

  // Spacebar = release sustain
  if (e.key === ' ') {
    sustainHeld = false;
    updateSustainUI();
    for (const note of sustainedNotes) {
      socket.emit('note_off', { userId: myUserId, note, instrument: myInstrument });
    }
    sustainedNotes.clear();
    return;
  }

  const key  = e.key.toLowerCase();
  const note = pressedKeyToNote.get(key);
  if (note === undefined) return;
  pressedKeyToNote.delete(key);
  myActiveNotes.delete(note);

  if (sustainHeld) {
    // Keep note sounding; defer note_off until sustain is released
    sustainedNotes.add(note);
  } else {
    socket.emit('note_off', { userId: myUserId, note, instrument: myInstrument });
  }
});

// ════════════════════════════════════════════
//  TOUCH INPUT — mobile / tablet
// ════════════════════════════════════════════
document.addEventListener('touchstart', handleTouchStart, { passive: false });
document.addEventListener('touchend',   handleTouchEnd,   { passive: false });
document.addEventListener('touchcancel',handleTouchEnd,   { passive: false });

function handleTouchStart(e) {
  if (!myUserId) return;
  for (const touch of e.changedTouches) {
    const el = document.elementFromPoint(touch.clientX, touch.clientY);
    const keyEl = el?.closest('[data-note][data-uid]');
    if (!keyEl || keyEl.dataset.uid !== myUserId) continue;
    const note = parseInt(keyEl.dataset.note, 10);
    if (isNaN(note) || touchNotes.has(touch.identifier)) continue;
    e.preventDefault();
    touchNotes.set(touch.identifier, { note, instrument: myInstrument });
    socket.emit('note_on', { userId: myUserId, note, velocity: 100, instrument: myInstrument });
  }
}

function handleTouchEnd(e) {
  if (!myUserId) return;
  for (const touch of e.changedTouches) {
    const info = touchNotes.get(touch.identifier);
    if (!info) continue;
    touchNotes.delete(touch.identifier);
    socket.emit('note_off', { userId: myUserId, note: info.note, instrument: info.instrument });
  }
}

// ════════════════════════════════════════════
//  KEYBOARD RENDERING
// ════════════════════════════════════════════
function renderAll() {
  kbContainer.innerHTML = '';
  renderMembers();
  if (myUserId && users[myUserId]) renderKeyboardCard(myUserId);
  for (const uid of Object.keys(users)) {
    if (uid !== myUserId) renderKeyboardCard(uid);
  }
}

function renderKeyboardCard(userId) {
  const user = users[userId];
  if (!user) { $(`kbd-card-${userId}`)?.remove(); return; }

  const isMe  = userId === myUserId;
  const instr = getInstrument(user.instrument);
  const color = userColor(userId);
  const oct   = user.octave ?? 4;

  const card = document.createElement('div');
  card.id        = `kbd-card-${userId}`;
  card.className = `kbd-card${isMe ? ' kbd-card-me' : ''}`;

  const octLabel = instr.defaultOctave !== null
    ? `<span class="oct-label">oct. ${oct}</span>` : '';

  const bodyHTML = user.instrument === 'drums'
    ? drumPadsHTML(userId) : pianoHTML(userId, oct, isMe);

  card.innerHTML = `
    <div class="kbd-card-header">
      <span class="kbd-avatar" style="background:${color}22;color:${color}">${user.name[0].toUpperCase()}</span>
      <span class="kbd-username" style="color:${color}">${user.name}</span>
      <span class="kbd-instr">${instr.emoji} ${instr.name}</span>
      ${octLabel}
    </div>
    <div class="kbd-card-body">${bodyHTML}</div>`;

  const existing = $(`kbd-card-${userId}`);
  if (existing) {
    existing.replaceWith(card);
  } else if (isMe) {
    kbContainer.insertBefore(card, kbContainer.firstChild);
  } else {
    kbContainer.appendChild(card);
  }
}

function pianoHTML(userId, octave, isMe) {
  const naturals = PIANO_KEYS.filter(k => k.type === 'natural');
  const sharps   = PIANO_KEYS.filter(k => k.type === 'sharp');

  const natHTML = naturals.map(k => {
    const effOct = Math.max(1, Math.min(7, octave + k.octaveOffset));
    const midi = semitoneToMidi(k.semitone, effOct);
    return `<div class="key natural" data-note="${midi}" data-uid="${userId}">
      <span class="key-name">${midiToName(midi)}</span>
      <span class="key-kbd">${k.key.toUpperCase()}</span>
    </div>`;
  }).join('');

  const sharpHTML = sharps.map(k => {
    const effOct = Math.max(1, Math.min(7, octave + k.octaveOffset));
    const midi = semitoneToMidi(k.semitone, effOct);
    return `<div class="key sharp" data-note="${midi}" data-uid="${userId}" style="left:${k.px}px">
      <span class="key-name">${midiToName(midi)}</span>
      <span class="key-kbd">${k.key.toUpperCase()}</span>
    </div>`;
  }).join('');

  const sm = isMe ? '' : ' piano-sm';
  return `<div class="piano-outer${sm}"><div class="piano">${natHTML}${sharpHTML}</div></div>`;
}

function drumPadsHTML(userId) {
  return `<div class="drums">${DRUM_MAP.map(d =>
    `<div class="drum-pad" data-note="${d.note}" data-uid="${userId}">
      <span>${d.emoji}</span>
      <span class="drum-name">${d.name}</span>
      <span class="key-kbd">${d.key.toUpperCase()}</span>
    </div>`
  ).join('')}</div>`;
}

function highlightKey(userId, note, on) {
  const el = document.querySelector(`[data-uid="${userId}"][data-note="${note}"]`);
  if (el) el.classList.toggle('active', on);
}

// ════════════════════════════════════════════
//  MEMBERS LIST
// ════════════════════════════════════════════
function renderMembers() {
  const list = Object.values(users);
  if (!list.length) {
    memberList.innerHTML = '<span class="muted-text">Nadie más</span>';
    return;
  }
  memberList.innerHTML = list.map(u => {
    const isMe  = u.userId === myUserId;
    const color = userColor(u.userId);
    const instr = getInstrument(u.instrument);
    return `<div class="member-item${isMe ? ' me' : ''}">
      <div class="member-avatar" style="background:${color}22;color:${color}">${u.name[0].toUpperCase()}</div>
      <div class="member-info">
        <div class="member-name">${u.name}${isMe ? ' <span class="you-tag">tú</span>' : ''}</div>
        <div class="member-instr">${instr.emoji} ${instr.name}</div>
      </div>
    </div>`;
  }).join('');
}

// ════════════════════════════════════════════
//  CHAT
// ════════════════════════════════════════════
function sendChat() {
  const text = chatInput.value.trim();
  if (!text || !myUserId) return;
  socket.emit('chat_message', { userId: myUserId, name: myName, text });
  chatInput.value = '';
}

$('chat-send').addEventListener('click', sendChat);
chatInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendChat(); } });

function appendChatMsg(userId, name, text, timestamp) {
  const isMe  = userId === myUserId;
  const color = userColor(userId);
  const time  = new Date(timestamp).toLocaleTimeString('es', { hour:'2-digit', minute:'2-digit' });
  const div   = document.createElement('div');
  div.className = `chat-msg${isMe ? ' chat-msg-me' : ''}`;
  div.innerHTML = `
    <div class="chat-meta">
      <span class="chat-name" style="color:${color}">${name}</span>
      <span class="chat-time">${time}</span>
    </div>
    <div class="chat-bubble">${escapeHtmlStr(text)}</div>`;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

