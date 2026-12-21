// DIG → PACKS (beta): finds free sample packs with Google, inside the app.
// Two hidden Google search boxes run side by side: one for the web, one for Reddit. Each search
// asks for "free sample pack", "free samples" and "free midi pack" (or your own words + "free"),
// and LOAD MORE pulls the next page from both. Results are merged into one list of cards.
// In the desktop app, GRAB finds a direct download on the result's page and opens it in OPEN A PACK.

// Built-in engine (StemSiege's own Google engine). ⚙ Settings can override it.
const DEFAULT_CX = "c31e667e7a3614c17";

const EXCLUDE = "-site:youtube.com -site:tiktok.com -site:instagram.com -site:facebook.com";
const CACHE_MS = 60 * 60 * 1000;
const MAX_PAGES = 10; // Google gives up to 10 pages per search
const DESKTOP = window.STEMSIEGE_MODE === "desktop";
// Web version: the StemSiege page checker (a free Cloudflare Worker, see cloudflare/worker.js) reads result
// pages for us, so the website gets real EASY DOWNLOAD labels too. Empty = not set up: the web version guesses.
const CHECK_API = "https://stemsiege-check.hellostemsiege.workers.dev";
const CAN_CHECK = DESKTOP || !!CHECK_API;
if (CAN_CHECK && !DESKTOP) document.querySelector(".gease-bar")?.classList.remove("only-desktop"); // the checker makes "Easy downloads only" work on the web

// ---------- DIG sub-tabs ----------
$$("#digTabs button").forEach((b) => b.addEventListener("click", () => {
  $$("#digTabs button").forEach((x) => x.classList.toggle("active", x === b));
  $$("#tab-dig .digpanel").forEach((p) => p.classList.toggle("active", p.id === "dig-" + b.dataset.dig));
  if (b.dataset.dig === "search") openSearchTab();
}));

let gCategory = "";
$$("#gChips .chip").forEach((c) => c.addEventListener("click", () => {
  const on = !c.classList.contains("on");
  $$("#gChips .chip").forEach((x) => x.classList.remove("on"));
  c.classList.toggle("on", on);
  gCategory = on ? c.dataset.g : "";
  runSearch();
}));
$("#gForm").addEventListener("submit", (e) => { e.preventDefault(); runSearch(); });
$("#gMore").addEventListener("click", () => loadMore());

async function engineId() {
  return ((await chrome.storage.local.get("gcx")).gcx || "").trim() || DEFAULT_CX;
}

// ---------- Google Programmable Search Element ----------
// Rendered into hidden boxes so Google keeps track of pages for us; we read the results and draw our own cards.
// "direct" looks for pages that link straight to Drive, Dropbox, Mediafire or a zip,
// so there are more EASY DOWNLOADs to show.
// Known labels and sites that give away royalty-free packs. They get their own search, a
// TRUSTED SOURCE tag, and sort first among results that are equally easy to download.
const TRUSTED_SITES = ["99sounds.org", "musicradar.com", "goldbaby.co.nz", "blackoctopus-sound.com", "samplesfrommars.com", "thatsound.com", "modeaudio.com", "bedroomproducersblog.com", "sampleswap.org", "ableton.com", "reverb.com"];
const TRUSTED_HOST = new RegExp("(^|\\.)(" + TRUSTED_SITES.map((d) => d.replace(/\./g, "\\.")).join("|") + ")$", "i");
const SOURCES = [
  { src: "sites", gname: "sssites", div: "gEngineSites" },
  { src: "web", gname: "ssweb", div: "gEngineWeb" },
  { src: "reddit", gname: "ssreddit", div: "gEngineReddit" },
  { src: "direct", gname: "ssdirect", div: "gEngineDirect" },
];
const anyMore = () => SOURCES.some((s) => state.more[s.src]);
const waiting = {}; // gname -> resolve(results)
let cseReady = null, cseFor = "";

function loadCse(cx) {
  if (cseReady && cseFor === cx) return cseReady;
  cseFor = cx;
  cseReady = new Promise((resolve, reject) => {
    window.__gcse = {
      parsetags: "explicit",
      searchCallbacks: {
        web: {
          ready: (gname, _q, _promos, results) => {
            const w = waiting[gname];
            if (w) { delete waiting[gname]; w(results || []); }
          },
        },
      },
      initializationCallback: () => {
        try {
          for (const s of SOURCES) {
            google.search.cse.element.render({
              div: s.div, tag: "searchresults-only", gname: s.gname,
              attributes: { enableHistory: false, safeSearch: "active", linkTarget: "_blank", resultSetSize: "filtered_cse" } // 10 per page (the most Google allows),
            });
          }
          resolve();
        } catch (e) { reject(e); }
      },
    };
    const s = document.createElement("script");
    s.src = "https://cse.google.com/cse.js?cx=" + encodeURIComponent(cx);
    s.async = true;
    s.onerror = () => reject(new Error("Couldn't reach Google"));
    document.head.appendChild(s);
    setTimeout(() => reject(new Error("Google search took too long to load")), 15000);
  });
  cseReady.catch(() => { cseReady = null; });
  return cseReady;
}

