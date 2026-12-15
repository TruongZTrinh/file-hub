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

contextBridge.exposeInMainWorld(
  "transfers",
  Object.freeze({
    state: () => ipcRenderer.invoke("transfer:state"),
    enable: (value) => ipcRenderer.invoke("transfer:enable", value),
    destination: () => ipcRenderer.invoke("transfer:destination"),
    discover: () => ipcRenderer.invoke("transfer:discover"),
    connect: (address) => ipcRenderer.invoke("transfer:connect", address),
    pairingQr: (address) => ipcRenderer.invoke("transfer:pairingQr", address),
    autoReceive: (id, enabled) =>
      ipcRenderer.invoke("transfer:autoReceive", id, enabled),
    feedbackTimeout: () => ipcRenderer.invoke("transfer:feedbackTimeout"),
    pair: (fingerprint) => ipcRenderer.invoke("transfer:pair", fingerprint),
    confirmPair: (id, accept) =>
      ipcRenderer.invoke("transfer:confirmPair", id, accept),
    forget: (fingerprint) => ipcRenderer.invoke("transfer:forget", fingerprint),
    files: (fingerprint) => ipcRenderer.invoke("transfer:files", fingerprint),
    text: (fingerprint, text) =>
      ipcRenderer.invoke("transfer:text", fingerprint, text),
    approve: (id, accept) => ipcRenderer.invoke("transfer:approve", id, accept),
    cancel: (id) => ipcRenderer.invoke("transfer:cancel", id),
    retry: (id) => ipcRenderer.invoke("transfer:retry", id),
    copyText: (id) => ipcRenderer.invoke("transfer:copyText", id),
  }),
);
