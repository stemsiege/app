// SPLIT — stem splitter UI
const STEMS = [
  { id: "vocals", label: "VOCALS", icon: "mic", color: "#ff3355" },
  { id: "drums", label: "DRUMS", icon: "drum", color: "#ff7d1f" },
  { id: "bass", label: "BASS", icon: "wave", color: "#45ff8f" },
  { id: "other", label: "SYNTHS", icon: "keys", color: "#ffe03a" },
];
const MAX_SECONDS = 360;
let splitAudio = null;   // { L, R, sr, name, duration }
let splitResult = null;  // { out, peaks, sr, name }
let stemSaved = {};      // stem id -> stash entry
let playCtx = null, playSrc = null, playStem = null, playStart = 0, playOffset = 0, playRaf = 0;

const dz = $("#dropZone");
["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("over"); }));
["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove("over")));
dz.addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadSplitFile(f); });
$("#splitFile").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) loadSplitFile(f); e.target.value = ""; });
$("#vocalFocus").addEventListener("input", (e) => ($("#vfOut").textContent = e.target.value));
$("#bassCut").addEventListener("input", (e) => ($("#bcOut").textContent = e.target.value + " Hz"));

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

async function loadSplitFile(file) {
  stopStem();
  splitResult = null; stemSaved = {};
  $("#stemList").innerHTML = "";
  $("#splitFooter").classList.add("hidden");
  $("#splitSetup").classList.add("hidden");
  $("#splitProgress").classList.remove("hidden");
  $("#splitBar").style.width = "10%";
  setStatus($("#splitMsg"), "READING CARTRIDGE…");
  try {
    let ctx; try { ctx = new AudioContext({ sampleRate: 44100 }); } catch { ctx = new AudioContext(); }
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    ctx.close();
    if (buf.duration > MAX_SECONDS + 1) throw new Error(`Track is ${fmtTime(buf.duration)} — max is ${MAX_SECONDS / 60} min. Trim it first.`);
    const L = buf.getChannelData(0).slice();
    const R = (buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0)).slice();
    splitAudio = { L, R, sr: buf.sampleRate, name: file.name.replace(/\.[^.]+$/, ""), duration: buf.duration, mono: buf.numberOfChannels < 2 };
    $("#splitName").textContent = splitAudio.name;
    $("#splitDur").textContent = fmtTime(buf.duration) + (splitAudio.mono ? " · MONO" : "");
    $("#splitProgress").classList.add("hidden");
    $("#splitSetup").classList.remove("hidden");
    if (splitAudio.mono && splitMode() === "quick") toast("HEADS UP", "This file is mono, so QUICK SPLIT can't find vocals by stereo position. AI SPLIT works fine on mono.");
  } catch (err) {
    sfx("err");
    setStatus($("#splitMsg"), "CAN'T READ THAT FILE: " + err.message, "err");
  }
}

async function makeSplitWorker() {
  try {
    const src = await (await fetch("split-worker.js")).text();
    return new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
  } catch { return new Worker("split-worker.js"); }
}

async function runQuickSplit() {
  const { L, R, sr, name } = splitAudio;
  $("#splitGo").disabled = true;
  $("#splitProgress").classList.remove("hidden");
  $("#splitBar").style.width = "0%";
  setStatus($("#splitMsg"), "SPLITTING… 0%");
  const worker = await makeSplitWorker();
  const t0 = performance.now();
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === "progress") {
      $("#splitBar").style.width = Math.round(m.p * 100) + "%";
      setStatus($("#splitMsg"), `SPLITTING… ${Math.round(m.p * 100)}%`);
    } else if (m.type === "done") {
      worker.terminate();
      $("#splitGo").disabled = false;
      splitResult = { out: m.out, peaks: m.peaks, sr, name };
      setStatus($("#splitMsg"), `DONE IN ${((performance.now() - t0) / 1000).toFixed(1)}s · 4 STEMS UNLOCKED`, "ok");
      sfx("get");
      renderStems();
    } else if (m.type === "error") {
      worker.terminate();
      $("#splitGo").disabled = false;
      sfx("err");
      setStatus($("#splitMsg"), "SPLIT FAILED: " + m.message, "err");
    }
  };
  worker.onerror = (e) => { $("#splitGo").disabled = false; setStatus($("#splitMsg"), "SPLIT FAILED: " + e.message, "err"); };
  // copy so the original stays available for another pass
  const Lc = L.slice(), Rc = R.slice();
  worker.postMessage({ L: Lc, R: Rc, sr, opts: { vocalFocus: +$("#vocalFocus").value, bassCut: +$("#bassCut").value } }, [Lc.buffer, Rc.buffer]);
}

