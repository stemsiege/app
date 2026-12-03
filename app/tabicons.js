// Animated tab icons (play on hover / keyboard focus):
// DIG digs and throws dirt, SPLIT slices a record in half, FORGE hammers the anvil with sparks,
// STASH opens its chest and glows with gold. All 16x16 pixel art, animated in whole-pixel steps.
(() => {
  // rows of a pixel map -> <rect>s, offset by (ox, oy). "x" = current colour; other letters use FILL.
  const FILL = { d: "#8a5a2b", D: "#b07a3c", g: "var(--coin)", G: "#fff3a0", s: "var(--accent)", S: "var(--coin)", w: "#ffffff", l: "var(--hp)" };
  function px(rows, ox = 0, oy = 0) {
    let r = "";
    rows.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === ".") return;
      r += `<rect x="${x + ox}" y="${y + oy}" width="1" height="1"${c === "x" ? "" : ` fill="${FILL[c]}"`}/>`;
    }));
    return r;
  }
  const svg = (body) => `<svg class="ti" viewBox="0 0 16 16" fill="currentColor" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

  const SHOVEL = ICONS.shovel;
  const SWORD = ICONS.sword;
  const DISC = ["..xxxx..", ".xxxxxx.", "xxxxxxxx", "xxxllxxx", "xxxllxxx", "xxxxxxxx", ".xxxxxx.", "..xxxx.."];
  const half = (rows, keep) => rows.map((r, y) => [...r].map((c, x) => (keep(x, y) ? c : ".")).join(""));

  const ICON = {
    dig: svg(
      `<g class="ti-dig-shovel">${px(SHOVEL, 3, 1)}</g>` +
      `<g class="ti-dig-dirt">${px(["..d.", "D..d", ".dD."], 1, 10)}</g>` +
      `<g class="ti-dig-ground">${px(["dDddDdddDdd"], 0, 15)}</g>`
    ),
    split: svg(
      // a record, split along the sword's diagonal into two halves
      `<g class="ti-split-a">${px(half(DISC, (x, y) => x + y < 7), 4, 4)}</g>` +
      `<g class="ti-split-b">${px(half(DISC, (x, y) => x + y >= 7), 4, 4)}</g>` +
      `<g class="ti-split-sword">${px(SWORD, 2, 2)}</g>`
    ),
    forge: svg(
      `<g class="ti-forge-anvil">${px([
        "xxxxxxxxxxxxx",
        "..xxxxxxxxxx.",
        "....xxxxxx...",
        ".....xxxx....",
        "....xxxxxx...",
        "...xxxxxxxx..",
      ], 1, 9)}</g>` +
      `<g class="ti-forge-sparks">${px(["S...s", ".s.S.", "s...S"], 3, 4)}</g>` +
      `<g class="ti-forge-hammer">${px([
        "xxxxx.......",
        "xxxxxxxxxxxx",
        "xxxxx.......",
      ], 2, 2)}</g>`
    ),
    stash: svg(
      `<g class="ti-stash-gold">${px(["..G.g.G...", ".gggggggg.", "gGgggggGgg"], 3, 3)}</g>` +
      `<g class="ti-stash-sparkle">${px(["w............", ".............", "............w", "..w.........."], 1, 2)}</g>` +
      `<g class="ti-stash-base">${px(ICONS.chest.slice(4, 11), 2, 6)}</g>` +
      `<g class="ti-stash-lid">${px(ICONS.chest.slice(1, 4), 2, 3)}</g>`
    ),
  };

  document.querySelectorAll("nav.modes button[data-tab]").forEach((b) => {
    const html = ICON[b.dataset.tab];
    const slot = b.querySelector("[data-icon]");
    if (!html || !slot) return;
    slot.innerHTML = html;
    slot.classList.add("ti-" + b.dataset.tab);
  });
})();
