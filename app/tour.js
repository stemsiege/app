// First-run tutorial: spotlights each part of StemSiege with a short explanation,
// NEXT / BACK / SKIP. Runs once (after the loading screen); ⚙ → REPLAY TUTORIAL runs it again.
(() => {
  const WEB = window.STEMSIEGE_MODE === "web";
  const DONE_KEY = "tourDone1";

  // Each step: target (selector or null for a centred card), tab/dig sub-tab to show first, title, text.
  let STEPS = [];
  const makeSteps = () => { const D = window.dawName?.() || "your DAW", DROP = window.dawInfo?.().drop || "onto a track"; STEPS = [
    { title: "WELCOME TO STEMSIEGE", text: "Your free producer toolbox: find free sample packs, split any song into stems and make MIDI. This quick tour shows you around. It takes about a minute." },
    { target: 'nav.modes [data-tab="dig"]', tab: "dig", title: "DIG: FIND FREE SOUNDS", text: "DIG is where you find free sample packs and MIDI, and open the ones you've downloaded." },
    { target: "#gForm", tab: "dig", dig: "search", title: "PACKS",
      text: WEB
        ? "Type a genre or sound (like <b>drill</b> or <b>808</b>) or tap a filter. StemSiege searches Google, Reddit and sample blogs for free packs. Press OPEN ↗ to get one."
        : "Type a genre or sound (like <b>drill</b> or <b>808</b>) or tap a filter. StemSiege searches Google, Reddit and sample blogs for free packs. <b>EASY DOWNLOAD</b> packs come straight in with <b>⬇ GRAB</b>." },
    { target: '#digTabs [data-dig="opener"]', tab: "dig", dig: "opener", title: "OPEN A PACK", text: "Drop a pack's .zip here. No unzipping needed. Every sample gets a preview and a type tag (kick, snare, 808, loop…) so you can find the good ones fast, then SAVE them." },
    { target: '#digTabs [data-dig="sounds"]', tab: "dig", title: "SOUNDS", text: "Want one sound, not a whole pack? Search over half a million free sounds, press ▶ to preview and SAVE the ones you like. <b>Royalty-free only</b> keeps it to sounds you can use anywhere." },
    { target: '#digTabs [data-dig="acapellas"]', tab: "dig", title: "ACAPELLAS", text: "Vocals to flip: a cappellas artists share for free on ccMixter. Preview them, check the licence tag, and SAVE. <b>OK for released tracks</b> keeps to ones you can use in music you sell (most need a credit to the artist)." },
    { target: '#digTabs [data-dig="downloads"]', tab: "dig", dig: "downloads", title: "MY DOWNLOADS", text: "Your downloaded packs and samples in one place, newest first. After you download a pack from SEARCH ONLINE, it shows up here." },
    { target: 'nav.modes [data-tab="split"]', tab: "split", title: "SPLIT: STEMS FROM ANY SONG",
      text: "Drop in a song and StemSiege splits it into <b>vocals</b>, <b>drums</b>, <b>bass</b> and <b>synths</b>. Preview each one, then save it as a WAV. It all happens on your computer: nothing is uploaded." },
    { target: 'nav.modes [data-tab="forge"]', tab: "forge", title: "FORGE: MAKE MIDI", text: "Pick a BPM, key and style, and FORGE writes drum and synth MIDI for you. Save a part " + (WEB ? "and add it to " + D + "." : "and drag it straight " + DROP + " in " + D + ".") },
    { target: 'nav.modes [data-tab="stash"]', tab: "stash", title: "STASH: EVERYTHING YOU SAVE", text: WEB ? "Every sample, stem and MIDI file you save lands here, so it's easy to find again. The files are also in your Downloads folder: ⚙ shows how to use them in " + D + "." : "Every sample, stem and MIDI file you save lands here. Grab anything by its ⠿ handle and drop it " + DROP + " in " + D + "." },
    { target: '.top-btns [data-tab="settings"]', title: "SETTINGS", text: "Change your DAW (" + D + "), sound effects, the loading screen" + (WEB ? "" : ", where your packs are kept and CHECK FOR UPDATES") + ". You can replay this tour from here too." },
    WEB
      ? { title: "YOU'RE READY", text: "Want the most out of StemSiege? The <b>desktop app</b> checks every search result for an EASY DOWNLOAD, brings packs straight in with GRAB and lets you drag sounds into your DAW.", link: { href: "download/", label: "GET THE DESKTOP APP" } }
      : { title: "YOU'RE READY", text: "Start in DIG and find your first free pack. Have fun!" },
  ]; };

  let i = 0, ov, card, ring, active = false, startTab = "dig";

  function build() {
    ov = document.createElement("div");
    ov.className = "tour";
    ov.innerHTML = `
      <div class="tour-ring"></div>
      <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tourTitle">
        <div class="tour-top"><span class="tour-count"></span><button class="tour-skip" type="button">SKIP TUTORIAL</button></div>
        <h3 id="tourTitle" class="tour-title"></h3>
        <p class="tour-text"></p>
        <a class="tour-link btn ghost hidden" target="_blank" rel="noopener"></a>
        <div class="tour-btns"><button class="btn ghost tour-back" type="button">BACK</button><button class="btn tour-next" type="button">NEXT</button></div>
      </div>`;
    document.body.appendChild(ov);
    card = ov.querySelector(".tour-card");
    ring = ov.querySelector(".tour-ring");
    ov.querySelector(".tour-skip").onclick = () => end();
    ov.querySelector(".tour-back").onclick = () => go(i - 1);
    ov.querySelector(".tour-next").onclick = () => (i >= STEPS.length - 1 ? end() : go(i + 1));
    ov.addEventListener("click", (e) => { if (e.target === ov) e.stopPropagation(); });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { passive: true, capture: true });
    window.addEventListener("keydown", onKey, true);
  }

  function onKey(e) {
    if (!active) return;
    if (e.key === "Escape") { e.preventDefault(); end(); }
    else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); ov.querySelector(".tour-next").click(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); if (i > 0) go(i - 1); }
  }

  function visible(el) { return el && el.offsetParent !== null && el.getBoundingClientRect().width > 0; }

  function go(n, dir = n >= i ? 1 : -1) {
    if (n < 0 || n >= STEPS.length) return;
    i = n;
    const s = STEPS[i];
    if (s.tab && typeof showTab === "function") showTab(s.tab);
    if (s.dig) document.querySelector(`#digTabs [data-dig="${s.dig}"]`)?.click();
    const el = s.target && document.querySelector(s.target);
    if (s.target && !visible(el)) return go(n + dir, dir); // skip steps that aren't on screen
    ov.querySelector(".tour-count").textContent = `${i + 1} / ${STEPS.length}`;
    ov.querySelector(".tour-title").textContent = s.title;
    ov.querySelector(".tour-text").innerHTML = s.text;
    const link = ov.querySelector(".tour-link");
    link.classList.toggle("hidden", !s.link);
    if (s.link) { link.href = s.link.href; link.textContent = s.link.label; }
    ov.querySelector(".tour-back").style.visibility = i === 0 ? "hidden" : "visible";
    ov.querySelector(".tour-next").textContent = i === 0 ? "SHOW ME AROUND" : i === STEPS.length - 1 ? "LET'S GO" : "NEXT";
    if (el) reveal(el);
    place();
    ov.querySelector(".tour-next").focus({ preventScroll: true });
  }

  // The header stays pinned at the top when you scroll, so make sure the highlighted part isn't
  // hidden underneath it (this happened in short windows): scroll it to just below the header.
  function headerBottom(el) {
    const h = document.querySelector("header.top");
    if (!h || (el && h.contains(el))) return 0;
    return h.getBoundingClientRect().bottom;
  }
  function reveal(el) {
    const hb = headerBottom(el), vh = window.innerHeight, r = el.getBoundingClientRect();
    if (!hb) return; // it's in the header itself, which is always on screen
    if (r.top < hb + 10 || r.bottom > vh - 10) window.scrollBy(0, r.top - hb - 16);
  }

  function place() {
    if (!active) return;
    const s = STEPS[i], el = s.target && document.querySelector(s.target);
    const vw = window.innerWidth, vh = window.innerHeight;
    if (!el) {
      ov.classList.add("centre");
      ring.style.cssText = "";
      card.style.maxHeight = "";
      card.style.left = Math.max(12, (vw - card.offsetWidth) / 2) + "px";
      card.style.top = Math.max(12, (vh - card.offsetHeight) / 2) + "px";
      return;
    }
    ov.classList.remove("centre");
    const r = el.getBoundingClientRect(), pad = 6;
    Object.assign(ring.style, { left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
    const cw = card.offsetWidth, ch = card.offsetHeight, gap = pad + 14;
    let top, left = Math.min(vw - cw - 12, Math.max(12, r.left + r.width / 2 - cw / 2));
    if (r.bottom + gap + ch <= vh - 12) top = r.bottom + gap;                 // below
    else if (r.top - gap - ch >= 12) top = r.top - gap - ch;                   // above
    else if (vw - r.right - gap >= cw + 12) { left = r.right + gap; top = Math.min(vh - ch - 12, Math.max(12, r.top)); } // right
    else if (r.left - gap >= cw + 12) { left = r.left - gap - cw; top = Math.min(vh - ch - 12, Math.max(12, r.top)); }  // left
    else if (vh - 12 - (r.bottom + gap) >= 150) top = r.bottom + gap;          // very short window: below, and the card scrolls
    else top = Math.max(12, vh - ch - 12);                                     // no room anywhere: bottom of the window
    card.style.maxHeight = Math.max(150, vh - 12 - top) + "px";
    card.style.left = left + "px";
    card.style.top = top + "px";
  }

  function start() {
    if (active) return;
    if (!ov) build();
    makeSteps();
    startTab = document.querySelector("nav.modes button.active")?.dataset.tab || "dig";
    active = true;
    ov.classList.add("on");
    document.body.classList.add("touring");
    go(0);
  }
  function end() {
    active = false;
    ov?.classList.remove("on");
    document.body.classList.remove("touring");
    chrome.storage.local.set({ [DONE_KEY]: true });
    if (typeof showTab === "function") showTab("dig");
    document.querySelector('#digTabs [data-dig="search"]')?.click();
  }
  window.startTour = start;

  // Replay from ⚙ settings
  document.getElementById("replayTour")?.addEventListener("click", start);

  // First run: wait until the loading screen has gone, then start.
  chrome.storage.local.get(DONE_KEY).then(async (st) => {
    if (st[DONE_KEY]) return;
    await window.dawChosen; // ask which DAW first, then show the tour
    const wait = () => (document.getElementById("loader") ? setTimeout(wait, 200) : setTimeout(start, 400));
    wait();
  });
})();