// ---------- AI SPLIT (HTDemucs, runs on this computer) ----------
// The model separates by what each instrument sounds like, so drums stay drums and
// vocals stay vocals. It is downloaded once (~170 MB) and kept for next time.
const AI_ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/ort.all.mjs";
const AI_LIB = "https://cdn.jsdelivr.net/npm/demucs-web@1.0.2/src/index.js";
const AI_MODEL = "https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx";
const AI_CACHE = "stemsiege-ai-v1";
let aiProc = null, aiLoading = null;

function splitMode() { return ($('input[name="splitMode"]:checked') || {}).value || "ai"; }
$$('input[name="splitMode"]').forEach((r) => r.addEventListener("change", () => $("#quickOpts").classList.toggle("hidden", splitMode() !== "quick")));

async function aiModelBuffer(onProg) {
  let cache = null;
  try { cache = await caches.open(AI_CACHE); const hit = await cache.match(AI_MODEL); if (hit) return await hit.arrayBuffer(); } catch {}
  const res = await fetch(AI_MODEL);
  if (!res.ok) throw new Error("model download failed (" + res.status + ")");
  const total = +res.headers.get("content-length") || 172e6;
  const reader = res.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onProg(Math.min(1, got / total), got); }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  try { if (cache) await cache.put(AI_MODEL, new Response(buf.buffer.slice(0), { headers: { "content-type": "application/octet-stream" } })); } catch {}
  return buf.buffer;
}

async function aiReady(onProg) {
  if (aiProc) return aiProc;
  if (!aiLoading) aiLoading = (async () => {
    const [ort, lib] = await Promise.all([import(AI_ORT), import(AI_LIB)]);
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency || 4) : 1;
    ort.env.webgpu = ort.env.webgpu || {}; ort.env.webgpu.powerPreference = "high-performance";
    const hasGPU = !!navigator.gpu && !!(await navigator.gpu.requestAdapter().catch(() => null));
    const proc = new lib.DemucsProcessor({
      ort,
      sessionOptions: { executionProviders: hasGPU ? ["webgpu", "wasm"] : ["wasm"], graphOptimizationLevel: "basic" },
      onProgress: (i) => aiOnProgress(i.progress),
    });
    const buf = await aiModelBuffer(onProg);
    setStatus($("#splitMsg"), "WAKING THE AI…");
    await proc.loadModel(buf);
    proc.hasGPU = hasGPU;
    return (aiProc = proc);
  })().catch((e) => { aiLoading = null; throw e; });
  return aiLoading;
}

