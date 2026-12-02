// DIG → SEARCH ONLINE: find free sample packs with Google.
// • Without setup: SEARCH opens Google (in your browser) with a query tuned for free packs.
// • With a Google Programmable Search engine ID (⚙ Settings): results show right here.

// DIG sub-tabs
$$("#digTabs button").forEach((b) => b.addEventListener("click", () => {
  $$("#digTabs button").forEach((x) => x.classList.toggle("active", x === b));
  $$("#tab-dig .digpanel").forEach((p) => p.classList.toggle("active", p.id === "dig-" + b.dataset.dig));
  if (b.dataset.dig === "search") { prepareSearch(); setTimeout(() => $("#gQuery").focus(), 50); }
}));

let gCategory = "";
$$("#gChips .chip").forEach((c) => c.addEventListener("click", () => {
  const on = !c.classList.contains("on");
  $$("#gChips .chip").forEach((x) => x.classList.remove("on"));
  c.classList.toggle("on", on);
  gCategory = on ? c.dataset.g : "";
  runSearch();
}));

function buildQuery() {
  const q = $("#gQuery").value.trim();
  const what = [q, gCategory].filter(Boolean).join(" ") || "sample pack";
  const royalty = $("#gRoyalty").checked ? ' "royalty free"' : "";
  return `free ${what} download${royalty} -site:youtube.com -site:tiktok.com -site:instagram.com`;
}

// ---------- Programmable Search Element ----------
let cseReady = null, cseFor = "";
function loadCse(cx) {
  if (cseReady && cseFor === cx) return cseReady;
  cseFor = cx;
  cseReady = new Promise((resolve, reject) => {
    window.__gcse = {
      parsetags: "explicit",
      initializationCallback: () => {
        try {
          google.search.cse.element.render({ div: "gResults", tag: "searchresults-only", gname: "stemsiege", attributes: { linkTarget: "_blank", enableHistory: false } });
          resolve();
        } catch (e) { reject(e); }
      },
    };
    const s = document.createElement("script");
    s.src = "https://cse.google.com/cse.js?cx=" + encodeURIComponent(cx);
    s.async = true;
    s.onerror = () => reject(new Error("Couldn't load Google search"));
    document.head.appendChild(s);
  });
  return cseReady;
}

async function engineId() {
  return ((await chrome.storage.local.get("gcx")).gcx || "").trim();
}

async function prepareSearch() {
  const cx = await engineId();
  $("#gSetup").classList.toggle("hidden", !!cx);
  if (cx) loadCse(cx).catch(() => {});
}

async function runSearch() {
  const query = buildQuery();
  const cx = await engineId();
  if (cx) {
    setStatus($("#gStatus"), "Searching Google…");
    try {
      await loadCse(cx);
      google.search.cse.element.getElement("stemsiege").execute(query);
      setStatus($("#gStatus"), "Results from Google · links open in your browser");
      return;
    } catch (e) {
      setStatus($("#gStatus"), "Couldn't load in-app results, opening Google instead.", "err");
    }
  }
  chrome.tabs.create({ url: "https://www.google.com/search?q=" + encodeURIComponent(query) });
  setStatus($("#gStatus"), "Opened Google in your browser for: " + query.replace(/ -site:\S+/g, ""), "ok");
}

$("#gForm").addEventListener("submit", (e) => { e.preventDefault(); runSearch(); });

// settings field
(async () => { $("#gcx").value = await engineId(); })();
$("#saveSettings").addEventListener("click", async () => {
  await chrome.storage.local.set({ gcx: $("#gcx").value.trim() });
  cseReady = null;
});
