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
      setStatus(status, "The installer is open. Follow the steps in the box.", "ok");
      showInstallBox(r.latest, res.file);
    });
  }

  // Shown once the update has downloaded: how to install it, then StemSiege closes.
  function showInstallBox(version, file) {
    const ua = navigator.userAgent;
    const os = /Mac/i.test(ua) ? "mac" : /Win/i.test(ua) ? "win" : "linux";
    const fileName = String(file || "").split(/[\\/]/).pop();
    const steps = {
      mac: [
        `The StemSiege installer window has opened. (If not, open <b>${esc(fileName || "the StemSiege .dmg")}</b> in your Downloads folder.)`,
        "Drag the <b>StemSiege</b> icon onto the <b>Applications</b> folder in that window.",
        "When your Mac asks, choose <b>Replace</b>.",
        "Open StemSiege from <b>Applications</b> (or Launchpad), not from the installer window.",
      ],
      win: [
        `The StemSiege installer has started. (If not, run <b>${esc(fileName || "the StemSiege Setup .exe")}</b> from your Downloads folder.)`,
        "Click through the installer. It replaces the old version.",
        "Open StemSiege from the Start menu.",
      ],
      linux: [
        `Your new StemSiege file is in Downloads: <b>${esc(fileName || "the .AppImage")}</b>.`,
        "Replace your old StemSiege file with it (or install the .deb).",
        "Open the new one.",
      ],
    }[os];
    $("#updModal")?.remove();
    const d = document.createElement("div");
    d.id = "updModal";
    d.className = "tipmodal";
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-modal", "true");
    d.setAttribute("aria-labelledby", "updModalTitle");
    d.innerHTML = `
      <div class="tipbox panel">
        <h3 id="updModalTitle">STEMSIEGE v${esc(version)} IS READY TO INSTALL</h3>
        <p><b>StemSiege will close when you close this box</b>, so the new version can replace it. Your stash, packs and settings are kept.</p>
        <ol>${steps.map((x) => `<li>${x}</li>`).join("")}</ol>
        <p class="small"><b>Check it worked:</b> open ⚙ → UPDATES. It should say <b>You have StemSiege v${esc(version)}</b>. If it still shows the old version, you've opened an old copy: quit it and open the one in Applications.</p>
        <button class="btn" id="updClose">GOT IT, CLOSE STEMSIEGE</button>
      </div>`;
    document.body.appendChild(d);
    const close = () => { d.remove(); call("quitForUpdate"); };
    $("#updClose", d).onclick = close;
    $("#updClose", d).focus();
    d.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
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
