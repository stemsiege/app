// FORGE — drum + synth MIDI generator with preview and drag-out
const KEY_PC = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
const PART_COLORS = { chords: "#00ccff", bass: "#3dffb0", arp: "#ffd23f", melody: "#ff3d6e" };

let drumPat = null;
let synth = { prog: [], parts: {}, muted: new Set() };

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
function playSynth(part, n, t, dur, vel = 90) {
  const a = vel / 127, f = mtof(n);
  const g = actx.createGain();
  const lp = actx.createBiquadFilter(); lp.type = "lowpass";
  g.connect(master);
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
}

// ---------- Transport ----------
const transport = { mode: null, timer: 0, loopStart: 0, loopBeats: 4, events: [], idx: 0, raf: 0 };
const NOTE_TO_LANE = Object.fromEntries(DRUM_LANES.map((l) => [l.note, l.id]));

function buildEvents(mode) {
  const ev = [];
  const withDrums = mode === "drums" || $("#sWithDrums")?.checked;
  let beats = 4;
  if (withDrums && drumPat) {
    drumNotes(drumPat, +$("#swing").value, false).forEach((n) => ev.push({ ...n, voice: NOTE_TO_LANE[n.n] }));
    beats = drumBars() * 4;
  }
  if (mode === "synth") {
    beats = synthBars() * 4;
    for (const p of SYNTH_PARTS) if (!synth.muted.has(p.id)) (synth.parts[p.id] || []).forEach((n) => ev.push({ ...n, voice: p.id }));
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

function startTransport(mode) {
  stopTransport();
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
      if (SYNTH_PARTS.some((p) => p.id === e.voice)) playSynth(e.voice, e.n, t, e.d * spb, e.v);
      else playDrum(e.voice, t, e.v);
    }
    transport.idx++;
  }
}
function updatePlayButtons() {
  const d = transport.mode === "drums", s = transport.mode === "synth";
  $("#dPlay").textContent = d ? "■ STOP" : "▶ PLAY"; $("#dPlay").classList.toggle("playing", d);
  $("#sPlay").textContent = s ? "■ STOP" : "▶ PLAY"; $("#sPlay").classList.toggle("playing", s);
}
function drawPlayhead() {
  if (!transport.mode) return;
  const spb = 60 / bpm();
  const pos = (actx.currentTime - transport.loopStart) / spb; // beats into loop
  if (pos >= 0) {
    if (transport.mode === "drums" || $("#sWithDrums")?.checked) {
      const step = Math.floor((pos % (drumBars() * 4)) * 4);
      $$(".step.cur").forEach((s) => s.classList.remove("cur"));
      $$(`.step[data-s="${step}"]`).forEach((s) => s.classList.add("cur"));
    }
    if (transport.mode === "synth") drawAllRolls(pos / (synthBars() * 4));
  }
  transport.raf = requestAnimationFrame(drawPlayhead);
}
$("#dPlay").addEventListener("click", () => (transport.mode === "drums" ? stopTransport() : startTransport("drums")));
$("#sPlay").addEventListener("click", () => (transport.mode === "synth" ? stopTransport() : startTransport("synth")));

