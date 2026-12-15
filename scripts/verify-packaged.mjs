import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
const root = process.cwd(),
  manifest = JSON.parse(await fs.readFile("package.json", "utf8")),
  receipt = JSON.parse(
    await fs.readFile(`docs/windows-${manifest.version}-artifact.json`, "utf8"),
  );
const directory = path.resolve(root, receipt.path);
for (const [relative, expected] of Object.entries(receipt.files)) {
  const target = path.resolve(directory, relative);
  if (!target.startsWith(directory + path.sep))
    throw Error("Invalid artifact receipt path");
  const hash = createHash("sha256");
  for await (const c of createReadStream(target)) hash.update(c);
  if (hash.digest("hex") !== expected)
    throw Error("Artifact changed: " + relative);
}
console.log(
  `Verified ${Object.keys(receipt.files).length} packaged file hashes.`,
);
process.env.FILE_HUB_PREVIEW_EXE = path.join(directory, "FileHub.exe");
await import("./verify-transfer.mjs");
const checked = JSON.parse(
  await fs.readFile(
    `docs/packaged-${manifest.version}-validation.json`,
    "utf8",
  ),
);
checked.packagedFilesVerified = Object.keys(receipt.files).length;
checked.packaged = true;
checked.syntheticProfilesConfirmed = true;
checked.sourceCommit = receipt.sourceCommit;
await fs.writeFile(
  `docs/packaged-${manifest.version}-validation.json`,
  JSON.stringify(checked, null, 2),
);