let aiOnProgress = () => {};
async function runAiSplit() {
  const { L, R, sr, name, duration } = splitAudio;
  $("#splitGo").disabled = true;
  $("#splitProgress").classList.remove("hidden");
  $("#splitBar").style.width = "0%";
  const t0 = performance.now();
  try {
    if (sr !== 44100) throw new Error("this browser couldn't convert the track to 44.1 kHz");
    let cached = false;
    try { cached = !!(await (await caches.open(AI_CACHE)).match(AI_MODEL)); } catch {}
    setStatus($("#splitMsg"), cached ? "LOADING THE AI…" : "DOWNLOADING THE AI MODEL (ONE TIME, ~170 MB)…");
    const proc = await aiReady((p, got) => {
      $("#splitBar").style.width = Math.round(p * 30) + "%";
      setStatus($("#splitMsg"), `DOWNLOADING THE AI MODEL (ONE TIME) · ${Math.round(got / 1e6)} / 172 MB`);
    });
    const slow = proc.hasGPU ? "" : " · NO GPU, THIS TAKES A FEW MINUTES";
    aiOnProgress = (p) => {
      const pct = Math.round(p * 100);
      $("#splitBar").style.width = Math.round(30 + p * 70) + "%";
      setStatus($("#splitMsg"), `AI SPLITTING… ${pct}%${slow}`);
    };
    aiOnProgress(0);
    await new Promise((r) => setTimeout(r, 30)); // let the screen update first
    const res = await proc.separate(L.slice(), R.slice());
    const out = {}, peaks = {};
    const map = { vocals: "vocals", drums: "drums", bass: "bass", other: "other" };
    for (const [k, id] of Object.entries(map)) {
      const a = res[k].left, b = res[k].right, n = Math.min(a.length, L.length);
      const ia = new Int16Array(n), ib = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        ia[i] = Math.max(-32768, Math.min(32767, Math.round(a[i] * 32767)));
        ib[i] = Math.max(-32768, Math.min(32767, Math.round(b[i] * 32767)));
      }
      out[id] = [ia, ib];
      const B = 240, pk = new Float32Array(B), step = Math.max(1, Math.floor(n / B));
      for (let i = 0; i < B; i++) { let m = 0; for (let j = i * step, e = Math.min(n, j + step); j < e; j += 4) { const v = Math.max(Math.abs(ia[j]), Math.abs(ib[j])); if (v > m) m = v; } pk[i] = m / 32768; }
      peaks[id] = pk;
    }
    splitResult = { out, peaks, sr, name };
    $("#splitBar").style.width = "100%";
    setStatus($("#splitMsg"), `DONE IN ${((performance.now() - t0) / 1000).toFixed(0)}s · 4 AI STEMS UNLOCKED`, "ok");
    sfx("get");
    renderStems();
  } catch (err) {
    console.error(err);
    sfx("err");
    setStatus($("#splitMsg"), "AI SPLIT FAILED: " + (err && err.message || err) + ". Check your connection, or choose QUICK SPLIT.", "err");
  } finally {
    $("#splitGo").disabled = false;
  }
}

$("#splitGo").addEventListener("click", () => {
  if (!splitAudio) return;
  if (splitMode() === "quick") runQuickSplit(); else runAiSplit();
});

function renderStems() {
  const list = $("#stemList");
  list.innerHTML = "";
  for (const s of STEMS) {
    const el = document.createElement("div");
    el.className = "item stem";
    el.dataset.stem = s.id;
    el.innerHTML = `
      <button class="btn ghost play-btn" title="Preview">▶</button>
      <div class="ficon" style="background:${s.color}"><span data-icon="${s.icon}"></span></div>
      <div class="meta">
        <div class="name" style="color:${s.color}">${s.label}</div>
        <canvas class="stem-wave" width="480" height="56"></canvas>
      </div>
      <div class="actions bounce-slot"><button class="btn bounce" title="Save this stem as a WAV">⬇ WAV</button></div>`;
    renderIcons(el);
    $(".play-btn", el).onclick = () => (playStem === s.id ? stopStem() : playStemAudio(s.id, 0));
    $(".stem-wave", el).onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      playStemAudio(s.id, ((e.clientX - r.left) / r.width) * splitAudio.duration);
    };
    $(".bounce", el).onclick = () => bounceStem(s.id);
    list.appendChild(el);
    drawStemWave(s.id, 0);
  }
  $("#splitFooter").classList.remove("hidden");
}

function drawStemWave(id, progress) {
  const cv = $(`.stem[data-stem="${id}"] .stem-wave`);
  if (!cv || !splitResult) return;
  const g = cv.getContext("2d");
  const pk = splitResult.peaks[id], color = STEMS.find((s) => s.id === id).color;
  const W = cv.width, Hh = cv.height, bw = W / pk.length;
  g.fillStyle = "#000000"; g.fillRect(0, 0, W, Hh);
  const max = Math.max(0.05, ...pk);
  for (let i = 0; i < pk.length; i++) {
    const h = Math.max(2, Math.round(((pk[i] / max) * (Hh - 4)) / 4) * 4); // quantised = blocky
    g.fillStyle = i / pk.length < progress ? "#fbf7ec" : color;
    g.fillRect(Math.floor(i * bw), (Hh - h) / 2, Math.max(1, Math.floor(bw) - 1), h);
  }
}

