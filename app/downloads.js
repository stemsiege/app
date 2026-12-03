// DIG → MY DOWNLOADS: browse the packs, sample folders, samples and MIDI in your Downloads folder.
// Desktop app: reads ~/Downloads directly (and real drag-and-drop into your DAW).
// Web: the person picks their Downloads folder once (Chrome/Edge folder access), remembered between visits.
(() => {
  const DESKTOP = window.STEMSIEGE_MODE === "desktop";
  const ICON = { zip: "zip", folder: "crate", audio: "wave", midi: "note" };
  const LABEL = { zip: "PACK", folder: "FOLDER", audio: "SAMPLE", midi: "MIDI" };
  const AUDIO_RE = /\.(wav|aiff?|mp3|flac|ogg|m4a)$/i, MIDI_RE = /\.(mid|midi)$/i;
  let items = [], kind = "all", loaded = false, showAll = false;
  let player = new Audio(), playingRow = null, playUrl = null;

  const status = (t, cls) => setStatus($("#dlStatus"), t, cls);
  const mb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

  // ---------- Web: remember the chosen folder (IndexedDB keeps the folder handle) ----------
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open("stemsiege", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function kvGet(k) { try { const db = await idb(); return await new Promise((res) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); } catch { return null; } }
  async function kvSet(k, v) { try { const db = await idb(); db.transaction("kv", "readwrite").objectStore("kv").put(v, k); } catch {} }
  let dirHandle = null;

  async function webList(ask) {
    if (!("showDirectoryPicker" in window)) { $("#dlWebPick").classList.remove("hidden"); $("#dlPick").classList.add("hidden"); $("#dlNoSupport").classList.remove("hidden"); return null; }
    dirHandle = dirHandle || (await kvGet("downloadsDir"));
    if (dirHandle) {
      let perm = await dirHandle.queryPermission({ mode: "read" });
      if (perm !== "granted" && ask) perm = await dirHandle.requestPermission({ mode: "read" });
      if (perm !== "granted") { $("#dlWebPick").classList.remove("hidden"); $("#dlPick").textContent = `ALLOW ACCESS TO "${dirHandle.name}"`; return null; }
    } else { $("#dlWebPick").classList.remove("hidden"); return null; }
    $("#dlWebPick").classList.add("hidden");
    const out = [];
    for await (const [name, h] of dirHandle.entries()) {
      if (name.startsWith(".")) continue;
      if (h.kind === "directory") out.push({ kind: "folder", name, handle: h, modified: 0, count: null });
      else {
        const k = /\.zip$/i.test(name) ? "zip" : MIDI_RE.test(name) ? "midi" : AUDIO_RE.test(name) ? "audio" : null;
        if (!k) continue;
        const f = await h.getFile();
        out.push({ kind: k, name, handle: h, size: f.size, modified: f.lastModified });
      }
    }
    out.sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name));
    return { dir: dirHandle.name, items: out };
  }
  $("#dlPick").addEventListener("click", async () => {
    try {
      if (dirHandle && (await dirHandle.requestPermission({ mode: "read" })) === "granted") return load();
      dirHandle = await window.showDirectoryPicker({ id: "downloads", startIn: "downloads", mode: "read" });
      await kvSet("downloadsDir", dirHandle);
      load();
    } catch (e) { if (e.name !== "AbortError") status("Couldn't open that folder: " + e.message, "err"); }
  });
  async function webFolderFiles(handle, prefix = handle.name, out = []) {
    for await (const [name, h] of handle.entries()) {
      if (name.startsWith(".") || name === "__MACOSX") continue;
      if (h.kind === "directory") await webFolderFiles(h, prefix + "/" + name, out);
      else if (AUDIO_RE.test(name) || MIDI_RE.test(name)) { const f = await h.getFile(); f.relPath = prefix + "/" + name; out.push(f); }
      if (out.length >= 5000) break;
    }
    return out;
  }

  // ---------- Load + render ----------
  async function load(ask = false) {
    status("Looking in your Downloads folder…");
    let res;
    try { res = DESKTOP ? await window.listDownloads() : await webList(ask); }
    catch (e) { status("Couldn't read the folder: " + e.message, "err"); return; }
    if (!res) { status(""); $("#dlList").innerHTML = ""; return; }
    if (res.error) { status(res.error, "err"); return; }
    items = res.items || [];
    loaded = true;
    render();
  }

  function render() {
    const q = $("#dlFilter").value.trim().toLowerCase();
    if (q || kind !== "all") showAll = true;
    const box = $("#dlList"), fbox = $("#dlFocus");
    // Focus: the pack you just downloaded (from SEARCH ONLINE), else your latest pack.
    const focus = window.packFocus;
    const focusItem = focus ? items.find((i) => i.path === focus.path) || { kind: "zip", ...focus } : items.find((i) => i.kind === "zip" || i.kind === "folder");
    if (!showAll && focusItem) {
      const others = items.filter((i) => i.path !== focusItem.path).length;
      $("#dlChips").classList.add("hidden");
      fbox.classList.remove("hidden");
      $(".dl-focus-text", fbox).textContent = focus ? "Showing the pack you just downloaded." : "Showing your latest pack.";
      $("#dlShowAll").textContent = `SHOW EVERYTHING (${others} more)`;
      $("#dlShowAll").classList.toggle("hidden", !others);
      status("");
      box.innerHTML = `<div class="dl-latest-head">${focus ? "YOUR NEW PACK" : "LATEST PACK"}${focusItem.where === "packs" ? ' <span class="dl-where">IN MUSIC/STEMSIEGE/PACKS</span>' : ""}</div>`;
      const r = row(focusItem); r.classList.add("dl-latest"); box.appendChild(r);
      return;
    }
    fbox.classList.add("hidden");
    $("#dlChips").classList.remove("hidden");
    const list = items.filter((i) => (kind === "all" || i.kind === kind) && (!q || i.name.toLowerCase().includes(q)));
    const counts = { zip: 0, folder: 0, audio: 0, midi: 0 };
    items.forEach((i) => counts[i.kind]++);
    status(items.length ? `${counts.zip} packs · ${counts.folder} folders · ${counts.audio} samples · ${counts.midi} MIDI${list.length !== items.length ? ` · showing ${list.length}` : ""}` : "No sample packs, samples or MIDI in your Downloads folder yet.", items.length ? "ok" : "");
    box.innerHTML = "";
    if (items.some((i) => i.kind === "zip" || i.kind === "folder")) {
      const back = document.createElement("button");
      back.className = "btn ghost dl-more";
      back.textContent = "← JUST THE LATEST PACK";
      back.onclick = () => focusLatest();
      box.appendChild(back);
    }
    list.slice(0, 300).forEach((it) => box.appendChild(row(it)));
  }
  function focusLatest() {
    showAll = false; kind = "all"; $("#dlFilter").value = "";
    $$("#dlChips .chip").forEach((x) => x.classList.toggle("on", x.dataset.k === "all"));
    render();
  }

  function row(it) {
    const el = document.createElement("div");
    el.className = "dl-row k-" + it.kind;
    const sub = it.kind === "folder" ? (it.count != null ? `${it.count} sounds` : "folder") : `${mb(it.size)}${it.modified ? " · " + ago(it.modified) : ""}`;
    const canDrag = DESKTOP && (it.kind === "audio" || it.kind === "midi");
    el.innerHTML = `
      ${canDrag ? '<span class="dl-grip" title="Drag into your DAW">⠿</span>' : '<span class="dl-grip off"></span>'}
      <span class="dl-ico" data-icon="${ICON[it.kind]}"></span>
      <div class="meta"><div class="name" title="${esc(it.name)}">${esc(it.name)}</div><div class="sub"><span class="dl-kind">${LABEL[it.kind]}</span> ${esc(sub)}${it.where === "packs" ? ' · <span class="dl-where">PACKS FOLDER</span>' : ""}</div></div>
      <div class="dl-actions">
        ${it.kind === "audio" ? '<button class="btn ghost dl-play" title="Preview">▶</button>' : ""}
        ${it.kind === "zip" || it.kind === "folder" ? '<button class="btn dl-open">OPEN</button>' : ""}
        ${DESKTOP ? '<button class="btn ghost dl-show" title="Show in Finder">📁</button>' : ""}
      </div>`;
    renderIcons(el);
    if (canDrag) {
      el.draggable = true;
      el.addEventListener("dragstart", (e) => { e.preventDefault(); window.dragPaths([it.path]); });
    }
    $(".dl-open", el)?.addEventListener("click", (e) => openItem(it, e.currentTarget));
    $(".dl-play", el)?.addEventListener("click", () => play(it, el));
    $(".dl-show", el)?.addEventListener("click", () => window.revealPath(it.path));
    return el;
  }

  async function fileOf(it) { return DESKTOP ? window.fetchLocal(it) : it.handle.getFile(); }

  async function openItem(it, btn) {
    btn.disabled = true; btn.textContent = "…";
    try {
      const files = it.kind === "zip" ? [await fileOf(it)] : DESKTOP ? await window.folderFiles(it.path) : await webFolderFiles(it.handle);
      if (!files.length) { status(`No audio or MIDI found in ${it.name}.`, "err"); return; }
      $('#digTabs [data-dig="opener"]').click();
      openPackFiles(files, it.name);
      if (DESKTOP) window.addRecentPack?.({ name: it.name, path: it.path, size: it.size, count: it.count, source: it.where === "packs" ? "Packs folder" : "Downloads" });
      $("#packInfo")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) { status(`Couldn't open ${it.name}: ${e.message}`, "err"); }
    finally { btn.disabled = false; btn.textContent = "OPEN"; }
  }

  async function play(it, el) {
    const btn = $(".dl-play", el);
    if (playingRow === el && !player.paused) { player.pause(); btn.textContent = "▶"; return; }
    if (playingRow) $(".dl-play", playingRow).textContent = "▶";
    if (playUrl) { URL.revokeObjectURL(playUrl); playUrl = null; }
    if (DESKTOP) player.src = `/local/${it.token}`;
    else { playUrl = URL.createObjectURL(await it.handle.getFile()); player.src = playUrl; }
    playingRow = el;
    btn.textContent = "■";
    player.onended = () => { btn.textContent = "▶"; };
    player.play().catch(() => { btn.textContent = "▶"; status(`Can't preview ${it.name} here.`, "err"); });
  }

  // ---------- Controls ----------
  $$("#dlChips .chip").forEach((c) => c.addEventListener("click", () => {
    $$("#dlChips .chip").forEach((x) => x.classList.toggle("on", x === c));
    kind = c.dataset.k; showAll = true; render();
  }));
  $("#dlFilter").addEventListener("input", () => { if ($("#dlFilter").value) showAll = true; render(); });
  $("#dlShowAll").addEventListener("click", () => { showAll = true; if (window.packFocus) window.clearPackFocus(); else render(); });
  document.addEventListener("packfocus", () => { if (!loaded) return; if (window.packFocus) showAll = false; render(); });
  $("#dlRefresh").addEventListener("click", () => load(true));
  $("#dlReveal")?.addEventListener("click", () => window.__nativeCall("openDownloads"));
  $$("#digTabs button").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.dig === "downloads") { showAll = false; kind = "all"; $("#dlFilter").value = ""; $$("#dlChips .chip").forEach((x) => x.classList.toggle("on", x.dataset.k === "all")); load(false); }
    else if (!player.paused) player.pause();
  }));
})();
