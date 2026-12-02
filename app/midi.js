// STEMSIEGE — MIDI engine: file writer, music theory, drum + synth generators (no DOM, testable in Node)

// ---------- Standard MIDI File writer (type 1) ----------
// tracks: [{ name, channel, notes: [{ t: beats, d: beats, n: midiNote, v: velocity }] }]
function writeMidi(tracks, { bpm = 120, ppq = 96, title = "StemSiege" } = {}) {
  const bytes = [];
  const str = (s) => [...s].map((c) => c.charCodeAt(0) & 0x7f);
  const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const u16 = (n) => [(n >>> 8) & 255, n & 255];
  const vlq = (n) => { const out = [n & 0x7f]; while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80); return out; };
  const chunk = (id, data) => [...str(id), ...u32(data.length), ...data];
  const meta = (type, data) => [0xff, type, ...vlq(data.length), ...data];

  const conductor = [];
  const usPerBeat = Math.round(60000000 / bpm);
  conductor.push(0, ...meta(0x03, str(title)));
  conductor.push(0, ...meta(0x51, [(usPerBeat >> 16) & 255, (usPerBeat >> 8) & 255, usPerBeat & 255]));
  conductor.push(0, ...meta(0x58, [4, 2, 24, 8]));
  conductor.push(0, ...meta(0x2f, []));

  const trackChunks = tracks.map((tr) => {
    const ev = [];
    for (const nt of tr.notes) {
      const on = Math.max(0, Math.round(nt.t * ppq));
      const off = Math.max(on + 1, Math.round((nt.t + nt.d) * ppq));
      const n = Math.max(0, Math.min(127, Math.round(nt.n)));
      const v = Math.max(1, Math.min(127, Math.round(nt.v ?? 100)));
      ev.push({ tick: on, order: 1, data: [0x90 | tr.channel, n, v] });
      ev.push({ tick: off, order: 0, data: [0x80 | tr.channel, n, 0] }); // offs before ons at same tick
    }
    ev.sort((a, b) => a.tick - b.tick || a.order - b.order);
    const data = [0, ...meta(0x03, str(tr.name || "Track"))];
    let last = 0;
    for (const e of ev) { data.push(...vlq(e.tick - last), ...e.data); last = e.tick; }
    data.push(0, ...meta(0x2f, []));
    return chunk("MTrk", data);
  });

  bytes.push(...chunk("MThd", [...u16(1), ...u16(tracks.length + 1), ...u16(ppq)]));
  bytes.push(...chunk("MTrk", conductor));
  trackChunks.forEach((c) => bytes.push(...c));
  return new Uint8Array(bytes);
}

// ---------- Theory ----------
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];
const rand = (a, b) => a + Math.random() * (b - a);
const chance = (p) => Math.random() < p;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// pitch of scale degree (can be negative / >6), relative to tonic MIDI note
function degreePitch(tonic, scale, deg) {
  const s = SCALES[scale], o = Math.floor(deg / 7), i = ((deg % 7) + 7) % 7;
  return tonic + s[i] + 12 * o;
}
function chordName(tonicPc, scale, deg, size) {
  const root = degreePitch(0, scale, deg), third = degreePitch(0, scale, deg + 2) - root, fifth = degreePitch(0, scale, deg + 4) - root;
  const name = NOTE_NAMES[(tonicPc + root) % 12];
  let q = third === 3 ? (fifth === 6 ? "dim" : "m") : fifth === 8 ? "aug" : "";
  if (size >= 4) {
    const sev = degreePitch(0, scale, deg + 6) - root;
    q = third === 4 && sev === 11 ? "maj7" : third === 3 && sev === 10 ? (fifth === 6 ? "m7b5" : "m7") : third === 4 && sev === 10 ? "7" : q + "7";
  }
  const rn = third === 3 ? ROMAN[deg % 7].toLowerCase() : ROMAN[deg % 7];
  return { name: name + q, roman: rn + (fifth === 6 ? "°" : "") };
}

