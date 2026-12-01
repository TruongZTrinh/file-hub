import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { inside, normalizeName, planRenames, relativeId } from "../src/core.js";
import { FileService } from "../src/filesystem.js";
let fixture: string, root: string, metadata: string, service: FileService;
const base = path.resolve(".test-tmp");
beforeEach(async () => {
  await fs.mkdir(base, { recursive: true });
  fixture = await fs.mkdtemp(path.join(base, "files-"));
  root = path.join(fixture, "authorized");
  await fs.mkdir(root);
  metadata = path.join(fixture, "index.json");
  service = new FileService(metadata);
});
afterEach(async () => {
  if (!inside(base, fixture) || fixture === base)
    throw Error("Unsafe fixture cleanup");
  await fs.rm(fixture, { recursive: true, force: true });
});
describe("authorized file automation", () => {
  it("rejects traversal and normalizes Unicode, spaces and Windows device names", () => {
    for (const value of [
      "../outside",
      "a/../b",
      "C:\\secrets",
      "folder//file",
      "file\0name",
    ])
      expect(() => relativeId(value)).toThrow();
    expect(normalizeName("  Project   photo .jpg ")).toBe("Project photo .jpg");
    expect(normalizeName("CON.txt")).toBe("_CON.txt");
    expect(normalizeName("Cafe\u0301.txt")).toBe("Café.txt");
    expect(inside(root, root + "-other")).toBe(false);
  });
  it("indexes persistently, hashes only candidates and preserves unchanged hashes on rescan", async () => {
    await fs.writeFile(path.join(root, "a.txt"), "same");
    await fs.writeFile(path.join(root, "b.txt"), "same");
    await fs.writeFile(path.join(root, "unique.txt"), "different");
    await service.connect(root);
    await service.hash();
    const snapshot = service.state();
    expect(snapshot.files[0].digest).toHaveLength(64);
    expect(snapshot.files[1].digest).toBe(snapshot.files[0].digest);
    expect(snapshot.files[2].digest).toBeUndefined();
    await service.scan();
    expect(service.state().files[0].digest).toBe(snapshot.files[0].digest);
    const restored = new FileService(metadata);
    await restored.restore();
    expect(restored.state().files).toHaveLength(3);
    expect(restored.state().files.every((file) => !file.digest)).toBe(true);
    expect(restored.state().root).toBe(await fs.realpath(root));
  });
  it("previews without changing originals, then explicitly applies and undoes a batch", async () => {
    await fs.writeFile(path.join(root, "photo  one.txt"), "synthetic");
    await service.connect(root);
    const plan = service.preview(["photo  one.txt"], "normalize", "");
    expect(plan.changes[0].to).toBe("photo one.txt");
    expect(await fs.readFile(path.join(root, "photo  one.txt"), "utf8")).toBe(
      "synthetic",
    );
    await service.apply(plan.id);
    expect(service.state().undoCount).toBe(1);
    expect(await fs.readFile(path.join(root, "photo one.txt"), "utf8")).toBe(
      "synthetic",
    );
    await service.undo();
    expect(await fs.readFile(path.join(root, "photo  one.txt"), "utf8")).toBe(
      "synthetic",
    );
    expect(service.state().undoCount).toBe(0);
    await expect(service.apply(plan.id)).rejects.toThrow();
  });
  it("never overwrites destinations appearing after preview and refuses changed sources", async () => {
    await fs.writeFile(path.join(root, "a.txt"), "first");
    await service.connect(root);
    const plan = service.preview(["a.txt"], "number", "Batch");
    await fs.writeFile(path.join(root, "Batch-001.txt"), "protected");
    await service.apply(plan.id);
    expect(await fs.readFile(path.join(root, "Batch-001.txt"), "utf8")).toBe(
      "protected",
    );
    expect(await fs.readFile(path.join(root, "a.txt"), "utf8")).toBe("first");
    await service.scan();
    const stale = service.preview(["a.txt"], "number", "New");
    await fs.writeFile(path.join(root, "a.txt"), "changed since preview");
    await service.apply(stale.id);
    expect(await fs.readFile(path.join(root, "a.txt"), "utf8")).toBe(
      "changed since preview",
    );
    expect(service.state().undoCount).toBe(0);
  });
  it("does not undo over a changed file or occupied original path", async () => {
    await fs.writeFile(path.join(root, "a.txt"), "initial");
    await service.connect(root);
    await service.apply(service.preview(["a.txt"], "number", "Batch").id);
    await fs.writeFile(path.join(root, "Batch-001.txt"), "edited content");
    await service.undo();
    expect(await fs.readFile(path.join(root, "Batch-001.txt"), "utf8")).toBe(
      "edited content",
    );
    expect(service.state().undoCount).toBe(1);
  });
  it("skips junctions into an unselected directory", async () => {
    const outside = path.join(fixture, "outside");
    await fs.mkdir(outside);
    await fs.writeFile(path.join(outside, "private.txt"), "synthetic");
    await fs.symlink(
      outside,
      path.join(root, "escape"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await service.connect(root);
    expect(service.state().files).toHaveLength(0);
    expect(() =>
      service.preview([path.join("escape", "private.txt")], "number", "Batch"),
    ).toThrow();
  });
  it("detects case-insensitive and duplicate target conflicts", () => {
    const file = (name: string) => ({
      id: name,
      name,
      bytes: 1,
      modified: 1,
      kind: "Other" as const,
    });
    expect(
      planRenames(
        [file("a  b.txt"), file("a b.txt")],
        ["a  b.txt"],
        "normalize",
        "",
      )[0].conflict,
    ).toBeTruthy();
    expect(() =>
      planRenames([file("a")], ["a", "a"], "number", "Batch"),
    ).toThrow();
  });
});
