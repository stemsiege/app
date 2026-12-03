// Themes and light/dark mode. Loaded before the loading screen so the right colours show at once.
// Ember (orange) is the default and the brand colour; other themes unlock as you level up (see game.js).
(() => {
  const THEMES = [
    { id: "ember", name: "EMBER", lvl: 1, desc: "Torchlight orange. The original.",
      dark: { accent: "#ff7d1f", accent2: "#ffa04d", dk: "#8a3a00", rgb: "255,125,31", sh: "#3a1d08", on: "#1a0a00" },
      light: { accent: "#c24f00", accent2: "#d9610a", dk: "#7a3300", rgb: "194,79,0", sh: "#ead2bb", on: "#fff6ec" },
      sparks: ["#fff3a0", "#ffe03a", "#ffb000", "#ff7d1f", "#ff5a1f", "#c23a0a", "#6a1a04"] },
    { id: "arcane", name: "ARCANE", lvl: 3, desc: "Violet spellfire.",
      dark: { accent: "#b56cff", accent2: "#cf9bff", dk: "#4a1f80", rgb: "181,108,255", sh: "#200b38", on: "#14061f" },
      light: { accent: "#7a2fd6", accent2: "#8f45e8", dk: "#46147f", rgb: "122,47,214", sh: "#dccbf2", on: "#faf5ff" },
      sparks: ["#ffffff", "#ecd9ff", "#cf9bff", "#b56cff", "#8a3fe0", "#5a1fa8", "#2e0f5c"] },
    { id: "witchfire", name: "WITCHFIRE", lvl: 5, desc: "Ghostly green flame.",
      dark: { accent: "#45ff8f", accent2: "#8affb8", dk: "#0f6b35", rgb: "69,255,143", sh: "#062b15", on: "#022010" },
      light: { accent: "#0b8a42", accent2: "#109c4c", dk: "#065228", rgb: "11,138,66", sh: "#c9ead6", on: "#f2fff7" },
      sparks: ["#ffffff", "#d9ffe8", "#8affb8", "#45ff8f", "#1fc96a", "#0f7a3d", "#063d1e"] },
    { id: "frost", name: "FROST", lvl: 7, desc: "Ice from the northern crypts.",
      dark: { accent: "#4fd8ff", accent2: "#9ae9ff", dk: "#0b5a7a", rgb: "79,216,255", sh: "#062433", on: "#021a24" },
      light: { accent: "#0a7fae", accent2: "#0b92c6", dk: "#06506e", rgb: "10,127,174", sh: "#c8e6f2", on: "#f2fbff" },
      sparks: ["#ffffff", "#dff7ff", "#9ae9ff", "#4fd8ff", "#1fa3d1", "#0b5a7a", "#062433"] },
    { id: "bloodmoon", name: "BLOOD MOON", lvl: 10, desc: "Crimson, for the dedicated.",
      dark: { accent: "#ff3355", accent2: "#ff7088", dk: "#7a0a1c", rgb: "255,51,85", sh: "#33050d", on: "#1f0207" },
      light: { accent: "#c8102e", accent2: "#dd2442", dk: "#760819", rgb: "200,16,46", sh: "#f2c6ce", on: "#fff4f6" },
      sparks: ["#fff0f2", "#ffc2cc", "#ff7088", "#ff3355", "#d1173a", "#7a0a1c", "#33050d"] },
    { id: "hoard", name: "DRAGON HOARD", lvl: 14, desc: "Pure gold. Legends only.",
      dark: { accent: "#ffc933", accent2: "#ffe08a", dk: "#7a5500", rgb: "255,201,51", sh: "#332300", on: "#1f1600" },
      light: { accent: "#946a00", accent2: "#a87a00", dk: "#5c4200", rgb: "148,106,0", sh: "#eedfb4", on: "#fffaeb" },
      sparks: ["#ffffff", "#fff3c4", "#ffe08a", "#ffc933", "#e0a400", "#7a5500", "#332300"] },
  ];
  const byId = (id) => THEMES.find((t) => t.id === id) || THEMES[0];
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

  let theme = byId(get("ss-theme", "ember"));
  let mode = get("ss-mode", "dark") === "light" ? "light" : "dark";

  function apply() {
    const root = document.documentElement, c = theme[mode];
    root.classList.toggle("light", mode === "light");
    root.dataset.theme = theme.id;
    const set = (k, v) => root.style.setProperty(k, v);
    set("--accent", c.accent); set("--line-hi", c.accent); set("--accent2", c.accent2); set("--accent-dk", c.dk);
    set("--accent-rgb", c.rgb); set("--accent-shadow", c.sh); set("--on-accent", c.on);
  }
  apply();

  window.SS_THEMES = THEMES;
  window.ssSparks = () => theme.sparks;
  window.ssTheme = () => theme.id;
  window.ssMode = () => mode;
  window.setSsTheme = (id) => { theme = byId(id); put("ss-theme", theme.id); apply(); renderPicker(); };
  window.setSsMode = (m) => { mode = m === "light" ? "light" : "dark"; put("ss-mode", mode); apply(); renderPicker(); };

  // ---------- ⚙ settings: APPEARANCE ----------
  let level = 1;
  window.ssThemeLevel = (lvl) => { level = lvl; renderPicker(); };
  function renderPicker() {
    const box = document.getElementById("themePicker");
    if (!box) return;
    box.innerHTML = THEMES.map((t) => {
      const locked = level < t.lvl, on = t.id === theme.id, c = t[mode];
      return `<button type="button" class="theme-opt${on ? " on" : ""}${locked ? " locked" : ""}" data-id="${t.id}" ${locked ? "disabled" : ""}
        title="${locked ? `Reach LV${t.lvl} to unlock` : t.desc}">
        <i style="background:${c.accent};box-shadow:3px 3px 0 ${c.dk}"></i><b>${t.name}</b><span>${locked ? `🔒 LV${t.lvl}` : on ? "ACTIVE" : t.desc}</span></button>`;
    }).join("");
    box.querySelectorAll(".theme-opt:not(.locked)").forEach((b) => (b.onclick = () => { window.setSsTheme(b.dataset.id); try { sfx("click"); } catch {} }));
    document.querySelectorAll('[name="ssMode"]').forEach((r) => (r.checked = r.value === mode));
  }
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('[name="ssMode"]').forEach((r) => r.addEventListener("change", () => r.checked && window.setSsMode(r.value)));
    renderPicker();
  });
})();
