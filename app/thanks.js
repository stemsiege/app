// "Thank you" pop-up: once someone has finished (or skipped) the tutorial and used StemSiege for a
// bit (10–15 clicks), thank them and mention donations. It comes back at most once a week, and never
// again once they've clicked a donate button (here or on the ♥ SUPPORT tab).
(() => {
  const TOUR_KEY = "tourDone1", LAST_KEY = "thanksLast", DONATED_KEY = "thanksDonated";
  const COUNT_KEY = "thanksClicks", AT_KEY = "thanksAt", OLD_SHOWN_KEY = "thanksShown1";
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  const newTarget = () => 10 + Math.floor(Math.random() * 6); // somewhere between 10 and 15 clicks
  let count = 0, at = 0, last = 0, donated = false, ready = false, open = false;

  chrome.storage.local.get([LAST_KEY, DONATED_KEY, COUNT_KEY, AT_KEY, OLD_SHOWN_KEY]).then((st) => {
    donated = !!st[DONATED_KEY];
    last = st[LAST_KEY] || 0;
    // Saw the first version (shown once, no date kept): start their week from now.
    if (!last && st[OLD_SHOWN_KEY]) { last = Date.now(); chrome.storage.local.set({ [LAST_KEY]: last }); }
    count = st[COUNT_KEY] || 0;
    at = st[AT_KEY] || newTarget();
    if (!st[AT_KEY]) chrome.storage.local.set({ [AT_KEY]: at });
    ready = true;
  });

  const due = () => !donated && (!last || Date.now() - last >= WEEK);
  function markDonated() {
    donated = true;
    chrome.storage.local.set({ [DONATED_KEY]: true });
  }
  // The DONATE button on the ♥ SUPPORT tab counts too.
  document.getElementById("donateBtn")?.addEventListener("click", markDonated);

  // Something else is on screen (tutorial, DAW picker, level-up, another pop-up, loading): wait.
  const busy = () => {
    if (document.querySelector(".tour, .lvlup, .modal, .daw-pick, .tipmodal, .thanks")) return true;
    const L = document.getElementById("loader");
    return !!(L && !L.hidden && getComputedStyle(L).display !== "none");
  };

  document.addEventListener("click", (e) => {
    if (!ready || open || !due() || e.target.closest(".thanks, .tour, .lvlup, .modal")) return;
    chrome.storage.local.get(TOUR_KEY).then((st) => {
      if (!st[TOUR_KEY] || open || !due()) return; // only count clicks after the tutorial
      count++;
      chrome.storage.local.set({ [COUNT_KEY]: count });
      if (count >= at && !busy()) setTimeout(() => { if (!busy() && due()) show(); }, 400);
    });
  }, true);

  function show() {
    if (open) return;
    open = true;
    // Start the next week's countdown now, with a fresh 10–15 click target.
    last = Date.now(); count = 0; at = newTarget();
    chrome.storage.local.set({ [LAST_KEY]: last, [COUNT_KEY]: 0, [AT_KEY]: at });
    const heart = document.querySelector(".support-heart")?.innerHTML || "♥";
    const m = document.createElement("div");
    m.className = "thanks";
    m.innerHTML = `
      <div class="thanks-box" role="dialog" aria-modal="true" aria-labelledby="thanksTitle">
        <button class="thanks-x" type="button" aria-label="Close">✕</button>
        <div class="thanks-heart" aria-hidden="true">${heart}</div>
        <h3 id="thanksTitle" class="thanks-title">Thank you for using StemSiege</h3>
        <p>StemSiege is <b>free to use</b>, with no ads and no account, and it's staying that way.</p>
        <p>Keeping it running does cost money though: maintenance and new features, plus the platform costs of hosting the app. If StemSiege has helped you, a donation of any size goes straight towards those costs.</p>
        <div class="thanks-btns">
          <button class="btn donate-btn thanks-donate" type="button">♥ DONATE WITH PAYPAL</button>
          <button class="btn ghost thanks-later" type="button">MAYBE LATER</button>
        </div>
        <p class="thanks-note">You'll see this at most once a week, and never again once you've donated. The ♥ at the top is there whenever you want it.</p>
      </div>`;
    document.body.appendChild(m);
    const close = () => { open = false; m.classList.add("out"); document.removeEventListener("keydown", onKey); setTimeout(() => m.remove(), 250); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    m.querySelector(".thanks-x").onclick = close;
    m.querySelector(".thanks-later").onclick = close;
    m.querySelector(".thanks-donate").onclick = () => {
      markDonated();
      chrome.tabs.create({ url: typeof DONATE_URL !== "undefined" ? DONATE_URL : "https://www.paypal.com/donate/?hosted_button_id=CYABHWJ9RYG7S" });
      close();
    };
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    m.querySelector(".thanks-donate").focus();
  }
})();
