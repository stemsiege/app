// Exposes the desktop functions to the UI (the UI's platform.js calls window.__nativeCall)
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__nativeCall", (name, ...args) => {
  if (name === "startDrag") { ipcRenderer.send("startDrag", ...args); return Promise.resolve(true); }
  return ipcRenderer.invoke(name, ...args);
});
contextBridge.exposeInMainWorld("STEMSIEGE_DESKTOP", true);
