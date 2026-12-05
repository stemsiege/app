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
    const lights = document.createElement("span");
    lights.className = "xmas-lights";
    lights.setAttribute("aria-hidden", "true");
    logo.appendChild(lights);
    const COLORS = ["#ff2a3c", "#2bff6a", "#ffd23a", "#3aa8ff", "#ff7d1f", "#c46bff"];
    // The string runs right round the logo (skull, hat, beard and wordmark): scallops along the top
    // and bottom, straight runs down the sides, small bulbs hanging off it.
    function hang() {
      const lb = logo.getBoundingClientRect();
      if (lb.width < 40) return;
      const svgIcon = host.firstElementChild, ib = (svgIcon || host).getBoundingClientRect();
      const unit = ib.height / 16; // the hat and beard poke out of the skull's box by ~2 pixels each
      const parts = [ib, word && word.getBoundingClientRect(), logo.querySelector(".logo-beta")?.getBoundingClientRect()].filter(Boolean);
      const P = 7, u = 1;
      const L = Math.min(...parts.map((r) => r.left)) - P, R = Math.max(...parts.map((r) => r.right)) + P;
      const T = Math.min(ib.top - unit * 2.2, ...parts.map((r) => r.top)) - P, B = Math.max(ib.bottom + unit * 2, ...parts.map((r) => r.bottom)) + P;
      const W = Math.round(R - L), H = Math.round(B - T), M = 12; // M: margin in the svg for bulbs outside the wire
      const SPAN = 30, SAG = 4, COL_GAP = 26;
      let wire = "", bulbs = "", k = 0;
      const dot = (x, y) => (wire += `<rect x="${Math.round(x) + M}" y="${Math.round(y) + M}" width="2" height="2"/>`);
      // bulb pointing down (dir 1), up (-1), left (-2) or right (2)
      const bulb = (x, y, dir) => {
        const c = COLORS[k % COLORS.length], d = ((k * 0.37) % 1.6).toFixed(2); k++;
        x = Math.round(x) + M; y = Math.round(y) + M;
        const box = (dx, dy, w, h, f, o = "") => `<rect x="${x + dx}" y="${y + dy}" width="${w}" height="${h}" fill="${f}"${o}/>`;
        let g;
        if (dir === 1) g = box(-1, 2, 3, 2, "#4a5a48") + box(-2, 4, 5, 5, c) + box(-1, 9, 3, 1, c) + box(-1, 5, 1, 2, "#fff", ' opacity=".75"');
        else if (dir === -1) g = box(-1, -3, 3, 2, "#4a5a48") + box(-2, -8, 5, 5, c) + box(-1, -9, 3, 1, c) + box(-1, -7, 1, 2, "#fff", ' opacity=".75"');
        else if (dir === -2) g = box(-3, -1, 2, 3, "#4a5a48") + box(-8, -2, 5, 5, c) + box(-9, -1, 1, 3, c) + box(-7, -1, 2, 1, "#fff", ' opacity=".75"');
        else g = box(3, -1, 2, 3, "#4a5a48") + box(5, -2, 5, 5, c) + box(10, -1, 1, 3, c) + box(6, -1, 2, 1, "#fff", ' opacity=".75"');
        bulbs += `<g class="xb" style="--c:${c};--d:${d}s">${g}</g>`;
      };
      const edge = (y, outward) => { // scallops along a horizontal edge; outward = -1 top (bulbs up), 1 bottom (bulbs down)
        const n = Math.max(2, Math.round(W / SPAN)), seg = W / n;
        for (let i = 0; i < n; i++) {
          for (let x = 0; x < seg; x += 2) { const t = x / seg; dot(i * seg + x, y + outward * SAG * 4 * t * (1 - t)); }
          const tb = 0.5; bulb(i * seg + seg * tb, y + outward * SAG, outward);
        }
      };
      const side = (x, outward) => {
        for (let y = 0; y <= H; y += 2) dot(x, y);
        const n = Math.max(1, Math.round(H / COL_GAP));
        for (let i = 1; i <= n; i++) bulb(x + 1, (H * i) / (n + 1), outward * 2);
      };
      edge(0, -1); edge(H, 1); side(0, -1); side(W, 1);
      lights.style.left = Math.round(L - lb.left - M) + "px";
      lights.style.top = Math.round(T - lb.top - M) + "px";
      lights.innerHTML = `<svg width="${W + 2 * M + 2}" height="${H + 2 * M + 2}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><g fill="#1f6a2c">${wire}</g>${bulbs}</svg>`;
    }
    hang();
    if (window.ResizeObserver) { const ro = new ResizeObserver(hang); ro.observe(logo); if (word) ro.observe(word); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(hang);
  }

  render();
  shake();
})();
