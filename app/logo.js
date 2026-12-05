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

  // Festive season (1 Dec – 6 Jan): Santa hat + beard on the skull, Christmas lights on the wordmark.
  const now = new Date();
  const FESTIVE = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6);
  const HAT = { y0: -2, rows: [
    "............WW..",
    "..........RRWW..",
    "........RRRRr...",
    "......RRRRRRr...",
    "....RRRRRRRRr...",
    "...RRRRRRRRRRr..",
    "..WWWWWWWWWWWW..",
    "..gWgWWgWWgWWg..",
  ] };
  const BEARD = { y0: 11, rows: [
    "....gWWWWWWg....",
    "...gWWddddWWg...",
    "...gWWWWWWWWg...",
    "...gWWWWWWWWg...",
    "....gWWWWWWg....",
    ".....gWWWWg.....",
    "......gWWg......",
  ] };
  const XFILL = { R: "#e8202e", r: "#9e1020", W: "#ffffff", g: "#b9bec6", d: "#2a0a0a" };
  const sprite = (sp) => { let o = ""; sp.rows.forEach((row, i) => [...row].forEach((c, x) => { if (c !== ".") o += rect(x, sp.y0 + i, XFILL[c]); })); return o; };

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
    if (FESTIVE) r += sprite(BEARD) + sprite(HAT);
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

  // Christmas lights: a pixel wire scalloped across the wordmark with glowing, twinkling bulbs.
  if (FESTIVE) {
    logo.classList.add("festive");
    const word = logo.querySelector(".logo-text");
    // A string of lights coiled round the letters of "StemSiege": it runs IN FRONT of the letters on the
    // way down and BEHIND them on the way up (two layers either side of the wordmark).
    const back = document.createElement("span"), front = document.createElement("span");
    back.className = "xmas-lights back"; front.className = "xmas-lights front";
    [back, front].forEach((el) => { el.setAttribute("aria-hidden", "true"); logo.appendChild(el); });
    const COLORS = ["#ff2a3c", "#2bff6a", "#ffd23a", "#3aa8ff", "#ff7d1f", "#c46bff"];
    function hang() {
      if (!word) return;
      const lb = logo.getBoundingClientRect(), wb = word.getBoundingClientRect();
      if (wb.width < 40) return;
      // the letters sit in roughly the middle 70% of the text box
      const M = 8, W = Math.round(wb.width + M * 2), H = Math.round(wb.height + M * 2);
      const cy = H / 2 + wb.height * 0.06, A = wb.height * 0.42 + 3; // just past the tops and bottoms of the letters
      const coils = Math.max(3, Math.round(wb.width / 70));             // ~one wrap every 70px
      const Pd = (W - M) / coils;
      const ph = (x) => (2 * Math.PI * (x - M / 2)) / Pd;
      const yAt = (x) => cy - A * Math.cos(ph(x));                       // top of the coil at the start of each wrap
      const isFront = (x) => Math.sin(ph(x)) > 0;                        // heading down = in front of the letters
      const u = 2;
      let wireB = "", wireF = "", bulbB = "", bulbF = "", k = 0;
      for (let x = M / 2; x <= W - M / 2; x += 1) {
        const r = `<rect x="${Math.round(x)}" y="${Math.round(yAt(x))}" width="${u}" height="${u}"/>`;
        isFront(x) ? (wireF += r) : (wireB += r);
      }
      const per = 5; // bulbs per wrap
      for (let i = 0; i < coils * per; i++) {
        const x = M / 2 + (i + 0.5) * (Pd / per), bx = Math.round(x), by = Math.round(yAt(x));
        const c = COLORS[k % COLORS.length], d = ((k * 0.37) % 1.6).toFixed(2); k++;
        const R = (dx, dy, w, h, f, o = "") => `<rect x="${bx + dx}" y="${by + dy}" width="${w}" height="${h}" fill="${f}"${o}/>`;
        const g = `<g class="xb" style="--c:${c};--d:${d}s">${R(0, 1, 2, 1, "#4a5a48")}${R(-1, 2, 4, 4, c)}${R(0, 6, 2, 1, c)}${R(-1, 2, 1, 2, "#ffffff", ' opacity=".75"')}</g>`;
        isFront(x) ? (bulbF += g) : (bulbB += g);
      }
      const svg = (wire, bulbs) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><g fill="#1f6a2c">${wire}</g>${bulbs}</svg>`;
      const pos = { left: Math.round(wb.left - lb.left - M) + "px", top: Math.round(wb.top - lb.top - M) + "px", width: W + "px", height: H + "px" };
      Object.assign(back.style, pos); Object.assign(front.style, pos);
      back.innerHTML = svg(wireB, bulbB);
      front.innerHTML = svg(wireF, bulbF);
    }
    hang();
    if (window.ResizeObserver) { const ro = new ResizeObserver(hang); ro.observe(logo); if (word) ro.observe(word); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(hang);
  }

  render();
  shake();
})();
