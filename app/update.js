// ⚙ Settings → UPDATES (desktop app only): check GitHub for a newer StemSiege and install it in one click.
(() => {
  if (window.STEMSIEGE_MODE !== "desktop") return;
  const call = (n, ...a) => window.__nativeCall(n, ...a);
  const box = $("#updBox"), status = $("#updStatus");

  call("appVersion").then((v) => { $("#verNow").textContent = "v" + v; });
  chrome.storage.local.get("updAuto").then(({ updAuto }) => { $("#updAuto").checked = updAuto !== false; });
  $("#updAuto").addEventListener("change", (e) => chrome.storage.local.set({ updAuto: e.target.checked }));

  function badge(on) {
    const gear = $('[data-tab="settings"]');
    gear.classList.toggle("has-update", on);
    gear.title = on ? "Settings · update available" : "Settings";
  }

  function showUpdate(r) {
    box.classList.remove("hidden");
    const mb = r.asset ? ` (${(r.asset.size / 1048576).toFixed(0)} MB)` : "";
    const notes = esc(r.notes || "").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/^- /gm, "• ").replace(/\n/g, "<br>");
    box.innerHTML = `
      <div class="upd-new"><b>v${esc(r.latest)} is out!</b>${notes ? `<div class="upd-notes small">${notes}</div>` : ""}</div>
      ${r.asset ? `<button id="updGet" class="btn">⬇ DOWNLOAD UPDATE${mb}</button>` : `<button id="updPage" class="btn">OPEN THE DOWNLOAD PAGE ↗</button>`}
      <p class="muted small">When it opens, drag StemSiege into Applications and choose Replace (on Windows, run the installer). Your stash and settings are kept.</p>`;
    $("#updPage", box)?.addEventListener("click", () => chrome.tabs.create({ url: r.page }));
    $("#updGet", box)?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true; btn.textContent = "DOWNLOADING…";
      const res = await call("downloadUpdate");
      if (res.error) { btn.disabled = false; btn.textContent = "⬇ TRY AGAIN"; setStatus(status, res.error, "err"); return; }
      btn.textContent = "✓ DOWNLOADED";
      setStatus(status, "The installer is open. Drag StemSiege into Applications, then reopen it.", "ok");
    });
  }

  window.__nativeOn?.("updateProgress", ({ got, total }) => {
    const btn = $("#updGet");
    if (btn) btn.textContent = total ? `DOWNLOADING… ${Math.round((got / total) * 100)}%` : `DOWNLOADING… ${(got / 1048576).toFixed(0)} MB`;
  });

  async function check(quiet) {
    if (!quiet) setStatus(status, "Checking…");
    const r = await call("checkUpdate");
    if (r.error) { if (!quiet) setStatus(status, "Couldn't check: " + r.error, "err"); return; }
    if (r.newer) {
      badge(true);
      setStatus(status, `Update available: v${r.latest}`, "ok");
      showUpdate(r);
      if (quiet) toast("UPDATE AVAILABLE", `StemSiege v${r.latest} is out. Open ⚙ Settings to install it.`);
    } else {
      badge(false);
      box.classList.add("hidden");
      if (!quiet) setStatus(status, `You're up to date (v${r.current}).`, "ok");
    }
  }
  $("#updCheck").addEventListener("click", () => check(false));

  // Quiet check a few seconds after opening, unless switched off.
  setTimeout(async () => {
    const { updAuto } = await chrome.storage.local.get("updAuto");
    if (updAuto !== false) check(true);
  }, 4000);
})();
