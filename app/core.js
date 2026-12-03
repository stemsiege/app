// STEMSIEGE — core: helpers, pixel icons, navigation, HUD, toasts, sfx, saving to the stash, drag-to-DAW
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ago(ms) {
  if (!ms) return "";
  const s = (Date.now() - ms) / 1000;
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + "m ago";
  if (s < 86400) return Math.round(s / 3600) + "h ago";
  if (s < 86400 * 30) return Math.round(s / 86400) + "d ago";
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
function setStatus(el, msg, kind = "") {
  el.textContent = msg;
  el.classList.remove("err", "ok");
  if (kind) el.classList.add(kind);
}
function safeName(name, ext) {
  let base = String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim();
  if (ext) base = base.replace(new RegExp("\\." + ext + "$", "i"), "");
  base = base.slice(0, 100) || "untitled";
  return ext ? `${base}.${ext}` : base;
}

// ---------- Pixel icons (12×12 bitmaps, x = pixel) ----------
const ICONS = {
  // StemSiege logo (Torchlight): a skull wearing headphones
  skull: ["................", "................", "....hhhhhhhh....", "..hh........hh..", ".h...ssssss...h.", ".h..ssssssss..h.", "h..ssssssssss..h", "h..ssssssssss..h", "hh.ssddssddss.hh", "hh.ssdessedss.hh", "hh.ssssddssss.hh", "hh..ssssssss..hh", "....ssssssss....", ".....s.ss.s.....", "................", "................"],
  heart: ["............","............","..xx....xx..",".xxxx..xxxx.","xxxxxxxxxxxx","xxxxxxxxxxxx","xxxxxxxxxxxx",".xxxxxxxxxx.","..xxxxxxxx..","...xxxxxx...","....xxxx....",".....xx....."],
  pkeys: ["............", "............", ".xxxxxxxxxx.", ".x.xx..xx.x.", ".x.xx..xx.x.", ".x.xx..xx.x.", ".x..x..x..x.", ".x..x..x..x.", ".x..x..x..x.", ".xxxxxxxxxx.", "............", "............"],
  pwave: ["............", "............", "...xx.......", "..x..x......", "..x..x......", ".x....x.....", ".....x....x.", "......x..x..", "......x..x..", ".......xx...", "............", "............"],
  parp: ["............", "............", "........xx..", "........xx..", "......xx....", "......xx....", "....xx......", "....xx......", "..xx........", "..xx........", "............", "............"],
  pnote: ["............", "............", "...xxxxxxxx.", "...xxxxxxxx.", "...x......x.", "...x......x.", "...x......x.", "..xx.....xx.", ".xxx....xxx.", ".xx.....xx..", "............", "............"],
  castle: [".....xxx....", ".....x......", "x.x..x...x.x", "xxx.x..x.xxx", "xxxxxxxxxxxx", "xx.xxxxxx.xx", "xxxxxxxxxxxx", "xxxx....xxxx", "xxx......xxx", "xxx......xxx", "xxx......xxx", "xxx......xxx"],
  hat: [".....xx.....", "....xxx.....", "....xxxx....", "...xxxxx....", "...xx.xxx...", "..xxxxxxx...", "..xxxxxxxx..", ".xxxx.xxxx..", ".xxxxxxxxxx.", "xxxxxxxxxxxx", ".xxxxxxxxxx.", "............"],
  crate: ["............", ".xxxxxxxxxx.", ".x........x.", ".xxxxxxxxxx.", ".x.x....x.x.", ".x..x..x..x.", ".x...xx...x.", ".x...xx...x.", ".x..x..x..x.", ".x.x....x.x.", ".xxxxxxxxxx.", "............"],
  shovel: [".........xx.", "........x..x", ".........xx.", "........x...", ".......x....", "......x.....", "..xx.x......", ".xxxx.......", "xxxxxx......", "xxxxx.......", ".xxx........", "..x........."],
  sword: ["..........xx", ".........xxx", "........xxx.", ".......xxx..", "......xxx...", "..x..xxx....", "...xxxx.....", "....xx......", "...xxxx.....", "..xx..x.....", ".xx.........", "xx.........."],
  hammer: ["..xxxxxx....", ".xxxxxxxx...", ".xxxxxxxx...", "..xxxxxx....", "....xx......", "....xx......", "....xx......", "....xx......", "....xx......", "....xx......", "...xxxx.....", "...xxxx....."],
  chest: ["............", "..xxxxxxxx..", ".x........x.", "x..........x", "xxxxxxxxxxxx", "x....xx....x", "x...x..x...x", "x....xx....x", "x..........x", "x..........x", "xxxxxxxxxxxx", "............"],
  gear: [".....xx.....", "..x.xxxx.x..", ".xxxxxxxxxx.", "..xxx..xxx..", ".xxx....xxx.", "xxx......xxx", "xxx......xxx", ".xxx....xxx.", "..xxx..xxx..", ".xxxxxxxxxx.", "..x.xxxx.x..", ".....xx....."],
  cart: [".xxxxxxxxxx.", ".x........x.", ".x.xxxxxx.x.", ".x.x....x.x.", ".x.xxxxxx.x.", ".x........x.", ".x........x.", ".xxxxxxxxxx.", ".x.x.x.x.xx.", ".xxxxxxxxxx.", "............", "............"],
  note: ["......xxxxx.", "......x...x.", "......xxxxx.", "......x...x.", "......x...x.", "......x...x.", "......x...x.", "..xxx.x.xxx.", ".xxxxxx.xxxx", ".xxxxx..xxx.", "..xxx.......", "............"],
  drum: ["............", "..xxxxxxxx..", ".x........x.", ".xxxxxxxxxx.", ".x.x.x.x.xx.", ".xx.x.x.x.x.", ".x.x.x.x.xx.", ".xx.x.x.x.x.", ".xxxxxxxxxx.", "..x......x..", ".x........x.", "............"],
  mic: ["....xxxx....", "...xxxxxx...", "...xx..xx...", "...xxxxxx...", "...xx..xx...", ".x.xxxxxx.x.", ".x..xxxx..x.", "..x......x..", "...xxxxxx...", ".....xx.....", ".....xx.....", "...xxxxxx..."],
  wave: ["............", "............", "..x.........", ".x.x......x.", ".x.x.....x.x", "x...x....x.x", "x...x...x...", ".....x..x...", ".....x.x....", "......xx....", "............", "............"],
  keys: ["............", "xxxxxxxxxxxx", "xx.x.xx.x.xx", "xx.x.xx.x.xx", "xx.x.xx.x.xx", "x..........x", "x..x..x..x.x", "x..x..x..x.x", "x..x..x..x.x", "xxxxxxxxxxxx", "............", "............"],
  stairs: ["............", ".........xx.", ".........xx.", "......xx....", "......xx....", "...xx.......", "...xx.......", "xx..........", "xx..........", "............", "............", "............"],
  star: [".....xx.....", ".....xx.....", "....xxxx....", "xxxxxxxxxxxx", ".xxxxxxxxxx.", "..xxxxxxxx..", "...xxxxxx...", "..xxx..xxx..", "..xx....xx..", ".xx......xx.", "............", "............"],
  zip: ["..xxxxxxx...", "..x..x..xx..", "..x.xx..xxx.", "..x..x....x.", "..x.xx....x.", "..x..x....x.", "..x.xx....x.", "..x.xxx...x.", "..x.x.x...x.", "..x.xxx...x.", "..xxxxxxxxx.", "............"],
};
// Pixel icons: "x" (and "h") draw in the current colour; "s" = bone, "e" = blood red, "d" = hollow dark (multi-colour marks).
const ICON_FILL = { s: "var(--white)", e: "var(--hp)", d: "var(--bg)" };
function iconSvg(name) {
  const rows = ICONS[name];
  if (!rows) return "";
  const n = rows.length;
  let rects = "";
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === ".") return;
    rects += `<rect x="${x}" y="${y}" width="1" height="1"${ICON_FILL[c] ? ` fill="${ICON_FILL[c]}"` : ""}/>`;
  }));
  return `<svg viewBox="0 0 ${n} ${n}" fill="currentColor" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${rects}</svg>`;
}
function renderIcons(root = document) {
  $$("[data-icon]", root).forEach((el) => { if (!el.firstElementChild) el.innerHTML = iconSvg(el.dataset.icon); });
}

