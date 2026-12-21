// DIG → ACAPELLAS: vocals to flip, from ccMixter (ccmixter.org): a cappellas shared under Creative
// Commons licences. Search, preview, check the licence and save to your stash.
// Browsers can't reach ccMixter directly, so search and saving go through StemSiege's Cloudflare
// Worker (/ccm and /ccm-file), which only talks to ccMixter.
(() => {
  const API = "https://stemsiege-check.hellostemsiege.workers.dev";
  const CHUNK = 12, CHUNKS = 1; // ccMixter's server is slow and easily overloaded: one modest request at a time
  const DESKTOP = window.STEMSIEGE_MODE === "desktop";
  const audio = new Audio();
  audio.preload = "none";
  let state = null; // { offset, items, more }
  let searchId = 0, playing = null;

  // ---------- Licences ----------
  // ccMixter uploads are Creative Commons. "Released tracks" means licences that allow commercial use.
  function licence(it) {
    const s = `${it.license_url || ""} ${it.license_name || ""}`;
    if (/publicdomain|public domain|\bcc0\b/i.test(s)) return { short: "PUBLIC DOMAIN", free: true, commercial: true, title: "Public domain: use it anywhere, no credit needed." };
    if (/sampling\+|sampling-plus/i.test(s)) return { short: "SAMPLING+", free: false, commercial: false, title: "Sampling+: you can sample it, with credit, but not use the whole thing commercially. Check the terms." };
    if (/-nc|noncommercial|non-commercial/i.test(s)) return { short: "CC BY-NC", free: false, commercial: false, title: "Credit the artist, and no commercial use (so not in releases you sell)." };
    if (/by-sa|sharealike|share-alike/i.test(s)) return { short: "CC BY-SA", free: false, commercial: true, title: "Credit the artist, and release your track under the same licence." };
    if (/\/by\/|attribution/i.test(s)) return { short: "CC BY", free: false, commercial: true, title: "Free to use in released tracks: just credit the artist." };
    return { short: "CC", free: false, commercial: false, title: "Check the licence on ccMixter before you release anything with it." };
  }

  // ---------- Reading ccMixter's results ----------
  const pick = (...v) => v.find((x) => x != null && x !== "");
  // An upload can hold several files (e.g. a full remix plus "Lead Vox" and "Harmony"), so pick the
  // vocal: names like a cappella / vocals / vox first, and never a mix or instrumental if there's a choice.
  const VOCAL = /a.?cap+el+a|a.?pel+a|\bvocals?\b|\bvox\b|\bvoice\b|\bsung\b|\brap\b|\bverse\b|\bhook\b|\bchorus\b|\blead\b/i;
  const NOT_VOCAL = /\bmix\b|remix|instrumental|\binst\b|backing|\bbeat\b|\bmusic\b|karaoke|\bdemo\b|preview/i;
  const ext = (f) => (f.download_url || f.file_name || "").match(/\.(mp3|wav|flac|ogg|aiff?)$/i)?.[1]?.toLowerCase() || "";
  function fileOf(it) {
    const files = (Array.isArray(it.files) ? it.files : []).filter((f) => ext(f));
    const label = (f) => `${f.file_nicname || ""} ${f.file_name || ""}`;
    const score = (f) => (VOCAL.test(label(f)) ? 0 : 2) + (NOT_VOCAL.test(label(f)) ? 3 : 0) + (/^(a.?cap+el+a|full|main)/i.test(f.file_nicname || "") ? -1 : 0);
    const ranked = [...files].sort((a, b) => score(a) - score(b) || (a.file_order || 0) - (b.file_order || 0));
    const top = ranked[0];
    if (!top) return { preview: "", save: "", name: "", info: {} };
    // same take, best format: a lossless copy to save if there is one, an mp3 to preview
    const sameTake = files.filter((f) => (f.file_nicname || "") === (top.file_nicname || "") && score(f) === score(top));
    const mp3 = sameTake.find((f) => ext(f) === "mp3") || (ext(top) === "mp3" ? top : null);
    const best = sameTake.find((f) => /^(wav|flac|aiff?)$/.test(ext(f))) || top;
    const fix = (u) => (u ? String(u).replace(/^http:/, "https:") : "");
    return { preview: fix((mp3 || best).download_url), save: fix(best.download_url), name: best.file_name || "", nic: top.file_nicname || "", info: (mp3 || best).file_format_info || {} };
  }
  function bpmOf(it) {
    const b = pick(it.upload_extra?.bpm, it.bpm);
    if (b && +b > 40 && +b < 220) return Math.round(+b);
    const tags = String(pick(it.upload_tags, it.upload_extra?.usertags, "")).split(/[,\s]+/);
    const t = tags.find((x) => /^bpm_?\d{2,3}$/i.test(x) || /^\d{2,3}_?bpm$/i.test(x));
    return t ? +t.replace(/\D/g, "") : 0;
  }
  function tagsOf(it) {
    const skip = /^(acappella|a_cappella|acapella|media|audio|mp3|wav|flac|bpm_?\d+|\d+_?bpm|remix|sample|in_remix|editorial_pick|non_commercial|attribution|ccplus|pd|sampling_plus|stereo|mono|\d+k|\d+_?kbps|cbr|vbr|.*_licen[cs]e)$/i;
    return String(pick(it.upload_extra?.usertags, it.upload_tags, "")).split(/[,\s]+/).filter((t) => t && !skip.test(t)).slice(0, 5);
  }
  const durOf = (info) => String(info?.ps || "").replace(/^0+:/, "") || "";

  // ---------- Search ----------
  function query(offset) {
    const u = new URL(API + "/ccm");
    const chip = $("#aChips .chip.on")?.dataset.tag || "";
    u.searchParams.set("tags", ["acappella", chip].filter(Boolean).join("+"));
    if (chip) u.searchParams.set("type", "all");
    const q = $("#aQuery").value.trim();
    if (q) u.searchParams.set("search", q);
    u.searchParams.set("sort", $("#aSort").value);
    u.searchParams.set("ord", "DESC");
    u.searchParams.set("limit", String(CHUNK));
    u.searchParams.set("offset", String(offset));
    return u.toString();
  }
  // StemSiege is about human-made music, so leave out uploads tagged as AI-generated.
  const isAI = (it) => /(^|,)\s*ai_?(generated|vocals?|voice)?\s*(,|$)|suno|udio/i.test(`${it.upload_tags || ""},${it.upload_extra?.usertags || ""}`);
  // A few small batches side by side; any that ccMixter fails to answer are just skipped.
  async function fetchPage(offset) {
    const parts = await Promise.all(Array.from({ length: CHUNKS }, async (_, k) => {
      try {
        const res = await fetch(query(offset + k * CHUNK));
        if (!res.ok) return null;
        const data = await res.json();
        return Array.isArray(data) ? data : null;
      } catch { return null; }
    }));
    if (parts.every((p) => p === null)) {
      // one more go after a short pause: ccMixter often answers the second time
      await new Promise((r) => setTimeout(r, 1500));
      const res = await fetch(query(offset)).catch(() => null);
      const data = res && res.ok ? await res.json().catch(() => null) : null;
      if (!Array.isArray(data)) throw new Error("ccMixter didn't answer");
      parts[0] = data;
    }
    const got = parts.filter(Boolean);
    const raw = got.flat();
    return { raw, full: got.some((p) => p.length >= CHUNK), list: raw.filter((it) => fileOf(it).preview && !isAI(it)) };
  }

  async function search() {
    const id = ++searchId;
    stop();
    state = { offset: 0, items: [], more: false };
    $("#aMore").classList.add("hidden");
    $("#aCards").innerHTML = loadingHtml("LOADING ACAPELLAS");
    setStatus($("#aStatus"), "Searching ccMixter… its server is slow, so this can take up to 30 seconds");
    try {
      const raw = await fetchPage(0);
      if (id !== searchId) return;
      add(raw);
      render();
      window.gainXP?.("search");
    } catch (e) {
      if (id !== searchId) return;
      console.error(e);
      $("#aCards").innerHTML = "";
      setStatus($("#aStatus"), "ccMixter's server didn't answer (it's often slow). Try again in a moment.", "err");
    }
  }
  function add(page) {
    state.more = page.full;
    state.offset += CHUNK * CHUNKS;
    const ok = $("#aCommercial").checked ? page.list.filter((it) => licence(it).commercial) : page.list;
    const seen = new Set(state.items.map((x) => x.upload_id));
    ok.forEach((it) => { if (!seen.has(it.upload_id)) state.items.push(it); });
  }
  async function more() {
    if (!state?.more) return;
    const id = searchId, btn = $("#aMore");
    btn.disabled = true; btn.textContent = "LOADING…";
    try {
      const raw = await fetchPage(state.offset);
      if (id !== searchId) return;
      add(raw);
      render();
    } catch { toast("COULDN'T LOAD MORE", "ccMixter's server is slow right now. Try again in a moment."); }
    finally { btn.disabled = false; btn.textContent = "LOAD MORE"; }
  }

  // ---------- Results ----------
  function render() {
    const box = $("#aCards");
    if (!state.items.length) {
      box.innerHTML = "";
      setStatus($("#aStatus"), $("#aCommercial").checked ? "No a cappellas you can release with for that. Try another word, or untick OK for released tracks." : "No a cappellas found. Try another word or genre.", "err");
      $("#aMore").classList.add("hidden");
      return;
    }
    setStatus($("#aStatus"), `${state.items.length} a cappellas from ccMixter${state.more ? " · more below" : ""}`, "ok");
    box.innerHTML = state.items.map((it, n) => {
      const lic = licence(it), f = fileOf(it), bpm = bpmOf(it);
      const artist = pick(it.user_real_name, it.user_name, "unknown artist");
      const meta = [f.nic && !/^(a.?cap+el+a|full|main)/i.test(f.nic) ? f.nic : "", durOf(f.info), bpm ? bpm + " BPM" : ""].filter(Boolean).join(" · ");
      const title = pick(it.upload_name, f.name, "Untitled");
      return `
      <div class="scard acard" data-n="${n}">
        <button class="sp-play" type="button" aria-label="Preview ${esc(title)}">▶</button>
        <div class="sp-body">
          <div class="sp-top"><b class="sp-name" title="${esc(title)}">${esc(title)}</b><span class="sp-lic${lic.commercial ? " free" : ""}" title="${esc(lic.title)}">${lic.short}</span></div>
          <div class="sp-wave a-wave"><i class="sp-prog"></i></div>
          <div class="sp-meta"><span>${esc(meta)}</span><a href="${esc(pick(it.file_page_url, "https://ccmixter.org"))}" target="_blank" rel="noopener" class="sp-by">by ${esc(artist)} ↗</a></div>
          <div class="sp-tags">${tagsOf(it).map((t) => `<span>${esc(t.replace(/_/g, " "))}</span>`).join("")}</div>
        </div>
        <button class="btn sp-save" type="button">SAVE</button>
      </div>`;
    }).join("");
    $$(".acard", box).forEach((el) => {
      const it = state.items[+el.dataset.n];
      $(".sp-play", el).onclick = () => play(it, el);
      $(".sp-wave", el).onclick = (e) => play(it, el, e);
      $(".sp-save", el).onclick = () => save(it, el);
      $(".sp-by", el).onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: pick(it.file_page_url, "https://ccmixter.org") }); };
    });
    $("#aMore").classList.toggle("hidden", !state.more);
  }

  // ---------- Preview ----------
  function stop() { if (!audio.paused) audio.pause(); }
  function play(it, el, ev) {
    const src = fileOf(it).preview;
    if (!src) return;
    if (playing?.el === el && !audio.paused && !ev) { audio.pause(); return; }
    if (playing?.el !== el) {
      if (playing) { $(".sp-play", playing.el).textContent = "▶"; $(".sp-prog", playing.el).style.width = "0"; playing.el.classList.remove("on"); }
      audio.src = src;
      playing = { el, it };
    }
    if (ev) {
      const r = ev.currentTarget.getBoundingClientRect();
      const seek = () => { if (audio.duration) audio.currentTime = ((ev.clientX - r.left) / r.width) * audio.duration; };
      audio.readyState ? seek() : audio.addEventListener("loadedmetadata", seek, { once: true });
    }
    audio.play().catch(() => {});
    $(".sp-play", el).textContent = "■";
    el.classList.add("on");
  }
  audio.addEventListener("timeupdate", () => {
    if (!playing || !audio.duration) return;
    $(".sp-prog", playing.el).style.width = (audio.currentTime / audio.duration) * 100 + "%";
  });
  const stopUi = () => { if (playing) { $(".sp-play", playing.el).textContent = "▶"; playing.el.classList.remove("on"); } };
  audio.addEventListener("pause", stopUi);
  audio.addEventListener("ended", () => { stopUi(); if (playing) $(".sp-prog", playing.el).style.width = "0"; });
  // Leaving DIG or switching sub-tab stops the preview.
  $$("nav.modes button, #digTabs button").forEach((b) => b.addEventListener("click", () => { if (b.dataset.dig !== "acapellas") stop(); }));

  // ---------- Save to stash (the original file, so nothing is lost) ----------
  async function save(it, el) {
    const btn = $(".sp-save", el);
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = "…";
    try {
      const f = fileOf(it), lic = licence(it);
      const res = await fetch(API + "/ccm-file?u=" + encodeURIComponent(f.save));
      if (!res.ok) throw new Error("ccMixter answered " + res.status);
      const blob = await res.blob();
      const ext = (f.save.match(/\.(mp3|wav|flac|ogg|aiff?)(?:$|\?)/i) || [, "mp3"])[1].toLowerCase();
      const artist = pick(it.user_real_name, it.user_name, "unknown");
      const title = pick(it.upload_name, "acapella");
      const bpm = bpmOf(it);
      const base = `${artist} - ${title}${bpm ? ` (${bpm} BPM)` : ""}`.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 90);
      await saveToStash(blob, "Acapellas", `${base}.${ext}`, {
        kind: "stem",
        source: `ccMixter · by ${artist} · ${lic.short}`,
        credit: lic.free ? "" : `"${title}" by ${artist} (${pick(it.file_page_url, "ccmixter.org")}) · ${lic.short}`,
      });
      btn.textContent = "✓ SAVED";
      if (!lic.free) toast("CREDIT THE ARTIST", `This a cappella is ${lic.short}: credit "${esc(artist)}" if you use it${lic.commercial ? "" : ", and don't use it in anything you sell"}.`);
    } catch (e) {
      console.error(e);
      btn.disabled = false; btn.textContent = "SAVE";
      toast("COULDN'T SAVE", "ccMixter didn't send the file. Try again, or open it on ccMixter ↗.");
    }
  }

  // ---------- Wiring ----------
  $("#aForm").addEventListener("submit", (e) => { e.preventDefault(); search(); });
  $$("#aChips .chip").forEach((c) => c.addEventListener("click", () => {
    const on = !c.classList.contains("on");
    $$("#aChips .chip").forEach((x) => x.classList.remove("on"));
    c.classList.toggle("on", on);
    search();
  }));
  ["#aCommercial", "#aSort"].forEach((sel) => $(sel).addEventListener("change", () => state && search()));
  $("#aMore").addEventListener("click", more);
  $('#digTabs [data-dig="acapellas"]').addEventListener("click", () => { if (!state) search(); });
})();
