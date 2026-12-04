// StemSiege desktop app (Electron) — Windows, macOS, Linux
// The window shows the same 8-bit UI as the web version. This file gives it what a browser can't:
// saving into ~/Music/StemSiege, real file drag-and-drop into DAWs, Finder/Explorer reveal,
// native file pickers and a list of recently downloaded zips.
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, nativeImage } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");

protocol.registerSchemesAsPrivileged([
  { scheme: "stemsiege", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

const APP_DIR = path.join(__dirname, "app");
const AUDIO_EXT = /\.(wav|aiff?|mp3|flac|ogg|m4a|midi?)$/i;
const MIME = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png",
  ".gif": "image/gif", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".json": "application/json", ".txt": "text/plain",
};

let win = null;
const tokens = new Map(); // token -> absolute file path (served at stemsiege://app/local/<token>)
const saves = new Map();  // chunked saves in progress: id -> { fd, target }

const rootDir = () => { const d = path.join(app.getPath("music"), "StemSiege"); fs.mkdirSync(d, { recursive: true }); return d; };
const downloadsDir = () => app.getPath("downloads");

function describe(file, relPath) {
  const st = fs.statSync(file);
  const token = crypto.randomUUID();
  tokens.set(token, file);
  return { token, name: path.basename(file), relPath: relPath || path.basename(file), path: file, size: st.size, modified: st.mtimeMs };
}

function walkAudio(dir, base, out = [], limit = 5000) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (out.length >= limit) break;
    if (ent.name.startsWith(".") || ent.name === "__MACOSX") continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkAudio(full, base, out, limit);
    else if (AUDIO_EXT.test(ent.name)) out.push(describe(full, path.basename(base) + "/" + path.relative(base, full).split(path.sep).join("/")));
  }
  return out;
}

function nonexistent(target) {
  if (!fs.existsSync(target)) return target;
  const dir = path.dirname(target), ext = path.extname(target), stem = path.basename(target, ext);
  for (let i = 2; i < 10000; i++) {
    const t = path.join(dir, `${stem} (${i})${ext}`);
    if (!fs.existsSync(t)) return t;
  }
  return target;
}

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 540, height: 920, minWidth: 400, minHeight: 600,
    backgroundColor: "#000000", title: "StemSiege",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  win.loadURL("stemsiege://app/app.html");
  // links open in the normal browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("stemsiege://")) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
}