// ---------- Navigation ----------
const tabHooks = {};
function showTab(name) {
  $$("[data-tab]").forEach((x) => x.classList.toggle("active", x.dataset.tab === name));
  $$(".tab").forEach((t) => t.classList.toggle("active", t.id === "tab-" + name));
  tabHooks[name]?.();
  sfx("tab");
}
$$("[data-tab]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
$("#openFolder")?.addEventListener("click", () => window.revealRoot?.());
document.body.classList.add("full");

// ---------- SFX (8-bit blips, off by default) ----------
let sfxOn = false;
let sfxCtx = null;
function sfx(kind) {
  if (!sfxOn) return;
  try {
    sfxCtx = sfxCtx || new AudioContext();
    const seqs = { tab: [[880, 0.04]], click: [[660, 0.03]], get: [[523, 0.07], [659, 0.07], [784, 0.07], [1047, 0.14]], err: [[220, 0.1], [165, 0.16]], roll: [[392, 0.04], [523, 0.04], [440, 0.04], [587, 0.06]] };
    let t = sfxCtx.currentTime;
    for (const [f, d] of seqs[kind] || seqs.click) {
      const o = sfxCtx.createOscillator(), g = sfxCtx.createGain();
      o.type = "square"; o.frequency.value = f;
      g.gain.setValueAtTime(0.06, t); g.gain.setValueAtTime(0, t + d * 0.95);
      o.connect(g).connect(sfxCtx.destination); o.start(t); o.stop(t + d);
      t += d;
    }
  } catch {}
}

// ---------- Toasts ----------
function toast(title, body = "", extraEl = null, ms = 5000) {
  const t = document.createElement("div");
  t.className = "toast";
  t.innerHTML = `<b>${esc(title)}</b>${body ? `<div>${body}</div>` : ""}`;
  if (extraEl) t.appendChild(extraEl);
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), ms);
  return t;
}

