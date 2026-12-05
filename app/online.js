// "● 12 online": how many people have StemSiege open and in view right now (web + desktop).
// Sends an anonymous random id to the StemSiege Cloudflare Worker every 2 minutes while the app is
// on screen; the Worker counts ids seen in the last 5 minutes. Nothing personal is sent.
(() => {
  const API = "https://stemsiege-check.hellostemsiege.workers.dev";
  const EVERY = 2 * 60 * 1000;
  const MIN_TO_SHOW = 2; // "1 online" (just you) isn't worth showing
  const el = document.getElementById("hudOnline");

  let id = "";
  try { id = localStorage.getItem("ss-online-id") || ""; } catch {}
  if (!/^[a-z0-9]{8,40}$/.test(id)) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
    try { localStorage.setItem("ss-online-id", id); } catch {}
  }

  function show(n) {
    if (!el) return;
    if (!(n >= MIN_TO_SHOW)) { el.classList.add("hidden"); return; }
    el.querySelector("b").textContent = n.toLocaleString();
    el.title = `${n.toLocaleString()} people are using StemSiege right now`;
    el.classList.remove("hidden");
  }

  let timer = 0;
  async function ping() {
    clearTimeout(timer);
    if (document.visibilityState === "visible") {
      try {
        const r = await fetch(`${API}/ping?id=${id}`, { cache: "no-store" });
        const d = await r.json();
        show(d.online);
      } catch { /* offline or blocked: just hide the count */ show(0); }
    }
    timer = setTimeout(ping, EVERY);
  }
  // Back in view: count straight away. Closing: tell the Worker so the count drops quickly.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") ping(); });
  addEventListener("pagehide", () => { try { navigator.sendBeacon(`${API}/bye?id=${id}`); } catch {} });
  ping();
})();
