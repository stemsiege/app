// PACK OPENER — unzip packs inside the app, preview every sample, save & drag the ones you want
const AUDIO_RE = /\.(wav|aiff?|mp3|flac|ogg|m4a)$/i;
const MIDI_RE = /\.midi?$/i;
const DANGER_RE = /\.(exe|scr|bat|cmd|com|msi|vbs|vbe|js|jse|wsf|ps1|jar|lnk|dmg|pkg|app|apk|reg|hta|cpl|dll|sh)$/i;
const MAX_ZIP = 2 * 1024 ** 3, MAX_ENTRY = 300 * 1024 ** 2, MAX_TOTAL = 3 * 1024 ** 3;
const PAGE = 120;

let pack = null; // { name, samples: [], skipped: {danger:[], locked:0, other:0}, source }
let packShown = PAGE;
let packAudio = new Audio(), packPlaying = null, packUrl = null;
let decodeCtx = null;

// ---------- ZIP reading (no libraries: Chrome's DecompressionStream does deflate) ----------
function zipEntries(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("That doesn't look like a zip file.");
  let count = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
  if (cdOff === 0xffffffff || count === 0xffff) { // zip64
    const loc = eocd - 20;
    if (loc >= 0 && dv.getUint32(loc, true) === 0x07064b50) {
      const z = Number(dv.getBigUint64(loc + 8, true));
      count = Number(dv.getBigUint64(z + 32, true)); cdOff = Number(dv.getBigUint64(z + 48, true));
    }
  }
  const out = [];
  let p = cdOff;
  const utf8 = new TextDecoder("utf-8"), latin = new TextDecoder("latin1");
  for (let i = 0; i < count && p + 46 <= buf.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
    let csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    let lho = dv.getUint32(p + 42, true);
    const nameBytes = buf.subarray(p + 46, p + 46 + nlen);
    const name = (flags & 0x800 ? utf8 : latin).decode(nameBytes);
    if (usize === 0xffffffff || csize === 0xffffffff || lho === 0xffffffff) { // zip64 extra field
      let e = p + 46 + nlen; const eEnd = e + elen;
      while (e + 4 <= eEnd) {
        const id = dv.getUint16(e, true), sz = dv.getUint16(e + 2, true);
        if (id === 1) {
          let q = e + 4;
          if (usize === 0xffffffff) { usize = Number(dv.getBigUint64(q, true)); q += 8; }
          if (csize === 0xffffffff) { csize = Number(dv.getBigUint64(q, true)); q += 8; }
          if (lho === 0xffffffff) { lho = Number(dv.getBigUint64(q, true)); }
        }
        e += 4 + sz;
      }
    }
    out.push({ name, flags, method, csize, usize, lho, dir: name.endsWith("/") });
    p += 46 + nlen + elen + clen;
  }
  return out;
}

async function zipExtract(buf, e) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(e.lho, true) !== 0x04034b50) throw new Error("Corrupt entry");
  const start = e.lho + 30 + dv.getUint16(e.lho + 26, true) + dv.getUint16(e.lho + 28, true);
  const data = buf.subarray(start, start + e.csize);
  if (e.method === 0) return data.slice();
  if (e.method === 8) return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  throw new Error("Unsupported compression");
}

