// StemSiege loading screen: "LOADING..." on a dark stone wall, torches flickering either side,
// pixel bats flapping around the word. Drawn on a small canvas and scaled up with crisp pixels.
(() => {
  const el = document.getElementById("loader");
  if (!el) return;
  const bar = document.getElementById("ldBar");
  const msg = document.getElementById("ldMsg");
  const word = document.getElementById("ldWord");
  const cv = document.getElementById("ldScene");
  const ctx = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  const DURATION = 2600;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t0 = performance.now();
  let done = false;

  // ---------- sprites ----------
  const BAT = [
    ["x.........x", "xx..x.x..xx", ".xxxrxrxxx.", "....xxx...."],          // wings up
    ["....x.x....", "..xxrxrxx..", ".xxxxxxxxx.", "xx.......xx"],          // wings down
  ];
  function sprite(rows, x, y, col, s = 1) {
    rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = r[i]; if (c === ".") continue; ctx.fillStyle = c === "r" ? "#ff3d6e" : col; ctx.fillRect(Math.round(x) + i * s, Math.round(y) + j * s, s, s); } });
  }
  // far bats: small and dark; near bats: twice the size and lighter, flying wider loops
  const bats = Array.from({ length: 7 }, (_, k) => {
    const near = k < 3;
    return {
      a: (k / 7) * Math.PI * 2 + Math.random() * 0.6,
      sp: (near ? 0.75 : 0.5) * (0.8 + Math.random() * 0.5) * (k % 2 ? 1 : -1),
      rx: near ? 74 + Math.random() * 14 : 52 + Math.random() * 26, ry: near ? 34 + Math.random() * 8 : 22 + Math.random() * 14,
      bob: Math.random() * 6, flap: Math.random() * 10, rate: near ? 8 : 6 + Math.random() * 4,
      col: near ? "#6f8296" : "#33424f", s: near ? 2 : 1,
    };
  }).sort((a, b) => a.s - b.s); // far ones drawn first

  // ---------- stone wall (drawn once) ----------
  const wall = document.createElement("canvas"); wall.width = W; wall.height = H;
  (() => {
    const w = wall.getContext("2d");
    w.fillStyle = "#07090c"; w.fillRect(0, 0, W, H);
    for (let row = 0; row < H / 8; row++) {
      const off = row % 2 ? 0 : 8;
      for (let x = -16 + off; x < W; x += 16) {
        const shade = 10 + Math.floor(Math.random() * 7);
        w.fillStyle = `rgb(${shade},${shade + 3},${shade + 8})`;
        w.fillRect(x + 1, row * 8 + 1, 14, 6);
      }
    }
  })();

  // ---------- torches ----------
  const TORCH = { y: 64, xs: [22, W - 23] };
  function drawGlow(x, y, r) {
    for (let ring = 4; ring >= 1; ring--) {
      ctx.fillStyle = `rgba(255,140,40,${0.035 * (5 - ring)})`;
      const rr = Math.round((r * ring) / 4);
      ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
    }
  }
  function drawTorch(x, t, seed) {
    const y = TORCH.y;
    // sconce: bracket + cup + handle
    ctx.fillStyle = "#3d3a36"; ctx.fillRect(x - 1, y + 6, 3, 14);
    ctx.fillStyle = "#5c574f"; ctx.fillRect(x - 3, y + 4, 7, 3);
    ctx.fillStyle = "#2a2724"; ctx.fillRect(x - 4, y + 18, 9, 2);
    ctx.fillStyle = "#4a2c16"; ctx.fillRect(x - 2, y + 1, 5, 3);
    // flame: rows get narrower upward, flicker each frame
    const h = 13 + Math.round(Math.sin(t * 13 + seed) * 2 + Math.random() * 1.5);
    for (let j = 0; j < h; j++) {
      const p = j / h;
      const half = Math.max(0, Math.round((1 - p) * 4.4 + Math.sin(t * 17 + j + seed) * 0.9));
      const sway = Math.round(Math.sin(t * 9 + j * 0.7 + seed) * p * 1.6);
      for (let i = -half; i <= half; i++) {
        const edge = Math.abs(i) / (half + 0.01);
        ctx.fillStyle = p > 0.75 || edge > 0.7 ? "#ff5a1f" : p > 0.4 || edge > 0.35 ? "#ffb000" : "#fff1a8";
        ctx.fillRect(x + i + sway, y - j, 1, 1);
      }
    }
    // a spark now and then
    if (Math.random() < 0.08) { ctx.fillStyle = "#ffd23f"; ctx.fillRect(x + Math.round(Math.random() * 6 - 3), y - h - 2 - Math.round(Math.random() * 6), 1, 1); }
  }

  function frame(now) {
    const t = (now - t0) / 1000;
    ctx.drawImage(wall, 0, 0);
    TORCH.xs.forEach((x, i) => drawGlow(x, TORCH.y - 5, 36 + Math.sin(t * 11 + i * 3) * 3 + Math.random() * 2));
    TORCH.xs.forEach((x, i) => drawTorch(x, t, i * 2.1));
    const cx = W / 2, cy = H / 2;
    for (const b of bats) {
      const a = b.a + t * b.sp;
      const x = cx + Math.cos(a) * b.rx - 5.5 * b.s;
      const y = cy + Math.sin(a) * b.ry + Math.sin(t * 3 + b.bob) * 3 - 2 * b.s;
      sprite(BAT[Math.floor(t * b.rate + b.flap) % 2], x, y, b.col, b.s);
    }
  }

  function dismiss() {
    if (done) return;
    done = true;
    el.classList.add("out");
    setTimeout(() => el.remove(), 350);
    window.removeEventListener("keydown", dismiss);
  }
  function tick(now) {
    if (done) return;
    if (!still || now - t0 < 20) frame(now);
    const p = Math.min(1, (now - t0) / DURATION);
    bar.style.width = (Math.floor(p * 12) / 12) * 100 + "%";   // chunky, stepped progress
    if (p < 1) return requestAnimationFrame(tick);
    word.innerHTML = "READY";
    word.classList.add("ready");
    msg.textContent = "▶";
    // keep the scene moving for the short pause before the app appears
    const spin = (n) => { if (done) return; frame(n); requestAnimationFrame(spin); };
    if (!still) requestAnimationFrame(spin);
    setTimeout(dismiss, 700);
  }
  frame(t0);
  requestAnimationFrame(tick);
  el.addEventListener("click", dismiss);
  window.addEventListener("keydown", dismiss);

  if (window.chrome?.storage?.local) {
    chrome.storage.local.get("showLoader").then(({ showLoader }) => { if (showLoader === false) { done = true; el.remove(); } });
  }
})();
