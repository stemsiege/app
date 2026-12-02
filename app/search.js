// DIG → SEARCH ONLINE (beta): finds free sample packs with Google, inside the app.
// It runs two Google searches (the web + Reddit) for "free sample pack", "free samples" and
// "free midi pack" (or your own words + "free") through a Google Programmable Search engine,
// then merges the results into one list of cards.

// Built-in engine (set when StemSiege's own Google engine is created). ⚙ Settings can override it.
const DEFAULT_CX = "c31e667e7a3614c17";

const PHRASES = ['"free sample pack"', '"free samples"', '"free midi pack"'];
const EXCLUDE = "-site:youtube.com -site:tiktok.com -site:instagram.com -site:facebook.com";
const CACHE_MS = 60 * 60 * 1000;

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

async function engineId() {
  return ((await chrome.storage.local.get("gcx")).gcx || "").trim() || DEFAULT_CX;
}

// ---------- Google Programmable Search Element (runs hidden; we draw our own cards) ----------
let cseReady = null, cseFor = "", pending = null;
function loadCse(cx) {
  if (cseReady && cseFor === cx) return cseReady;
  cseFor = cx;
  cseReady = new Promise((resolve, reject) => {
    window.__gcse = {
      parsetags: "explicit",
      searchCallbacks: {
        web: {
          // Hand Google's results to our own renderer and skip Google's default layout.
          ready: (_name, _q, _promos, results) => { pending?.resolve(results || []); return true; },
        },
      },
      initializationCallback: () => {
        try {
          google.search.cse.element.render({
            div: "gEngine", tag: "searchresults-only", gname: "stemsiege",
            attributes: { enableHistory: false, resultSetSize: 20, safeSearch: "active", linkTarget: "_blank" },
          });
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

function needsRobotCheck() {
  return /not a robot/i.test($("#gEngine").textContent) || !!$("#gEngine iframe[src*='recaptcha']");
}
function googleQuery(q) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { pending = null; resolve(needsRobotCheck() ? null : []); }, 9000);
    pending = { resolve: (r) => { clearTimeout(t); pending = null; resolve(r); } };
    google.search.cse.element.getElement("stemsiege").execute(q);
  });
}

// ---------- Search ----------
function topic() { return [$("#gQuery").value.trim(), gCategory].filter(Boolean).join(" "); }
function queries() {
  const t = topic();
  // One web query + one Reddit query per search (more than that and Google starts asking "are you a robot?").
  const phrases = t
    ? '(free OR "free download" OR "free kit" OR "free sample pack" OR "free samples" OR "free midi pack")'
    : '("free sample pack" OR "free samples" OR "free midi pack")';
  const base = [t, phrases].filter(Boolean).join(" ");
  return [
    { q: `${base} ${EXCLUDE}`, src: "web" },
    { q: `${base} site:reddit.com`, src: "reddit" },
  ];
}

let searchId = 0;
async function runSearch(force = true) {
  const id = ++searchId;
  const cx = await engineId();
  const status = $("#gStatus");
  if (!cx) {
    $("#gSetup").classList.remove("hidden");
    $("#gCards").innerHTML = "";
    setStatus(status, "Google search isn't connected yet (see below).", "err");
    return;
  }
  $("#gSetup").classList.add("hidden");

  const key = "gcache4:" + topic().toLowerCase();
  if (!force) {
    const c = (await chrome.storage.local.get(key))[key];
    if (c && Date.now() - c.at < CACHE_MS && c.items.length) { renderCards(c.items, true); return; }
  }

  setStatus(status, "Searching Google, Reddit and sample blogs…");
  $("#gCards").innerHTML = '<div class="gskel"></div><div class="gskel"></div><div class="gskel"></div>';
  try { await loadCse(cx); }
  catch (e) { setStatus(status, e.message + ". Check your connection and try again.", "err"); $("#gCards").innerHTML = ""; return; }

  const seen = new Map();
  const qs = queries();
  for (let i = 0; i < qs.length; i++) {
    if (id !== searchId) return; // a newer search started
    setStatus(status, `Searching… ${i + 1}/${qs.length}`);
    let results = await googleQuery(qs[i].q);
    if (results === null) {
      // Google wants a quick "I'm not a robot" tick. Show its box, wait for the tick, then carry on.
      $("#gEngine").hidden = false;
      $("#gEngine").classList.add("robot");
      setStatus(status, "Google wants a quick check: tick \"I'm not a robot\" below, then results will load.", "err");
      results = await new Promise((resolve) => { pending = { resolve: (r) => { pending = null; resolve(r); } }; });
      $("#gEngine").hidden = true;
      $("#gEngine").classList.remove("robot");
      if (id !== searchId) return;
    }
    for (const r of results) addResult(seen, r, qs[i].src);
    if (seen.size) renderCards([...seen.values()], false);
  }
  if (id !== searchId) return;
  const items = [...seen.values()];
  renderCards(items, false);
  if (items.length) chrome.storage.local.set({ [key]: { at: Date.now(), items } });
}

// Keep only music-production results (drops things like cosmetics "free samples").
const MUSIC = /loop|midi|drum|808|\bkit\b|producer|production|\bbeats?\b|vocal|synth|preset|\bwav\b|music|sounds?\b|\bdaw\b|ableton|fl studio|one.?shots?|serum|splice|hip.?hop|trap|drill|edm|techno|house|lo.?fi|r\/(drumkits|musicproduction|edmproduction|wearethemusicmakers|ableton|fl_studio|trapproduction|makinghiphop|letsmakemusicnow|samplepacks|audioengineering|synthesizers)/i;
const BLOCK = /youtube\.com|tiktok\.com|instagram\.com|facebook\.com|pinterest\./i;
function addResult(seen, r, src) {
  let url = r.unescapedUrl || r.url || "";
  try { const u = new URL(url); if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.searchParams.get("q")) url = u.searchParams.get("q"); } catch {}
  url = url.split("#")[0];
  if (!url || BLOCK.test(url)) return;
  const k = url.replace(/^https?:\/\/(www\.|old\.|new\.)?/, "").replace(/\/$/, "").toLowerCase();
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
  if (!MUSIC.test(text + " " + url)) return;
  seen.set(k, {
    url, host, title: (r.titleNoFormatting || r.title || url).replace(/\s*[-|:]\s*Reddit\s*$/i, ""),
    snippet, date, when,
    source: isReddit ? (sub ? "r/" + sub : "REDDIT") : host,
    reddit: isReddit,
    midi: /\bmidi\b/i.test(text),
    zip: /\.zip(\?|$)/i.test(url),
    hits: 1,
    order: seen.size,
  });
}

function rank(items) {
  // Mix Reddit and web results, boosting pages that matched more than one search.
  return [...items].sort((a, b) => (b.hits - a.hits) || (b.when - a.when) || (a.order - b.order));
}


function renderCards(items, cached) {
  const box = $("#gCards");
  const list = rank(items);
  if (!list.length) {
    box.innerHTML = "";
    setStatus($("#gStatus"), "No free packs found for that. Try a broader word, or clear the filter.", "err");
    return;
  }
  const reddit = list.filter((i) => i.reddit).length;
  setStatus($("#gStatus"), `${list.length} free pack pages found · ${reddit} from Reddit${cached ? " · from the last hour" : ""}`, "ok");
  box.innerHTML = list.map((i, n) => `
    <div class="gcard${i.reddit ? " reddit" : ""}" data-n="${n}">
      <div class="gcard-top">
        <span class="gsrc">${esc(i.source)}</span>
        ${i.date ? `<span class="gdate">${esc(i.date)}</span>` : ""}${i.midi ? '<span class="gtag">MIDI</span>' : ""}${i.zip ? '<span class="gtag">ZIP</span>' : ""}
      </div>
      <a class="gtitle" href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.title)}</a>
      ${i.snippet ? `<p class="gsnip">${esc(i.snippet)}</p>` : ""}
      <div class="gcard-actions"><button class="btn gopen">OPEN ↗</button><span class="ghost-url">${esc(i.host)}</span></div>
    </div>`).join("");
  $$(".gcard", box).forEach((el) => {
    const it = list[+el.dataset.n];
    const open = (e) => { e.preventDefault(); chrome.tabs.create({ url: it.url }); };
    $(".gopen", el).onclick = open;
    $(".gtitle", el).onclick = open;
  });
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