app.whenReady().then(() => {
  protocol.handle("stemsiege", async (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p.startsWith("/local/")) {
      const file = tokens.get(p.slice("/local/".length));
      if (!file || !fs.existsSync(file)) return new Response("Not found", { status: 404 });
      return net.fetch(pathToFileURL(file).toString());
    }
    if (p === "/" || p === "") p = "/app.html";
    const file = path.normalize(path.join(APP_DIR, p));
    if (!file.startsWith(APP_DIR) || !fs.existsSync(file)) return new Response("Not found", { status: 404 });
    return new Response(fs.readFileSync(file), { headers: { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" } });
  });
  createWindow();
  // While developing (npm start), reload the window whenever a file in app/ changes
  if (!app.isPackaged) {
    let t = 0;
    try {
      fs.watch(APP_DIR, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => win && win.webContents.reloadIgnoringCache(), 300); });
    } catch {}
  }
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

// ---------- native functions for the UI (same names as the UI's platform layer expects) ----------
const handle = (name, fn) => ipcMain.handle(name, async (_e, ...args) => fn(...args));

handle("chooseFiles", async (kind = "pack") => {
  const audio = kind === "audio";
  const res = await dialog.showOpenDialog(win, {
    title: audio ? "Choose a track to split" : "Choose a sample pack (.zip) or samples",
    defaultPath: downloadsDir(),
    properties: audio ? ["openFile"] : ["openFile", "multiSelections"],
    filters: audio ? [{ name: "Audio", extensions: ["wav", "aif", "aiff", "mp3", "flac", "ogg", "m4a"] }]
                   : [{ name: "Sample packs & audio", extensions: ["zip", "wav", "aif", "aiff", "mp3", "flac", "ogg", "m4a", "mid", "midi"] }],
  });
  return res.canceled ? [] : res.filePaths.map((f) => describe(f));
});

handle("chooseFolder", async () => {
  const res = await dialog.showOpenDialog(win, { title: "Choose a folder of samples", defaultPath: downloadsDir(), properties: ["openDirectory"] });
  if (res.canceled || !res.filePaths[0]) return [];
  return walkAudio(res.filePaths[0], res.filePaths[0]).sort((a, b) => a.relPath.localeCompare(b.relPath));
});

handle("tokenForPath", async (p) => (p && fs.existsSync(p) ? describe(p) : null));

handle("saveBegin", async (rel = "untitled.bin") => {
  rel = String(rel).replace(/\\/g, "/").replace(/[:*?"<>|]/g, "_").split("/").filter((s) => s && s !== ".." && s !== ".").join("/");
  const target = nonexistent(path.join(rootDir(), rel));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const id = crypto.randomUUID();
  saves.set(id, { fd: fs.openSync(target, "w"), target });
  return id;
});
handle("saveChunk", async (id, b64) => {
  const s = saves.get(id);
  if (!s) return false;
  fs.writeSync(s.fd, Buffer.from(b64, "base64"));
  return true;
});
handle("saveEnd", async (id) => {
  const s = saves.get(id);
  if (!s) return null;
  fs.closeSync(s.fd);
  saves.delete(id);
  return s.target;
});

handle("reveal", async (p) => { if (p && fs.existsSync(p)) shell.showItemInFolder(p); else shell.openPath(rootDir()); return true; });
handle("openUrl", async (u) => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); return true; });
handle("fileExists", async (p) => !!p && fs.existsSync(p));

const stateFile = () => path.join(rootDir(), ".stemsiege.json");
handle("loadState", async () => { try { return fs.readFileSync(stateFile(), "utf8"); } catch { return "{}"; } });
handle("saveState", async (txt) => { fs.writeFileSync(stateFile(), String(txt)); return true; });

handle("listRecentZips", async () => {
  const dir = downloadsDir();
  let files = [];
  try { files = fs.readdirSync(dir).filter((n) => /\.zip$/i.test(n)).map((n) => path.join(dir, n)); } catch { return []; }
  return files.map((f) => ({ f, t: fs.statSync(f).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, 20).map(({ f }) => describe(f));
});

// Real OS-level file drag — this is what lets you drop samples straight into Ableton, Logic, FL…
const dragIcon = () => nativeImage.createFromPath(path.join(__dirname, "build", "drag.png"));
ipcMain.on("startDrag", (e, paths) => {
  const files = [].concat(paths || []).filter((p) => p && fs.existsSync(p));
  if (!files.length) return;
  e.sender.startDrag({ file: files[0], files, icon: dragIcon() });
});

// ---------- GRAB: find + download a pack from a search result ----------
const { makeGrabber } = require("./grab.js");
const grabber = makeGrabber({ fetch: (url, opts) => net.fetch(url, opts) });
const grabbed = new Map(); // id -> link found by grabFind
handle("grabFind", async (pageUrl) => {
  if (!/^https?:\/\//i.test(pageUrl)) return { error: "Not a web link." };
  try {
    const { links, pack } = await grabber.inspect(pageUrl);
    return { pack, links: links.map((l) => { const id = crypto.randomUUID(); grabbed.set(id, l); return { id, kind: l.kind, label: l.label }; }) };
  } catch (e) { return { error: e.message || String(e) }; }
});
handle("grabDownload", async (id) => {
  const link = grabbed.get(id);
  if (!link) return { error: "That link expired, search again." };
  try {
    let last = 0;
    const file = await grabber.download(link, path.join(rootDir(), "Packs"), {
      fs, path,
      onProgress: (got, total) => { const now = Date.now(); if (now - last > 250) { last = now; win?.webContents.send("grabProgress", { id, got, total }); } },
    });
    return { file: describe(file) };
  } catch (e) { return { error: e.message || String(e) }; }
});

// ---------- Updates: ⚙ → CHECK FOR UPDATES ----------
// Reads the latest public GitHub Release, and if it's newer, downloads the right installer
// for this computer to Downloads and opens it. (Unsigned apps can't replace themselves on macOS,
// so the person finishes by dragging StemSiege into Applications / running the installer.)
const RELEASES_API = "https://api.github.com/repos/stemsiege/app/releases/latest";
let updateAsset = null;

function newerVersion(a, b) {
  const pa = String(a).replace(/^v/, "").split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, "").split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}
function pickAsset(assets) {
  const by = (re) => assets.find((a) => re.test(a.name));
  if (process.platform === "darwin") return process.arch === "arm64" ? by(/arm64.*\.dmg$/i) || by(/\.dmg$/i) : assets.find((a) => /\.dmg$/i.test(a.name) && !/arm64/i.test(a.name)) || by(/\.dmg$/i);
  if (process.platform === "win32") return by(/\.exe$/i);
  return by(/\.AppImage$/i) || by(/\.deb$/i);
}

// SOUNDS tab: talk to Freesound from here (no browser CORS limits). Only Freesound addresses are allowed.
handle("freesound", async (url) => {
  let u;
  try { u = new URL(url); } catch { return { error: "Bad address." }; }
  const api = u.hostname === "freesound.org" && u.pathname.startsWith("/apiv2/");
  const cdn = /(^|\.)freesound\.org$/.test(u.hostname) && !api;
  if (u.protocol !== "https:" || (!api && !cdn)) return { error: "Only Freesound addresses are allowed." };
  try {
    const r = await net.fetch(u.toString(), { headers: { "user-agent": "StemSiege/" + app.getVersion() } });
    if (!r.ok) return { error: "Freesound answered " + r.status, status: r.status };
    return api ? { json: await r.json() } : { buf: await r.arrayBuffer() };
  } catch (e) { return { error: e.message || String(e) }; }
});

handle("appVersion", async () => app.getVersion());
handle("checkUpdate", async () => {
  const current = app.getVersion();
  try {
    const r = await net.fetch(RELEASES_API, { headers: { accept: "application/vnd.github+json", "user-agent": "StemSiege/" + current } });
    if (r.status === 404) return { current, latest: null, newer: false };
    if (!r.ok) return { current, error: `GitHub answered ${r.status}` };
    const rel = await r.json();
    const latest = String(rel.tag_name || "").replace(/^v/, "");
    const asset = pickAsset(rel.assets || []);
    updateAsset = asset ? { url: asset.browser_download_url, name: asset.name, size: asset.size } : null;
    return {
      current, latest, newer: newerVersion(latest, current),
      notes: String(rel.body || "").slice(0, 2000), page: rel.html_url,
      asset: updateAsset ? { name: updateAsset.name, size: updateAsset.size } : null,
    };
  } catch (e) { return { current, error: e.message || String(e) }; }
});
handle("downloadUpdate", async () => {
  const a = updateAsset;
  if (!a || !/^https:\/\/github\.com\/stemsiege\/app\/releases\/download\//.test(a.url)) return { error: "Check for updates first." };
  try {
    const res = await net.fetch(a.url, { redirect: "follow" });
    if (!res.ok) return { error: `Download answered ${res.status}` };
    const total = +res.headers.get("content-length") || a.size || 0;
    let target = path.join(downloadsDir(), a.name.replace(/[\\/:*?"<>|]/g, "_"));
    target = nonexistent(target);
    const part = target + ".part";
    const fd = fs.openSync(part, "w");
    let got = 0, last = 0;
    try {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        fs.writeSync(fd, Buffer.from(value));
        got += value.length;
        const now = Date.now();
        if (now - last > 250) { last = now; win?.webContents.send("updateProgress", { got, total }); }
      }
    } finally { fs.closeSync(fd); }
    if (a.size && got !== a.size) { try { fs.unlinkSync(part); } catch {} return { error: "The download was incomplete. Try again." }; }
    fs.renameSync(part, target);
    await shell.openPath(target); // opens the .dmg / runs the installer
    return { file: target };
  } catch (e) { return { error: e.message || String(e) }; }
});

// ---------- SEARCH ONLINE in the desktop app ----------
// Google's search box won't run on the app's private stemsiege:// address, so searches run in a
// hidden window showing StemSiege's own https page. It only appears if Google wants a robot tick.
const BRIDGE_URL = "https://stemsiege.github.io/app/search-bridge.html";
let bridge = null, bridgeLoading = null;
function getBridge(cx) {
  if (bridge && !bridge.isDestroyed()) return bridgeLoading;
  bridge = new BrowserWindow({
    width: 560, height: 680, show: false, title: "StemSiege · Google check", parent: win || undefined,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  bridge.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  bridge.on("page-title-updated", (e, title) => {
    e.preventDefault();
    if (title === "ROBOT") { bridge.show(); bridge.focus(); win?.webContents.send("cseRobot", { on: true }); }
    if (title === "OK" && bridge.isVisible()) { bridge.hide(); win?.webContents.send("cseRobot", { on: false }); }
  });
  bridge.on("close", (e) => { if (!app.isQuitting && win && !win.isDestroyed()) { e.preventDefault(); bridge.hide(); } }); // keep it for the next search
  win?.once("closed", () => { if (bridge && !bridge.isDestroyed()) bridge.destroy(); bridge = null; });
  bridgeLoading = bridge.loadURL(BRIDGE_URL + "?cx=" + encodeURIComponent(cx || ""));
  return bridgeLoading;
}
app.on("before-quit", () => { app.isQuitting = true; });
handle("cseRun", async (args) => {
  try {
    await getBridge(args.cx);
    const { src, action, q, page } = args;
    const job = JSON.stringify({ src, action, q, page });
    return await bridge.webContents.executeJavaScript(`window.ssRun(${job})`, true);
  } catch (e) {
    bridge?.destroy(); bridge = null; // start fresh next time
    return { error: e.message || String(e) };
  }
});

// ---------- DIG → DOWNLOADS: browse the Downloads folder ----------
const MIDI_EXT = /\.(mid|midi)$/i;
function countAudio(dir, limit = 2000) {
  let n = 0;
  const walk = (d, depth) => {
    if (n >= limit || depth > 6) return;
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (n >= limit) return;
      if (e.name.startsWith(".") || e.name === "__MACOSX") continue;
      if (e.isDirectory()) walk(path.join(d, e.name), depth + 1);
      else if (AUDIO_EXT.test(e.name) || MIDI_EXT.test(e.name)) n++;
    }
  };
  walk(dir, 0);
  return n;
}
function insideDir(dir, p) {
  const rel = path.relative(dir, path.resolve(p));
  return !!rel && !rel.startsWith("..") && !path.isAbsolute(rel);
}
const packsDir = () => { const d = path.join(rootDir(), "Packs"); fs.mkdirSync(d, { recursive: true }); return d; };
function insideDownloads(p) { return insideDir(downloadsDir(), p) || insideDir(packsDir(), p); }
function scanForDownloads(dir, where, items) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
  for (const e of ents) {
    if (e.name.startsWith(".") || /\.(part|crdownload|download)$/i.test(e.name)) continue;
    const full = path.join(dir, e.name);
    let st; try { st = fs.statSync(full); } catch { continue; }
    if (e.isDirectory()) {
      if (/\.app$/i.test(e.name)) continue;
      const count = countAudio(full);
      if (count) items.push({ kind: "folder", name: e.name, path: full, modified: st.mtimeMs, count });
    } else if (/\.zip$/i.test(e.name)) items.push({ kind: "zip", ...describe(full) });
    else if (MIDI_EXT.test(e.name)) items.push({ kind: "midi", ...describe(full) });
    else if (AUDIO_EXT.test(e.name)) items.push({ kind: "audio", ...describe(full) });
  }
  for (const it of items) if (!it.where) it.where = where;
  return true;
}
handle("listDownloads", async () => {
  const dir = downloadsDir(), items = [];
  if (!scanForDownloads(dir, "downloads", items)) return { dir, error: "Couldn't read your Downloads folder." };
  scanForDownloads(packsDir(), "packs", items);
  items.sort((a, b) => b.modified - a.modified);
  return { dir, packs: packsDir(), items: items.slice(0, 400) };
});

// Move a pack from Downloads into Music/StemSiege/Packs (a tidier, safer home than Downloads).
handle("movePackToLibrary", async (p) => {
  if (!p || !insideDir(downloadsDir(), p) || !/\.zip$/i.test(p) || !fs.existsSync(p)) return null;
  const dest = nonexistent(path.join(packsDir(), path.basename(p)));
  try { fs.renameSync(p, dest); }
  catch (e) {
    if (e.code !== "EXDEV") throw e;
    fs.copyFileSync(p, dest); fs.unlinkSync(p);
  }
  return describe(dest);
});
handle("openPacksFolder", async () => { shell.openPath(packsDir()); return true; });
handle("folderAudio", async (p) => {
  if (!p || !insideDownloads(p) || !fs.existsSync(p)) return [];
  return walkAudio(p, p).sort((a, b) => a.relPath.localeCompare(b.relPath));
});
handle("openDownloads", async () => { shell.openPath(downloadsDir()); return true; });
// After an update has downloaded: close StemSiege so the new version can replace it.
handle("quitForUpdate", async () => { setTimeout(() => app.quit(), 150); return true; });
