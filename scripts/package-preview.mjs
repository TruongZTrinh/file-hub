import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
const root = process.cwd();
const directory = path.join(root, "artifacts/windows/file-hub-0.1.0-win32-x64");
try { await fs.access(directory); throw Error("Preserve the existing versioned artifact; select a new version instead."); } catch (error) { if (error.code !== "ENOENT") throw error; }
await fs.mkdir(path.dirname(directory), { recursive: true });
await fs.cp(path.join(root, "node_modules/electron/dist"), directory, { recursive: true });
await fs.rename(path.join(directory, "electron.exe"), path.join(directory, "FileHub.exe"));
const app = path.join(directory, "resources/app"); await fs.mkdir(app, { recursive: true });
await fs.cp(path.join(root, "dist"), path.join(app, "dist"), { recursive: true });
await fs.writeFile(path.join(app, "package.json"), JSON.stringify({ name: "file-hub", productName: "File Hub", version: "0.1.0", type: "module", main: "dist/main/main.js", author: "TPT", private: true }, null, 2));
const executable = await fs.readFile(path.join(directory, "FileHub.exe"));
await fs.mkdir("docs", { recursive: true });
await fs.writeFile("docs/windows-preview.json", JSON.stringify({ version: "0.1.0", platform: "win32-x64", path: path.relative(root, directory), exeSha256: createHash("sha256").update(executable).digest("hex"), signing: "bundled Electron runtime; no owner Authenticode signing", requiresNodeInstallation: false, requiresDevServer: false, sourceCommit: null }, null, 2));
console.log(directory);