// Google now loads an invisible reCAPTCHA frame even when search works fine, so a recaptcha frame on
// its own isn't a robot check. It is one when Google says "not a robot", or shows the tick-box frame
// for a source that came back with no results.
function needsRobotCheck(source) {
  const root = (source && document.getElementById(source.div)) || $("#gEngine");
  if (/not a robot/i.test(root.textContent)) return true;
  const tickBox = [...root.querySelectorAll("iframe[src*='recaptcha']")].some((f) => !/size=invisible/i.test(f.src) && /anchor/i.test(f.src));
  return tickBox && !root.querySelector(".gsc-webResult .gs-title");
}

// Run one step (a new search, or "next page") on one source and wait for Google's answer.
// Returns the results, or null if Google wants an "I'm not a robot" tick first.
function step(source, action) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { delete waiting[source.gname]; resolve(needsRobotCheck(source) ? null : []); }, 9000);
    waiting[source.gname] = (r) => { clearTimeout(t); resolve(r); };
    action();
  });
}
function nextPageButton(source, page) {
  return $$(`#${source.div} .gsc-cursor-page`).find((el) => el.textContent.trim() === String(page)) || null;
}

async function withRobotCheck(source, action, id) {
  let results = await step(source, action);
  if (results !== null) return results;
  // Google wants a quick tick. Show its box and wait (the tick re-runs the search).
  $("#gEngine").hidden = false;
  $("#gEngine").classList.add("robot");
  setStatus($("#gStatus"), "Google wants a quick check: tick \"I'm not a robot\" below, then results will load.", "err");
  results = await new Promise((resolve) => { waiting[source.gname] = resolve; });
  $("#gEngine").hidden = true;
  $("#gEngine").classList.remove("robot");
  return id === searchId ? results : [];
}

// One step on one source: a new search ("execute") or the next page ("next").
// The website runs Google's box in the page; the desktop app asks its hidden https search window.
async function doStep(s, action, { q, page }, id) {
  if (DESKTOP) {
    const r = await window.__nativeCall("cseRun", { cx: await engineId(), src: s.src, action, q, page });
    if (r?.error) throw new Error(r.error);
    return { results: r?.results || [], more: !!r?.more };
  }
  if (action === "execute") {
    const results = await withRobotCheck(s, () => google.search.cse.element.getElement(s.gname).execute(q), id);
    return { results, more: !!nextPageButton(s, 2) };
  }
  const el = nextPageButton(s, page);
  if (!el) return { results: [], more: false };
  const results = await withRobotCheck(s, () => el.click(), id);
  return { results, more: !!nextPageButton(s, page + 1) };
}
window.__nativeOn?.("cseRobot", ({ on }) => {
  if (on) setStatus($("#gStatus"), "Google wants a quick check: tick \"I'm not a robot\" in the window that just opened.", "err");
});

// ---------- Search state ----------
function topic() { return [$("#gQuery").value.trim(), gCategory].filter(Boolean).join(" "); }
function queryFor(src) {
  const t = topic();
  const phrases = t
    ? '(free OR "free download" OR "free kit" OR "free sample pack" OR "free samples" OR "free midi pack")'
    : '("free sample pack" OR "free samples" OR "free midi pack")';
  const base = [t, phrases].filter(Boolean).join(" ");
  if (src === "sites") return `${t || "free samples"} (free OR "free download" OR "free sample pack" OR "royalty-free") (${TRUSTED_SITES.map((d) => "site:" + d).join(" OR ")})`;
  if (src === "direct") return `${t} free ("drum kit" OR "sample pack" OR "midi pack" OR samples) ("drive.google.com" OR mediafire OR dropbox OR "direct download" OR ".zip") ${EXCLUDE}`.trim();
  return src === "reddit" ? `${base} site:reddit.com` : `${base} ${EXCLUDE}`;
}

let searchId = 0;
let state = null; // { key, seen: Map, pages: {web, reddit}, more: {web, reddit}, live }

