// ─────────────────────────────────────────────
//  notes.js — shared constants (client + master)
// ─────────────────────────────────────────────

const INSTRUMENTS = [
  { id: 'acoustic_grand_piano',  name: 'Piano',              emoji: '🎹', defaultOctave: 4 },
  { id: 'electric_piano_1',      name: 'Rhodes',             emoji: '🪗', defaultOctave: 4 },
  { id: 'electric_guitar_clean', name: 'Guitarra eléctrica', emoji: '🎸', defaultOctave: 4 },
  { id: 'acoustic_guitar_nylon', name: 'Guitarra acústica',  emoji: '🎸', defaultOctave: 4 },
  { id: 'electric_bass_finger',  name: 'Bajo eléctrico',     emoji: '🎵', defaultOctave: 2 },
  { id: 'drawbar_organ',         name: 'Órgano',             emoji: '🎹', defaultOctave: 4 },
  { id: 'violin',                name: 'Violín',             emoji: '🎻', defaultOctave: 5 },
  { id: 'trumpet',               name: 'Trompeta',           emoji: '🎺', defaultOctave: 4 },
  { id: 'alto_sax',              name: 'Saxo',               emoji: '🎷', defaultOctave: 4 },
  { id: 'flute',                 name: 'Flauta',             emoji: '🪈', defaultOctave: 5 },
  { id: 'choir_aahs',            name: 'Coro',               emoji: '🎤', defaultOctave: 4 },
  { id: 'string_ensemble_1',     name: 'Cuerdas',            emoji: '🎻', defaultOctave: 4 },
  { id: 'drums',                 name: 'Batería',            emoji: '🥁', defaultOctave: null },
];

// Per-instrument effects config (used by master.js)
const INSTRUMENT_FX = {
  'acoustic_grand_piano':  { reverb: 0.20, delay: 0 },
  'electric_piano_1':      { reverb: 0.15, delay: 0 },
  'electric_guitar_clean': { reverb: 0.22, delay: 0.38 },
  'acoustic_guitar_nylon': { reverb: 0.28, delay: 0 },
  'electric_bass_finger':  { reverb: 0.05, delay: 0 },
  'drawbar_organ':         { reverb: 0.12, delay: 0 },
  'violin':                { reverb: 0.35, delay: 0 },
  'trumpet':               { reverb: 0.25, delay: 0 },
  'alto_sax':              { reverb: 0.20, delay: 0 },
  'flute':                 { reverb: 0.28, delay: 0 },
  'choir_aahs':            { reverb: 0.40, delay: 0 },
  'string_ensemble_1':     { reverb: 0.38, delay: 0 },
  'drums':                 { reverb: 0,    delay: 0 },
};

function getInstrument(id) {
  return INSTRUMENTS.find(i => i.id === id) || { id, name: id, emoji: '🎵', defaultOctave: 4 };
}

function getDefaultOctave(instrumentId) {
  return getInstrument(instrumentId).defaultOctave ?? 4;
}

// ── Piano keys — two-octave DAW layout ──
// octaveOffset: 0 = base octave (Z row), 1 = octave+1 (Q row), 2 = top C
// px: absolute pixel left position for sharp keys (natural key width=52px + 2px gap = 54px)
// Upper octave starts at naturalIndex 7 → 7 × 54 = 378px offset
const PIANO_KEYS = [
  // ── Lower octave — Z row (naturals) ──
  { key: 'z', semitone: 0,  octaveOffset: 0, type: 'natural', naturalIndex: 0  },
  { key: 'x', semitone: 2,  octaveOffset: 0, type: 'natural', naturalIndex: 1  },
  { key: 'c', semitone: 4,  octaveOffset: 0, type: 'natural', naturalIndex: 2  },
  { key: 'v', semitone: 5,  octaveOffset: 0, type: 'natural', naturalIndex: 3  },
  { key: 'b', semitone: 7,  octaveOffset: 0, type: 'natural', naturalIndex: 4  },
  { key: 'n', semitone: 9,  octaveOffset: 0, type: 'natural', naturalIndex: 5  },
  { key: 'm', semitone: 11, octaveOffset: 0, type: 'natural', naturalIndex: 6  },
  // ── Upper octave — Q row (naturals) ──
  { key: 'q', semitone: 0,  octaveOffset: 1, type: 'natural', naturalIndex: 7  },
  { key: 'w', semitone: 2,  octaveOffset: 1, type: 'natural', naturalIndex: 8  },
  { key: 'e', semitone: 4,  octaveOffset: 1, type: 'natural', naturalIndex: 9  },
  { key: 'r', semitone: 5,  octaveOffset: 1, type: 'natural', naturalIndex: 10 },
  { key: 't', semitone: 7,  octaveOffset: 1, type: 'natural', naturalIndex: 11 },
  { key: 'y', semitone: 9,  octaveOffset: 1, type: 'natural', naturalIndex: 12 },
  { key: 'u', semitone: 11, octaveOffset: 1, type: 'natural', naturalIndex: 13 },
  { key: 'i', semitone: 0,  octaveOffset: 2, type: 'natural', naturalIndex: 14 }, // top C
  // ── Lower sharps (between Z-row naturals) ──
  { key: 's', semitone: 1,  octaveOffset: 0, type: 'sharp', px: 36  }, // C#
  { key: 'd', semitone: 3,  octaveOffset: 0, type: 'sharp', px: 90  }, // D#
  { key: 'g', semitone: 6,  octaveOffset: 0, type: 'sharp', px: 198 }, // F#
  { key: 'h', semitone: 8,  octaveOffset: 0, type: 'sharp', px: 252 }, // G#
  { key: 'j', semitone: 10, octaveOffset: 0, type: 'sharp', px: 306 }, // A#
  // ── Upper sharps (between Q-row naturals, +378px offset) ──
  { key: '2', semitone: 1,  octaveOffset: 1, type: 'sharp', px: 414 }, // C#
  { key: '3', semitone: 3,  octaveOffset: 1, type: 'sharp', px: 468 }, // D#
  { key: '5', semitone: 6,  octaveOffset: 1, type: 'sharp', px: 576 }, // F#
  { key: '6', semitone: 8,  octaveOffset: 1, type: 'sharp', px: 630 }, // G#
  { key: '7', semitone: 10, octaveOffset: 1, type: 'sharp', px: 684 }, // A#
];

