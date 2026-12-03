// Exposes the desktop functions to the UI (the UI's platform.js calls window.__nativeCall)
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__nativeCall", (name, ...args) => {
  if (name === "startDrag") { ipcRenderer.send("startDrag", ...args); return Promise.resolve(true); }
  return ipcRenderer.invoke(name, ...args);
});
// Progress events from the desktop side (e.g. GRAB downloads)
contextBridge.exposeInMainWorld("__nativeOn", (channel, cb) => {
  if (!["grabProgress", "updateProgress", "cseRobot"].includes(channel)) return;
  ipcRenderer.on(channel, (_e, data) => cb(data));
});
contextBridge.exposeInMainWorld("STEMSIEGE_DESKTOP", true);