// ---------- Genres ----------
const GENRES = {
  trap:    { bpm: 140, swing: 0,  rolls: 0.5 },
  drill:   { bpm: 142, swing: 0,  rolls: 0.45 },
  boombap: { bpm: 90,  swing: 30, rolls: 0 },
  lofi:    { bpm: 80,  swing: 40, rolls: 0 },
  house:   { bpm: 124, swing: 10, rolls: 0 },
  dnb:     { bpm: 174, swing: 0,  rolls: 0.05 },
  afro:    { bpm: 105, swing: 15, rolls: 0 },
  dembow:  { bpm: 95,  swing: 0,  rolls: 0 },
};

// ---------- Drums ----------
const DRUM_LANES = [
  { id: "kick", name: "KICK", note: 36 },
  { id: "snare", name: "SNARE", note: 38 },
  { id: "clap", name: "CLAP", note: 39 },
  { id: "hat", name: "HAT", note: 42 },
  { id: "open", name: "OPEN", note: 46 },
  { id: "rim", name: "RIM", note: 37 },
  { id: "tom", name: "PERC", note: 45 },
];
// X = accent, x = hit, o = likely, . = occasional, - = never   (16 steps = 1 bar)
const DRUM_TEMPLATES = {
  trap:    { kick: "X-----o-.-x---o.", snare: "--------X-------", clap: "--------o-------", hat: "xoxoxoxoxoxoxoxo", open: "-------------.--", rim: "---.------.----.", tom: "-----------.----" },
  drill:   { kick: "X--o--x---o-x-.-", snare: "--------X-----x-", clap: "--------.-----o-", hat: "x--x--x-x--x--x-", open: "------.---------", rim: "--.-----.--.----", tom: "----.-------.---" },
  boombap: { kick: "X-----x-.-x--.--", snare: "----X-------X---", clap: "----.-------.---", hat: "x-x-x-x-x-x-x-xo", open: "-------o--------", rim: "--.-----.--.---.", tom: "--------------.-" },
  lofi:    { kick: "X------o--x--.--", snare: "----X-------X---", clap: "------------.---", hat: "x-x-xox-x-x-xox-", open: "---------------.", rim: "-.----.---.---.-", tom: "-----.---------." },
  house:   { kick: "X---X---X---X---", snare: "--------------.-", clap: "----X-------X---", hat: "x-o-x-o-x-o-x-o-", open: "--x---x---x---x-", rim: "---.------.---.-", tom: ".------.--.-----" },
  dnb:     { kick: "X---------x--.--", snare: "----X-------X---", clap: "----o-------o---", hat: "x-x-x-x-x-x-x-x-", open: "-------.-------.", rim: "-------.------.-", tom: "--------------.." },
  afro:    { kick: "X--o--x---X--o--", snare: "----o-------o---", clap: "----x-------x---", hat: "xoxoxoxoxoxoxoxo", open: "------.-------.-", rim: "x--x--x---x-x---", tom: "---.---.---.--.-" },
  dembow:  { kick: "X---X---X---X---", snare: "---x--x----x--x-", clap: "---o--o----o--o-", hat: "x-x-x-x-x-x-x-x-", open: "-------.-------.", rim: "-.---.---.---.--", tom: "-------------.-." },
};

// pattern[laneIndex][step] = { v: 0 | 1 | 2, r: 1 | 2 | 3 }
function emptyPattern(steps) { return DRUM_LANES.map(() => Array.from({ length: steps }, () => ({ v: 0, r: 1 }))); }