// KEY_TO_NOTE: key char → { semitone, octaveOffset }
const KEY_TO_NOTE = {};
for (const k of PIANO_KEYS) KEY_TO_NOTE[k.key] = { semitone: k.semitone, octaveOffset: k.octaveOffset };

function semitoneToMidi(semitone, octave) {
  if (semitone === 12) return (octave + 2) * 12;
  return (octave + 1) * 12 + semitone;
}

function midiToName(note) {
  const N = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  return N[note % 12] + (Math.floor(note / 12) - 1);
}

// ── Drum kit — 16 pads ──
// Row 1 (home): core kit  |  Row 2 (bottom): extended kit
const DRUM_MAP = [
  // ── Core (home row) ──
  { key: 'a', note: 36, name: 'Kick',      emoji: '🦵' },
  { key: 's', note: 38, name: 'Snare',     emoji: '🥁' },
  { key: 'd', note: 42, name: 'HH Close',  emoji: '🔔' },
  { key: 'f', note: 46, name: 'HH Open',   emoji: '🔓' },
  { key: 'g', note: 47, name: 'Tom Mid',   emoji: '🟠' },
  { key: 'h', note: 45, name: 'Tom Low',   emoji: '🟤' },
  { key: 'j', note: 49, name: 'Crash',     emoji: '💥' },
  { key: 'k', note: 51, name: 'Ride',      emoji: '⭕' },
  // ── Extended (bottom row) ──
  { key: 'z', note: 35, name: 'Kick 2',    emoji: '👊' },
  { key: 'x', note: 40, name: 'E.Snare',   emoji: '🎯' },
  { key: 'c', note: 39, name: 'Clap',      emoji: '👏' },
  { key: 'v', note: 44, name: 'HH Foot',   emoji: '🦶' },
  { key: 'b', note: 48, name: 'Tom Hi',    emoji: '🔴' },
  { key: 'n', note: 41, name: 'FloorTom',  emoji: '⬛' },
  { key: 'm', note: 56, name: 'Cowbell',   emoji: '🐄' },
  { key: 'l', note: 54, name: 'Tamborine', emoji: '🌟' },
];

const DRUM_NOTE_MAP = {};
for (const d of DRUM_MAP) DRUM_NOTE_MAP[d.note] = d;

// ── User colors ──
const USER_COLORS = [
  '#7c6fef','#ef6f9a','#6fefd0','#efb96f','#6faaef','#c96fef','#6fef7c','#ef6f6f',
];

function userColor(userId) {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) & 0xffffffff;
  return USER_COLORS[Math.abs(h) % USER_COLORS.length];
}

// ── Chord sheet renderer ──
// Format: lines with [Chord] inline markers, // for section headers
function renderChordSheet(text) {
  if (!text || !text.trim()) {
    return '<span class="muted-text">Sin partitura — escribe acordes en el master tab</span>';
  }
  return text.split('\n').map(line => {
    // Section header
    if (line.startsWith('//')) {
      const title = escapeHtmlStr(line.slice(2).trim());
      return `<div class="sheet-section-header">${title}</div>`;
    }
    // Empty line → spacer
    if (!line.trim()) {
      return '<div class="sheet-spacer"></div>';
    }
    // Line without chords → plain lyric
    if (!line.includes('[')) {
      return `<div class="sheet-plain">${escapeHtmlStr(line)}</div>`;
    }
    // Chord+lyric line
    const parts = parseChordLine(line);
    const inner = parts.map(({ chord, lyric }) =>
      `<span class="chord-pair">` +
        `<span class="chord-above">${chord ? escapeHtmlStr(chord) : ''}</span>` +
        `<span class="chord-lyric">${lyric ? escapeHtmlStr(lyric) : '\u00a0'}</span>` +
      `</span>`
    ).join('');
    return `<div class="sheet-line">${inner}</div>`;
  }).join('');
}

function parseChordLine(line) {
  const parts = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] !== '[') {
      // leading lyric before first chord
      const end = line.indexOf('[', i);
      const lyric = end === -1 ? line.slice(i) : line.slice(i, end);
      if (lyric) parts.push({ chord: '', lyric });
      i = end === -1 ? line.length : end;
      continue;
    }
    const close = line.indexOf(']', i);
    if (close === -1) { parts.push({ chord: '', lyric: line.slice(i) }); break; }
    const chord = line.slice(i + 1, close);
    i = close + 1;
    const nextBracket = line.indexOf('[', i);
    const lyric = nextBracket === -1 ? line.slice(i) : line.slice(i, nextBracket);
    parts.push({ chord, lyric });
    i = nextBracket === -1 ? line.length : nextBracket;
  }
  return parts;
}

function escapeHtmlStr(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
