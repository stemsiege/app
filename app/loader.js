// StemSiege loading screen: a big pixel-blackletter "LOADING..." (same font as the logo) on black.
// The letters hop one after another, an ember glow runs through them, the dots tick and a chunky
// bar fills over 5 seconds. Click or press a key to skip; ⚙ can turn it off.
(() => {
  const el = document.getElementById("loader");
  if (!el) return;
  const bar = document.getElementById("ldBar");
  const DURATION = 5000;
  const t0 = performance.now();
  let done = false;

  function dismiss() {
    if (done) return;
    done = true;
    el.classList.add("out");
    setTimeout(() => el.remove(), 350);
    window.removeEventListener("keydown", dismiss);
  }
  // Pixel arcane sparks rising behind the word: drawn on a tiny canvas and scaled up, so they stay chunky.
  function embers() {
    const cv = document.getElementById("ldEmbers");
    if (!cv || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const S = 4, g = cv.getContext("2d");
    let W = 0, H = 0;
    const size = () => { W = cv.width = Math.ceil(innerWidth / S); H = cv.height = Math.ceil(innerHeight / S); };
    size(); addEventListener("resize", size);
    const COLS = ["#ffffff", "#ecd9ff", "#cf9bff", "#b56cff", "#8a3fe0", "#5a1fa8", "#2e0f5c"];
    const ps = [];
    const spawn = () => ps.push({ x: W * (0.15 + Math.random() * 0.7), y: H * (0.62 + Math.random() * 0.3), vx: (Math.random() - 0.5) * 0.25, vy: -(0.25 + Math.random() * 0.55), life: 0, max: 70 + Math.random() * 90, big: Math.random() < 0.18 });
    for (let k = 0; k < 40; k++) { spawn(); ps[k].life = Math.random() * ps[k].max; }
    (function draw() {
      if (done) return;
      g.clearRect(0, 0, W, H);
      for (let k = 0; k < 3; k++) if (ps.length < 140) spawn();
      for (let k = ps.length - 1; k >= 0; k--) {
        const p = ps[k];
        p.life++; p.x += p.vx + Math.sin((p.life + k) * 0.08) * 0.15; p.y += p.vy;
        const t = p.life / p.max;
        if (t >= 1 || p.y < 0) { ps.splice(k, 1); continue; }
        if (Math.random() < 0.06) continue; // flicker
        g.fillStyle = COLS[Math.min(COLS.length - 1, Math.floor(t * COLS.length))];
        const s = p.big && t < 0.5 ? 2 : 1;
        g.fillRect(Math.round(p.x), Math.round(p.y), s, s);
      }
      requestAnimationFrame(draw);
    })();
  }
  function tick(now) {
    if (done) return;
    const p = Math.min(1, (now - t0) / DURATION);
    bar.style.width = (Math.floor(p * 20) / 20) * 100 + "%"; // chunky, stepped progress
    if (p < 1) return requestAnimationFrame(tick);
    el.classList.add("ready");
    setTimeout(dismiss, 250);
  }
  requestAnimationFrame(tick);
  embers();
  el.addEventListener("click", dismiss);
  window.addEventListener("keydown", dismiss);

  if (window.chrome?.storage?.local) {
    chrome.storage.local.get("showLoader").then(({ showLoader }) => { if (showLoader === false) { done = true; el.remove(); } });
  }
})();
