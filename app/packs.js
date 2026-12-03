// Recent packs (desktop app): every pack you GRAB, download from a search, or open from your
// downloads is remembered here, shown in STASH → PACKS and as the "latest pack" in DIG.
// Packs downloaded from SEARCH ONLINE are moved into Music/StemSiege/Packs (⚙ setting, on by default).
(() => {
  const DESKTOP = window.STEMSIEGE_MODE === "desktop";
  const call = (n, ...a) => window.__nativeCall(n, ...a);
  const MAX = 40;

  async function getPacks() { return (await chrome.storage.local.get("packs")).packs || []; }

  // Remember a pack. info: { name, path, size, url?, source?, count? }
  window.addRecentPack = async (info) => {
    if (!DESKTOP || !info?.path) return;
    const list = (await getPacks()).filter((p) => p.path !== info.path);
    list.unshift({ name: info.name, path: info.path, size: info.size || 0, url: info.url || "", source: info.source || "", count: info.count || null, at: Date.now() });
    await chrome.storage.local.set({ packs: list.slice(0, MAX) });
    tabHooks.packsChanged?.();
  };
  window.getRecentPacks = getPacks;
  window.removeRecentPack = async (p) => {
    await chrome.storage.local.set({ packs: (await getPacks()).filter((x) => x.path !== p) });
    tabHooks.packsChanged?.();
  };

  // Open a remembered pack (zip or folder) in OPEN A PACK, focused on just that pack.
  window.openRecentPack = async (p) => {
    let files;
    if (/\.zip$/i.test(p.path)) {
      const info = await call("tokenForPath", p.path);
      if (!info) { toast("PACK MOVED OR DELETED", `${p.name} isn't where it was. Remove it from STASH, or open it again from DIG.`); return false; }
      files = [await window.fetchLocal(info)];
    } else {
      files = await window.folderFiles(p.path);
      if (!files.length) { toast("PACK MOVED OR DELETED", `${p.name} isn't where it was.`); return false; }
    }
    showTab("dig");
    $('#digTabs [data-dig="opener"]').click();
    openPackFiles(files, p.name);
    $("#packInfo")?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.addRecentPack(p);
    return true;
  };

  // ---------- A new pack arrived (GRAB, or downloaded in the browser after OPEN ↗) ----------
  // Moves it into Music/StemSiege/Packs (⚙ setting, on by default), remembers it in STASH → PACKS,
  // focuses DIG on it (other downloads hidden) and opens it in OPEN A PACK.
  window.packArrived = async (file, it = {}) => {
    if (!DESKTOP || !file?.path) return;
    let f = file;
    const { movePacks } = await chrome.storage.local.get("movePacks");
    if (movePacks !== false && it.fromDownloads) {
      try { f = (await call("movePackToLibrary", file.path)) || file; } catch { f = file; }
    }
    await window.addRecentPack({ ...f, url: it.url || "", source: it.source || it.host || "" });
    window.setPackFocus?.(f);
    const zip = await window.fetchLocal(f);
    showTab("dig");
    $('#digTabs [data-dig="opener"]').click();
    openPackFiles([zip], f.name);
    $("#packInfo")?.scrollIntoView({ behavior: "smooth", block: "start" });
    return f;
  };

  // ---------- ⚙ setting ----------
  chrome.storage.local.get("movePacks").then(({ movePacks }) => { const c = $("#movePacks"); if (c) c.checked = movePacks !== false; });
  $("#movePacks")?.addEventListener("change", (e) => chrome.storage.local.set({ movePacks: e.target.checked }));
  $("#openPacksFolder")?.addEventListener("click", () => call("openPacksFolder"));
})();