function stemToBuffer(id) {
  const [a, b] = splitResult.out[id];
  const buf = playCtx.createBuffer(2, a.length, splitResult.sr);
  const ca = buf.getChannelData(0), cb = buf.getChannelData(1);
  for (let i = 0; i < a.length; i++) { ca[i] = a[i] / 32768; cb[i] = b[i] / 32768; }
  return buf;
}

let cachedBuf = { id: null, buf: null };
function playStemAudio(id, offset) {
  stopStem(true);
  playCtx = playCtx || new AudioContext();
  if (cachedBuf.id !== id) cachedBuf = { id, buf: stemToBuffer(id) };
  playSrc = playCtx.createBufferSource();
  playSrc.buffer = cachedBuf.buf;
  playSrc.connect(playCtx.destination);
  playSrc.start(0, offset);
  playSrc.onended = () => { if (playStem === id) stopStem(); };
  playStem = id; playStart = playCtx.currentTime; playOffset = offset;
  $$(".stem .play-btn").forEach((b) => { const on = b.closest(".stem").dataset.stem === id; b.textContent = on ? "■" : "▶"; b.classList.toggle("playing", on); });
  const tick = () => {
    if (playStem !== id) return;
    drawStemWave(id, (playOffset + playCtx.currentTime - playStart) / splitAudio.duration);
    playRaf = requestAnimationFrame(tick);
  };
  tick();
}
function stopStem(keepButtons) {
  if (playSrc) { playSrc.onended = null; try { playSrc.stop(); } catch {} playSrc = null; }
  cancelAnimationFrame(playRaf);
  const was = playStem; playStem = null;
  if (was) drawStemWave(was, 0);
  if (!keepButtons) $$(".stem .play-btn").forEach((b) => { b.textContent = "▶"; b.classList.remove("playing"); });
}

async function bounceStem(id, quiet = false) {
  if (stemSaved[id]) return stemSaved[id];
  const row = $(`.stem[data-stem="${id}"]`);
  const btn = $(".bounce", row);
  if (btn) { btn.disabled = true; btn.textContent = "…"; }
  const label = STEMS.find((s) => s.id === id).label;
  const song = safeName(splitResult.name);
  const entry = await saveToStash(encodeWav16(splitResult.out[id], splitResult.sr), `Stems/${song}`, `${song} - ${label[0] + label.slice(1).toLowerCase()}.wav`, { kind: "stem", source: splitResult.name }, { quiet });
  stemSaved[id] = entry;
  const chip = dragChip(entry);
  chip.innerHTML = '<span class="grip">⠿</span>DRAG';
  makeDraggable(chip, entry.downloadId);
  const again = document.createElement("button");
  again.className = "btn ghost"; again.textContent = "📁"; again.title = "Show the file";
  again.onclick = () => chrome.downloads.show(entry.downloadId);
  $(".bounce-slot", row).replaceChildren(chip, again);
  return entry;
}
$("#bounceAllStems").addEventListener("click", async () => {
  const btn = $("#bounceAllStems");
  btn.disabled = true;
  for (const s of STEMS) await bounceStem(s.id, true);
  btn.disabled = false;
  sfx("get");
  toast("4 STEMS BOUNCED!", `Saved to <code>${window.STEMSIEGE_MODE === "web" ? "your Downloads folder" : "Music/StemSiege/Stems"}</code>. ${window.STEMSIEGE_MODE === "web" ? "In Ableton, find them under Places → Downloads." : "Drag each one from its row or from STASH."}`);
});

if (window.STEMSIEGE_PLUGIN) {
  $("#dropZone").addEventListener("click", async (e) => {
    e.preventDefault();
    const f = await window.pickAudioFile();
    if (f) loadSplitFile(f);
  });
}
