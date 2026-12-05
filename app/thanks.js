// "Thank you" pop-up: once someone has finished (or skipped) the tutorial and used StemSiege for a
// bit (10–15 clicks), thank them and mention donations. Shown once ever; the ♥ button stays for later.
(() => {
  const TOUR_KEY = "tourDone1", SHOWN_KEY = "thanksShown1", COUNT_KEY = "thanksClicks", AT_KEY = "thanksAt";
  let count = 0, at = 0, ready = false, done = false;

  chrome.storage.local.get([TOUR_KEY, SHOWN_KEY, COUNT_KEY, AT_KEY]).then((st) => {
    if (st[SHOWN_KEY]) { done = true; return; }
    count = st[COUNT_KEY] || 0;
    at = st[AT_KEY] || 10 + Math.floor(Math.random() * 6); // somewhere between 10 and 15 clicks
    if (!st[AT_KEY]) chrome.storage.local.set({ [AT_KEY]: at });
    ready = true;
  });

  // Something else is on screen (tutorial, DAW picker, level-up, another pop-up): wait for a later click.
  const busy = () => !!document.querySelector(".tour, .lvlup, .modal, .daw-pick, .tipmodal, .thanks") || (document.getElementById("loader") && !document.getElementById("loader").hidden && getComputedStyle(document.getElementById("loader")).display !== "none");

  document.addEventListener("click", (e) => {
    if (!ready || done || e.target.closest(".thanks, .tour, .lvlup, .modal")) return;
    chrome.storage.local.get(TOUR_KEY).then((st) => {
      if (!st[TOUR_KEY] || done) return; // only count clicks after the tutorial
      count++;
      chrome.storage.local.set({ [COUNT_KEY]: count });
      if (count >= at && !busy()) setTimeout(() => { if (!busy()) show(); }, 400);
    });
  }, true);

  function show() {
    if (done) return;
    done = true;
    chrome.storage.local.set({ [SHOWN_KEY]: true });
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
        <p class="thanks-note">You'll only see this once. The ♥ at the top is there whenever you want it.</p>
      </div>`;
    document.body.appendChild(m);
    const close = () => { m.classList.add("out"); document.removeEventListener("keydown", onKey); setTimeout(() => m.remove(), 250); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    m.querySelector(".thanks-x").onclick = close;
    m.querySelector(".thanks-later").onclick = close;
    m.querySelector(".thanks-donate").onclick = () => {
      chrome.tabs.create({ url: typeof DONATE_URL !== "undefined" ? DONATE_URL : "https://www.paypal.com/donate/?hosted_button_id=CYABHWJ9RYG7S" });
      close();
    };
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    m.querySelector(".thanks-donate").focus();
  }
  window.showThanks = show; // handy for testing
})();