const CACHE_PREFIX = "gcache9:", CACHE_KEEP = 12;
function cacheKey() { return CACHE_PREFIX + topic().toLowerCase(); }
function saveCache() {
  if (!state || !state.seen.size) return;
  // Guessed labels (LIKELY EASY) aren't kept when the checker is available, so a reopened search gets checked properly.
  const items = [...state.seen.values()].map(({ probing, retryAt, tries, ...keep }) => {
    if (CAN_CHECK && keep.ease === "likely") delete keep.ease;
    return keep;
  });
  chrome.storage.local.set({ [state.key]: { at: Date.now(), items, pages: state.pages } });
}

async function runSearch(force = true) {
  const id = ++searchId;
  const cx = await engineId();
  const status = $("#gStatus");
  $("#gMore").classList.add("hidden");
  if (!cx) {
    $("#gSetup").classList.remove("hidden");
    $("#gCards").innerHTML = "";
    setStatus(status, "Google search isn't connected yet (see below).", "err");
    return;
  }
  $("#gSetup").classList.add("hidden");

  state = { key: cacheKey(), seen: new Map(), pages: Object.fromEntries(SOURCES.map((x) => [x.src, 0])), more: Object.fromEntries(SOURCES.map((x) => [x.src, true])), live: false };
  autoRounds = 0; clearTimeout(autoTimer);
  state.digDone = false;
  if (!force) {
    const c = (await chrome.storage.local.get(state.key))[state.key];
    if (c && Date.now() - c.at < CACHE_MS && c.items.length) {
      c.items.forEach((it) => state.seen.set(keyOf(it.url), it));
      state.pages = { ...state.pages, ...(c.pages || {}) };
      renderCards(true);
      return;
    }
  }

  setStatus(status, "Searching free sample sites, Google, Reddit and sample blogs…");
  $("#gCards").innerHTML = loadingHtml("LOADING PACKS");
  try {
    if (!DESKTOP) await loadCse(cx);
    for (const s of SOURCES) {
      if (id !== searchId) return;
      const { results, more } = await doStep(s, "execute", { q: queryFor(s.src) }, id);
      if (id !== searchId) return;
      state.pages[s.src] = 1;
      state.more[s.src] = more;
      results.forEach((r) => addResult(state.seen, r, s.src));
      renderCards(false);
    }
  } catch (e) {
    if (id !== searchId) return;
    setStatus(status, (e.message || "Search failed") + ". Check your connection and try again.", "err");
    if (!state.seen.size) $("#gCards").innerHTML = "";
    return;
  }
  state.live = true;
  renderCards(false);
  saveCache();
  autoFillSoon();
  window.gainXP?.("search");
}

// LOAD MORE: the next page from the web and from Reddit.
async function loadMore(auto = false) {
  if (!state) return;
  const id = searchId;
  const btn = $("#gMore");
  btn.disabled = true; btn.textContent = auto ? "FINDING MORE…" : "LOADING…";
  $("#gCards").insertAdjacentHTML("beforeend", `<div id="gMoreLoading">${loadingHtml(auto ? "FINDING MORE" : "LOADING MORE")}</div>`);
  const before = state.seen.size;
  try {
    if (!state.live) {
      // Results came from the cache: re-run page 1 quietly so Google knows where we are.
      if (!DESKTOP) await loadCse(await engineId());
      for (const s of SOURCES) {
        const { results, more } = await doStep(s, "execute", { q: queryFor(s.src) }, id);
        results.forEach((x) => addResult(state.seen, x, s.src));
        state.pages[s.src] = 1;
        state.more[s.src] = more;
      }
      state.live = true;
    }
    for (const s of SOURCES) {
      if (id !== searchId) return;
      const next = state.pages[s.src] + 1;
      if (!state.more[s.src] || next > MAX_PAGES) { state.more[s.src] = false; continue; }
      const { results, more } = await doStep(s, "next", { page: next }, id);
      state.pages[s.src] = next;
      state.more[s.src] = more;
      results.forEach((x) => addResult(state.seen, x, s.src));
    }
  } catch (e) {
    setStatus($("#gStatus"), (e.message || "Couldn't load more") + ". Try again.", "err");
  } finally {
    btn.disabled = false; btn.textContent = "LOAD MORE";
    $("#gMoreLoading")?.remove();
  }
  if (id !== searchId) return;
  renderCards(false, auto ? null : state.seen.size - before);
  saveCache();
}