// ---------- Drum grid ----------
function renderGrid() {
  const steps = drumBars() * 16;
  const grid = $("#drumGrid");
  grid.innerHTML = "";
  DRUM_LANES.forEach((lane, li) => {
    const row = document.createElement("div");
    row.className = "lane";
    row.innerHTML = `<div class="lane-head"><button class="lane-dl" title="Download the ${lane.name.toLowerCase()} MIDI">⬇</button><div class="lane-name" title="Preview ${lane.name.toLowerCase()}">${lane.name}</div></div><div class="steps" style="grid-template-columns:repeat(${steps}, minmax(9px, 1fr)); min-width:${steps * 9}px"></div>`;
    $(".lane-name", row).onclick = () => { audio(); playDrum(lane.id, actx.currentTime + 0.01, 110); };
    $(".lane-dl", row).onclick = () => downloadDrumLane(li);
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

$("#drumBounce").innerHTML = `<button id="dBounce" class="btn">⬇ ALL DRUMS (1 MIDI)</button><button id="dBounceEach" class="btn ghost">⬇ EACH DRUM SEPARATELY</button><span id="drumChip"></span>`;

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
  toast("ITEM GET!", "All drums in one MIDI file (General MIDI drum notes, channel 10). Drag it into your DAW:", dragChip(entry));
});
$("#dBounceEach").addEventListener("click", async () => {
  const btn = $("#dBounceEach");
  const lanes = DRUM_LANES.map((_, li) => li).filter((li) => laneNotes(li).length);
  if (!lanes.length) { toast("EMPTY PATTERN", "Add some hits first."); return; }
  btn.disabled = true;
  const chips = [];
  for (const li of lanes) {
    const lane = DRUM_LANES[li];
    const e = await saveDrumMidi(laneNotes(li), `${genre()}-${lane.id}-${bpm()}bpm.mid`, `${genre()} ${lane.id}`, true);
    const c = dragChip(e); c.innerHTML = `<span class="grip">⠿</span>${lane.name}`; makeDraggable(c, e.downloadId);
    chips.push(c);
  }
  btn.disabled = false;
  sfx("get");
  $("#drumChip").replaceChildren(...chips);
  toast("DRUM KIT FORGED!", `${chips.length} separate MIDI files saved. Drag each lane from the chips under the grid.`);
});

// ---------- Synth ----------
const tonic = () => KEY_PC[keyName()];
const synthCtx = () => ({ tonic: tonic(), scale: scaleName(), prog: synth.prog, genre: genre(), mood: $("#mood").value });

function rollSynth() {
  synth.prog = genProgression($("#mood").value, synthBars());
  for (const p of SYNTH_PARTS) synth.parts[p.id] = p.gen(synthCtx());
  renderProgLine();
  renderParts();
  sfx("roll");
}
function rollPart(id) {
  synth.parts[id] = SYNTH_PARTS.find((p) => p.id === id).gen(synthCtx());
  drawRoll(id);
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
    el.innerHTML = `
      <button class="btn ghost play-btn mute" title="Mute / unmute in preview">${synth.muted.has(p.id) ? "✕" : "♪"}</button>
      <div class="ficon" style="background:${PART_COLORS[p.id]};color:#000"><span data-icon="${p.icon}"></span></div>
      <div class="meta">
        <div class="name" style="color:${PART_COLORS[p.id]}">${p.name}</div>
        <canvas class="roll" width="480" height="88"></canvas>
      </div>
      <div class="actions"><button class="btn ghost reroll" title="Re-roll just this part">🎲</button><span class="chip-slot"><button class="btn bounce" title="Save this part as MIDI">⬇ MIDI</button></span></div>`;
    renderIcons(el);
    $(".mute", el).onclick = (e) => {
      synth.muted.has(p.id) ? synth.muted.delete(p.id) : synth.muted.add(p.id);
      el.classList.toggle("muted-part", synth.muted.has(p.id));
      e.currentTarget.textContent = synth.muted.has(p.id) ? "✕" : "♪";
    };
    $(".reroll", el).onclick = () => { rollPart(p.id); $(".chip-slot", el).innerHTML = '<button class="btn bounce" title="Save this part as MIDI">⬇ MIDI</button>'; $(".bounce", el).onclick = () => bouncePart(p.id, el); };
    $(".bounce", el).onclick = () => bouncePart(p.id, el);
    list.appendChild(el);
    drawRoll(p.id);
  }
}
function drawRoll(id, progress = -1) {
  const cv = $(`.part[data-part="${id}"] .roll`);
  if (!cv) return;
  const g = cv.getContext("2d"), W = cv.width, Hh = cv.height;
  const notes = synth.parts[id] || [];
  g.fillStyle = "#070a0d"; g.fillRect(0, 0, W, Hh);
  const beats = synthBars() * 4;
  g.fillStyle = "#0e1820";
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
  if (progress >= 0) { g.fillStyle = "#ffffff"; g.fillRect(Math.floor((progress % 1) * W), 0, 2, Hh); }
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

$("#bounceEachPart").addEventListener("click", async () => {
  const btn = $("#bounceEachPart"); btn.disabled = true;
  for (const p of SYNTH_PARTS) {
    const el = $(`.part[data-part="${p.id}"]`);
    if (el && $(".bounce", el)) await bouncePart(p.id, el);
  }
  btn.disabled = false;
  toast("SYNTHS FORGED!", "Chords, bass, arp and melody saved as separate MIDI files. Drag each one from its row.");
});
$("#sRoll").addEventListener("click", rollSynth);
["#key", "#scale", "#mood", "#sBars"].forEach((s) => $(s).addEventListener("change", rollSynth));
$("#sPlay").insertAdjacentHTML("afterend", '<label class="mini" title="Play your drum pattern under the synth parts"><input type="checkbox" id="sWithDrums" /> +DRUMS</label>');

// ---------- init ----------
drumPat = genDrums(genre(), drumBars(), 0.5);
renderGrid();
rollSynth();
tabHooks.forge = () => drawAllRolls();
