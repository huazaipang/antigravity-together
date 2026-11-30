/**
 * @module pet-runtime/preload
 * Sandboxed Electron preload bridge exposing `window.widgetApi` to the Star Companion renderer.
 */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("widgetApi", {
  get: () => ipcRenderer.invoke("widget:get"),
  save: (partial) => ipcRenderer.invoke("widget:settings", partial),
  command: (cmd) => ipcRenderer.send("widget:command", cmd),
  pointer: (payload) => ipcRenderer.invoke("widget:pointer", payload),
  hit: (interactive) => ipcRenderer.send("widget:hit", interactive),
  audio: (type) => ipcRenderer.invoke("widget:audio", type),
  subscribe: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on("widget:snapshot", handler);
    return () => ipcRenderer.removeListener("widget:snapshot", handler);
  },
  onStep: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on("widget:step", handler);
    return () => ipcRenderer.removeListener("widget:step", handler);
  },
  onReaction: (callback) => {
    const handler = () => callback();
    ipcRenderer.on("widget:reaction", handler);
    return () => ipcRenderer.removeListener("widget:reaction", handler);
  },
  onNotification: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on("widget:notification", handler);
    return () => ipcRenderer.removeListener("widget:notification", handler);
  },
});