// ---------- Results ----------
// Keep only music-production results (drops things like cosmetics "free samples").
const MUSIC = /loop|midi|drum|808|\bkit\b|producer|production|\bbeats?\b|vocal|synth|preset|\bwav\b|music|sounds?\b|\bdaw\b|ableton|fl studio|one.?shots?|serum|splice|hip.?hop|trap|drill|edm|techno|house|lo.?fi|jersey|r\/(drumkits|musicproduction|edmproduction|wearethemusicmakers|ableton|fl_studio|trapproduction|makinghiphop|letsmakemusicnow|samplepacks|audioengineering|synthesizers)/i;
const WEB_PACK_HINT = /drive\.google|google drive|dropbox|mediafire|mega\.nz|\bmega link|wetransfer|we\.tl|gofile|pixeldrain|gumroad|payhip|\.zip\b|direct download|download link/i;
const BLOCK = /youtube\.com|tiktok\.com|instagram\.com|facebook\.com|pinterest\./i;
const keyOf = (url) => url.replace(/^https?:\/\/(www\.|old\.|new\.)?/, "").replace(/\/$/, "").toLowerCase();

function addResult(seen, r, src) {
  let url = r.unescapedUrl || r.url || "";
  try { const u = new URL(url); if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.searchParams.get("q")) url = u.searchParams.get("q"); } catch {}
  url = url.split("#")[0];
  if (!url || BLOCK.test(url)) return;
  const k = keyOf(url);
  if (seen.has(k)) { seen.get(k).hits++; return; }
  let host = "";
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch {}
  const isReddit = /reddit\.com$/.test(host);
  const sub = isReddit ? (url.match(/reddit\.com\/r\/([^/]+)/i) || [])[1] : "";
  let snippet = (r.contentNoFormatting || "").trim();
  let date = "", when = 0;
  const dm = snippet.match(/^(\d{1,2} [A-Z][a-z]{2} \d{4}|[A-Z][a-z]{2} \d{1,2}, \d{4})\s*\.\.\.\s*/);
  if (dm) { date = dm[1]; when = Date.parse(dm[1]) || 0; snippet = snippet.slice(dm[0].length); }
  const text = `${r.titleNoFormatting || ""} ${snippet}`;
  if (!MUSIC.test(text + " " + url + " " + topic())) return;
  seen.set(k, {
    url, host, title: (r.titleNoFormatting || r.title || url).replace(/\s*[-|:]\s*Reddit\s*$/i, ""),
    snippet, date, when,
    source: isReddit ? (sub ? "r/" + sub : "REDDIT") : host,
    reddit: isReddit,
    trusted: TRUSTED_HOST.test(host),
    src,
    // Reddit posts only show once we know a pack link is shared in the post or its comments.
    // Desktop checks the post; the web version can only go by Google's snippet.
    pack: isReddit ? (CAN_CHECK ? undefined : WEB_PACK_HINT.test(text)) : true,
    midi: /\bmidi\b/i.test(text),
    zip: /\.zip(\?|$)/i.test(url),
    hits: 1,
    order: seen.size,
  });
}

// ---------- EASY DOWNLOAD vs REQUIRES EXTRA STEPS ----------
// Desktop app: each result's page is checked in the background with GRAB's link finder:
// a direct download found (zip, Dropbox, Google Drive, Mediafire) = EASY DOWNLOAD (GRAB brings it in);
// none (email, follow, checkout, sign-in, or links elsewhere) = REQUIRES EXTRA STEPS.
// Web version: pages can't be read from a browser, so it judges by the link itself.
const DIRECT_HOSTS = /(^|\.)(dropbox\.com|dropboxusercontent\.com|drive\.google\.com|drive\.usercontent\.google\.com|mediafire\.com)$/i;
const EASE_TTL = 24 * 60 * 60 * 1000;
let easeCache = {};
chrome.storage.local.get("gease").then(({ gease }) => {
  easeCache = gease || {};
  // forget checks older than a day (they'd be re-checked anyway) so this doesn't grow forever
  const now = Date.now(); let dropped = 0;
  for (const [u, c] of Object.entries(easeCache)) if (!c || now - (c.at || 0) > EASE_TTL) { delete easeCache[u]; dropped++; }
  if (dropped) chrome.storage.local.set({ gease: easeCache });
});

