// Living logo: the skull's eyes follow the cursor, it gets angrier and shakes as
// the cursor gets closer, and right up close a tiny knight warns you off.
(() => {
  const logo = document.querySelector(".logo");
  const host = logo && logo.querySelector(".logo-icon");
  if (!host) return;

  const BASE = ICONS.skull.map((r) => r.replace(/e/g, "d")); // empty sockets; pupils drawn separately
  const FILL = { h: "currentColor", s: "var(--white)", d: "var(--bg)" };
  // Angry brows: dark pixels that slope down towards the nose
  const BROWS = [[4, 6], [5, 6], [6, 7], [7, 7], [8, 7], [9, 7], [10, 6], [11, 6]];
  const KNIGHT = [
    "....oo......",
    "...mmmm.....",
    "..mmmmmm..w.",
    "..mddddm..w.",
    "..mmmmmm..w.",
    "...mmmm...w.",
    "..bbbbbb..w.",
    ".mbbbbbbmhhh",
    ".mbbbbbbm.k.",
    "..bbbbbb....",
    "..bb..bb....",
    "..mm..mm....",
  ];
  const KFILL = { o: "var(--accent)", m: "#c9ccd1", d: "#000", b: "var(--ok)", w: "#ffffff", h: "var(--coin)", k: "#6a4a2a" };

  const reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let look = { x: 0, y: 1 };   // pupil offset: x -1|0|1, y 0(up)|1(down)
  let anger = 0;               // 0 calm .. 1 furious
  let flash = 0;               // eyes flash white briefly on click
  let lastKey = "";

  function rect(x, y, fill) { return `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`; }

  function render() {
    const mood = anger > 0.66 ? 2 : anger > 0.25 ? 1 : 0;
    const key = `${look.x},${look.y},${mood},${flash > 0}`;
    if (key === lastKey) return;
    lastKey = key;
    let r = "";
    BASE.forEach((row, y) => [...row].forEach((c, x) => { if (c !== ".") r += rect(x, y, FILL[c]); }));
    if (mood >= 1) BROWS.forEach(([x, y]) => (r += rect(x, y, "var(--bg)")));
    // Each socket is 2x2: left eye cols 5-6, right eye cols 9-10, rows 8-9.
    const lx = look.x < 0 ? 5 : 6, rx = look.x > 0 ? 10 : 9, py = 8 + look.y;
    const eye = flash > 0 ? "#ffffff" : mood === 2 ? "#ff1a3c" : "var(--hp)";
    r += rect(lx, py, eye) + rect(rx, py, eye);
    if (mood === 2) r += rect(lx, py === 8 ? 9 : 8, eye) + rect(rx, py === 8 ? 9 : 8, eye); // eyes blaze
    host.innerHTML = `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${r}</svg>`;
  }

  // Tiny knight + speech bubble
  const knight = document.createElement("div");
  knight.className = "ss-knight";
  knight.setAttribute("aria-hidden", "true");
  let kr = "";
  KNIGHT.forEach((row, y) => [...row].forEach((c, x) => { if (c !== ".") kr += rect(x, y, KFILL[c]); }));
  knight.innerHTML = `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${kr}</svg><span class="ss-bubble">WATCH OUT!</span>`;
  logo.appendChild(knight);
  let knightTimer = 0;
  function showKnight(on) {
    if (on) { clearTimeout(knightTimer); knight.classList.add("on"); }
    else if (knight.classList.contains("on")) { clearTimeout(knightTimer); knightTimer = setTimeout(() => knight.classList.remove("on"), 1200); }
  }

  const FAR = 320, NEAR = 30, KNIGHT_AT = 46;
  function track(px, py) {
    const b = host.getBoundingClientRect();
    const cx = b.left + b.width / 2, cy = b.top + b.height * 0.55;
    const dx = px - cx, dy = py - cy;
    const dead = b.width * 0.35;
    look = { x: dx < -dead ? -1 : dx > dead ? 1 : 0, y: dy < -b.height * 0.15 ? 0 : 1 };
    const d = Math.hypot(dx, dy);
    anger = Math.max(0, Math.min(1, (FAR - d) / (FAR - NEAR)));
    anger = anger * anger; // stays calm until you're fairly close
    showKnight(d < KNIGHT_AT);
    render();
  }

  window.addEventListener("pointermove", (e) => track(e.clientX, e.clientY), { passive: true });
  window.addEventListener("pointerdown", (e) => {
    track(e.clientX, e.clientY);
    flash = 1; render();
    setTimeout(() => { flash = 0; render(); }, 140);
  }, { passive: true });
  document.addEventListener("mouseleave", () => { anger = 0; look = { x: 0, y: 1 }; showKnight(false); render(); });

  // Shake: amplitude grows with anger, in whole-pixel steps so it stays 8-bit
  function shake() {
    const svg = host.firstElementChild;
    if (svg) {
      if (!reduceMotion && anger > 0.12) {
        const amp = 1 + Math.round(anger * 3);
        const sx = Math.round((Math.random() * 2 - 1) * amp), sy = Math.round((Math.random() * 2 - 1) * amp * 0.6);
        svg.style.transform = `translate(${sx}px, ${sy}px)`;
      } else svg.style.transform = "";
    }
    setTimeout(shake, anger > 0.66 ? 40 : 70);
  }

  render();
  shake();
})();
