// FORGE — drum + synth MIDI generator with preview and drag-out
const KEY_PC = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
const PART_COLORS = { chords: "#ff7d1f", bass: "#45ff8f", arp: "#ffe03a", melody: "#ff3355" };

let drumPat = null;
let synth = { prog: [], parts: {}, muted: new Set(), solo: new Set() };
// A part is heard when it's soloed, or when nothing is soloed and it isn't muted.
const audible = (id) => (synth.solo.size ? synth.solo.has(id) : !synth.muted.has(id));

const bpm = () => Math.max(50, Math.min(220, +$("#bpm").value || 120));
const genre = () => $("#genre").value;
const keyName = () => $("#key").value;
const scaleName = () => $("#scale").value;
const drumBars = () => +$("#dBars").value;
const synthBars = () => +$("#sBars").value;

// ---------- sub tabs ----------
$$("#tab-forge .subtabs button").forEach((b) => b.addEventListener("click", () => {
  $$("#tab-forge .subtabs button").forEach((x) => x.classList.toggle("active", x === b));
  $$(".subpanel").forEach((s) => s.classList.toggle("active", s.id === "sub-" + b.dataset.sub));
}));

// ---------- Audio engine ----------
let actx = null, master = null, noiseBuf = null;
function audio() {
  if (!actx) {
    actx = new AudioContext();
    master = actx.createGain(); master.gain.value = 0.7;
    const comp = actx.createDynamicsCompressor();
    master.connect(comp).connect(actx.destination);
    noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return actx;
}
function env(g, t, peak, attack, decay) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}
function noise(t, dur, type, freq, peak, q = 1) {
  const src = actx.createBufferSource(); src.buffer = noiseBuf;
  const f = actx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = actx.createGain(); env(g, t, peak, 0.001, dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function tone(t, type, f0, f1, dur, peak, sweep = 0.1) {
  const o = actx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + sweep);
  const g = actx.createGain(); env(g, t, peak, 0.002, dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function playDrum(id, t, vel = 100) {
  const a = vel / 127;
  switch (id) {
    case "kick": tone(t, "sine", 160, 42, 0.45, 1.0 * a, 0.12); break;
    case "snare": noise(t, 0.18, "highpass", 1200, 0.5 * a); tone(t, "triangle", 210, 160, 0.1, 0.35 * a, 0.05); break;
    case "clap": [0, 0.011, 0.022].forEach((o, i) => noise(t + o, i === 2 ? 0.16 : 0.012, "bandpass", 1600, 0.6 * a, 1.2)); break;
    case "hat": noise(t, 0.045, "highpass", 8000, 0.28 * a); break;
    case "open": noise(t, 0.32, "highpass", 7000, 0.24 * a); break;
    case "rim": tone(t, "square", 820, 0, 0.035, 0.18 * a); break;
    case "tom": tone(t, "sine", 210, 120, 0.28, 0.6 * a, 0.2); break;
  }
}
const mtof = (n) => 440 * Math.pow(2, (n - 69) / 12);
const liveVoices = []; // { part, out, end } so a part can be silenced the moment it's muted
function silencePart(id) {
  const now = actx ? actx.currentTime : 0;
  for (const v of liveVoices) if (v.part === id && v.end > now) {
    try { v.out.gain.cancelScheduledValues(now); v.out.gain.setValueAtTime(v.out.gain.value, now); v.out.gain.linearRampToValueAtTime(0, now + 0.03); } catch {}
  }
}
function playSynth(part, n, t, dur, vel = 90) {
  const a = vel / 127, f = mtof(n);
  const out = actx.createGain(); out.connect(master);
  const g = actx.createGain();
  const lp = actx.createBiquadFilter(); lp.type = "lowpass";
  g.connect(out);
  const oscs = [];
  if (part === "chords") {
    lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(900, t + dur + 0.2);
    [-7, 7].forEach((det) => { const o = actx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = det; oscs.push(o); });
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07 * a, t + 0.03);
    g.gain.setValueAtTime(0.07 * a, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.35);
  } else if (part === "bass") {
    lp.frequency.value = 600;
    const o = actx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03); oscs.push(o);
    const o2 = actx.createOscillator(); o2.type = "triangle"; o2.frequency.value = f * 2; oscs.push(o2);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5 * a, t + 0.005);
    g.gain.setValueAtTime(0.45 * a, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
  } else if (part === "arp") {
    lp.frequency.value = 3500;
    const o = actx.createOscillator(); o.type = "square"; o.frequency.value = f; oscs.push(o);
    env(g, t, 0.06 * a, 0.003, Math.max(0.08, dur));
  } else {
    lp.frequency.value = 4000;
    const o = actx.createOscillator(); o.type = "square"; o.frequency.value = f; oscs.push(o);
    const lfo = actx.createOscillator(), lg = actx.createGain(); lfo.frequency.value = 5.5; lg.gain.value = 6;
    lfo.connect(lg).connect(o.detune); lfo.start(t + 0.15); lfo.stop(t + dur + 0.2);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.08 * a, t + 0.01);
    g.gain.setValueAtTime(0.07 * a, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
  }
  oscs.forEach((o) => { o.connect(lp); o.start(t); o.stop(t + dur + 0.5); });
  lp.connect(g);
  const now = actx.currentTime;
  for (let i = liveVoices.length - 1; i >= 0; i--) if (liveVoices[i].end < now) liveVoices.splice(i, 1);
  liveVoices.push({ part, out, end: t + dur + 0.5 });
}

// ---------- Transport ----------
const transport = { only: null, mode: null, timer: 0, loopStart: 0, loopBeats: 4, events: [], idx: 0, raf: 0 };
const NOTE_TO_LANE = Object.fromEntries(DRUM_LANES.map((l) => [l.note, l.id]));

function buildEvents(mode) {
  const ev = [];
  // Playing one element on its own (a drum lane or a synth part): just that, looped.
  if (transport.only) {
    const id = transport.only;
    if (mode === "drums" && drumPat) drumNotes(drumPat, +$("#swing").value, false).forEach((n) => { if (NOTE_TO_LANE[n.n] === id) ev.push({ ...n, voice: id }); });
    if (mode === "synth") (synth.parts[id] || []).forEach((n) => ev.push({ ...n, voice: id }));
    ev.sort((a, b) => a.t - b.t);
    return { ev, beats: (mode === "drums" ? drumBars() : synthBars()) * 4 };
  }
  const withDrums = mode === "drums" || $("#sWithDrums")?.checked;
  let beats = 4;
  if (withDrums && drumPat) {
    drumNotes(drumPat, +$("#swing").value, false).forEach((n) => ev.push({ ...n, voice: NOTE_TO_LANE[n.n] }));
    beats = drumBars() * 4;
  }
  if (mode === "synth") {
    beats = synthBars() * 4;
    for (const p of SYNTH_PARTS) if (audible(p.id)) (synth.parts[p.id] || []).forEach((n) => ev.push({ ...n, voice: p.id }));
    // loop drums underneath the full synth length
    if (withDrums && drumPat) {
      const db = drumBars() * 4;
      const base = ev.filter((e) => DRUM_LANES.some((l) => l.id === e.voice));
      for (let rep = 1; rep * db < beats; rep++) base.forEach((e) => ev.push({ ...e, t: e.t + rep * db }));
    }
  }
  ev.sort((a, b) => a.t - b.t);
  return { ev, beats };
}

function startTransport(mode, only = null) {
  stopTransport();
  transport.only = only;
  audio();
  if (actx.state === "suspended") actx.resume();
  transport.mode = mode;
  const b = buildEvents(mode);
  transport.events = b.ev; transport.loopBeats = b.beats; transport.idx = 0;
  transport.loopStart = actx.currentTime + 0.08;
  transport.timer = setInterval(schedule, 25);
  schedule();
  updatePlayButtons();
  transport.raf = requestAnimationFrame(drawPlayhead);
}
function stopTransport() {
  clearInterval(transport.timer);
  cancelAnimationFrame(transport.raf);
  transport.mode = null;
  transport.only = null;
  updatePlayButtons();
  $$(".step.cur").forEach((s) => s.classList.remove("cur"));
  drawAllRolls();
}
function schedule() {
  const spb = 60 / bpm();
  const ahead = actx.currentTime + 0.12;
  while (true) {
    if (transport.idx >= transport.events.length) {
      const nextStart = transport.loopStart + transport.loopBeats * spb;
      if (nextStart > ahead) return;
      transport.loopStart = nextStart;
      const b = buildEvents(transport.mode); // edits apply on the next loop
      transport.events = b.ev; transport.loopBeats = b.beats; transport.idx = 0;
      if (!b.ev.length) return;
    }
    const e = transport.events[transport.idx];
    const t = transport.loopStart + e.t * spb;
    if (t > ahead) return;
    if (t >= actx.currentTime - 0.01) {
      if (SYNTH_PARTS.some((p) => p.id === e.voice)) { if (transport.only || audible(e.voice)) playSynth(e.voice, e.n, t, e.d * spb, e.v); }
      else playDrum(e.voice, t, e.v);
    }
    transport.idx++;
  }
}
// Apply a change (mute, solo, re-roll) straight away instead of waiting for the loop to come round.
function refreshTransport() {
  if (!transport.mode || !actx) return;
  const spb = 60 / bpm();
  const b = buildEvents(transport.mode);
  const already = actx.currentTime + 0.12 - transport.loopStart; // seconds into the loop that are already scheduled
  transport.events = b.ev; transport.loopBeats = b.beats;
  transport.idx = b.ev.findIndex((e) => e.t * spb > already);
  if (transport.idx < 0) transport.idx = b.ev.length;
}
function updatePlayButtons() {
  const d = transport.mode === "drums" && !transport.only, s = transport.mode === "synth" && !transport.only;
  $$(".el-play").forEach((b) => { const on = transport.only === b.dataset.only; b.textContent = on ? "■" : "▶"; b.classList.toggle("playing", on); });
  $("#dPlay").textContent = d ? "■ STOP" : "▶ PLAY"; $("#dPlay").classList.toggle("playing", d);
  $("#sPlay").textContent = s ? "■ STOP" : "▶ PLAY"; $("#sPlay").classList.toggle("playing", s);
}
function drawPlayhead() {
  if (!transport.mode) return;
  const spb = 60 / bpm();
  const pos = (actx.currentTime - transport.loopStart) / spb; // beats into loop
  if (pos >= 0) {
    if (transport.mode === "drums" || ($("#sWithDrums")?.checked && !transport.only)) {
      const step = Math.floor((pos % (drumBars() * 4)) * 4);
      $$(".step.cur").forEach((s) => s.classList.remove("cur"));
      // playing one lane on its own: only that lane shows the playhead
      const lanes = transport.only && transport.mode === "drums" ? `.lane[data-lane="${transport.only}"] ` : "";
      $$(`${lanes}.step[data-s="${step}"]`).forEach((s) => s.classList.add("cur"));
    }
    if (transport.mode === "synth") {
      const prog = pos / (synthBars() * 4);
      // playing one part on its own: only that part's roll shows the white playhead
      SYNTH_PARTS.forEach((p) => drawRoll(p.id, !transport.only || transport.only === p.id ? prog : -1));
    }
  }
  transport.raf = requestAnimationFrame(drawPlayhead);
}
$("#dPlay").addEventListener("click", () => (transport.mode === "drums" && !transport.only ? stopTransport() : startTransport("drums")));
$("#sPlay").addEventListener("click", () => (transport.mode === "synth" && !transport.only ? stopTransport() : startTransport("synth")));
// ▶ next to each drum lane / synth part: hear just that element (click again to stop)
function playOnly(mode, id) { transport.only === id && transport.mode === mode ? stopTransport() : startTransport(mode, id); }

// ---------- Drum grid ----------
function renderGrid() {
  const steps = drumBars() * 16;
  const grid = $("#drumGrid");
  grid.innerHTML = "";
  DRUM_LANES.forEach((lane, li) => {
    const row = document.createElement("div");
    row.className = "lane";
    row.dataset.lane = lane.id;
    row.innerHTML = `<div class="lane-name" title="Preview ${lane.name.toLowerCase()}">${lane.name}</div><div class="steps" style="grid-template-columns:repeat(${steps}, minmax(6px, 1fr)); min-width:${steps * 8}px"></div><button class="btn ghost el-play" data-only="${lane.id}" title="Play just the ${lane.name.toLowerCase()}">▶</button><button class="btn ghost lane-dl" title="Save the ${lane.name.toLowerCase()} lane as MIDI">⬇ MIDI</button>`;
    $(".lane-name", row).onclick = () => { audio(); playDrum(lane.id, actx.currentTime + 0.01, 110); };
    $(".lane-dl", row).onclick = () => downloadDrumLane(li);
    $(".el-play", row).onclick = () => playOnly("drums", lane.id);
    const wrap = $(".steps", row);
    for (let s = 0; s < steps; s++) {
      const b = document.createElement("button");
      b.className = "step" + (s % 4 === 0 ? " beat" : "");
      b.dataset.s = s;
      b.onclick = (e) => {
        const cell = drumPat[li][s];
        if (e.shiftKey && (lane.id === "hat" || lane.id === "open")) { cell.r = cell.r >= 3 ? 1 : cell.r + 1; if (!cell.v) cell.v = 1; }
        else { cell.v = (cell.v + 1) % 3; if (!cell.v) cell.r = 1; }
        paintCell(b, cell);
        if (!transport.mode) { audio(); if (cell.v) playDrum(lane.id, actx.currentTime + 0.01, cell.v === 2 ? 120 : 95); }
      };
      paintCell(b, drumPat[li][s]);
      wrap.appendChild(b);
    }
    grid.appendChild(row);
  });
  updatePlayButtons();
}
function paintCell(b, cell) {
  b.classList.toggle("on", cell.v === 1);
  b.classList.toggle("acc", cell.v === 2);
  b.innerHTML = cell.v && cell.r > 1 ? `<span class="rat">${cell.r}</span>` : "";
}
function rollDrums() {
  drumPat = genDrums(genre(), drumBars(), +$("#complexity").value / 100);
  renderGrid();
  sfx("roll");
}
$("#dRoll").addEventListener("click", rollDrums);
$("#dClear").addEventListener("click", () => { drumPat = emptyPattern(drumBars() * 16); renderGrid(); });
$("#dBars").addEventListener("change", () => {
  // keep what's there, repeat bar content when growing
  const steps = drumBars() * 16, old = drumPat;
  drumPat = DRUM_LANES.map((_, li) => Array.from({ length: steps }, (_, s) => ({ ...old[li][s % old[li].length] })));
  renderGrid();
});
$("#complexity").addEventListener("input", (e) => ($("#cxOut").textContent = e.target.value));
$("#swing").addEventListener("input", (e) => ($("#swOut").textContent = e.target.value + "%"));
$("#genre").addEventListener("change", () => {
  const g = GENRES[genre()];
  $("#bpm").value = g.bpm;
  $("#swing").value = g.swing; $("#swOut").textContent = g.swing + "%";
  rollDrums();
  rollSynth();
});

$("#drumBounce").innerHTML = `<button id="dBounce" class="btn">⬇ ALL PARTS (1 MIDI)</button><span id="drumChip"></span>`;

function laneNotes(li) {
  const lane = DRUM_LANES[li];
  return drumNotes(drumPat, +$("#swing").value, true).filter((n) => n.n === lane.note);
}
async function saveDrumMidi(notes, name, label, quiet) {
  const data = writeMidi([{ name: label, channel: 9, notes }], { bpm: bpm(), title: "StemSiege " + label });
  return saveToStash(new Blob([data], { type: "audio/midi" }), "MIDI", name, { kind: "midi", source: `FORGE · ${label} · ${bpm()} BPM` }, { quiet });
}
async function downloadDrumLane(li) {
  const lane = DRUM_LANES[li], notes = laneNotes(li);
  if (!notes.length) { toast("NOTHING ON " + lane.name, "Add some hits to this lane first."); return; }
  await saveDrumMidi(notes, `${genre()}-${lane.id}-${bpm()}bpm.mid`, `${genre()} ${lane.id}`, false);
}
$("#dBounce").addEventListener("click", async () => {
  const notes = drumNotes(drumPat, +$("#swing").value, true);
  if (!notes.length) { toast("EMPTY PATTERN", "Add some hits first."); return; }
  const entry = await saveDrumMidi(notes, `${genre()}-drums-${bpm()}bpm.mid`, `${genre()} drums`, true);
  sfx("get");
  const chip = dragChip(entry);
  $("#drumChip").replaceChildren(chip);
  toast("ITEM GET!", `All drums in one MIDI file (General MIDI drum notes, channel 10). ${WEB_MODE ? "Saved to your Downloads folder." : "Drag it into your DAW:"}`, dragChip(entry));
});
// ---------- Synth ----------
const tonic = () => KEY_PC[keyName()];
const synthCtx = () => ({ tonic: tonic(), scale: scaleName(), prog: synth.prog, genre: genre(), mood: $("#mood").value });

function rollSynth() {
  synth.prog = genProgression($("#mood").value, synthBars());
  for (const p of SYNTH_PARTS) synth.parts[p.id] = p.gen(synthCtx());
  renderProgLine();
  renderParts();
  applyMix();
  sfx("roll");
}
// The dice always lands on something new: some genres only have one chord or bass rhythm, so a plain
// re-roll could come back identical. Try again a few times, then vary the voicing/octaves if needed.
const sameNotes = (a, b) => a.length === b.length && a.every((n, i) => n.n === b[i].n && Math.abs(n.t - b[i].t) < 1e-6);
function varyPart(id, notes) {
  const bars = synthBars();
  const shift = Array.from({ length: bars }, () => Math.random() < 0.5);
  if (id === "chords") {
    // a different inversion per bar: move the lowest or highest chord tones by an octave
    const up = Math.random() < 0.5;
    const out = notes.map((n) => ({ ...n }));
    for (let bar = 0; bar < bars; bar++) {
      if (!shift[bar] && bar) continue;
      const inBar = out.filter((n) => Math.floor(n.t / 4) === bar);
      if (!inBar.length) continue;
      const lo = Math.min(...inBar.map((n) => n.n)), hi = Math.max(...inBar.map((n) => n.n));
      inBar.forEach((n) => { if (up && n.n === lo) n.n += 12; else if (!up && n.n === hi) n.n -= 12; });
    }
    return out;
  }
  if (id === "bass") return notes.map((n, i) => (i % 4 === 3 || (i % 2 === 1 && Math.random() < 0.35) ? { ...n, n: n.n + 12 } : { ...n }));
  if (id === "arp") return notes.map((n) => ({ ...n, n: n.n + (Math.random() < 0.3 ? 12 : 0) }));
  return notes.map((n) => ({ ...n, n: n.n + (Math.random() < 0.3 ? (Math.random() < 0.5 ? 2 : -1) : 0) }));
}
function rollPart(id) {
  const part = SYNTH_PARTS.find((p) => p.id === id), old = synth.parts[id] || [];
  let next = part.gen(synthCtx());
  for (let i = 0; i < 15 && sameNotes(next, old); i++) next = part.gen(synthCtx());
  for (let i = 0; i < 5 && sameNotes(next, old); i++) next = varyPart(id, next);
  synth.parts[id] = next;
  drawRoll(id);
  refreshTransport();
  sfx("roll");
}
function renderProgLine() {
  const size = $("#mood").value === "jazzy" || $("#mood").value === "dreamy" ? 4 : 3;
  const names = synth.prog.slice(0, 4).map((d) => chordName(tonic(), scaleName(), d, size));
  $("#progLine").textContent = `${names.map((n) => n.roman).join(" – ")}  ·  ${names.map((n) => n.name).join(" ")}`;
}
function renderParts() {
  const list = $("#partList");
  list.innerHTML = "";
  for (const p of SYNTH_PARTS) {
    const el = document.createElement("div");
    el.className = "item part" + (synth.muted.has(p.id) ? " muted-part" : "");
    el.dataset.part = p.id;
    const muted = synth.muted.has(p.id);
    el.style.setProperty("--pc", PART_COLORS[p.id]);
    el.innerHTML = `
      <div class="part-head">
        <button class="part-ico" title="Mute / unmute ${p.name.toLowerCase()} in the preview"><span data-icon="${p.icon}"></span></button>
        <span class="part-name">${p.name}</span><span class="part-muted">MUTED</span>
        <div class="part-actions"><button class="btn ghost el-play" data-only="${p.id}" title="Play just the ${p.name.toLowerCase()}">▶</button><button class="btn ghost solo" title="Solo: hear only this part (click more SOLOs to hear several)">SOLO</button><button class="btn ghost reroll" title="Re-roll just this part">🎲</button><span class="chip-slot"><button class="btn bounce" title="Save this part as MIDI">⬇ MIDI</button></span></div>
      </div>
      <canvas class="roll" width="640" height="88"></canvas>`;
    renderIcons(el);
    $(".part-ico", el).onclick = () => {
      synth.muted.has(p.id) ? synth.muted.delete(p.id) : synth.muted.add(p.id);
      applyMix();
    };
    $(".el-play", el).onclick = () => playOnly("synth", p.id);
    $(".solo", el).onclick = () => {
      synth.solo.has(p.id) ? synth.solo.delete(p.id) : synth.solo.add(p.id);
      applyMix();
    };
    const resetBounce = () => { $(".chip-slot", el).innerHTML = '<button class="btn bounce" title="Save this part as MIDI">⬇ MIDI</button>'; $(".bounce", el).onclick = () => bouncePart(p.id, el); };
    $(".reroll", el).onclick = () => { rollPart(p.id); resetBounce(); };
    $(".bounce", el).onclick = () => bouncePart(p.id, el);
    list.appendChild(el);
    drawRoll(p.id);
  }
  updatePlayButtons();
}
// Show who's muted / soloed, cut anything that just went quiet, and apply it to the playing loop now.
function applyMix() {
  for (const p of SYNTH_PARTS) {
    const el = $(`.part[data-part="${p.id}"]`);
    if (el) {
      el.classList.toggle("muted-part", !audible(p.id));
      $(".solo", el)?.classList.toggle("on", synth.solo.has(p.id));
    }
    if (!audible(p.id)) silencePart(p.id);
  }
  refreshTransport();
}
function drawRoll(id, progress = -1) {
  const cv = $(`.part[data-part="${id}"] .roll`);
  if (!cv) return;
  const g = cv.getContext("2d"), W = cv.width, Hh = cv.height;
  const notes = synth.parts[id] || [];
  g.fillStyle = "#000000"; g.fillRect(0, 0, W, Hh);
  const beats = synthBars() * 4;
  g.fillStyle = "#161714";
  for (let b = 0; b <= beats; b += 4) g.fillRect(Math.floor((b / beats) * W), 0, 2, Hh);
  if (!notes.length) return;
  const lo = Math.min(...notes.map((n) => n.n)) - 1, hi = Math.max(...notes.map((n) => n.n)) + 1;
  const rowH = Math.max(2, Math.floor(Hh / (hi - lo + 1)));
  g.fillStyle = PART_COLORS[id];
  for (const n of notes) {
    const x = Math.floor((n.t / beats) * W), w = Math.max(3, Math.floor((n.d / beats) * W) - 1);
    const y = Hh - (n.n - lo + 1) * rowH;
    g.fillRect(x, y, w, rowH - 1);
  }
  if (progress >= 0) { g.fillStyle = "#fbf7ec"; g.fillRect(Math.floor((progress % 1) * W), 0, 2, Hh); }
}
function drawAllRolls(progress = -1) { SYNTH_PARTS.forEach((p) => drawRoll(p.id, progress)); }

const fileKey = () => keyName() + (scaleName() === "major" ? "" : scaleName() === "minor" ? "m" : "-" + scaleName());
async function bouncePart(id, el) {
  const p = SYNTH_PARTS.find((x) => x.id === id);
  const data = writeMidi([{ name: p.name.toLowerCase(), channel: 0, notes: synth.parts[id] }], { bpm: bpm(), title: `StemSiege ${p.name.toLowerCase()}` });
  const entry = await saveToStash(new Blob([data], { type: "audio/midi" }), "MIDI", `${fileKey()}-${genre()}-${id}-${bpm()}bpm.mid`, { kind: "midi", source: `FORGE · ${fileKey()} ${id} · ${bpm()} BPM` }, { quiet: true });
  sfx("get");
  const c = dragChip(entry); c.innerHTML = '<span class="grip">⠿</span>DRAG'; makeDraggable(c, entry.downloadId);
  $(".chip-slot", el).replaceChildren(c);
}
$("#bounceAllParts").addEventListener("click", async () => {
  const tracks = SYNTH_PARTS.map((p) => ({ name: p.name.toLowerCase(), channel: p.channel, notes: synth.parts[p.id] || [] }));
  const data = writeMidi(tracks, { bpm: bpm(), title: "StemSiege full idea" });
  const entry = await saveToStash(new Blob([data], { type: "audio/midi" }), "MIDI", `${fileKey()}-${genre()}-full-${bpm()}bpm.mid`, { kind: "midi", source: `FORGE · ${fileKey()} full idea · ${bpm()} BPM` }, { quiet: true });
  sfx("get");
  $("#allPartsChip").replaceChildren(dragChip(entry));
  toast("ITEM GET!", "4-track MIDI forged. Most DAWs split it into separate tracks when you drop it in.");
});

$("#sRoll").addEventListener("click", rollSynth);
["#key", "#scale", "#mood", "#sBars"].forEach((s) => $(s).addEventListener("change", rollSynth));
$("#sPlay").insertAdjacentHTML("afterend", '<label class="mini" title="Play your drum pattern under the synth parts"><input type="checkbox" id="sWithDrums" /> +DRUMS</label>');

// ---------- init ----------
drumPat = genDrums(genre(), drumBars(), 0.5);
renderGrid();
rollSynth();
tabHooks.forge = () => drawAllRolls();
