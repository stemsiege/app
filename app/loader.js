// StemSiege loading screen — a night siege while the toolbox boots
(() => {
  const el = document.getElementById("loader");
  if (!el) return;
  const MSGS = [
    "LOADING THE TREBUCHET…", "LIGHTING THE TORCHES…", "SHARPENING KICK DRUMS…", "RAISING THE DRAWBRIDGE…",
    "SUMMONING STEMS FROM THE CRYPT…", "FORGING 808S IN DRAGONFIRE…", "STORMING THE CRATES…", "CHARTING THE DUNGEON…",
  ].sort(() => Math.random() - 0.5);
  const bar = document.getElementById("ldBar");
  const msg = document.getElementById("ldMsg");
  const DURATION = 2600;
  const t0 = performance.now();
  let done = false;

  function dismiss() {
    if (done) return;
    done = true;
    el.classList.add("out");
    setTimeout(() => el.remove(), 350);
    window.removeEventListener("keydown", dismiss);
  }
  function tick(now) {
    if (done) return;
    const p = Math.min(1, (now - t0) / DURATION);
    bar.style.width = (Math.floor(p * 12) / 12) * 100 + "%";   // chunky, stepped progress
    msg.textContent = p < 1 ? MSGS[Math.min(MSGS.length - 1, Math.floor(p * 4))] : "THE GATES ARE OPEN ▶";
    if (p < 1) requestAnimationFrame(tick);
    else { msg.classList.add("ready"); setTimeout(dismiss, 800); }
  }
  requestAnimationFrame(tick);
  el.addEventListener("click", dismiss);
  window.addEventListener("keydown", dismiss);

  if (window.chrome?.storage?.local) {
    chrome.storage.local.get("showLoader").then(({ showLoader }) => { if (showLoader === false) { done = true; el.remove(); } });
  }
})();