function genDrums(genre, bars, complexity /* 0..1 */) {
  const tpl = DRUM_TEMPLATES[genre] || DRUM_TEMPLATES.trap;
  const g = GENRES[genre] || GENRES.trap;
  const steps = bars * 16;
  const pat = emptyPattern(steps);
  const c = complexity;
  // bar A is generated, later bars are variations of it
  const barA = DRUM_LANES.map((lane) => [...tpl[lane.id]].map((ch) => {
    if (ch === "X") return 2;
    if (ch === "x") return 1;
    if (ch === "o") return chance(0.25 + 0.6 * c) ? 1 : 0;
    if (ch === ".") return chance(0.03 + 0.3 * c) ? 1 : 0;
    return 0;
  }));
  DRUM_LANES.forEach((lane, li) => {
    for (let b = 0; b < bars; b++) {
      for (let s = 0; s < 16; s++) {
        let v = barA[li][s];
        const ch = tpl[lane.id][s];
        if (b > 0 && (ch === "o" || ch === ".") && chance(0.25 * c)) v = v ? 0 : 1; // variation
        pat[li][b * 16 + s].v = v;
      }
    }
  });
  // hat rolls (trap / drill)
  const hat = DRUM_LANES.findIndex((l) => l.id === "hat");
  if (g.rolls) for (let s = 0; s < steps; s++) {
    const cell = pat[hat][s];
    if (cell.v && s % 4 !== 0 && chance(g.rolls * c * 0.5)) cell.r = chance(0.6) ? 2 : 3;
  }
  // fill at the end of the last bar
  if (chance(0.3 + 0.6 * c) && bars >= 1) {
    const sn = 1, tm = DRUM_LANES.findIndex((l) => l.id === "tom");
    const start = steps - (chance(0.5) ? 4 : 2);
    for (let s = start; s < steps; s++) {
      if (chance(0.6)) pat[sn][s].v = Math.max(pat[sn][s].v, 1);
      else if (chance(0.5)) pat[tm][s].v = 1;
    }
  }
  return pat;
}

// Convert pattern → MIDI notes (beats). Swing 0..60 delays off-beat 16ths.
function drumNotes(pat, swing = 0, humanize = true) {
  const notes = [];
  const sixteenth = 0.25;
  pat.forEach((row, li) => {
    const lane = DRUM_LANES[li];
    row.forEach((cell, s) => {
      if (!cell.v) return;
      const sw = s % 2 === 1 ? (swing / 100) * sixteenth * 0.66 : 0;
      const base = s * sixteenth + sw;
      const vel = cell.v === 2 ? 118 : lane.id === "rim" || lane.id === "tom" ? 78 : 96;
      for (let k = 0; k < cell.r; k++) {
        const t = base + (k * sixteenth) / cell.r;
        const v = cell.r > 1 ? vel - 18 + k * 9 : vel;
        notes.push({ t, d: sixteenth / cell.r * 0.9, n: lane.note, v: humanize ? v + Math.round(rand(-6, 6)) : v });
      }
    });
  });
  return notes;
}

// ---------- Synth parts ----------
const PROGRESSIONS = {
  dark:      [[0, 5, 2, 6], [0, 3, 5, 4], [0, 0, 5, 4], [0, 6, 5, 6], [0, 1, 0, 6], [0, 3, 0, 4]],
  emotional: [[5, 3, 0, 4], [0, 4, 5, 3], [3, 4, 2, 5], [5, 4, 3, 4], [0, 5, 3, 4]],
  dreamy:    [[0, 3, 0, 3], [3, 0, 4, 5], [0, 2, 3, 3], [3, 2, 1, 0], [5, 3, 0, 0]],
  happy:     [[0, 4, 5, 3], [0, 3, 4, 4], [3, 4, 0, 0], [0, 5, 3, 4], [0, 3, 0, 4]],
  jazzy:     [[1, 4, 0, 0], [1, 4, 0, 5], [0, 5, 1, 4], [3, 2, 1, 4], [5, 1, 4, 0]],
};
// step patterns (16ths in a bar): x = note start, holds until next x or bar end
const BASS_RHYTHM = {
  trap: ["x-----x---x-----", "x-------x-x-----", "x-----x-----x---"], drill: ["x--x--x---x-x---", "x-----x---x--x--"],
  boombap: ["x-----x---x-----", "x-----x-x-----x-"], lofi: ["x-------x-------", "x-----x---x-----"],
  house: ["--x---x---x---x-", "x-x---x-x-x---x-"], dnb: ["x---------x-----", "x-----x---x-----"],
  afro: ["x--x--x---x--x--", "x--x---xx-------"], dembow: ["x--x--x-x--x--x-", "x---x---x---x---"],
};
const CHORD_RHYTHM = {
  trap: ["x---------------"], drill: ["x-------x-------", "x---------------"], boombap: ["x---------------", "x-------x-------"],
  lofi: ["x---------------"], house: ["--x---x---x---x-", "--x--x----x--x--"], dnb: ["x---------------"],
  afro: ["x--x--x---x--x--", "--x--x--x-------"], dembow: ["---x--x----x--x-"],
};
const MELODY_CELLS = [
  [[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]],
  [[0, 3], [3, 3], [6, 2], [8, 4], [14, 2]],
  [[0, 4], [6, 2], [8, 2], [10, 6]],
  [[2, 2], [4, 2], [6, 2], [8, 8]],
  [[0, 1], [1, 1], [2, 2], [6, 2], [8, 3], [11, 3], [14, 2]],
  [[0, 6], [6, 2], [8, 6], [14, 2]],
];

