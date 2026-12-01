import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { classify, inside, planRenames, relativeId } from "./core.js";
import type {
  FileState,
  IndexedFile,
  RenameChange,
  RenamePlan,
} from "./contracts.js";

const ignored = new Set([
  "node_modules",
  ".git",
  ".ssh",
  ".aws",
  "$RECYCLE.BIN",
  "System Volume Information",
]);
export class FileService {
  private value: FileState = {
    root: null,
    files: [],
    notice: "Connect a folder to start.",
    busy: false,
    undoCount: 0,
  };
  private plans = new Map<string, RenamePlan>();
  private journal: RenameChange[] = [];
  private aborted = false;
  constructor(private metadata: string) {}
  state(): FileState {
    return structuredClone(this.value);
  }
  private async persist() {
    await fs.mkdir(path.dirname(this.metadata), { recursive: true });
    const temporary = `${this.metadata}.${randomUUID()}.tmp`;
    await fs.writeFile(
      temporary,
      JSON.stringify({
        version: 1,
        root: this.value.root,
        files: this.value.files,
        scannedAt: this.value.scannedAt,
        journal: this.journal,
      }),
      { flag: "wx" },
    );
    await fs.rename(temporary, this.metadata);
  }
  async restore() {
    try {
      const stat = await fs.stat(this.metadata);
      if (stat.size > 10000000) throw Error("Index is too large");
      const data: unknown = JSON.parse(
        await fs.readFile(this.metadata, "utf8"),
      );
      if (
        !data ||
        typeof data !== "object" ||
        !("version" in data) ||
        data.version !== 1 ||
        !("root" in data) ||
        typeof data.root !== "string"
      )
        return;
      // Restore only bounded metadata. All operation paths are checked again against the live root.
      const root = await fs.realpath(data.root);
      if (root !== data.root) return;
      this.value.root = root;
      const record = data as Record<string, unknown>;
      if (Array.isArray(record.files) && record.files.length <= 10000) {
        this.value.files = record.files
          .filter((v): v is IndexedFile => {
            if (!v || typeof v !== "object") return false;
            const f = v as Record<string, unknown>;
            try {
              relativeId(f.id);
            } catch {
              return false;
            }
            return (
              typeof f.name === "string" &&
              f.name === path.basename(f.id as string) &&
              typeof f.bytes === "number" &&
              Number.isSafeInteger(f.bytes) &&
              f.bytes >= 0 &&
              typeof f.modified === "number" &&
              Number.isFinite(f.modified) &&
              ["Images", "Video", "Documents", "Archives", "Other"].includes(
                f.kind as string,
              )
            );
          })
          .map((file) => ({ ...file, digest: undefined }));
      }
      if (
        typeof record.scannedAt === "string" &&
        Number.isFinite(Date.parse(record.scannedAt))
      )
        this.value.scannedAt = record.scannedAt;
      this.value.notice =
        "Connected folder restored. Rescan to refresh metadata.";
    } catch {
      /* An unavailable root never grants a fallback directory. */
    }
  }
  async connect(selected: string) {
    if (this.value.busy)
      throw Error("Wait for the current operation to finish.");
    const stat = await fs.lstat(selected);
    if (stat.isSymbolicLink() || !stat.isDirectory())
      throw Error("Choose a real folder, not a symbolic link.");
    this.value.root = await fs.realpath(selected);
    this.value.files = [];
    this.journal = [];
    this.plans.clear();
    return this.scan();
  }
  private async root() {
    if (
      !this.value.root ||
      (await fs.realpath(this.value.root)) !== this.value.root
    )
      throw Error("Folder access changed. Connect it again.");
    return this.value.root;
  }
  private async resolve(id: string, source = true) {
    const root = await this.root();
    const absolute = path.resolve(root, relativeId(id));
    if (
      !inside(root, absolute) ||
      !inside(root, await fs.realpath(path.dirname(absolute)))
    )
      throw Error("File escapes the connected folder.");
    if (source) {
      const stat = await fs.lstat(absolute);
      if (
        !stat.isFile() ||
        stat.isSymbolicLink() ||
        !inside(root, await fs.realpath(absolute))
      )
        throw Error("Only real files inside the connected folder are allowed.");
    }
    return absolute;
  }
  cancel() {
    this.aborted = true;
  }
  private async run(operation: () => Promise<void>) {
    if (this.value.busy) throw Error("Another operation is running.");
    this.value.busy = true;
    this.aborted = false;
    try {
      await operation();
    } finally {
      this.value.busy = false;
      this.value.undoCount = this.journal.length;
    }
    return this.state();
  }
  async scan() {
    return this.run(async () => {
      const root = await this.root();
      const files: IndexedFile[] = [];
      let skipped = 0;
      const prior = new Map(this.value.files.map((f) => [f.id, f]));
      const visit = async (directory: string, depth: number): Promise<void> => {
        if (this.aborted) return;
        if (depth > 12 || files.length >= 10000) {
          skipped++;
          return;
        }
        for await (const entry of await fs.opendir(directory)) {
          if (this.aborted) break;
          if (files.length >= 10000) {
            skipped++;
            break;
          }
          if (ignored.has(entry.name) || entry.name.startsWith(".")) continue;
          const absolute = path.join(directory, entry.name);
          if (entry.isSymbolicLink()) {
            skipped++;
            continue;
          }
          try {
            if (!inside(root, await fs.realpath(absolute))) {
              skipped++;
              continue;
            }
            if (entry.isDirectory()) await visit(absolute, depth + 1);
            else if (entry.isFile() && files.length < 10000) {
              const stat = await fs.lstat(absolute);
              const id = path.relative(root, absolute),
                previous = prior.get(id);
              files.push({
                id,
                name: entry.name,
                bytes: stat.size,
                modified: stat.mtimeMs,
                kind: classify(entry.name),
                ...(previous?.bytes === stat.size &&
                previous.modified === stat.mtimeMs &&
                previous.digest
                  ? { digest: previous.digest }
                  : {}),
              });
              if (files.length % 100 === 0)
                this.value.notice = `Indexing ${files.length} files…`;
            }
          } catch {
            skipped++;
          }
        }
      };
      await visit(root, 0);
      if (this.aborted) {
        this.value.notice = "Scan cancelled. Previous index retained.";
        return;
      }
      this.value.files = files.sort((a, b) => a.id.localeCompare(b.id));
      this.plans.clear();
      this.value.scannedAt = new Date().toISOString();
      this.value.notice = `Indexed ${files.length} files${skipped ? `; ${skipped} inaccessible, linked or bounded items skipped` : ""}.`;
      await this.persist();
    });
  }
  async hash() {
    return this.run(async () => {
      const counts = new Map<number, number>();
      for (const f of this.value.files)
        counts.set(f.bytes, (counts.get(f.bytes) ?? 0) + 1);
      let done = 0;
      let skipped = 0;
      for (const file of this.value.files) {
        if (this.aborted) break;
        if (counts.get(file.bytes)! < 2 || file.bytes > 500000000) {
          file.digest = undefined;
          continue;
        }
        try {
          const absolute = await this.resolve(file.id);
          const before = await fs.stat(absolute);
          if (before.size !== file.bytes || before.mtimeMs !== file.modified)
            throw Error("Stale file");
          const hash = createHash("sha256");
          for await (const bytes of createReadStream(absolute, {
            highWaterMark: 262144,
          })) {
            if (this.aborted) break;
            hash.update(bytes);
          }
          const after = await fs.stat(absolute);
          if (this.aborted) break;
          if (after.size !== before.size || after.mtimeMs !== before.mtimeMs)
            throw Error("File changed");
          file.digest = hash.digest("hex");
          done++;
        } catch {
          file.digest = undefined;
          skipped++;
        }
        this.value.notice = `Hashed ${done} candidates…`;
      }
      this.value.notice = `${this.aborted ? "Hashing cancelled; partial results retained." : `Hashed ${done} same-size candidates.`}${skipped ? ` ${skipped} changed or inaccessible files skipped.` : ""}`;
      await this.persist();
    });
  }
  preview(
    ids: string[],
    mode: "normalize" | "number",
    prefix: string,
  ): RenamePlan {
    if (this.value.busy) throw Error("Wait for the current operation.");
    const plan = {
      id: randomUUID(),
      changes: planRenames(this.value.files, ids, mode, prefix),
    };
    this.plans.clear();
    this.plans.set(plan.id, plan);
    return structuredClone(plan);
  }
  review(id: string): RenamePlan {
    const plan = this.plans.get(id);
    if (!plan) throw Error("Preview expired. Generate a new preview.");
    return structuredClone(plan);
  }
  private async relocate(change: RenameChange) {
    const source = await this.resolve(change.from);
    const target = await this.resolve(change.to, false);
    const stat = await fs.stat(source);
    if (stat.size !== change.bytes || stat.mtimeMs !== change.modified)
      throw Error("File changed since preview. Rescan before renaming.");
    // Exclusive hard-link creation refuses existing targets. A failed unlink preserves the original.
    await fs.link(source, target);
    try {
      await fs.unlink(source);
    } catch (error) {
      await fs.unlink(target).catch(() => {});
      throw error;
    }
  }
  async apply(id: string) {
    const plan = this.plans.get(id);
    if (!plan || !plan.changes.some((c) => !c.conflict))
      throw Error("Preview expired or has no applicable changes.");
    this.plans.clear();
    return this.run(async () => {
      this.journal = [];
      let failed = 0;
      for (const change of plan.changes.filter((c) => !c.conflict)) {
        if (this.aborted) break;
        try {
          await this.relocate(change);
          this.journal.push(change);
          await this.persist();
        } catch {
          failed++;
        }
      }
      this.value.notice = `Renamed ${this.journal.length} files. ${failed} conflicts or changed files skipped.${this.aborted ? " Operation cancelled." : ""} Rescan to refresh.`;
    });
  }
  async undo() {
    return this.run(async () => {
      const pending: RenameChange[] = [];
      let undone = 0;
      for (const change of this.journal.slice().reverse()) {
        if (this.aborted) {
          pending.push(change);
          continue;
        }
        try {
          await this.relocate({ ...change, from: change.to, to: change.from });
          undone++;
        } catch {
          pending.push(change);
        }
      }
      this.journal = pending.reverse();
      await this.persist();
      this.value.notice = `Restored ${undone} filenames. ${pending.length} changed or occupied paths left untouched. Rescan to refresh.`;
    });
  }
}