// Saved searches: remove caches from older versions of the app, and keep only the 12 most recent
// searches. Everything StemSiege saves shares one small storage space, and if it fills up, XP and
// settings stop saving.
chrome.storage.local.get(null).then((all) => {
  const old = Object.keys(all).filter((k) => k.startsWith("gcache") && !k.startsWith(CACHE_PREFIX));
  const cur = Object.keys(all).filter((k) => k.startsWith(CACHE_PREFIX)).sort((a, b) => (all[b]?.at || 0) - (all[a]?.at || 0));
  const drop = [...old, ...cur.slice(CACHE_KEEP)];
  if (drop.length) chrome.storage.local.remove(drop);
});
function guessEase(it) {
  if (it.zip || DIRECT_HOSTS.test(it.host)) return "easy";
  return WEB_PACK_HINT.test(`${it.title} ${it.snippet}`) ? "likely" : "extra";
}
function easeOf(it) {
  if (it.ease) return it.ease;
  if (!CAN_CHECK) return (it.ease = guessEase(it));
  const c = easeCache[it.url];
  if (c && Date.now() - c.at < EASE_TTL) { if (it.reddit) it.pack = c.pack ?? c.ease === "easy"; return (it.ease = c.ease); }
  return null; // still checking
}
function easeTag(ease) {
  if (ease === "easy") return '<span class="gease easy" title="' + (DESKTOP ? "A direct download is on this page: GRAB brings the pack straight into StemSiege." : "Links straight to a downloadable file.") + '">EASY DOWNLOAD</span>';
  if (ease === "extra") return '<span class="gease extra" title="' + (DESKTOP ? "No direct download on this page: it needs an email, a follow, a checkout, a sign-in or a click through to another site." : "Open the page to find the download: it may need an email, a follow, a sign-in or another click.") + '">REQUIRES EXTRA STEPS</span>';
  if (ease === "likely") return '<span class="gease likely" title="Google\'s preview mentions a Google Drive, Dropbox or Mediafire link, so there\'s probably a direct download on the page.">LIKELY EASY</span>';
  return '<span class="gease checking" title="Checking the page for a direct download…">CHECKING…</span>';
}
// Ask whether a result page has a direct download: the desktop app reads it itself, the website asks the checker.
async function checkPage(url) {
  if (DESKTOP) return window.__nativeCall("grabFind", url);
  const r = await fetch(`${CHECK_API.replace(/\/$/, "")}/check?url=${encodeURIComponent(url)}`);
  if (!r.ok) return { error: "checker " + r.status };
  const d = await r.json();
  return d.error ? { error: d.error } : { pack: d.pack, links: d.links || [] };
}
let probeQueue = [], probing = 0, probingReddit = 0;
function queueProbes(list) {
  if (!CAN_CHECK) return;
  const want = new Set(probeQueue.map((i) => i.url));
  const busy = new Set([...want, ...(state ? [...state.seen.values()].filter((x) => x.probing).map((x) => x.url) : [])]);
  for (const it of list) if (!easeOf(it) && !it.probing && !it.retryAt && !busy.has(it.url)) { probeQueue.push(it); busy.add(it.url); }
  // Check the most promising pages first (direct links, pages that mention Drive/Dropbox/Mediafire), so easy downloads show sooner.
  const hint = (i) => (i.zip || DIRECT_HOSTS.test(i.host) ? 0 : WEB_PACK_HINT.test(i.title + " " + i.snippet) || i.src === "direct" ? 1 : i.reddit ? 3 : 2);
  probeQueue.sort((a, b) => hint(a) - hint(b));
  pumpProbes();
}
// Pages are checked 6 at a time; Reddit one at a time (it rate-limits). A page that fails to load
// (rate limit, timeout, blocked) is retried twice before it counts as REQUIRES EXTRA STEPS, and a
// failure is only remembered for 15 minutes, so a bad moment doesn't hide an easy download for a day.
const RETRY_MS = [3000, 8000];
function pumpProbes() {
  for (let i = 0; i < probeQueue.length && probing < 6; ) {
    const it = probeQueue[i];
    if (it.reddit && probingReddit >= 1) { i++; continue; }
    probeQueue.splice(i, 1);
    it.probing = true; probing++; if (it.reddit) probingReddit++;
    const finish = (ease, links, ttl, pack) => {
      easeCache[it.url] = { ease, pack, at: Date.now() - (EASE_TTL - ttl) };
      chrome.storage.local.set({ gease: easeCache });
      const same = [it, ...(state ? [...state.seen.values()].filter((x) => x.url === it.url && x !== it) : [])];
      same.forEach((x) => { x.ease = ease; x.links = links; if (x.reddit) x.pack = pack; });
      if (it.reddit || ease === "easy") redditVerdictSoon(); else updateEase(it);
    };
    checkPage(it.url)
      .then((res) => {
        if (res && res.links && res.links.length) return finish("easy", res.links, EASE_TTL, true);
        if (res && !res.error) return finish("extra", [], EASE_TTL, !!res.pack);
        throw new Error(res?.error || "no answer");
      })
      .catch(() => {
        it.tries = (it.tries || 0) + 1;
        if (it.tries <= RETRY_MS.length) {
          it.retryAt = Date.now() + RETRY_MS[it.tries - 1];
          setTimeout(() => { it.retryAt = 0; probeQueue.push(it); pumpProbes(); }, RETRY_MS[it.tries - 1]);
        } else finish("extra", [], 15 * 60 * 1000, false);
      })
      .finally(() => { it.probing = false; probing--; if (it.reddit) probingReddit--; pumpProbes(); autoFillSoon(); });
  }
}

