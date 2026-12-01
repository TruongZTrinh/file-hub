import path from "node:path";
import type { FileKind, IndexedFile, RenameChange } from "./contracts.js";
export function relativeId(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 2000 ||
    path.isAbsolute(value) ||
    /[\x00-\x1f:]/.test(value) ||
    value.split(/[\\/]/).some((v) => !v || v === "." || v === "..")
  )
    throw Error("Invalid file selection.");
  return value;
}
export function inside(root: string, absolute: string) {
  const relative = path.relative(root, absolute);
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== ".." &&
      !path.isAbsolute(relative))
  );
}
export function classify(name: string): FileKind {
  const ext = path.extname(name).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif", ".heic", ".svg"].includes(ext))
    return "Images";
  if ([".mp4", ".mov", ".mkv", ".webm", ".avi"].includes(ext)) return "Video";
  if ([".txt", ".md", ".pdf", ".docx", ".csv", ".xlsx"].includes(ext))
    return "Documents";
  if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) return "Archives";
  return "Other";
}
export function normalizeName(value: string): string {
  let name = value
    .normalize("NFC")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "");
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))
    name = `_${name}`;
  if (!name || name === "." || name === ".." || name.length > 200)
    throw Error("Use a filename between 1 and 200 characters.");
  return name;
}
export function planRenames(
  files: readonly IndexedFile[],
  ids: readonly string[],
  mode: "normalize" | "number",
  prefix: string,
): RenameChange[] {
  if (
    !["normalize", "number"].includes(mode) ||
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 500 ||
    new Set(ids).size !== ids.length
  )
    throw Error("Select between 1 and 500 distinct files.");
  if (typeof prefix !== "string" || prefix.length > 64)
    throw Error("Use a prefix of at most 64 characters.");
  const selected = ids
    .map(
      (id) =>
        files.find((f) => f.id === relativeId(id)) ??
        (() => {
          throw Error("Selection is no longer indexed. Rescan the folder.");
        })(),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const changes = selected.map((file, i) => {
    const name =
      mode === "normalize"
        ? normalizeName(file.name)
        : normalizeName(
            `${prefix.trim() || "File"}-${String(i + 1).padStart(3, "0")}${path.extname(file.name).toLowerCase()}`,
          );
    return {
      from: file.id,
      to: path.join(path.dirname(file.id), name),
      bytes: file.bytes,
      modified: file.modified,
    };
  });
  const targets = new Map<string, number>();
  for (const change of changes)
    targets.set(
      change.to.toLowerCase(),
      (targets.get(change.to.toLowerCase()) ?? 0) + 1,
    );
  return changes.map((c) => ({
    ...c,
    ...(c.from === c.to
      ? { conflict: "Name is already unchanged" }
      : files.some((f) => f.id.toLowerCase() === c.to.toLowerCase()) ||
          targets.get(c.to.toLowerCase())! > 1
        ? {
            conflict:
              "Destination conflicts with an existing file or another selection",
          }
        : {}),
  }));
}
