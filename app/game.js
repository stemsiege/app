// XP, levels, ranks, achievements and daily streaks.
// Every useful thing you do earns XP: a "+XP" pops up by the bar, levelling up shows a LEVEL UP
// screen with your new rank, and achievements unlock along the way. Click the XP bar for the QUEST LOG.
(() => {
  const XP_FOR = { save: 10, stem: 10, midi: 15, pack: 15, split: 50, search: 3, daily: 20 };
  const RANKS = [
    [1, "CRATE ROOKIE"], [2, "LOOP SQUIRE"], [3, "SAMPLE SCOUT"], [5, "BEAT KNIGHT"], [7, "DRUM PALADIN"],
    [9, "STEM SORCERER"], [12, "MIDI WARLOCK"], [15, "BASS CHAMPION"], [19, "SIEGE MASTER"], [25, "LEGEND OF THE CRYPT"],
  ];
  const ACH = [
    { id: "first_loot", icon: "🗝", name: "FIRST LOOT", desc: "Save your first sample.", test: (s) => s.counts.save >= 1 },
    { id: "pack_rat", icon: "🐀", name: "PACK RAT", desc: "Open 10 packs.", test: (s) => s.counts.pack >= 10 },
    { id: "first_blood", icon: "🗡", name: "FIRST BLOOD", desc: "Split your first song.", test: (s) => s.counts.split >= 1 },
    { id: "stem_collector", icon: "🎚", name: "STEM COLLECTOR", desc: "Split 10 songs.", test: (s) => s.counts.split >= 10 },
    { id: "forgemaster", icon: "🔨", name: "FORGEMASTER", desc: "Save your first MIDI part.", test: (s) => s.counts.midi >= 1 },
    { id: "midi_smith", icon: "🎹", name: "MIDI SMITH", desc: "Save 25 MIDI parts.", test: (s) => s.counts.midi >= 25 },
    { id: "digger", icon: "⛏", name: "DEEP DIGGER", desc: "Run 25 searches.", test: (s) => s.counts.search >= 25 },
    { id: "hoarder", icon: "💰", name: "HOARDER", desc: "Save 100 sounds.", test: (s) => s.counts.save + s.counts.stem + s.counts.midi >= 100 },
    { id: "on_fire", icon: "🔥", name: "ON FIRE", desc: "Use StemSiege 3 days in a row.", test: (s) => s.streak >= 3 },
    { id: "week_warrior", icon: "🛡", name: "WEEK WARRIOR", desc: "Use StemSiege 7 days in a row.", test: (s) => s.streak >= 7 },
    { id: "night_owl", icon: "🦉", name: "NIGHT OWL", desc: "Make something after midnight.", test: (s) => s.nightOwl },
  ];
  const ACH_XP = 25;

  const levelOf = (xp) => Math.floor(Math.sqrt(xp / 40)) + 1;
  const rankOf = (lvl) => RANKS.filter(([l]) => lvl >= l).pop()[1];
  const today = () => new Date().toISOString().slice(0, 10);

  let S = null; // { xp, counts, streak, lastDay, achieved: {id: date}, nightOwl }
  const ready = (async () => {
    const st = await chrome.storage.local.get(["game", "library"]);
    S = st.game;
    if (!S) {
      // Existing players keep their progress: start from what's already in the stash.
      const lib = st.library || [];
      const n = (k) => lib.filter((x) => (x.kind || "loot") === k).length;
      const counts = { save: n("loot"), stem: n("stem"), midi: n("midi"), pack: 0, split: Math.ceil(n("stem") / 4), search: 0 };
      S = { xp: counts.save * XP_FOR.save + counts.stem * XP_FOR.stem + counts.midi * XP_FOR.midi, counts, streak: 0, lastDay: "", achieved: {}, nightOwl: false };
      ACH.forEach((a) => { if (a.test(S)) S.achieved[a.id] = today(); }); // no popups for old progress
    }
    S.counts = { save: 0, stem: 0, midi: 0, pack: 0, split: 0, search: 0, ...S.counts };
    if (S.themeSeen == null) S.themeSeen = levelOf(S.xp); // themes already earned don't pop up again
    render();
    dailyCheck();
  })();
  const save = () => chrome.storage.local.set({ game: S });

  // ---------- HUD ----------
  function render() {
    if (!S) return;
    const lvl = levelOf(S.xp), cur = 40 * (lvl - 1) ** 2, next = 40 * lvl ** 2;
    $("#hudLvl").textContent = "LV" + lvl;
    $("#hudRank").textContent = rankOf(lvl);
    $("#hudXpBar em").style.width = Math.min(100, ((S.xp - cur) / (next - cur)) * 100) + "%";
    $("#hudXp").title = `${S.xp} XP · ${next - S.xp} XP to LV${lvl + 1} · click for your QUEST LOG`;
    $("#hudStreak").textContent = S.streak >= 2 ? `🔥${S.streak}` : "";
    window.ssThemeLevel?.(lvl);
  }

  function floatXp(n, label) {
    const bar = $("#hudXp");
    if (!bar) return;
    const f = document.createElement("span");
    f.className = "xp-float";
    f.textContent = `+${n} XP${label ? " · " + label : ""}`;
    bar.appendChild(f);
    setTimeout(() => f.remove(), 1400);
    bar.classList.remove("xp-flash"); void bar.offsetWidth; bar.classList.add("xp-flash");
  }

  // ---------- Earning XP ----------
  async function gain(action, { label = "", amount } = {}) {
    await ready;
    const n = amount ?? XP_FOR[action] ?? 0;
    if (action in S.counts) S.counts[action]++;
    const h = new Date().getHours();
    if (h >= 0 && h < 5 && action !== "search" && action !== "daily") S.nightOwl = true;
    const before = levelOf(S.xp);
    S.xp += n;
    if (n) floatXp(n, label);
    const unlocked = ACH.filter((a) => !S.achieved[a.id] && a.test(S));
    unlocked.forEach((a) => { S.achieved[a.id] = today(); S.xp += ACH_XP; });
    const after = levelOf(S.xp);
    render();
    save();
    unlocked.forEach((a, k) => setTimeout(() => achievementToast(a), 600 + k * 900));
    if (after > before) setTimeout(levelUp, 300 + unlocked.length * 900);
  }
  window.gainXP = gain;

  function dailyCheck() {
    const d = today();
    if (S.lastDay === d) return;
    const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    S.streak = S.lastDay === y ? S.streak + 1 : 1;
    S.lastDay = d;
    save();
    setTimeout(() => gain("daily", { label: S.streak >= 2 ? `DAY ${S.streak} STREAK` : "DAILY BONUS", amount: XP_FOR.daily + Math.min(30, (S.streak - 1) * 5) }), 2500);
  }

  // Saving to the stash: samples, stems, MIDI (one place catches all three).
  chrome.storage.onChanged.addListener((ch) => {
    if (!ch.library) return;
    const before = ch.library.oldValue || [], after = ch.library.newValue || [];
    if (after.length <= before.length) return;
    const ids = new Set(before.map((x) => x.downloadId ?? x.path ?? x.name));
    after.filter((x) => !ids.has(x.downloadId ?? x.path ?? x.name)).slice(0, 50).forEach((x) => {
      const k = x.kind || "loot";
      gain(k === "stem" ? "stem" : k === "midi" ? "midi" : "save");
    });
  });

  // ---------- Popups ----------
  function achievementToast(a) {
    sfx("get");
    const t = toast("ACHIEVEMENT UNLOCKED!", `<span class="ach-pop"><i>${a.icon}</i><span><b>${esc(a.name)}</b><br>${esc(a.desc)} <em>+${ACH_XP} XP</em></span></span>`, null, 6000);
    t.classList.add("toast-ach");
  }

  function levelUp() {
    const lvl = levelOf(S.xp); // always show the level you're at now
    const shown = document.querySelector(".lvlup");
    if (shown && shown.dataset.lvl === String(lvl)) return;
    const rank = rankOf(lvl), newRank = rank !== rankOf(lvl - 1);
    document.querySelectorAll(".lvlup").forEach((x) => x.remove()); // several level-ups at once: show the latest
    fanfare();
    const m = document.createElement("div");
    m.className = "lvlup";
    m.dataset.lvl = lvl;
    m.innerHTML = `
      <div class="lvlup-coins" aria-hidden="true">${Array.from({ length: 18 }, (_, k) => `<i style="left:${5 + ((k * 53) % 90)}%;animation-delay:${(k % 6) * 0.12}s"></i>`).join("")}</div>
      <div class="lvlup-box" role="dialog" aria-label="Level up">
        <div class="lvlup-title">LEVEL UP!</div>
        <div class="lvlup-lvl">YOU REACHED <b>LV${lvl}</b></div>
        <div class="lvlup-rank">${newRank ? "NEW RANK" : "RANK"}: <b>${esc(rank)}</b></div>
        ${unlockedThemes(lvl).map((t) => `<div class="lvlup-theme"><i style="background:${t[window.ssMode?.() || "dark"].accent}"></i>NEW THEME UNLOCKED: <b>${esc(t.name)}</b> <button class="btn ghost try-theme" data-id="${t.id}" type="button">TRY IT</button></div>`).join("")}
        <p class="lvlup-next">${nextGoal(lvl)}</p>
        <button class="btn lvlup-ok" type="button">CONTINUE</button>
      </div>`;
    document.body.appendChild(m);
    const close = () => { m.classList.add("out"); setTimeout(() => m.remove(), 250); };
    $(".lvlup-ok", m).onclick = close;
    m.querySelectorAll(".try-theme").forEach((b) => (b.onclick = () => { window.setSsTheme?.(b.dataset.id); b.textContent = "✓ ON"; b.disabled = true; }));
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    $(".lvlup-ok", m).focus();
  }
  // Themes unlocked by reaching this level (everything above the level you came from)
  function unlockedThemes(lvl) {
    const from = S.themeSeen ?? lvl - 1;
    S.themeSeen = lvl; save();
    return (window.SS_THEMES || []).filter((t) => t.lvl > from && t.lvl <= lvl && t.lvl > 1);
  }
  function nextGoal(lvl) {
    const nr = RANKS.find(([l]) => l > lvl);
    return nr ? `Reach LV${nr[0]} to become <b>${nr[1]}</b>.` : "You've reached the highest rank. Respect.";
  }
  function fanfare() {
    if (!sfxOn) return;
    try {
      const ctx = new AudioContext(); let t = ctx.currentTime;
      [[523, .09], [659, .09], [784, .09], [1047, .09], [784, .07], [1047, .3]].forEach(([f, d]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "square"; o.frequency.value = f; g.gain.setValueAtTime(0.06, t); g.gain.setValueAtTime(0, t + d * .95);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + d); t += d;
      });
      setTimeout(() => ctx.close(), 1500);
    } catch {}
  }

  // ---------- Quest log ----------
  function questLog() {
    const lvl = levelOf(S.xp), cur = 40 * (lvl - 1) ** 2, next = 40 * lvl ** 2;
    const got = ACH.filter((a) => S.achieved[a.id]).length;
    const m = document.createElement("div");
    m.className = "modal quest";
    m.innerHTML = `
      <div class="quest-box" role="dialog" aria-label="Quest log">
        <div class="quest-head"><h3>QUEST LOG</h3><button class="icon-btn quest-x" title="Close">✕</button></div>
        <div class="quest-rank"><b>LV${lvl}</b> ${esc(rankOf(lvl))}${S.streak >= 2 ? ` <span>🔥 ${S.streak}-day streak</span>` : ""}</div>
        <div class="quest-bar"><em style="width:${Math.min(100, ((S.xp - cur) / (next - cur)) * 100)}%"></em></div>
        <div class="muted small">${S.xp} XP · ${next - S.xp} XP to LV${lvl + 1}. ${nextGoal(lvl)}</div>
        <h4>HOW TO EARN XP</h4>
        <ul class="quest-earn">
          <li>Split a song <b>+${XP_FOR.split}</b></li><li>Open a pack <b>+${XP_FOR.pack}</b></li><li>Save a MIDI part <b>+${XP_FOR.midi}</b></li>
          <li>Save a sample or stem <b>+${XP_FOR.save}</b></li><li>Search for packs <b>+${XP_FOR.search}</b></li><li>Come back each day <b>+${XP_FOR.daily}</b> (more on a streak)</li>
        </ul>
        <h4>THEMES</h4>
        <div class="quest-themes">${(window.SS_THEMES || []).map((t) => `<span class="${lvl >= t.lvl ? "got" : ""}"><i style="background:${t.dark.accent}"></i>${esc(t.name)} ${lvl >= t.lvl ? "✓" : "· LV" + t.lvl}</span>`).join("")}</div>
        <p class="muted small" style="margin:6px 0 0">Switch themes in ⚙ → APPEARANCE.</p>
        <h4>ACHIEVEMENTS ${got} / ${ACH.length}</h4>
        <div class="quest-ach">${ACH.map((a) => `<div class="qa${S.achieved[a.id] ? " got" : ""}" title="${esc(a.desc)}"><i>${S.achieved[a.id] ? a.icon : "🔒"}</i><b>${esc(a.name)}</b><span>${esc(a.desc)}</span></div>`).join("")}</div>
      </div>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    $(".quest-x", m).onclick = close;
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    document.addEventListener("keydown", function k(e) { if (e.key === "Escape") { close(); document.removeEventListener("keydown", k); } });
  }
  $("#hudXp")?.addEventListener("click", async () => { await ready; questLog(); });
})();