// ---------- Guessing type / BPM / key from names ----------
const TYPES = [
  ["808", /808/i], ["kick", /kick|kck|\bbd\b|bassdrum/i], ["snare", /snare|snr|\bsd\b|rimshot/i], ["clap", /clap|clp|snap/i],
  ["hat", /hat|\bhh\b|hihat|cymbal|ride|crash/i], ["perc", /perc|rim|shaker|tom|conga|bongo|tamb|cowbell|block|clave|triangle/i],
  ["vocal", /vox|vocal|acapella|acappella|chant|adlib|phrase|choir/i], ["fx", /\bfx\b|sfx|riser|impact|sweep|whoosh|noise|uplift|downlift|transition|reverse/i],
  ["bass", /bass|\bsub\b|reese/i], ["melody", /melod|keys|piano|chord|synth|pad|lead|guitar|pluck|bell|arp|string|flute|brass|organ/i],
];
function guessType(path) {
  const t = TYPES.find(([, re]) => re.test(path));
  return t ? t[0] : "other";
}
function guessBpm(name) {
  let m = name.match(/(\d{2,3})\s?bpm/i) || name.match(/bpm\s?(\d{2,3})/i);
  if (!m) m = name.match(/(?:^|[_\-\s(])(\d{2,3})(?=[_\-\s)])/);
  const v = m ? +m[1] : 0;
  return v >= 60 && v <= 200 ? v : null;
}
function guessKey(name) {
  const m = name.match(/(?:^|[_\-\s(.])([A-G](?:#|b|♯|♭)?)\s?(min(?:or)?|maj(?:or)?|m(?![a-z]))(?=$|[_\-\s).])/i) || name.match(/(?:^|[_\-\s(.])([A-G](?:#|♯))(?=$|[_\-\s).])/);
  if (!m) return null;
  const note = m[1][0].toUpperCase() + (m[1].slice(1) || "").replace("♯", "#").replace("♭", "b");
  const q = (m[2] || "").toLowerCase();
  return note + (q.startsWith("min") || q === "m" ? "m" : "");
}

// ---------- Opening ----------
async function openPackFiles(files, label, opts = {}) {
  stopPackAudio();
  const samples = [], skipped = { danger: [], locked: 0, other: 0, big: 0 };
  let total = 0;
  showPackInfo(`<b>Opening ${esc(label)}…</b>`);
  $("#packHint").classList.add("hidden");

  const addAudio = (name, path, blob) => {
    samples.push({ id: samples.length, name, path, blob, ext: name.split(".").pop().toLowerCase(), isMidi: MIDI_RE.test(name),
      type: MIDI_RE.test(name) ? "midi" : guessType(path), bpm: guessBpm(name), key: guessKey(name), duration: null, peaks: null, saved: null });
  };

  async function readZipBlob(blob, prefix, depth) {
    if (blob.size > MAX_ZIP) throw new Error("Zip is over 2 GB — unzip it on your computer and drop the folder instead.");
    const buf = new Uint8Array(await blob.arrayBuffer());
    const entries = zipEntries(buf);
    let i = 0;
    for (const e of entries) {
      i++;
      if (i % 25 === 0) showPackInfo(`<b>Opening ${esc(label)}…</b> ${i}/${entries.length} files checked`);
      if (e.dir) continue;
      const base = e.name.split("/").pop();
      if (!base || base.startsWith("._") || e.name.includes("__MACOSX/") || base.startsWith(".")) continue;
      if (DANGER_RE.test(base)) { skipped.danger.push(prefix + e.name); continue; }
      const isAudio = AUDIO_RE.test(base) || MIDI_RE.test(base), isZip = /\.zip$/i.test(base);
      if (!isAudio && !isZip) { skipped.other++; continue; }
      if (e.flags & 1) { skipped.locked++; continue; }
      if (e.usize > MAX_ENTRY) { skipped.big++; continue; }
      total += e.usize;
      if (total > MAX_TOTAL) throw new Error("Pack expands to over 3 GB — that's too big to open safely here.");
      let data;
      try { data = await zipExtract(buf, e); } catch { skipped.other++; continue; }
      if (isZip) { if (depth < 2) await readZipBlob(new Blob([data]), prefix + e.name.replace(/\.zip$/i, "") + "/", depth + 1); continue; }
      addAudio(base, prefix + e.name, new Blob([data]));
    }
  }

  try {
    for (const f of files) {
      const rel = f.webkitRelativePath || f.relPath || f.name;
      if (/\.zip$/i.test(f.name)) await readZipBlob(f, files.length > 1 ? f.name.replace(/\.zip$/i, "") + "/" : "", 0);
      else if (DANGER_RE.test(f.name)) skipped.danger.push(rel);
      else if (AUDIO_RE.test(f.name) || MIDI_RE.test(f.name)) addAudio(f.name, rel, f);
      else if (/\.(rar|7z)$/i.test(f.name)) throw new Error("RAR and 7z can't be opened here. Unzip it on your computer, then drop the folder.");
      else skipped.other++;
    }
  } catch (err) {
    sfx("err");
    showPackInfo(`<b class="bad">Couldn't open it:</b> ${esc(err.message)}`);
    return;
  }

  const source = await guessPackSource();
  if (opts.source) { source.options = [opts.source, ...source.options.filter((o) => o.url !== opts.source.url)]; source.chosen = source.options[0]; }
  pack = { name: label.replace(/\.zip$/i, ""), samples, skipped, source };
  packShown = PAGE;
  if (!samples.length) {
    showPackInfo(`<b class="bad">No audio found in ${esc(label)}.</b>${dangerNote(skipped)}`);
    $("#packTools").classList.add("hidden"); $("#packList").innerHTML = "";
    return;
  }
  sfx("get");
  window.gainXP?.("pack", { label: "PACK OPENED" });
  renderPackInfo();
  renderTypeChips();
  $("#packTools").classList.remove("hidden");
  renderPackList();
  decodeQueue();
}

function dangerNote(sk) {
  if (!sk.danger.length) return "";
  return `<div class="warnline">⚠ This pack contained ${sk.danger.length} program/script file${sk.danger.length > 1 ? "s" : ""} (${esc(sk.danger.slice(0, 3).map((n) => n.split("/").pop()).join(", "))}${sk.danger.length > 3 ? "…" : ""}). They were <b>not</b> extracted. Sample packs never need programs, so this is a classic malware trick: delete the original zip and don't run anything from it.</div>`;
}

async function guessPackSource() {
  const { discoverClicks = [] } = await chrome.storage.local.get("discoverClicks");
  const recent = discoverClicks.filter((c) => Date.now() - c.at < 6 * 3600 * 1000);
  const seen = new Set(), list = [];
  for (const c of recent.reverse()) if (!seen.has(c.url)) { seen.add(c.url); list.push(c); }
  return { options: list.slice(0, 8), chosen: list[0] || null };
}

function showPackInfo(html) { const el = $("#packInfo"); el.classList.remove("hidden"); el.innerHTML = html; }
function renderPackInfo() {
  const { samples, skipped, source } = pack;
  const sk = [];
  if (skipped.locked) sk.push(`${skipped.locked} password-locked`);
  if (skipped.big) sk.push(`${skipped.big} too large`);
  if (skipped.other) sk.push(`${skipped.other} non-audio`);
  const opts = source.options.map((o, i) => `<option value="${i}" ${source.chosen === o ? "selected" : ""}>${esc(o.title.slice(0, 70))}</option>`).join("");
  showPackInfo(`
    <div class="pack-head"><span data-icon="chest"></span><div><div class="pack-name">${esc(pack.name)}</div>
    <div class="sub">${samples.length} sample${samples.length > 1 ? "s" : ""}${sk.length ? " · skipped " + sk.join(", ") : ""}</div></div></div>
    ${opts ? `<label class="field">Where's this pack from?
      <select id="packSource"><option value="">Not sure / somewhere else</option>${opts}</select>
    </label>
    <div id="packLicence" class="badges"></div>` : ""}
    ${dangerNote(skipped)}`);
  renderIcons($("#packInfo"));
  const upd = () => {
    const v = $("#packSource").value;
    pack.source.chosen = v === "" ? null : pack.source.options[+v];
    const lbl = pack.source.chosen?.licenceLabel || "Licence unknown";
    $("#packLicence").innerHTML = `<span class="badge ${/royalty/i.test(lbl) ? "cc0" : /non-commercial|uncleared/i.test(lbl) ? "nc" : "by"}">${esc(lbl)}</span>`;
  };
  if ($("#packSource")) { $("#packSource").addEventListener("change", upd); upd(); }
}

let packTypeFilter = "";
function renderTypeChips() {
  const counts = {};
  pack.samples.forEach((s) => (counts[s.type] = (counts[s.type] || 0) + 1));
  const order = ["kick", "808", "snare", "clap", "hat", "perc", "bass", "melody", "vocal", "fx", "midi", "other"].filter((t) => counts[t]);
  packTypeFilter = "";
  $("#packTypes").innerHTML = `<button class="chip on" data-t="">ALL ${pack.samples.length}</button>` + order.map((t) => `<button class="chip" data-t="${t}">${t.toUpperCase()} ${counts[t]}</button>`).join("");
  $$("#packTypes .chip").forEach((c) => c.addEventListener("click", () => {
    $$("#packTypes .chip").forEach((x) => x.classList.toggle("on", x === c));
    packTypeFilter = c.dataset.t; packShown = PAGE; renderPackList();
  }));
}

function filteredSamples() {
  const q = $("#packFilter").value.trim().toLowerCase();
  return pack.samples.filter((s) => (!packTypeFilter || s.type === packTypeFilter) && (!q || s.path.toLowerCase().includes(q)));
}

function renderPackList() {
  const list = $("#packList");
  const items = filteredSamples();
  list.innerHTML = "";
  items.slice(0, packShown).forEach((s) => list.appendChild(sampleRow(s)));
  $("#packMore").classList.toggle("hidden", items.length <= packShown);
  setStatus($("#packStatus"), `${items.length} shown · click ▶ to preview, SAVE to make it draggable`);
}

const TYPE_COLORS = { kick: "#ff7d1f", "808": "#ff6a2a", snare: "#ffe03a", clap: "#ffe03a", hat: "#45ff8f", perc: "#45ff8f", bass: "#ff6a2a", melody: "#ff3355", vocal: "#f28aa0", fx: "#c49bff", midi: "#fbf7ec", other: "#b9b5a3" };
function sampleRow(s) {
  const el = document.createElement("div");
  el.className = "item sample";
  el.dataset.sid = s.id;
  const folder = s.path.split("/").slice(0, -1).join(" / ");
  const meta = [s.duration != null ? fmtDur(s.duration) : "", s.bpm ? s.bpm + " BPM" : "", s.key || "", folder].filter(Boolean).join(" · ");
  el.innerHTML = `
    <button class="btn ghost play-btn" ${s.isMidi ? "disabled title='MIDI: drag it into your DAW to hear it'" : "title='Preview'"}>${packPlaying === s.id ? "■" : "▶"}</button>
    <span class="type-tag" style="color:${TYPE_COLORS[s.type]}">${s.type.toUpperCase()}</span>
    <div class="meta">
      <div class="name" title="${esc(s.path)}">${esc(s.name)}</div>
      <canvas class="mini-wave" width="300" height="24"></canvas>
      <div class="sub">${esc(meta)}</div>
    </div>
    <div class="actions save-slot"></div>`;
  const slot = $(".save-slot", el);
  if (s.saved) slot.appendChild(compactChip(s.saved));
  else { const b = document.createElement("button"); b.className = "btn save"; b.textContent = "SAVE"; b.onclick = () => saveSample(s); slot.appendChild(b); }
  $(".play-btn", el).onclick = () => togglePackPlay(s);
  drawMiniWave(el, s);
  return el;
}
function compactChip(entry) { const c = dragChip(entry); c.innerHTML = '<span class="grip">⠿</span>DRAG'; c.title = "Drag " + entry.name + " into your DAW"; makeDraggable(c, entry.downloadId); return c; }
const fmtDur = (d) => (d < 10 ? d.toFixed(2) + "s" : `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, "0")}`);

function drawMiniWave(el, s, progress = -1) {
  const cv = $(".mini-wave", el); if (!cv) return;
  const g = cv.getContext("2d"), W = cv.width, H = cv.height;
  g.fillStyle = "#000000"; g.fillRect(0, 0, W, H);
  if (!s.peaks) { g.fillStyle = "#1c1e1a"; for (let x = 0; x < W; x += 4) g.fillRect(x, H / 2 - 1, 3, 2); return; }
  const n = s.peaks.length, bw = W / n, col = TYPE_COLORS[s.type];
  for (let i = 0; i < n; i++) {
    const h = Math.max(2, Math.round((s.peaks[i] * (H - 2)) / 2) * 2);
    g.fillStyle = progress >= 0 && i / n < progress ? "#fbf7ec" : col;
    g.fillRect(Math.floor(i * bw), (H - h) / 2, Math.max(1, Math.ceil(bw) - 1), h);
  }
}

// decode a few at a time for waveforms + durations
let decoding = false;
async function decodeQueue() {
  if (decoding) return;
  decoding = true;
  decodeCtx = decodeCtx || new OfflineAudioContext(1, 1, 44100);
  const current = pack;
  const todo = current.samples.filter((s) => !s.isMidi && !s.peaks && s.blob.size < 40 * 1024 ** 2);
  const worker = async () => {
    while (todo.length && pack === current) {
      const s = todo.shift();
      try {
        const ab = await decodeCtx.decodeAudioData(await s.blob.arrayBuffer());
        s.duration = ab.duration;
        const ch = ab.getChannelData(0), N = 60, step = Math.max(1, Math.floor(ch.length / N));
        const pk = new Float32Array(N);
        for (let i = 0; i < N; i++) { let m = 0; for (let j = i * step, e = Math.min(ch.length, j + step); j < e; j += 8) { const v = Math.abs(ch[j]); if (v > m) m = v; } pk[i] = m; }
        const max = Math.max(0.01, ...pk); s.peaks = pk.map((v) => v / max);
        if (!/loop/i.test(s.path) && s.type === "other" && s.duration < 2) s.type = "other";
        const row = $(`.sample[data-sid="${s.id}"]`);
        if (row) {
          drawMiniWave(row, s);
          const folder = s.path.split("/").slice(0, -1).join(" / ");
          $(".sub", row).textContent = [fmtDur(s.duration), s.bpm ? s.bpm + " BPM" : "", s.key || "", folder].filter(Boolean).join(" · ");
        }
      } catch { s.peaks = new Float32Array(0); }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  decoding = false;
}

function togglePackPlay(s) {
  if (packPlaying === s.id) { stopPackAudio(); return; }
  stopPackAudio();
  packUrl = URL.createObjectURL(s.blob);
  packAudio.src = packUrl;
  packAudio.play().catch(() => {});
  packPlaying = s.id;
  const row = $(`.sample[data-sid="${s.id}"]`);
  if (row) { $(".play-btn", row).textContent = "■"; $(".play-btn", row).classList.add("playing"); }
}
function stopPackAudio() {
  packAudio.pause();
  if (packUrl) { URL.revokeObjectURL(packUrl); packUrl = null; }
  const was = packPlaying; packPlaying = null;
  const row = was != null && $(`.sample[data-sid="${was}"]`);
  if (row) { $(".play-btn", row).textContent = "▶"; $(".play-btn", row).classList.remove("playing"); const s = pack?.samples[was]; if (s) drawMiniWave(row, s); }
}
packAudio.addEventListener("ended", stopPackAudio);
packAudio.addEventListener("timeupdate", () => {
  if (packPlaying == null || !packAudio.duration) return;
  const row = $(`.sample[data-sid="${packPlaying}"]`);
  if (row) drawMiniWave(row, pack.samples[packPlaying], packAudio.currentTime / packAudio.duration);
});

function sourceMeta() {
  const c = pack.source.chosen;
  return { kind: "loot", source: c ? c.sourceName : "Pack Opener", packTitle: c ? c.title : pack.name, postUrl: c ? c.url : null, licenceLabel: c ? c.licenceLabel : "Licence unknown" };
}
async function saveSample(s, quiet = false) {
  if (s.saved) return s.saved;
  const row = $(`.sample[data-sid="${s.id}"]`);
  const btn = row && $(".save", row);
  if (btn) { btn.disabled = true; btn.textContent = "…"; }
  const folder = "Packs/" + safeName(pack.name);
  const sub = s.path.split("/").slice(0, -1).map((p) => safeName(p)).filter(Boolean).slice(-2).join("/");
  s.saved = await saveToStash(s.blob, sub ? `${folder}/${sub}` : folder, safeName(s.name), sourceMeta(), { quiet: true });
  if (row) $(".save-slot", row).replaceChildren(compactChip(s.saved));
  if (!quiet) sfx("get");
  return s.saved;
}

$("#packSaveAll").addEventListener("click", async () => {
  const items = filteredSamples().filter((s) => !s.saved);
  if (!items.length) { toast("ALL SAVED", "Everything shown is already in your stash."); return; }
  
  const btn = $("#packSaveAll"); btn.disabled = true;
  let n = 0;
  for (const s of items) { await saveSample(s, true); n++; btn.textContent = `${n}/${items.length}`; }
  btn.disabled = false; btn.textContent = "SAVE ALL";
  sfx("get");
  toast("PACK LOOTED!", `${n} samples saved to <code>${window.STEMSIEGE_MODE === 'web' ? 'your Downloads folder' : 'Music/StemSiege/Packs'}</code> and added to STASH.`);
});
$("#packFilter").addEventListener("input", () => { packShown = PAGE; renderPackList(); });
$("#packMore").addEventListener("click", () => { packShown += PAGE; renderPackList(); });

// ---------- Inputs: drop zone, zip picker, folder picker ----------
const pd = $("#packDrop");
["dragenter", "dragover"].forEach((ev) => pd.addEventListener(ev, (e) => { e.preventDefault(); pd.classList.add("over"); }));
["dragleave", "drop"].forEach((ev) => pd.addEventListener(ev, () => pd.classList.remove("over")));
pd.addEventListener("drop", async (e) => {
  e.preventDefault();
  const items = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  const files = [];
  const walk = (entry, path) => new Promise((res) => {
    if (entry.isFile) entry.file((f) => { f.relPath = path + f.name; files.push(f); res(); }, () => res());
    else if (entry.isDirectory) {
      const reader = entry.createReader(), all = [];
      const readAll = () => reader.readEntries(async (ents) => {
        if (ents.length) { all.push(...ents); readAll(); }
        else { for (const en of all) await walk(en, path + entry.name + "/"); res(); }
      }, () => res());
      readAll();
    } else res();
  });
  for (const it of items) await walk(it, "");
  if (files.length) openPackFiles(files, items.length === 1 ? items[0].name : `${files.length} files`);
});
$("#packFile").addEventListener("change", (e) => { const f = [...e.target.files]; if (f.length) openPackFiles(f, f.length === 1 ? f[0].name : `${f.length} files`); e.target.value = ""; });
$("#packFolderBtn").addEventListener("click", () => $("#packFolder").click());
$("#packFolder").addEventListener("change", (e) => {
  const f = [...e.target.files];
  if (f.length) openPackFiles(f, (f[0].webkitRelativePath || "").split("/")[0] || "Folder");
  e.target.value = "";
});

// Open a zip that's already in STASH (needs "Allow access to file URLs" for the extension)
async function openStashZip(downloadId, source = null) {
  if (window.STEMSIEGE_MODE === "web") { toast("OPEN IT IN DIG", "Drop the zip from your Downloads folder onto DIG → OPEN A PACK."); return; }
  const [d] = await chrome.downloads.search({ id: downloadId });
  if (!d) return;
  const file = await window.fileFromPath(d.filename);
  if (!file) { toast("FILE NOT FOUND", "It may have been moved or deleted from Music/StemSiege."); return; }
  showTab("dig");
  openPackFiles([file], file.name, source ? { source } : {});
}


// Native pickers (file dialogs can't open from inside a plugin web view)
if (window.STEMSIEGE_PLUGIN) {
  $("#packDrop").addEventListener("click", async (e) => {
    e.preventDefault();
    const files = await window.pickPackFiles();
    if (files.length) openPackFiles(files, files.length === 1 ? files[0].name : `${files.length} files`);
  });
  $("#packFolderBtn").replaceWith($("#packFolderBtn").cloneNode(true));
  $("#packFolderBtn").addEventListener("click", async () => {
    showPackInfo("<b>Reading folder…</b>");
    const files = await window.pickFolder();
    if (files.length) openPackFiles(files, (files[0].relPath || "").split("/")[0] || "Folder");
    else $("#packInfo").classList.add("hidden");
  });
}

// ---------- Files from the native drop bar ----------
window.onNativeFiles = async ({ files = [], label = "" }) => {
  if (!files.length) return;
  showPackInfo(`<b>Reading ${esc(label)}…</b>`);
  const loaded = [];
  for (const info of files) { const f = await window.fetchLocal(info); if (info.relPath && info.relPath !== info.name) f.relPath = info.relPath; loaded.push(f); }
  const single = loaded.length === 1 ? loaded[0] : null;
  // a single audio file while SPLIT is open → split it; anything else → open as a pack
  if (single && $("#tab-split").classList.contains("active") && AUDIO_RE.test(single.name)) {
    $("#packInfo").classList.add("hidden");
    loadSplitFile(single);
    return;
  }
  showTab("dig");
  openPackFiles(loaded, label || (single ? single.name : `${loaded.length} files`));
};

// ---------- Recent downloads (~/Downloads zips) ----------
// After you download a pack from SEARCH ONLINE, StemSiege focuses on that pack only:
// your other downloads are hidden until you ask for them.
window.packFocus = null;
let recentExpanded = false;
window.setPackFocus = (info) => {
  window.packFocus = info ? { ...info, at: Date.now() } : null;
  renderRecent();
  document.dispatchEvent(new CustomEvent("packfocus"));
};
window.clearPackFocus = () => window.setPackFocus(null);

async function renderRecent() {
  // OPEN A PACK no longer lists your Downloads folder (that's MY DOWNLOADS' job).
  if (!$("#recentBox")) return;
  const list = $("#recentList");
  if (!window.listRecentZips) { $("#recentBox").classList.add("hidden"); return; }
  let zips = [];
  try { zips = (await window.listRecentZips()) || []; } catch { zips = []; }
  const focus = window.packFocus;
  $("#recentBox h3 .rtitle").textContent = focus ? "YOUR NEW PACK" : recentExpanded ? "RECENT DOWNLOADS" : "LATEST DOWNLOAD";
  if (focus) {
    const others = zips.filter((z) => z.path !== focus.path).length;
    zips = [zips.find((z) => z.path === focus.path) || focus];
    list.innerHTML = "";
    const note = document.createElement("div");
    note.className = "focus-note";
    note.innerHTML = `<span class="muted small">Showing the pack you just downloaded.</span>${others ? `<button class="btn ghost">SHOW MY OTHER DOWNLOADS (${others})</button>` : ""}`;
    $(".btn", note)?.addEventListener("click", () => window.clearPackFocus());
    list.appendChild(note);
  } else {
    if (!zips.length) { list.innerHTML = '<div class="muted small">No .zip files in your Downloads folder yet.</div>'; return; }
    list.innerHTML = "";
  }
  const total = zips.length;
  zips.slice(0, focus ? 1 : recentExpanded ? 12 : 1).forEach((z) => {
    const row = document.createElement("div");
    row.className = "recent-row" + (focus ? " focus" : "");
    row.innerHTML = `<span data-icon="zip"></span><div class="meta"><div class="name" title="${esc(z.name)}">${esc(z.name)}</div><div class="sub">${(z.size / 1048576).toFixed(1)} MB · ${ago(z.modified)}</div></div><button class="btn">OPEN</button>`;
    renderIcons(row);
    const btn = $(".btn", row);
    btn.onclick = async () => {
      btn.textContent = "…";
      const f = await window.fetchLocal(z);
      btn.textContent = "OPEN";
      openPackFiles([f], z.name);
      window.addRecentPack?.({ name: z.name, path: z.path, size: z.size, source: "Downloads" });
      $("#packInfo").scrollIntoView({ behavior: "smooth", block: "start" });
    };
    list.appendChild(row);
  });
  if (!focus && total > 1) {
    const more = document.createElement("button");
    more.className = "linkish recent-more";
    more.textContent = recentExpanded ? "SHOW JUST THE LATEST" : `SHOW ${Math.min(total, 12) - 1} MORE`;
    more.onclick = () => { recentExpanded = !recentExpanded; renderRecent(); };
    list.appendChild(more);
  }
}
$("#recentRefresh")?.addEventListener("click", renderRecent);
tabHooks.dig = renderRecent;
window.__nativeReady?.then(renderRecent);
