import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
const root = process.cwd();
const fixture = path.join(root, ".test-tmp", `folder-watch-${Date.now()}`);
await fs.mkdir(fixture, { recursive: true });
const jar = process.env.FILE_HUB_JSON_TEST_JAR;
if (!jar || !process.env.JAVA_HOME)
  throw Error("Set JAVA_HOME and FILE_HUB_JSON_TEST_JAR.");
const classes = path.join(fixture, "classes");
await fs.mkdir(classes);
const compile = spawnSync(
  path.join(process.env.JAVA_HOME, "bin/javac.exe"),
  [
    "-cp",
    jar,
    "-d",
    classes,
    "android/app/src/main/java/com/personal/filehub/TransferEngine.java",
    "android/app/src/main/java/com/personal/filehub/PairingQr.java",
    "android/app/src/main/java/com/personal/filehub/FolderWatcher.java",
    "tests/java/WatcherHarness.java",
  ],
  { encoding: "utf8" },
);
if (compile.status !== 0) throw Error(compile.stderr);
const result = spawnSync(
  path.join(process.env.JAVA_HOME, "bin/java.exe"),
  [
    "-cp",
    classes + path.delimiter + jar,
    "WatcherHarness",
    path.join(fixture, "files"),
  ],
  { encoding: "utf8" },
);
if (result.status !== 0) throw Error(result.stderr);
const evidence = {
  date: new Date().toISOString(),
  exactAndroidCoordinator: true,
  syntheticFilesystem: true,
  androidSafNotTested: true,
  ...JSON.parse(result.stdout),
};
await fs.writeFile(
  "docs/folder-watch-validation.json",
  JSON.stringify(evidence, null, 2),
);
console.log(
  `Android folder coordinator: ${evidence.checks} synthetic baseline/stability/retry/restart/cancel/source-preservation checks passed.`,
);
