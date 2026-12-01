import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  protocol,
  net,
  session,
} from "electron";
import { watch, mkdirSync, type FSWatcher } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FileService } from "./filesystem.js";
import { inside } from "./core.js";
const directory = path.dirname(fileURLToPath(import.meta.url));
protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);
app.setName("File Hub");
app.setAppUserModelId("tpt.filehub");
if (!app.isPackaged && process.env.FILE_HUB_TEST_DATA) {
  const target = path.resolve(process.env.FILE_HUB_TEST_DATA);
  if (!inside(path.resolve(app.getAppPath(), ".test-runtime"), target))
    throw Error("Test storage must stay inside .test-runtime.");
  mkdirSync(target, { recursive: true });
  app.setPath("userData", target);
}
let window: BrowserWindow;
let watcher: FSWatcher | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
async function start() {
  const service = new FileService(
    path.join(app.getPath("userData"), "index-v1.json"),
  );
  await service.restore();
  const renderer = path.resolve(directory, "../renderer");
  protocol.handle("app", (request) => {
    const url = new URL(request.url);
    if (url.host !== "file-hub") return new Response("Denied", { status: 403 });
    const target = path.resolve(
      renderer,
      `.${decodeURIComponent(url.pathname)}`,
    );
    if (
      !inside(renderer, target) ||
      !/\.(html|js|css|svg|png|woff2)$/.test(target)
    )
      return new Response("Denied", { status: 403 });
    return net.fetch(pathToFileURL(target).toString());
  });
  session.defaultSession.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onHeadersReceived((details, callback) =>
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [
          "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'",
        ],
      },
    }),
  );
  function handler(name: string, fn: (...args: unknown[]) => unknown) {
    ipcMain.handle(name, (event, ...args: unknown[]) => {
      if (
        event.senderFrame !== window.webContents.mainFrame ||
        !event.senderFrame.url.startsWith("app://file-hub/")
      )
        throw Error("Untrusted request.");
      return fn(...args);
    });
  }
  function watchRoot() {
    watcher?.close();
    if (timer) clearTimeout(timer);
    const root = service.state().root;
    if (!root) return;
    try {
      watcher = watch(root, { recursive: true }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          if (!service.state().busy) void service.scan().catch(() => {});
        }, 1200);
      });
      watcher.on("error", () => watcher?.close());
    } catch {
      /* Manual rescan is always available; watcher support differs by OS/filesystem. */
    }
  }
  handler("files:state", () => service.state());
  handler("files:choose", async () => {
    const result = await dialog.showOpenDialog(window, {
      title: "Connect a folder to File Hub",
      properties: ["openDirectory"],
    });
    if (!result.canceled && result.filePaths[0]) {
      await service.connect(result.filePaths[0]);
      watchRoot();
    }
    return result.canceled
      ? { ...service.state(), operationCancelled: true }
      : service.state();
  });
  handler("files:scan", () => service.scan());
  handler("files:hash", () => service.hash());
  handler("files:cancel", () => service.cancel());
  handler("files:preview", (ids, mode, prefix) => {
    if (
      !Array.isArray(ids) ||
      !ids.every((v) => typeof v === "string") ||
      (mode !== "normalize" && mode !== "number") ||
      typeof prefix !== "string"
    )
      throw Error("Invalid rename request.");
    return service.preview(ids, mode, prefix);
  });
  handler("files:apply", async (id) => {
    if (typeof id !== "string" || id.length > 80)
      throw Error("Invalid preview identifier.");
    const applicable = service
      .review(id)
      .changes.filter((change) => !change.conflict);
    if (!applicable.length)
      throw Error("No applicable changes in this preview.");
    const answer = await dialog.showMessageBox(window, {
      type: "warning",
      buttons: ["Cancel", "Apply reviewed renames"],
      defaultId: 0,
      cancelId: 0,
      message: "Apply the filenames in the current preview?",
      detail: `${applicable.length} file(s) in ${service.state().root}\n\n${applicable
        .slice(0, 10)
        .map(
          (change) =>
            `${change.from.slice(0, 180)} → ${change.to.slice(0, 180)}`,
        )
        .join(
          "\n",
        )}${applicable.length > 10 ? `\n… and ${applicable.length - 10} more changes in the preview.` : ""}\n\nExisting destinations are never overwritten. Only the latest batch can be undone in this session.`,
    });
    return answer.response === 1
      ? service.apply(id)
      : { ...service.state(), operationCancelled: true };
  });
  handler("files:undo", async () => {
    const answer = await dialog.showMessageBox(window, {
      type: "question",
      buttons: ["Cancel", "Restore filenames"],
      defaultId: 0,
      cancelId: 0,
      message: "Restore the most recent batch of filenames?",
      detail:
        "Changed files and occupied original paths will be left untouched.",
    });
    return answer.response === 1
      ? service.undo()
      : { ...service.state(), operationCancelled: true };
  });
  window = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 360,
    minHeight: 640,
    title: "File Hub",
    show: false,
    webPreferences: {
      preload: path.join(directory, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("will-attach-webview", (event) =>
    event.preventDefault(),
  );
  window.once("ready-to-show", () => {
    if (!process.env.FILE_HUB_TEST_DATA) window.show();
  });
  await window.loadURL("app://file-hub/index.html");
  watchRoot();
  app.on("window-all-closed", () => {
    watcher?.close();
    if (timer) clearTimeout(timer);
    app.quit();
  });
}
void app
  .whenReady()
  .then(start)
  .catch((error) => {
    console.error(
      "File Hub startup failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    app.quit();
  });
