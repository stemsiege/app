// StemSiege platform layer — one UI, two homes:
//  • DESKTOP (Electron app): window.__nativeCall comes from preload.js → files save to ~/Music/StemSiege,
//    real drag-and-drop into DAWs, native pickers, recent downloads.
//  • WEB (any browser): files download to your browser's Downloads folder; drag-out uses the
//    browser's own download-drag (works into folders/Finder; DAW support varies).
// The UI was first written as a Chrome extension, so this file provides the small part of the
// chrome.* API it uses (storage, downloads, tabs) for both.
window.STEMSIEGE_PLUGIN = !!window.__nativeCall;   // "native" mode (kept name for the UI code)
window.STEMSIEGE_MODE = window.__nativeCall ? "desktop" : "web";
window.__nativeStatus = window.STEMSIEGE_MODE === "desktop" ? "desktop app · files save to Music/StemSiege" : "web version · files go to your browser's Downloads folder";
window.__nativeReady = Promise.resolve();
document.documentElement.classList.add("mode-" + window.STEMSIEGE_MODE);

const native = (name, ...args) => window.__nativeCall(name, ...args);

async function fetchLocal(info) {
  const r = await fetch(`/local/${info.token}`);
  if (!r.ok) throw new Error("Couldn't read " + info.name);
  return new File([await r.blob()], info.name);
}

function sliceToBase64(blob) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(",")[1] || "");
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(blob);
  });
}

async function saveBlobNative(blob, relPath) {
  const id = await native("saveBegin", relPath);
  if (!id) throw new Error("Couldn't create " + relPath);
  const CHUNK = 3 * 1024 * 1024; // multiple of 3 so base64 chunks join cleanly
  for (let off = 0; off < blob.size; off += CHUNK) {
    if (!(await native("saveChunk", id, await sliceToBase64(blob.slice(off, off + CHUNK))))) throw new Error("Write failed for " + relPath);
  }
  return native("saveEnd", id);
}

(() => {
  const desktop = window.STEMSIEGE_MODE === "desktop";
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

  // ---------- storage (desktop: JSON file in Music/StemSiege · web: localStorage) ----------
  let state = {};
  const listeners = [];
  const loaded = (async () => {
    try {
      const txt = desktop ? await native("loadState") : localStorage.getItem("stemsiege-state");
      state = JSON.parse(txt || "{}") || {};
    } catch { state = {}; }
  })();
  let saveTimer = 0;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const txt = JSON.stringify(state);
      if (desktop) native("saveState", txt);
      else try { localStorage.setItem("stemsiege-state", txt); } catch {}
    }, 300);
  };
  const storage = {
    local: {
      async get(keys) {
        await loaded;
        const list = keys == null ? Object.keys(state) : typeof keys === "string" ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
        const out = {};
        list.forEach((k) => { if (k in state) out[k] = clone(state[k]); });
        return out;
      },
      async set(obj) {
        await loaded;
        const changes = {};
        for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: state[k], newValue: v }; state[k] = clone(v); }
        persist();
        listeners.forEach((f) => { try { f(changes, "local"); } catch (e) { console.error(e); } });
      },
      async remove(keys) { await loaded; [].concat(keys).forEach((k) => delete state[k]); persist(); },
    },
    session: { get: async () => ({}), set: async () => {}, remove: async () => {} },
    onChanged: { addListener: (f) => listeners.push(f) },
  };

  // ---------- downloads ----------
  const dlListeners = [];
  const webFiles = new Map(); // web: id -> { name, url, mime } (blob URLs live for this session)
  const fireComplete = (id) => setTimeout(() => dlListeners.forEach((f) => f({ id, state: { current: "complete" } })), 0);
  const mimeOf = (name) => (/\.mid$/i.test(name) ? "audio/midi" : /\.wav$/i.test(name) ? "audio/wav" : /\.zip$/i.test(name) ? "application/zip" : "application/octet-stream");

  const downloads = {
    async download({ url, filename }) {
      const blob = await (await fetch(url)).blob();
      const rel = String(filename || "file").replace(/^StemSiege\//, "");
      if (desktop) {
        const path = await saveBlobNative(blob, rel);
        const files = (await storage.local.get("__files")).__files || {};
        const id = (Math.max(0, ...Object.keys(files).map(Number)) || 0) + 1;
        files[id] = path;
        await storage.local.set({ __files: files });
        fireComplete(id);
        return id;
      }
      // web: a normal browser download, plus a blob URL kept for drag-out this session
      const name = rel.split("/").pop();
      const keepUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = keepUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      const ids = (await storage.local.get("__webId")).__webId || 0;
      const id = ids + 1;
      await storage.local.set({ __webId: id });
      webFiles.set(id, { name, url: keepUrl, mime: blob.type || mimeOf(name) });
      fireComplete(id);
      return id;
    },
    onChanged: { addListener: (f) => dlListeners.push(f), removeListener: (f) => { const i = dlListeners.indexOf(f); if (i >= 0) dlListeners.splice(i, 1); } },
    onDeterminingFilename: { addListener() {} },
    async search({ id }) {
      if (!desktop) return [{ id, filename: webFiles.get(id)?.name || "", exists: true }];
      const path = ((await storage.local.get("__files")).__files || {})[id];
      return path ? [{ id, filename: path, exists: await native("fileExists", path) }] : [];
    },
    // desktop drag must start while the mouse is held, so no awaits before calling native
    drag(id) { const path = (state.__files || {})[id]; if (desktop && path) native("startDrag", [path]); },
    show(id) {
      if (desktop) native("reveal", (state.__files || {})[id] || "");
      else window.toast?.("IN YOUR DOWNLOADS", "The web version saves files to your browser's Downloads folder.");
    },
    open(id) { this.show(id); },
  };

  // Web drag-out: give the browser a DownloadURL so the file can be dropped on a folder/desktop/app
  window.webDragData = (id) => {
    const f = webFiles.get(id);
    return f ? `${f.mime}:${f.name}:${f.url}` : null;
  };

  window.chrome = {
    storage, downloads,
    tabs: { create: ({ url }) => (desktop ? native("openUrl", url) : window.open(url, "_blank", "noopener")) },
    runtime: { getURL: (p) => p, onMessage: { addListener() {} }, sendMessage: async () => undefined },
    permissions: { request: async () => true, contains: async () => true },
  };

  if (desktop) {
    window.pickPackFiles = async () => Promise.all((await native("chooseFiles", "pack")).map(fetchLocal));
    window.pickAudioFile = async () => { const f = await native("chooseFiles", "audio"); return f[0] ? fetchLocal(f[0]) : null; };
    window.pickFolder = async () => {
      const files = [];
      for (const info of await native("chooseFolder")) { const f = await fetchLocal(info); f.relPath = info.relPath; files.push(f); }
      return files;
    };
    window.fileFromPath = async (p) => { const info = await native("tokenForPath", p); return info ? fetchLocal(info) : null; };
    window.revealRoot = () => native("reveal", "");
    window.listRecentZips = () => native("listRecentZips");
    window.listDownloads = () => native("listDownloads");
    window.folderFiles = async (p) => {
      const files = [];
      for (const info of await native("folderAudio", p)) { const f = await fetchLocal(info); f.relPath = info.relPath; files.push(f); }
      return files;
    };
    window.revealPath = (p) => native("reveal", p);
    window.dragPaths = (paths) => native("startDrag", paths);
    window.fetchLocal = fetchLocal;
  } else {
    window.fileFromPath = async () => null;
  }
})();
