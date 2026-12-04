// DIG → SOUNDS: search single sounds on Freesound (like Splice), preview them and save to your stash.
// Royalty-free only (CC0) is on by default, so sounds can go straight into releases.
// Freesound API: https://freesound.org/docs/api/ (GET /apiv2/search/, token auth).
(() => {
  // Your Freesound API key (freesound.org/apiv2/apply → "Client secret/Api key").
  const FREESOUND_KEY = "FhpV1Gv5YY53udrAKJYP1Hi3h7PFIHnnp1gwhDGK";

  const API = "https://freesound.org/apiv2/search/";
  const FIELDS = "id,name,tags,username,license,duration,previews,images,avg_rating,num_ratings,num_downloads,bpm,tonality";
  const DESKTOP = window.STEMSIEGE_MODE === "desktop";
  const PAGE = 30;
  let state = null; // { key, next, items, total }
  let searchId = 0;
  const audio = new Audio();
  let playing = null;

  const key = () => FREESOUND_KEY || (window.SS_FREESOUND_KEY || "");

  // ---------- Talking to Freesound ----------
  async function fsGet(url, binary = false) {
    if (DESKTOP && window.__nativeCall) {
      const r = await window.__nativeCall("freesound", url);
      if (r?.error) { const e = new Error(r.error); e.status = r.status; throw e; }
      return binary ? r.buf : r.json;
    }
    const res = await fetch(url);
    if (!res.ok) { const e = new Error("Freesound answered " + res.status); e.status = res.status; throw e; }
    return binary ? res.arrayBuffer() : res.json();
  }
  const withKey = (url) => { const u = new URL(url); u.searchParams.set("token", key()); return u.toString(); };

  function licence(l) {
    const s = String(l || "");
    if (/publicdomain\/zero|Creative Commons 0/i.test(s)) return { short: "CC0", free: true, title: "Public domain: use it anywhere, no credit needed." };
    if (/by-nc|NonCommercial/i.test(s)) return { short: "CC BY-NC", free: false, title: "Credit the creator, and no commercial use (so not in releases you sell)." };
    if (/sampling\+/i.test(s)) return { short: "SAMPLING+", free: false, title: "Sampling+ licence: check the terms on Freesound." };
    if (/\/by\/|Attribution/i.test(s)) return { short: "CC BY", free: false, title: "Free to use, but you must credit the creator." };
    return { short: "LICENCE", free: false, title: "Check the licence on Freesound." };
  }

  function buildUrl() {
    const q = $("#sQuery").value.trim();
    const chip = $("#sChips .chip.on")?.dataset.q || "";
    const query = [chip, q].filter(Boolean).join(" ");
    const filters = [];
    if ($("#sFree").checked) filters.push('license:"Creative Commons 0"');
    const type = $("#sType").value;
    if (type === "oneshot") filters.push("duration:[0 TO 3]");
    if (type === "loop") filters.push("tag:loop");
    const u = new URL(API);
    u.searchParams.set("query", query);
    if (filters.length) u.searchParams.set("filter", filters.join(" "));
    u.searchParams.set("sort", $("#sSort").value);
    u.searchParams.set("fields", FIELDS);
    u.searchParams.set("page_size", PAGE);
    u.searchParams.set("group_by_pack", "1"); // one result per pack, so one pack can't fill the list
    return u.toString();
  }

  // ---------- Search ----------
  async function search() {
    const id = ++searchId;
    const status = $("#sStatus"), box = $("#sCards");
    $("#sMore").classList.add("hidden");
    if (!key()) {
      box.innerHTML = "";
      setStatus(status, "SOUNDS isn't connected to Freesound yet.", "err");
      $("#sSetup").classList.remove("hidden");
      return;
    }
    $("#sSetup").classList.add("hidden");
    const url = buildUrl();
    state = { key: url, next: null, items: [], total: 0 };
    setStatus(status, "");
    box.innerHTML = loadingHtml("LOADING SOUNDS");
    try {
      const data = await fsGet(withKey(url));
      if (id !== searchId) return;
      state.items = data.results || [];
      state.total = data.count || 0;
      state.next = data.next;
      render();
      window.gainXP?.("search");
    } catch (e) {
      if (id !== searchId) return;
      box.innerHTML = "";
      setStatus(status, errText(e), "err");
    }
  }

  async function more() {
    if (!state?.next) return;
    const id = searchId, btn = $("#sMore");
    btn.disabled = true; btn.textContent = "LOADING…";
    $("#sCards").insertAdjacentHTML("beforeend", `<div id="sMoreLoading">${loadingHtml("LOADING MORE")}</div>`);
    try {
      const data = await fsGet(withKey(state.next));
      if (id !== searchId) return;
      state.items.push(...(data.results || []));
      state.next = data.next;
      render();
    } catch (e) {
      setStatus($("#sStatus"), errText(e), "err");
    } finally {
      $("#sMoreLoading")?.remove();
      btn.disabled = false; btn.textContent = "LOAD MORE";
    }
  }

  function errText(e) {
    if (e.status === 429) return "Freesound is busy (too many searches right now). Try again in a minute.";
    if (e.status === 401 || e.status === 403) return "Freesound didn't accept StemSiege's key. Try again later.";
    return "Couldn't reach Freesound. Check your connection and try again.";
  }

  // ---------- Results ----------
  const fmtDur = (d) => (d < 10 ? d.toFixed(2) + "s" : d < 60 ? d.toFixed(1) + "s" : Math.floor(d / 60) + ":" + String(Math.round(d % 60)).padStart(2, "0"));

  function render() {
    const box = $("#sCards");
    if (!state.items.length) {
      box.innerHTML = "";
      setStatus($("#sStatus"), $("#sFree").checked ? "No royalty-free sounds for that. Try another word, or untick Royalty-free only." : "No sounds found. Try another word.", "err");
      return;
    }
    setStatus($("#sStatus"), `${state.total.toLocaleString()} sounds on Freesound · showing ${state.items.length}`, "ok");
    box.innerHTML = state.items.map((s, n) => {
      const lic = licence(s.license);
      const meta = [fmtDur(s.duration || 0), s.bpm ? s.bpm + " BPM" : "", s.tonality || ""].filter(Boolean).join(" · ");
      const wave = s.images?.waveform_m || s.images?.waveform_l || "";
      return `
      <div class="scard" data-n="${n}">
        <button class="sp-play" type="button" aria-label="Preview ${esc(s.name)}">▶</button>
        <div class="sp-body">
          <div class="sp-top"><b class="sp-name" title="${esc(s.name)}">${esc(s.name)}</b><span class="sp-lic${lic.free ? " free" : ""}" title="${esc(lic.title)}">${lic.short}</span></div>
          <div class="sp-wave"${wave ? ` style="background-image:url('${esc(wave)}')"` : ""}><i class="sp-prog"></i></div>
          <div class="sp-meta"><span>${esc(meta)}</span><a href="https://freesound.org/s/${s.id}/" target="_blank" rel="noopener" class="sp-by">by ${esc(s.username)} ↗</a></div>
          <div class="sp-tags">${(s.tags || []).slice(0, 5).map((t) => `<span>${esc(t)}</span>`).join("")}</div>
        </div>
        <button class="btn sp-save" type="button">SAVE</button>
      </div>`;
    }).join("");
    $$(".scard", box).forEach((el) => {
      const s = state.items[+el.dataset.n];
      $(".sp-play", el).onclick = () => play(s, el);
      $(".sp-wave", el).onclick = (e) => play(s, el, e);
      $(".sp-save", el).onclick = () => save(s, el);
      $(".sp-by", el).onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: `https://freesound.org/s/${s.id}/` }); };
    });
    $("#sMore").classList.toggle("hidden", !state.next);
  }

  // ---------- Preview ----------
  function play(s, el, ev) {
    const src = s.previews?.["preview-hq-mp3"] || s.previews?.["preview-lq-mp3"];
    if (!src) return;
    const btn = $(".sp-play", el);
    if (playing?.el === el && !audio.paused && !ev) { audio.pause(); return; }
    if (playing?.el !== el) {
      if (playing) { $(".sp-play", playing.el).textContent = "▶"; $(".sp-prog", playing.el).style.width = "0"; playing.el.classList.remove("on"); }
      audio.src = src;
      playing = { el, s };
    }
    if (ev) {
      const r = ev.currentTarget.getBoundingClientRect();
      const seek = () => { audio.currentTime = ((ev.clientX - r.left) / r.width) * (audio.duration || s.duration || 0); };
      audio.readyState ? seek() : audio.addEventListener("loadedmetadata", seek, { once: true });
    }
    audio.play().catch(() => {});
    btn.textContent = "■";
    el.classList.add("on");
  }
  audio.addEventListener("timeupdate", () => {
    if (!playing || !audio.duration) return;
    $(".sp-prog", playing.el).style.width = (audio.currentTime / audio.duration) * 100 + "%";
  });
  const stopUi = () => { if (playing) { $(".sp-play", playing.el).textContent = "▶"; playing.el.classList.remove("on"); } };
  audio.addEventListener("pause", stopUi);
  audio.addEventListener("ended", () => { stopUi(); if (playing) $(".sp-prog", playing.el).style.width = "0"; });

  // ---------- Save to stash (as WAV, ready to drag into a DAW) ----------
  async function save(s, el) {
    const btn = $(".sp-save", el);
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = "…";
    try {
      const src = s.previews?.["preview-hq-mp3"] || s.previews?.["preview-lq-mp3"];
      const buf = await fsGet(src, true);
      let ctx; try { ctx = new AudioContext({ sampleRate: 44100 }); } catch { ctx = new AudioContext(); }
      const audioBuf = await ctx.decodeAudioData(buf.slice(0));
      ctx.close();
      const chans = [];
      for (let c = 0; c < audioBuf.numberOfChannels; c++) {
        const d = audioBuf.getChannelData(c), out = new Int16Array(d.length);
        for (let i = 0; i < d.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(d[i] * 32767)));
        chans.push(out);
      }
      const lic = licence(s.license);
      const base = String(s.name).replace(/\.(wav|mp3|aif+|flac|ogg)$/i, "").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);
      await saveToStash(encodeWav16(chans, audioBuf.sampleRate), "Sounds", `${base}.wav`, {
        source: `Freesound · by ${s.username} · ${lic.short}`,
        credit: lic.free ? "" : `"${s.name}" by ${s.username} (freesound.org/s/${s.id}) · ${lic.short}`,
      });
      btn.textContent = "✓ SAVED";
      if (!lic.free) toast("CREDIT NEEDED", `This sound is ${lic.short}: credit "${esc(s.username)}" if you use it${/NC/.test(lic.short) ? ", and don't use it in anything you sell" : ""}.`);
    } catch (e) {
      console.error(e);
      btn.disabled = false; btn.textContent = "SAVE";
      toast("COULDN'T SAVE", DESKTOP ? "Freesound didn't send the sound. Try again." : "Your browser blocked the download. Open the sound on Freesound ↗ to get it, or use the desktop app.");
    }
  }

  // ---------- Wiring ----------
  $("#sForm").addEventListener("submit", (e) => { e.preventDefault(); search(); });
  $$("#sChips .chip").forEach((c) => c.addEventListener("click", () => {
    const on = !c.classList.contains("on");
    $$("#sChips .chip").forEach((x) => x.classList.remove("on"));
    c.classList.toggle("on", on);
    search();
  }));
  ["#sFree", "#sType", "#sSort"].forEach((sel) => $(sel).addEventListener("change", () => state && search()));
  $("#sMore").addEventListener("click", more);
  // First time the tab opens: show something straight away.
  $('#digTabs [data-dig="sounds"]').addEventListener("click", () => { if (!state) search(); });
})();
