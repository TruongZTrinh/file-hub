const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "files",
  Object.freeze({
    choose: () => ipcRenderer.invoke("files:choose"),
    state: () => ipcRenderer.invoke("files:state"),
    scan: () => ipcRenderer.invoke("files:scan"),
    hash: () => ipcRenderer.invoke("files:hash"),
    cancel: () => ipcRenderer.invoke("files:cancel"),
    preview: (ids, mode, prefix) =>
      ipcRenderer.invoke("files:preview", ids, mode, prefix),
    apply: (id) => ipcRenderer.invoke("files:apply", id),
    undo: () => ipcRenderer.invoke("files:undo"),
  }),
);