// ---------- Get as many results as possible ----------
// After a search, keep pulling more pages in the background (spaced out, so Google doesn't
// ask for a robot check) until there are plenty of EASY DOWNLOADs or Google runs out.
const EASY_TARGET = 15, EASY_ONLY_TARGET = 12; // "Easy downloads only" keeps digging until at least ~10-12 show
let autoRounds = 0, autoTimer = 0, autoBusy = false, lastRound = 0;
function easyCount() { return state ? [...state.seen.values()].filter((i) => i.ease === "easy").length : 0; }
function stillChecking() { return state ? [...state.seen.values()].filter((i) => !i.ease && !i.reddit).length > 6 : false; }
function autoFillSoon(delay = 1800) {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(autoFill, delay);
}
async function autoFill() {
  if (!state || !state.live || autoBusy) return;
  const easyOnly = $("#gEasyOnly").checked;
  const maxRounds = easyOnly ? (CAN_CHECK ? MAX_PAGES - 1 : 4) : (CAN_CHECK ? 4 : 2);
  if (autoRounds >= maxRounds || easyCount() >= (easyOnly ? EASY_ONLY_TARGET : EASY_TARGET)) return digDone();
  if (!anyMore()) return digDone();
  if (CAN_CHECK && stillChecking()) return; // let most of this page's results get checked first
  if (Date.now() - lastRound < 2500) return autoFillSoon(2500 - (Date.now() - lastRound)); // pace Google requests
  autoBusy = true; autoRounds++; lastRound = Date.now();
  try { await loadMore(true); } finally { autoBusy = false; }
  if (!CAN_CHECK) autoFillSoon();
}

function digDone() {
  if (!state || state.digDone) return;
  state.digDone = true;
  renderCards(false);
}

let redditTimer = 0;
function redditVerdictSoon() {
  clearTimeout(redditTimer);
  redditTimer = setTimeout(() => state && renderCards(false), 1200);
}
const shown = (i) => !i.reddit || i.pack === true;
function updateEase(it) {
  const card = $$("#gCards .gcard").find((c) => c.dataset.url === it.url);
  if (!card) return;
  $(".gease", card).outerHTML = easeTag(it.ease);
  if ($("#gEasyOnly").checked && it.ease !== "easy") card.classList.add("hidden");
  easeSummary();
}
function easeSummary() {
  const all = [...state.seen.values()].filter(shown);
  const easy = all.filter((i) => i.ease === "easy").length, pending = all.filter((i) => !i.ease).length;
  $("#gEaseCount").textContent = pending ? `${easy} easy so far · checking ${pending}…` : `${easy} easy download${easy === 1 ? "" : "s"}`;
}
$("#gEasyOnly").addEventListener("change", () => {
  if (!state) return;
  if ($("#gEasyOnly").checked) { state.digDone = false; autoRounds = Math.min(autoRounds, 2); }
  renderCards(false);
  autoFillSoon(300);
});

function rank(items) {
  // Pages that matched more than one search first, then newest, then Google's order.
  const e = (i) => (i.ease === "easy" ? 0 : i.ease === "likely" ? 1 : i.ease ? 3 : 2);
  return [...items].sort((a, b) => (e(a) - e(b)) || ((b.trusted ? 1 : 0) - (a.trusted ? 1 : 0)) || (b.hits - a.hits) || (b.when - a.when) || (a.order - b.order));
}