function rhythmHits(pattern) {
  const hits = [];
  for (let s = 0; s < 16; s++) if (pattern[s] === "x") hits.push(s);
  return hits.map((s, i) => [s, (i + 1 < hits.length ? hits[i + 1] : 16) - s]);
}

function voiceLead(prev, pitches) {
  // try inversions/octaves of the chord, pick the one closest to the previous voicing
  const cands = [];
  for (let inv = 0; inv < pitches.length; inv++) {
    for (const shift of [-12, 0, 12]) {
      const v = pitches.map((p, i) => p + (i < inv ? 12 : 0) + shift).sort((a, b) => a - b);
      if (v[0] >= 50 && v[v.length - 1] <= 79) cands.push(v);
    }
  }
  if (!prev || !cands.length) return cands.find((v) => v[0] >= 55) || pitches;
  const cost = (v) => v.reduce((s, p, i) => s + Math.abs(p - (prev[i] ?? prev[prev.length - 1])), 0);
  return cands.sort((a, b) => cost(a) - cost(b))[0];
}

function genProgression(mood, bars) {
  const base = pick(PROGRESSIONS[mood] || PROGRESSIONS.dark);
  const prog = [];
  for (let b = 0; b < bars; b++) prog.push(base[b % 4]);
  if (bars === 8 && chance(0.5)) prog[7] = pick([4, 6, 3]); // turnaround
  return prog;
}

function chordSize(mood) { return mood === "jazzy" || mood === "dreamy" ? 4 : 3; }

function genChords(ctx) {
  const { tonic, scale, prog, genre, mood } = ctx;
  const size = chordSize(mood);
  const rhythm = pick(CHORD_RHYTHM[genre] || CHORD_RHYTHM.trap);
  const notes = [];
  let prev = null;
  prog.forEach((deg, bar) => {
    const pitches = [0, 2, 4, 6, 8].slice(0, size + (mood === "jazzy" && chance(0.4) ? 1 : 0)).map((iv) => degreePitch(tonic + 12 * 5, scale, deg + iv));
    const voiced = voiceLead(prev, pitches);
    prev = voiced;
    for (const [s, len] of rhythmHits(rhythm)) {
      const short = genre === "house" || genre === "afro" || genre === "dembow";
      voiced.forEach((p, i) => notes.push({ t: bar * 4 + s / 4 + (genre === "lofi" ? i * 0.02 : 0), d: short ? Math.min(len, 2) / 4 * 0.8 : len / 4 * 0.98, n: p, v: 82 + Math.round(rand(-5, 5)) }));
    }
  });
  return notes;
}

