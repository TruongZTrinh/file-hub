import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
const root = process.cwd(),
  manifest = JSON.parse(await fs.readFile("package.json", "utf8"));
const directory = path.join(
  root,
  `artifacts/windows/file-hub-${manifest.version}-win32-x64`,
);
try {
  await fs.access(directory);
  throw Error("Preserve existing versioned artifacts. Select a new version.");
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
await fs.mkdir(path.dirname(directory), { recursive: true });
await fs.mkdir(directory);
await fs.cp(path.join(root, "node_modules/electron/dist"), directory, {
  recursive: true,
});
await fs.rename(
  path.join(directory, "electron.exe"),
  path.join(directory, "FileHub.exe"),
);
const app = path.join(directory, "resources/app");
await fs.mkdir(app, { recursive: true });
await fs.cp(path.join(root, "dist"), path.join(app, "dist"), {
  recursive: true,
});
const packaged = {
  name: "file-hub",
  productName: "File Hub",
  version: manifest.version,
  type: "module",
  main: "dist/main/main.js",
  author: "TPT",
  private: true,
  dependencies: { selfsigned: manifest.dependencies.selfsigned },
};
await fs.writeFile(
  path.join(app, "package.json"),
  JSON.stringify(packaged, null, 2),
);
// Materialize production packages instead of shipping pnpm's machine-local junctions.
async function packageRoot(name, from) {
  const require = createRequire(from);
  let current = path.dirname(require.resolve(name));
  while (true) {
    try {
      const p = JSON.parse(
        await fs.readFile(path.join(current, "package.json"), "utf8"),
      );
      if (p.name === name)
        return { directory: await fs.realpath(current), manifest: p };
    } catch {}
    const up = path.dirname(current);
    if (up === current) throw Error("Cannot resolve " + name);
    current = up;
  }
}
let packages = 0;
async function copyDependency(name, from, target, ancestors = []) {
  const resolved = await packageRoot(name, from);
  if (ancestors.includes(resolved.directory))
    throw Error("Review cyclic runtime dependency before packaging.");
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.cp(resolved.directory, target, {
    recursive: true,
    filter: (source) => path.basename(source) !== "node_modules",
  });
  packages++;
  for (const dep of Object.keys(resolved.manifest.dependencies ?? {}))
    await copyDependency(
      dep,
      path.join(resolved.directory, "package.json"),
      path.join(target, "node_modules", dep),
      [...ancestors, resolved.directory],
    );
}
await copyDependency(
  "selfsigned",
  path.join(root, "package.json"),
  path.join(app, "node_modules/selfsigned"),
);
await fs.writeFile(
  path.join(directory, "README.txt"),
  `File Hub ${manifest.version} local transfer preview\r\nKeep this entire folder together. Run FileHub.exe.\r\nEnable transfers only on a trusted private network. Allow the Windows Firewall private-network prompt if shown.\r\nPair by comparing all code groups on both devices. Approve each incoming transfer.\r\nNo Node installation or development server is required. No owner signing or public release is claimed.\r\n`,
);
const hashes = {};
async function hashTree(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink())
      throw Error("Portable package contains a link: " + full);
    if (entry.isDirectory()) await hashTree(full);
    else {
      const hash = createHash("sha256");
      for await (const c of (await import("node:fs")).createReadStream(full))
        hash.update(c);
      hashes[path.relative(directory, full).split(path.sep).join("/")] =
        hash.digest("hex");
    }
  }
}
await hashTree(directory);
await fs.writeFile(
  `docs/windows-${manifest.version}-artifact.json`,
  JSON.stringify(
    {
      version: manifest.version,
      platform: "win32-x64",
      path: path.relative(root, directory),
      sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim(),
      packagedRuntimeDirectories: packages,
      files: hashes,
      signing: "Bundled Electron runtime, no owner Authenticode signing",
      requiresNodeInstallation: false,
      requiresDevServer: false,
    },
    null,
    2,
  ),
);
console.log(directory);
