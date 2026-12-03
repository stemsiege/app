// Settings (plugin): sound effects, loading screen
(async function initSettings() {
  const st = await chrome.storage.local.get(["sfxOn", "showLoader"]);
  $("#sfxOn").checked = !!st.sfxOn;
  $("#showLoader").checked = st.showLoader ?? true;
})();
$("#saveSettings").addEventListener("click", async () => {
  await chrome.storage.local.set({ sfxOn: $("#sfxOn").checked, showLoader: $("#showLoader").checked });
  sfxOn = $("#sfxOn").checked;
  setStatus($("#setStatus"), "Saved ✓", "ok");
});

setInterval(() => { const el = $("#connStatus"); if (el) el.textContent = window.__nativeStatus || "unknown"; }, 1000);

// SUPPORT tab: open the PayPal donation page in the browser.
const DONATE_URL = "https://www.paypal.com/donate/?hosted_button_id=CYABHWJ9RYG7S";
$("#donateBtn")?.addEventListener("click", () => chrome.tabs.create({ url: DONATE_URL }));