function renderCards(cached, added = null) {
  const box = $("#gCards");
  const all = [...state.seen.values()];
  all.forEach(easeOf);
  const easyOnly = $("#gEasyOnly").checked;
  const checkingReddit = all.filter((i) => i.reddit && i.pack === undefined).length;
  const list = rank(all.filter(shown)).filter((i) => !easyOnly || i.ease === "easy" || (CAN_CHECK && !i.ease));
  const more = $("#gMore");
  const canMore = cached || anyMore();
  more.classList.toggle("hidden", !list.length || !canMore);
  const digging = CAN_CHECK && easyOnly && state.live && !state.digDone && !cached;
  if (!list.length) {
    box.innerHTML = digging ? loadingHtml("FINDING EASY DOWNLOADS") : checkingReddit ? loadingHtml("CHECKING POSTS") : "";
    if (digging) { setStatus($("#gStatus"), "Looking for packs with a direct download…"); queueProbes(all); autoFillSoon(600); return; }
    if (state.live && !checkingReddit) setStatus($("#gStatus"), "No free packs found for that. Try a broader word, or clear the filter.", "err");
    queueProbes(all);
    return;
  }
  const visible = list.filter((i) => !(easyOnly && CAN_CHECK && !i.ease));
  const reddit = visible.filter((i) => i.reddit).length;
  const extra = added === null ? "" : added ? ` · ${added} new` : " · no new results on the next page";
  const checking = checkingReddit ? ` · checking ${checkingReddit} Reddit post${checkingReddit === 1 ? "" : "s"} for pack links…` : "";
  const fewEasy = CAN_CHECK && easyOnly && state.digDone && visible.length < 10 ? ` · that's every easy download Google has for this search, try a broader word` : "";
  setStatus($("#gStatus"), `${visible.length} ${easyOnly && CAN_CHECK ? "easy downloads" : "free pack pages"} found · ${reddit} from Reddit${cached ? " · from the last hour" : ""}${extra}${checking}${fewEasy}`, "ok");
  box.innerHTML = list.map((i, n) => `
    <div class="gcard${i.reddit ? " reddit" : ""}${easyOnly && CAN_CHECK && !i.ease ? " hidden" : ""}" data-n="${n}" data-url="${esc(i.url)}">
      <div class="gcard-top">
        ${easeTag(i.ease)}${i.trusted ? '<span class="gtrust" title="A known label or site that gives away royalty-free packs">TRUSTED SOURCE</span>' : ""}
        <span class="gsrc">${esc(i.source)}</span>
        ${i.date ? `<span class="gdate">${esc(i.date)}</span>` : ""}${i.midi ? '<span class="gtag">MIDI</span>' : ""}${i.zip ? '<span class="gtag">ZIP</span>' : ""}
      </div>
      <a class="gtitle" href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.title)}</a>
      ${i.snippet ? `<p class="gsnip">${esc(i.snippet)}</p>` : ""}
      <div class="gcard-actions">
        ${DESKTOP ? '<button class="btn ggrab" title="Find the download on this page and open the pack here">⬇ GRAB</button>' : i.links?.[0]?.url ? `<a class="btn gdl" href="${esc(i.links[0].url)}" target="_blank" rel="noopener" title="Download the pack (${esc(i.links[0].label || i.links[0].kind)})">⬇ DOWNLOAD</a>` : ""}
        <button class="btn ${DESKTOP || i.links?.[0]?.url ? "ghost " : ""}gopen">OPEN ↗</button>
        <span class="ghost-url">${esc(i.host)}</span>
      </div>
      <div class="ggrab-box hidden"></div>
    </div>`).join("") + (digging ? `<div id="gDigging">${loadingHtml("FINDING MORE EASY DOWNLOADS")}</div>` : "");
  $$(".gcard", box).forEach((el) => {
    const it = list[+el.dataset.n];
    const open = (e) => { e?.preventDefault(); chrome.tabs.create({ url: it.url }); startWatch(it); };
    $(".gopen", el).onclick = open;
    $(".gtitle", el).onclick = open;
    if (DESKTOP) $(".ggrab", el).onclick = () => grab(it, el);
  });
  easeSummary();
  queueProbes(all);
  if (digging) autoFillSoon(1200);
}

// ---------- Watch Downloads after OPEN ↗ (desktop app) ----------
// When you open a result in your browser and download the pack there, StemSiege spots the new .zip
// in your Downloads folder, opens it in OPEN A PACK and hides your other downloads.
let dlWatch = null;
function stopWatch(msg) {
  if (dlWatch) { clearInterval(dlWatch.timer); dlWatch = null; }
  $("#gWatch").classList.add("hidden");
  if (msg) toast("DIG", msg);
}
async function startWatch(it) {
  if (!DESKTOP || !window.listRecentZips) return;
  stopWatch();
  const before = new Set(((await window.listRecentZips()) || []).map((z) => z.path));
  const since = Date.now() - 5000;
  const w = (dlWatch = { started: Date.now(), timer: null });
  $("#gWatch").classList.remove("hidden");
  $("#gWatch .gwatch-text").textContent = `Download the pack from ${it.host} and it'll open here automatically.`;
  w.timer = setInterval(async () => {
    if (dlWatch !== w) return;
    if (Date.now() - w.started > 20 * 60 * 1000) return stopWatch();
    let zips = [];
    try { zips = (await window.listRecentZips()) || []; } catch { return; }
    const fresh = zips.find((z) => !before.has(z.path) && z.modified >= since);
    if (!fresh) return;
    stopWatch();
    sfx("get");
    const f = await window.packArrived(fresh, { ...it, fromDownloads: true });
    const moved = f && f.path !== fresh.path;
    toast("NEW PACK!", `${fresh.name} is open in OPEN A PACK${moved ? " and moved to Music/StemSiege/Packs" : ""}. It's in STASH → PACKS too.`);
  }, 2500);
}
$("#gWatchStop").addEventListener("click", () => stopWatch());

