// STASH — everything you've looted, split or forged, ready to drag into a DAW
const KIND_ICON = { loot: "crate", stem: "wave", midi: "keys" };

// Recent packs (desktop): a strip of the latest 3 in ALL, every one in PACKS.
async function renderStashPacks(kind, f) {
  const box = $("#stashPacks");
  if (!box || window.STEMSIEGE_MODE !== "desktop" || !window.getRecentPacks) return;
  const show = kind === "" || kind === "pack";
  box.classList.toggle("hidden", !show);
  if (!show) return;
  const packs = (await window.getRecentPacks()).filter((p) => !f || `${p.name} ${p.source}`.toLowerCase().includes(f));
  const list = kind === "pack" ? packs : packs.slice(0, 3);
  if (!list.length) {
    box.innerHTML = kind === "pack" ? '<div class="empty">NO PACKS YET.<br>GRAB ONE IN DIG → SEARCH ONLINE,<br>OR OPEN ONE FROM MY DOWNLOADS.</div>' : "";
    return;
  }
  box.innerHTML = `<div class="sp-head">${kind === "pack" ? "YOUR PACKS" : "RECENT PACKS"}${kind !== "pack" && packs.length > 3 ? ` <button class="linkish" id="spAll">SEE ALL ${packs.length}</button>` : ""}</div>`;
  for (const p of list) {
    const el = document.createElement("div");
    el.className = "sp-row";
    const sub = [p.source, p.size ? (p.size / 1048576).toFixed(1) + " MB" : "", ago(p.at)].filter(Boolean).join(" · ");
    el.innerHTML = `<span class="sp-ico" data-icon="${/\.zip$/i.test(p.path) ? "zip" : "crate"}"></span>
      <div class="meta"><div class="name" title="${esc(p.path)}">${esc(p.name)}</div><div class="sub">${esc(sub)}</div></div>
      <div class="actions"><button class="btn sp-open">OPEN</button><button class="btn ghost sp-show" title="Show in Finder">📁</button>${p.url ? '<button class="btn ghost sp-post" title="Open the page it came from">↗</button>' : ""}<button class="btn ghost sp-rm" title="Remove from STASH (keeps the file)">✕</button></div>`;
    renderIcons(el);
    $(".sp-open", el).onclick = () => window.openRecentPack(p);
    $(".sp-show", el).onclick = () => window.revealPath(p.path);
    if (p.url) $(".sp-post", el).onclick = () => chrome.tabs.create({ url: p.url });
    $(".sp-rm", el).onclick = () => window.removeRecentPack(p.path);
    box.appendChild(el);
  }
  $("#spAll", box)?.addEventListener("click", () => $('#kindChips [data-kind="pack"]').click());
}
tabHooks.packsChanged = () => { if ($("#tab-stash").classList.contains("active")) renderStash(); };

function renderStash() {
  const listEl = $("#libList");
  const f = $("#libFilter").value.trim().toLowerCase();
  const kind = $("#kindChips .chip.on")?.dataset.kind || "";
  renderStashPacks(kind, f);
  listEl.classList.toggle("hidden", kind === "pack");
  if (kind === "pack") return;
  const items = library.filter((x) => (!kind || (x.kind || "loot") === kind) && (!f || `${x.name} ${x.packTitle || ""} ${x.source || ""}`.toLowerCase().includes(f)));
  if (!items.length) {
    listEl.innerHTML = `<div class="empty">${library.length ? "NOTHING MATCHES." : "YOUR STASH IS EMPTY.<br>DIG FOR LOOT, SPLIT A TRACK<br>OR FORGE SOME MIDI."}</div>`;
    return;
  }
  listEl.innerHTML = "";
  for (const x of items.slice(0, 300)) {
    const k = x.kind || "loot";
    const el = document.createElement("div");
    el.className = "item ready";
    const icon = x.isArchive ? "zip" : KIND_ICON[k];
    const sub = k === "loot" ? `${x.source || ""}${x.packTitle ? " · " + x.packTitle : ""}` : (x.source || "");
    el.innerHTML = `
      <div class="grip" title="${x.isArchive ? "Drag the archive to a folder" : "Drag into your DAW"}">⠿</div>
      <div class="ficon"><span data-icon="${icon}"></span></div>
      <div class="meta">
        <div class="name" title="${esc(x.name)}">${esc(x.name)}</div>
        <div class="sub" title="${esc(sub)}">${esc(sub)} · ${ago(x.addedAt)}</div>
        <div class="badges">
          <span class="badge">${k.toUpperCase()}</span>
          ${x.licenceLabel ? `<span class="badge">${esc(x.licenceLabel)}</span>` : ""}
          ${x.isArchive ? '<span class="badge by">OPEN IN PACK OPENER</span>' : ""}
        </div>
      </div>
      <div class="actions">
        ${x.isArchive ? '<button class="btn openf" title="Open in PACK OPENER">OPEN</button>' : ""}
        <button class="btn ghost show" title="Show in Finder">📁</button>
        ${x.postUrl ? '<button class="btn ghost post" title="Open the post it came from">↗</button>' : ""}
        <button class="btn ghost remove" title="Remove from stash (keeps the file)">✕</button>
      </div>`;
    renderIcons(el);
    makeDraggable($(".grip", el), x.downloadId);
    if (x.isArchive) $(".openf", el).onclick = () => (/\.zip$/i.test(x.name) ? openStashZip(x.downloadId) : chrome.downloads.show(x.downloadId));
    $(".show", el).onclick = () => chrome.downloads.show(x.downloadId);
    if (x.postUrl) $(".post", el).onclick = () => chrome.tabs.create({ url: x.postUrl });
    $(".remove", el).onclick = async () => {
      const { library: lib = [] } = await chrome.storage.local.get("library");
      await chrome.storage.local.set({ library: lib.filter((y) => y.key !== x.key) });
    };
    listEl.appendChild(el);
    chrome.downloads.search({ id: x.downloadId }).then(([d]) => {
      if (!d || d.exists === false) {
        el.classList.add("missing");
        el.classList.remove("ready");
        const g = $(".grip", el);
        g.draggable = false; g.ondragstart = null;
        $(".sub", el).textContent += " · file moved or deleted";
      }
    });
  }
}

tabHooks.stash = renderStash;
tabHooks.libraryChanged = () => { if ($("#tab-stash").classList.contains("active")) renderStash(); };
$("#libFilter").addEventListener("input", renderStash);
$$("#kindChips .chip").forEach((c) => c.addEventListener("click", () => {
  $$("#kindChips .chip").forEach((x) => x.classList.toggle("on", x === c));
  renderStash();
}));

$("#copySources").addEventListener("click", async () => {
  const btn = $("#copySources");
  const loot = library.filter((x) => (x.kind || "loot") === "loot");
  if (!loot.length) { toast("NOTHING TO COPY", "Download a pack from DIG first."); return; }
  const lines = loot.map((x) => `${x.name} — ${x.packTitle || "unknown pack"} (${x.source || "?"}) ${x.postUrl || ""} [${x.licenceLabel || "licence not recorded"}]`);
  await navigator.clipboard.writeText("Samples & where they came from:\n" + lines.join("\n"));
  btn.textContent = `COPIED ${lines.length}`;
  setTimeout(() => (btn.textContent = "COPY SOURCES"), 1800);
});

$("#abletonHelp")?.addEventListener("click", (e) => { e.preventDefault(); window.showDawTip?.(true); });
