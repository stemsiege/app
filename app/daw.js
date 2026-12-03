// "Which DAW do you use?": asked once on first open (before the tutorial), changeable in ⚙.
// The answer tailors the app's tips: how to get files into that DAW, where to pin the
// StemSiege (desktop) or Downloads (web) folder, and the wording around drag-and-drop.
(() => {
  const WEB = window.STEMSIEGE_MODE === "web";
  const MAC_ONLY = { logic: 1, garageband: 1 };
  const DAWS = {
    ableton: { name: "Ableton Live", short: "Ableton", drop: "onto a track or into Session/Arrangement view",
      pin: (f) => [`In Live's browser (left sidebar), scroll to <b>Places</b>.`, `Click <b>Add Folder…</b> and choose your <b>${f}</b> folder.`, `It now sits under Places: drag sounds straight onto a track.`] },
    logic: { name: "Logic Pro", short: "Logic", drop: "onto a track in the Tracks area",
      pin: (f) => [`Open the <b>Browsers</b> panel (press <b>F</b>) and choose <b>All Files</b>.`, `Go to your <b>${f}</b> folder.`, `Drag sounds onto a track. Or keep ${f} open in Finder next to Logic and drag from there.`] },
    fl: { name: "FL Studio", short: "FL Studio", drop: "into the Playlist or the Channel rack",
      pin: (f) => [`Open <b>Options → File settings</b>.`, `Under <b>Browser extra search folders</b>, click an empty slot and choose your <b>${f}</b> folder.`, `It appears in FL's Browser on the left: drag sounds into the Playlist or Channel rack.`] },
    garageband: { name: "GarageBand", short: "GarageBand", drop: "onto a track (or the empty space below to make a new one)",
      pin: (f) => [`Open your <b>${f}</b> folder in Finder and put the window next to GarageBand.`, `Drag a sound onto a track, or onto the empty space below your tracks to make a new one.`, `MIDI files work too: drop them in and GarageBand makes a software instrument track.`] },
    protools: { name: "Pro Tools", short: "Pro Tools", drop: "onto a track in the Edit window",
      pin: (f) => [`Open a <b>Workspace</b> browser (<b>Window → Workspace</b>).`, `Browse to your <b>${f}</b> folder.`, `Drag files onto a track in the Edit window.`] },
    studioone: { name: "Studio One", short: "Studio One", drop: "onto a track",
      pin: (f) => [`Open the <b>Browser</b> (F5) and go to the <b>Files</b> tab.`, `Browse to your <b>${f}</b> folder.`, `Drag sounds onto a track.`] },
    cubase: { name: "Cubase", short: "Cubase", drop: "into the Project window",
      pin: (f) => [`Open the <b>MediaBay</b> or the <b>Media</b> tab in the right zone.`, `Browse to your <b>${f}</b> folder.`, `Drag sounds into the Project window.`] },
    reaper: { name: "REAPER", short: "REAPER", drop: "onto a track",
      pin: (f) => [`Open the <b>Media Explorer</b> (<b>View → Media Explorer</b>).`, `Browse to your <b>${f}</b> folder (you can save it as a shortcut).`, `Drag sounds onto a track.`] },
    bitwig: { name: "Bitwig Studio", short: "Bitwig", drop: "onto a track",
      pin: (f) => [`In the Browser panel, add your <b>${f}</b> folder as a location.`, `Open it from the Browser.`, `Drag sounds onto a track.`] },
    reason: { name: "Reason", short: "Reason", drop: "onto a track in the Sequencer",
      pin: (f) => [`Drag your <b>${f}</b> folder from ${navigator.platform.includes("Mac") ? "Finder" : "File Explorer"} into <b>Locations and Favorites</b> in Reason's Browser.`, `Open it from there.`, `Drag sounds into your rack or onto a track.`] },
    other: { name: "Another DAW", short: "your DAW", drop: "onto a track",
      pin: (f) => [`Most DAWs have a file browser: find your <b>${f}</b> folder in it (many let you pin it as a favourite).`, `Or keep ${f} open in ${navigator.platform.includes("Mac") ? "Finder" : "File Explorer"} next to your DAW.`, `Drag sounds onto a track.`] },
  };
  const ORDER = ["ableton", "logic", "fl", "garageband", "protools", "studioone", "cubase", "reaper", "bitwig", "reason", "other"];

  let daw = null;
  window.dawId = () => daw || "other";
  window.dawInfo = () => DAWS[daw] || DAWS.other;
  window.dawName = () => (daw && daw !== "other" ? DAWS[daw].short : "your DAW");
  const folder = () => (WEB ? "Downloads" : "Music/StemSiege");

  // Fill in DAW-specific bits of the page: <span data-daw="name"></span>, data-daw="drop", data-daw="pinline"
  function applyText() {
    const d = window.dawInfo();
    document.querySelectorAll("[data-daw]").forEach((el) => {
      const k = el.dataset.daw;
      if (k === "name") el.textContent = window.dawName();
      else if (k === "drop") el.textContent = d.drop;
      else if (k === "pinline") el.innerHTML = d.pin(el.dataset.folder || folder())[0] + " " + d.pin(el.dataset.folder || folder())[1];
    });
    const sel = document.getElementById("dawSelect");
    if (sel) sel.value = daw || "";
  }

  // "Get your files into <DAW>" help
  window.showDawTip = function (force = false) {
    const d = window.dawInfo();
    const box = document.createElement("div");
    box.id = "dawTip";
    box.className = "tipmodal";
    box.innerHTML = `
      <div class="tipbox panel">
        <h3>GET YOUR FILES INTO ${esc(d.short.toUpperCase())}</h3>
        <p>${WEB
          ? "The web version saves everything to your <b>Downloads</b> folder (browsers can't drag files straight into a DAW). Set this up once:"
          : "Everything you save goes into <b>Music/StemSiege</b>. You can drag any sound straight from StemSiege, or set this up once so it's always in " + esc(d.short) + "'s browser:"}</p>
        <ol>${d.pin(folder()).map((s) => `<li>${s}</li>`).join("")}</ol>
        <p class="muted small">Not using ${esc(d.short)}? Change your DAW in ⚙ settings.</p>
        <button class="btn" type="button">GOT IT</button>
      </div>`;
    document.getElementById("dawTip")?.remove();
    document.body.appendChild(box);
    const close = () => box.remove();
    box.querySelector(".btn").onclick = close;
    box.addEventListener("click", (e) => { if (e.target === box) close(); });
  };

  // ---------- First-run picker ----------
  let resolveChosen;
  window.dawChosen = new Promise((r) => (resolveChosen = r));

  function picker() {
    const isMac = /Mac/.test(navigator.platform);
    const m = document.createElement("div");
    m.className = "daw-pick";
    m.innerHTML = `
      <div class="daw-box" role="dialog" aria-labelledby="dawQ">
        <h3 id="dawQ">WHICH DAW DO YOU USE?</h3>
        <p class="muted small">StemSiege will tailor its tips to it, like how to get your sounds and MIDI onto a track. You can change this any time in ⚙.</p>
        <div class="daw-grid">${ORDER.filter((id) => isMac || !MAC_ONLY[id]).map((id) => `<button class="daw-opt" data-id="${id}" type="button">${esc(DAWS[id].name)}</button>`).join("")}</div>
        <button class="daw-skip" type="button">SKIP</button>
      </div>`;
    document.body.appendChild(m);
    const choose = (id) => {
      daw = id;
      chrome.storage.local.set({ daw: id });
      applyText();
      m.classList.add("out");
      setTimeout(() => m.remove(), 200);
      sfx("get");
      resolveChosen(id);
    };
    m.querySelectorAll(".daw-opt").forEach((b) => (b.onclick = () => choose(b.dataset.id)));
    m.querySelector(".daw-skip").onclick = () => choose("other");
    m.querySelector(".daw-opt").focus();
  }

  chrome.storage.local.get("daw").then((st) => {
    daw = st.daw || null;
    applyText();
    if (daw) return resolveChosen(daw);
    const wait = () => (document.getElementById("loader") ? setTimeout(wait, 150) : picker());
    wait();
  });

  // ⚙ settings: change DAW
  const sel = document.getElementById("dawSelect");
  if (sel) {
    sel.innerHTML = '<option value="">Choose…</option>' + ORDER.map((id) => `<option value="${id}">${esc(DAWS[id].name)}</option>`).join("");
    sel.addEventListener("change", () => { daw = sel.value || "other"; chrome.storage.local.set({ daw }); applyText(); });
  }
  document.addEventListener("click", (e) => { const a = e.target.closest(".dawHelp"); if (a) { e.preventDefault(); window.showDawTip(true); } });
  document.getElementById("dawHelpBtn")?.addEventListener("click", () => window.showDawTip(true));
})();