// ---------- GRAB (desktop app) ----------
const KIND_LABEL = { zip: "ZIP", dropbox: "DROPBOX", drive: "GOOGLE DRIVE", mediafire: "MEDIAFIRE" };
const grabBars = {};
window.__nativeOn?.("grabProgress", ({ id, got, total }) => {
  const el = grabBars[id];
  if (!el) return;
  el.textContent = total ? `Downloading… ${Math.round((got / total) * 100)}% (${(got / 1048576).toFixed(1)} MB)` : `Downloading… ${(got / 1048576).toFixed(1)} MB`;
});

async function grab(it, card) {
  const btn = $(".ggrab", card), box = $(".ggrab-box", card);
  btn.disabled = true; btn.textContent = "LOOKING…";
  box.classList.remove("hidden");
  box.innerHTML = '<span class="muted small">Reading the page for a download link…</span>';
  const res = it.links?.length ? { links: it.links } : await window.__nativeCall("grabFind", it.url);
  btn.disabled = false; btn.textContent = "⬇ GRAB";
  if (res.error || !res.links?.length) {
    box.innerHTML = `<span class="muted small">${res.error ? esc(res.error) + ". " : "No direct download on this page (it may need an email, a follow, or a click on the site). "}</span><button class="btn ghost gopen2">OPEN THE PAGE ↗</button>`;
    $(".gopen2", box).onclick = () => { chrome.tabs.create({ url: it.url }); startWatch(it); };
    return;
  }
  if (res.links.length === 1) return grabLink(res.links[0], it, box);
  box.innerHTML = `<div class="muted small">Found ${res.links.length} downloads on this page:</div>` + res.links.map((l, n) => `
    <div class="glink"><span class="gtag">${KIND_LABEL[l.kind] || l.kind}</span><span class="glabel">${esc(l.label || "")}</span><button class="btn" data-n="${n}">⬇ GRAB</button></div>`).join("");
  $$(".glink .btn", box).forEach((b) => (b.onclick = () => grabLink(res.links[+b.dataset.n], it, box)));
}

async function grabLink(link, it, box) {
  box.innerHTML = `<span class="muted small gprog">Downloading from ${KIND_LABEL[link.kind] || "the site"}…</span>`;
  grabBars[link.id] = $(".gprog", box);
  const res = await window.__nativeCall("grabDownload", link.id);
  delete grabBars[link.id];
  if (res.error) {
    box.innerHTML = `<span class="muted small">${esc(res.error)}</span> <button class="btn ghost gopen2">OPEN THE PAGE ↗</button>`;
    $(".gopen2", box).onclick = () => { chrome.tabs.create({ url: it.url }); startWatch(it); };
    return;
  }
  box.innerHTML = `<span class="small" style="color:var(--accent2)">✓ Saved to Music/StemSiege/Packs · opening it in OPEN A PACK…</span>`;
  sfx("get");
  stopWatch();
  await window.packArrived(res.file, it); // already saved in Music/StemSiege/Packs
}

let searchedOnce = false;
function openSearchTab() {
  if (!searchedOnce) { searchedOnce = true; runSearch(false); }
}

// ---------- ⚙ Settings field (optional override) ----------
(async () => { $("#gcx").value = ((await chrome.storage.local.get("gcx")).gcx || ""); })();
$("#saveSettings").addEventListener("click", async () => {
  await chrome.storage.local.set({ gcx: $("#gcx").value.trim() });
  cseReady = null; searchedOnce = false;
});

// Google's search box adds "gsc-overflow-hidden" to <body> (meant for its own pop-up results,
// which StemSiege doesn't use), and that stops the whole page scrolling. Undo it whenever it appears.
// It can also pop its results open as a full-window overlay: close that the moment it appears.
function closeGoogleOverlay() {
  document.body.classList.remove("gsc-overflow-hidden");
  document.documentElement.classList.remove("gsc-overflow-hidden");
  document.querySelectorAll(".gsc-modal-background-image-visible").forEach((el) => el.classList.remove("gsc-modal-background-image-visible"));
}
new MutationObserver(() => {
  if (document.body.classList.contains("gsc-overflow-hidden") || document.querySelector(".gsc-modal-background-image-visible")) closeGoogleOverlay();
}).observe(document.body, { attributes: true, subtree: true, attributeFilter: ["class"] });

// PACKS is DIG's first tab and opens by default: start searching straight away.
if ($("#dig-search").classList.contains("active")) setTimeout(openSearchTab, 0);