function genBass(ctx) {
  const { tonic, scale, prog, genre } = ctx;
  const rhythm = pick(BASS_RHYTHM[genre] || BASS_RHYTHM.trap);
  const notes = [];
  prog.forEach((deg, bar) => {
    const root = degreePitch(tonic + 12 * 2, scale, deg);
    const r = root < 33 ? root + 12 : root > 47 ? root - 12 : root;
    const fifth = r + (degreePitch(0, scale, deg + 4) - degreePitch(0, scale, deg)); // diatonic fifth
    rhythmHits(rhythm).forEach(([s, len], i) => {
      let n = r;
      if (i > 0 && chance(0.25)) n = chance(0.5) ? r + 12 : fifth; // octave or fifth on weaker hits
      const legato = genre === "trap" || genre === "drill" || genre === "dnb";
      notes.push({ t: bar * 4 + s / 4, d: (legato ? len : Math.min(len, 2)) / 4 * 0.92, n, v: 100 });
    });
  });
  return notes;
}

function genArp(ctx) {
  const { tonic, scale, prog, mood, genre } = ctx;
  const size = chordSize(mood);
  const mode = pick(["up", "down", "updown", "skip"]);
  const rate = genre === "lofi" || genre === "boombap" ? 0.5 : 0.25;
  const notes = [];
  prog.forEach((deg, bar) => {
    const tones = [];
    for (let o = 0; o < 2; o++) for (let i = 0; i < size; i++) tones.push(degreePitch(tonic + 12 * 4, scale, deg + i * 2) + 12 * o);
    let seq = mode === "down" ? [...tones].reverse() : mode === "updown" ? [...tones, ...tones.slice(1, -1).reverse()] : mode === "skip" ? tones.filter((_, i) => i % 2 === 0).concat(tones.filter((_, i) => i % 2 === 1)) : tones;
    const count = 4 / rate;
    for (let i = 0; i < count; i++) notes.push({ t: bar * 4 + i * rate, d: rate * 0.7, n: seq[i % seq.length], v: i % 4 === 0 ? 96 : 78 });
  });
  return notes;
}

function genMelody(ctx) {
  const { tonic, scale, prog } = ctx;
  const cell = pick(MELODY_CELLS);
  const altCell = pick(MELODY_CELLS);
  const notes = [];
  let deg = pick([7, 9, 11]); // scale degree index around octave 5
  const motif = []; // remember first bar's movement to repeat
  prog.forEach((cDeg, bar) => {
    const useCell = bar % 4 === 3 ? altCell : cell;
    const chordTones = [cDeg, cDeg + 2, cDeg + 4].map((d) => ((d % 7) + 7) % 7);
    useCell.forEach(([s, len], i) => {
      if (bar % 2 === 1 && motif[i] !== undefined && bar % 4 !== 3) deg = motif[i] + (chance(0.3) ? pick([-1, 1]) : 0);
      else {
        deg += pick([-2, -1, -1, 0, 1, 1, 2, 3, -3]);
        if (s % 8 === 0 && !chordTones.includes(((deg % 7) + 7) % 7)) {
          // land on nearest chord tone on strong beats
          for (const d of [0, 1, -1, 2, -2]) if (chordTones.includes((((deg + d) % 7) + 7) % 7)) { deg += d; break; }
        }
        if (bar % 2 === 0) motif[i] = deg;
      }
      deg = Math.max(5, Math.min(14, deg));
      notes.push({ t: bar * 4 + s / 4, d: (len / 4) * 0.9, n: degreePitch(tonic + 12 * 4, scale, deg), v: 90 + Math.round(rand(-8, 8)) });
    });
  });
  // resolve the final note to the tonic
  if (notes.length) notes[notes.length - 1].n = degreePitch(tonic + 12 * 4, scale, 7);
  return notes;
}

const SYNTH_PARTS = [
  { id: "chords", name: "CHORDS", icon: "pkeys", channel: 0, gen: genChords },
  { id: "bass", name: "BASS", icon: "pwave", channel: 1, gen: genBass },
  { id: "arp", name: "ARP", icon: "parp", channel: 2, gen: genArp },
  { id: "melody", name: "MELODY", icon: "pnote", channel: 3, gen: genMelody },
];

if (typeof module !== "undefined") module.exports = { writeMidi, genDrums, drumNotes, genProgression, SYNTH_PARTS, SCALES, NOTE_NAMES, chordName, DRUM_LANES, GENRES, degreePitch };