// ---------- Library / stash ----------
let library = [];
async function loadLibrary() {
  ({ library = [] } = await chrome.storage.local.get("library"));
  updateHud();
}
async function addToLibrary(entry) {
  const { library: lib = [] } = await chrome.storage.local.get("library");
  lib.unshift(entry);
  await chrome.storage.local.set({ library: lib.slice(0, 2000) });
}
function updateHud() {
  const count = (k) => library.filter((x) => (x.kind || "loot") === k).length;
  const loot = count("loot"), stems = count("stem"), midi = count("midi");
  $("#hudLoot").textContent = loot;
  $("#hudStems").textContent = stems;
  $("#hudMidi").textContent = midi;
  const xp = loot * 25 + stems * 10 + midi * 10;
  const lvl = Math.floor(Math.sqrt(xp / 40)) + 1;
  const cur = 40 * (lvl - 1) ** 2, next = 40 * lvl ** 2;
  $("#hudLvl").textContent = "LV" + lvl;
  $("#hudXpBar em").style.width = Math.min(100, ((xp - cur) / (next - cur)) * 100) + "%";
  return lvl;
}
let lastLevel = null;
chrome.storage.onChanged.addListener((changes) => {
  if (changes.library) {
    library = changes.library.newValue || [];
    const lvl = updateHud();
    if (lastLevel && lvl > lastLevel) toast("LEVEL UP!", `You reached LV${lvl}. Keep digging.`);
    lastLevel = lvl;
    tabHooks.libraryChanged?.();
  }
});

