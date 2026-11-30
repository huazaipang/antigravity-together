/**
 * @module desktop-app/preload
 * Sandboxed Electron preload bridge exposing `window.togetherDesktop` to the
 * Antigravity Together Control Center UI so native window minimization, full
 * exit/restore, and pet-triggered tab navigation work without a browser shell.
 */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("togetherDesktop", {
  isDesktopApp: true,
  hideToTray: () => ipcRenderer.send("desktop:hide-to-tray"),
  quitAll: () => ipcRenderer.invoke("desktop:quit-all"),
  onNavigate: (callback) => {
    const handler = (_event, tab) => callback(tab);
    ipcRenderer.on("desktop:navigate", handler);
    return () => ipcRenderer.removeListener("desktop:navigate", handler);
  },
});