// ---------- Drag to DAW ----------
// chrome.downloads.drag gives the OS the real file on disk, so DAWs accept it like a drag from Finder/Explorer.
const WEB_MODE = window.STEMSIEGE_MODE === "web";
function makeDraggable(el, downloadId) {
  if (WEB_MODE) {
    // Browsers can't hand a real file to a DAW, so the web version saves to Downloads instead.
    el.draggable = false;
    if (el.classList.contains("grip")) { el.remove(); return; }
    el.classList.add("saved");
    if (/DRAG/.test(el.textContent)) el.innerHTML = "✓ SAVED";
    else el.innerHTML = el.innerHTML.replace('<span class="grip">⠿</span>', "✓ ");
    el.title = "Saved to your Downloads folder. In Ableton, find it under Places → Downloads.";
    el.onclick = () => showAbletonTip(true);
    return;
  }
  el.draggable = true;
  el.ondragstart = (e) => {
    // web version: hand the browser a DownloadURL (drop onto a folder, the desktop or an app)
    const web = window.webDragData?.(downloadId);
    if (web) { e.dataTransfer.setData("DownloadURL", web); e.dataTransfer.effectAllowed = "copy"; return; }
    // desktop app / extension: start a real OS file drag
    e.preventDefault();
    chrome.downloads.drag(downloadId);
  };
}
// One-time tip (web version): add Downloads to Ableton's Places so saved files show up in Live's browser.
async function showAbletonTip(force = false) {
  if (!WEB_MODE) return;
  if (!force && (await chrome.storage.local.get("abletonTip")).abletonTip) return;
  chrome.storage.local.set({ abletonTip: 1 });
  $("#abletonTip")?.remove();
  const d = document.createElement("div");
  d.id = "abletonTip";
  d.className = "tipmodal";
  d.innerHTML = `
    <div class="tipbox panel">
      <h3>GET YOUR FILES INTO ABLETON</h3>
      <p>The web version saves everything to your <b>Downloads</b> folder (browsers can't drag files straight into a DAW). Set this up once:</p>
      <ol>
        <li>In Ableton's browser (left sidebar), scroll to <b>Places</b>.</li>
        <li>Click <b>Add Folder…</b> and choose your <b>Downloads</b> folder.</li>
        <li>Everything you save in StemSiege now appears there. Drag it onto a track.</li>
      </ol>
      <p class="muted small">Using another DAW? Most have a file browser where you can pin your Downloads folder the same way.</p>
      <button class="btn" id="tipOk">GOT IT</button>
    </div>`;
  document.body.appendChild(d);
  const close = () => d.remove();
  $("#tipOk", d).onclick = close;
  d.addEventListener("click", (e) => { if (e.target === d) close(); });
}

function dragChip(entry) {
  const c = document.createElement("span");
  c.className = "chipdrag";
  c.title = "Drag into your DAW";
  c.innerHTML = `<span class="grip">⠿</span>${esc(entry.name)}`;
  makeDraggable(c, entry.downloadId);
  return c;
}

function waitForDownload(id) {
  return new Promise((resolve, reject) => {
    const fn = (d) => {
      if (d.id !== id || !d.state) return;
      if (d.state.current === "complete") { chrome.downloads.onChanged.removeListener(fn); resolve(); }
      if (d.state.current === "interrupted") { chrome.downloads.onChanged.removeListener(fn); reject(new Error("Save interrupted")); }
    };
    chrome.downloads.onChanged.addListener(fn);
  });
}

// Save a generated file into Downloads/StemSiege/<folder>/ and add it to the stash.
async function saveToStash(blob, folder, filename, meta = {}, { quiet = false } = {}) {
  const url = URL.createObjectURL(blob);
  try {
    const downloadId = await chrome.downloads.download({ url, filename: `StemSiege/${folder}/${filename}`, conflictAction: "uniquify", saveAs: false });
    await waitForDownload(downloadId);
    const entry = { key: "gen:" + downloadId, downloadId, name: filename, addedAt: Date.now(), ...meta };
    await addToLibrary(entry);
    if (!quiet) { sfx("get"); toast("ITEM GET!", WEB_MODE ? "Saved to your Downloads folder." : "Saved to your stash. Drag it into your DAW:", dragChip(entry)); }
    if (WEB_MODE) setTimeout(() => showAbletonTip(false), 900);
    return entry;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

// ---------- WAV ----------
function encodeWav16(channels, sampleRate) {
  const nCh = channels.length, len = channels[0].length;
  const buf = new ArrayBuffer(44 + len * nCh * 2);
  const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + len * nCh * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nCh, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * nCh * 2, true); v.setUint16(32, nCh * 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, len * nCh * 2, true);
  const out = new Int16Array(buf, 44);
  for (let i = 0, j = 0; i < len; i++) for (let c = 0; c < nCh; c++) out[j++] = channels[c][i];
  return new Blob([buf], { type: "audio/wav" });
}

// ---------- Init ----------
renderIcons();
(async () => {
  const st = await chrome.storage.local.get(["sfxOn", "crtOn"]);
  sfxOn = !!st.sfxOn;
  document.body.classList.toggle("no-crt", st.crtOn === false);
  await loadLibrary();
  lastLevel = updateHud();
})();
document.addEventListener("click", (e) => { if (e.target.closest(".btn, .chip, .step")) sfx("click"); }, true);
