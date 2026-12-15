import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { TransferService } from "../src/transfer.js";
import {
  filename,
  offer,
  pairCode,
  lanHost,
} from "../src/transfer-protocol.js";
const services: TransferService[] = [];
const root = path.resolve(".test-tmp");
async function waitFor<T>(
  read: () => T | Promise<T>,
  test: (v: T) => boolean,
  ms = 12000,
): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const v = await read();
    if (test(v)) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw Error("Timed out waiting for fixture state.");
}
async function fixture(name: string) {
  await fs.mkdir(root, { recursive: true });
  const dir = await fs.mkdtemp(path.join(root, "transfer-"));
  const service = new TransferService({
    directory: dir,
    name,
    seal: (t) => Buffer.from(t),
    unseal: (d) => d.toString(),
    discovery: false,
    host: "127.0.0.1",
  });
  await service.init();
  services.push(service);
  await service.enable(true);
  const receive = path.join(dir, "received");
  await fs.mkdir(receive);
  await service.setDestination(receive);
  return { service, dir, receive };
}
async function pair(a: TransferService, b: TransferService) {
  await a.connect(`127.0.0.1:${b.state().device.port}`);
  await a.pair(b.state().device.fingerprint);
  const pa = a.state().pairs[0],
    pb = b.state().pairs[0];
  expect(pa.code).toBe(pb.code);
  await b.confirmPair(pb.id, true);
  await a.confirmPair(pa.id, true);
  expect(a.state().peers).toHaveLength(1);
  expect(b.state().peers).toHaveLength(1);
}
afterEach(async () => {
  await Promise.all(services.splice(0).map((s) => s.stop()));
});
describe("transfer protocol validation", () => {
  it("rejects traversal, Windows device names, ADS, duplicates and unsafe LAN targets", () => {
    for (const name of [
      "../x",
      "a/b",
      "a\\b",
      "CON.txt",
      "aux",
      "LPT9.txt",
      "x:stream",
      "bad.",
      "bad ",
      ".filehub-owned",
    ])
      expect(() => filename(name)).toThrow();
    const f = { name: "a.bin", size: 0, sha256: "0".repeat(64) };
    expect(() => offer({ files: [f, { ...f, name: "A.bin" }] })).toThrow();
    expect(() => offer({ files: [{ ...f, size: 9 * 1024 ** 3 }] })).toThrow();
    expect(() => offer({ files: [], text: "x".repeat(32769) })).toThrow();
    for (const host of [
      "8.8.8.8",
      "example.com",
      "0.0.0.0",
      "192.168.1.1.evil",
    ])
      expect(() => lanHost(host)).toThrow();
    expect(
      pairCode("a".repeat(64), "b".repeat(64), "c".repeat(32), "d".repeat(32)),
    ).toBe(
      pairCode("b".repeat(64), "a".repeat(64), "c".repeat(32), "d".repeat(32)),
    );
  });
});
describe("real TLS endpoints", () => {
  it("auto-saves only watched files from an allowed peer and revokes permission on folder change", async () => {
    const a = await fixture("Phone"),
      b = await fixture("PC");
    await expect(
      b.service.setAutoReceive(a.service.state().device.fingerprint, true),
    ).rejects.toThrow("Pair");
    await pair(a.service, b.service);
    const remote = { ...b.service.state().device, host: "127.0.0.1" };
    const request = (payload: unknown) =>
      (a.service as any).request(remote, "/offers", payload);
    await b.service.setAutoReceive(a.service.state().device.fingerprint, true);
    const files = [
      {
        name: "new.png",
        size: 4,
        sha256: createHash("sha256").update("data").digest("hex"),
      },
    ];
    const manual = await request({ files });
    expect(
      b.service.state().jobs.find((job) => job.id === manual.id)?.status,
    ).toBe("waiting");
    await b.service.cancel(manual.id);
    const payload = { files, watchId: randomUUID() };
    const automatic = await request(payload);
    expect(
      b.service.state().jobs.find((job) => job.id === automatic.id)?.status,
    ).toBe("ready");
    expect((await request(payload)).id).toBe(automatic.id);
    await b.service.setAutoReceive(a.service.state().device.fingerprint, false);
    expect(
      b.service.state().jobs.find((job) => job.id === automatic.id)?.status,
    ).toBe("cancelled");
    const notAllowed = await request({ files, watchId: randomUUID() });
    expect(
      b.service.state().jobs.find((job) => job.id === notAllowed.id)?.status,
    ).toBe("waiting");
    await b.service.cancel(notAllowed.id);
    await b.service.setAutoReceive(a.service.state().device.fingerprint, true);
    const other = path.join(b.dir, "other");
    await fs.mkdir(other);
    await b.service.setDestination(other);
    expect(b.service.state().autoReceivePeers).toEqual([]);
  }, 20000);
  it("acknowledges a completed watched file after restart without overwriting or creating another copy", async () => {
    const a = await fixture("Phone"),
      b = await fixture("PC");
    await pair(a.service, b.service);
    await b.service.setAutoReceive(a.service.state().device.fingerprint, true);
    const source = path.join(a.dir, "new.png");
    await fs.writeFile(source, "data");
    const payload = {
      files: [
        {
          name: "new.png",
          size: 4,
          sha256: createHash("sha256").update("data").digest("hex"),
        },
      ],
      watchId: randomUUID(),
    };
    const request = (target: TransferService, body: unknown) =>
      (a.service as any).request(
        { ...target.state().device, host: "127.0.0.1" },
        "/offers",
        body,
      );
    const first = await request(b.service, payload);
    await (a.service as any).request(
      { ...b.service.state().device, host: "127.0.0.1" },
      `/offers/${first.id}/files/0`,
      undefined,
      undefined,
      { file: source, size: 4, onBytes: () => {} },
    );
    expect(await request(b.service, payload)).toEqual({
      id: first.id,
      complete: true,
    });
    await b.service.stop();
    const restarted = new TransferService({
      directory: b.dir,
      name: "PC",
      seal: (text) => Buffer.from(text),
      unseal: (bytes) => bytes.toString(),
      discovery: false,
      host: "127.0.0.1",
    });
    services.push(restarted);
    await restarted.init();
    await restarted.enable(true);
    expect(restarted.state().autoReceivePeers).toContain(
      a.service.state().device.fingerprint,
    );
    expect(await request(restarted, payload)).toEqual({
      id: first.id,
      complete: true,
    });
    expect(await fs.readdir(b.receive)).toEqual(["new.png"]);
    await expect(
      request(restarted, {
        ...payload,
        files: [{ ...payload.files[0], sha256: "0".repeat(64) }],
      }),
    ).rejects.toThrow("differs");
    const collision = await request(restarted, {
      ...payload,
      watchId: randomUUID(),
    });
    expect(
      restarted.state().jobs.find((job) => job.id === collision.id)?.status,
    ).toBe("error");
    expect(await fs.readFile(path.join(b.receive, "new.png"), "utf8")).toBe(
      "data",
    );
    await restarted.forget(a.service.state().device.fingerprint);
    expect(restarted.state().autoReceivePeers).toEqual([]);
  }, 20000);
  it("issues pairing QR codes only for a current local listener address", async () => {
    const a = await fixture("QR host");
    const address = a.service
      .state()
      .addresses.find((value) =>
        /^(10\.|172\.|192\.168\.|169\.254\.)/.test(value),
      );
    if (address) {
      const qr = a.service.pairingQr(address);
      expect(JSON.parse(qr.payload).fingerprint).toBe(
        a.service.state().device.fingerprint,
      );
      expect(a.service.state().peers).toHaveLength(0);
    }
    expect(() => a.service.pairingQr("192.168.255.255:1024")).toThrow(
      "address changed",
    );
    await a.service.enable(false);
    expect(() => a.service.pairingQr(address ?? "192.168.1.1:53375")).toThrow(
      "Enable transfers",
    );
  });
  it("requires confirmation on both sides and approval before byte-identical multi-file delivery", async () => {
    const a = await fixture("Sender"),
      b = await fixture("Receiver");
    await a.service.connect(`127.0.0.1:${b.service.state().device.port}`);
    await a.service.pair(b.service.state().device.fingerprint);
    const pa = a.service.state().pairs[0];
    const waiting = a.service.confirmPair(pa.id, true);
    await new Promise((r) => setTimeout(r, 150));
    expect(a.service.state().peers).toHaveLength(0);
    expect(b.service.state().peers).toHaveLength(0);
    await b.service.confirmPair(b.service.state().pairs[0].id, true);
    await waiting;
    const source = path.join(a.dir, "arbitrary.bin"),
      second = path.join(a.dir, "zero.txt");
    const bytes = Buffer.alloc(1024 * 1024 + 17, 129);
    await fs.writeFile(source, bytes);
    await fs.writeFile(second, "");
    const id = await a.service.sendFiles(b.service.state().device.fingerprint, [
      source,
      second,
    ]);
    const incoming = await waitFor(
      () => b.service.state().jobs[0],
      (j) => !!j,
    );
    expect(incoming.status).toBe("waiting");
    expect(await fs.readdir(b.receive)).toEqual([]);
    await b.service.approve(incoming.id, true);
    const done = await waitFor(
      () => a.service.state().jobs.find((j) => j.id === id)!,
      (j) => j.status === "complete" || j.status === "error",
    );
    expect(done.error).toBeUndefined();
    expect(done.status).toBe("complete");
    expect(await fs.readFile(path.join(b.receive, "arbitrary.bin"))).toEqual(
      bytes,
    );
    expect((await fs.stat(path.join(b.receive, "zero.txt"))).size).toBe(0);
    expect((await fs.readdir(b.receive)).sort()).toEqual([
      "arbitrary.bin",
      "zero.txt",
    ]);
  }, 20000);
  it("handles reverse text, rejection, cancellation and persisted trust/history", async () => {
    const a = await fixture("Left"),
      b = await fixture("Right");
    await pair(a.service, b.service);
    const id = await b.service.sendText(
      a.service.state().device.fingerprint,
      "https://example.test/local-only",
    );
    const incoming = await waitFor(
      () => a.service.state().jobs[0],
      (j) => !!j,
    );
    expect(incoming.offer.text).toContain("example.test");
    await a.service.approve(incoming.id, true);
    await waitFor(
      () => b.service.state().jobs.find((j) => j.id === id)!,
      (j) => j.status === "complete",
    );
    const rejected = await b.service.sendText(
      a.service.state().device.fingerprint,
      "reject me",
    );
    const r = await waitFor(
      () => a.service.state().jobs[0],
      (j) => j.offer.text === "reject me",
    );
    await a.service.approve(r.id, false);
    await waitFor(
      () => b.service.state().jobs.find((j) => j.id === rejected)!,
      (j) => j.status === "error",
    );
    const cancelled = await b.service.sendText(
      a.service.state().device.fingerprint,
      "cancel me",
    );
    await waitFor(
      () => a.service.state().jobs[0],
      (j) => j.offer.text === "cancel me",
    );
    await b.service.cancel(cancelled);
    await waitFor(
      () => a.service.state().jobs[0],
      (j) => j.status === "cancelled",
    );
    await a.service.stop();
    const reopened = new TransferService({
      directory: a.dir,
      name: "Left",
      seal: (t) => Buffer.from(t),
      unseal: (d) => d.toString(),
      discovery: false,
      host: "127.0.0.1",
    });
    await reopened.init();
    services.push(reopened);
    expect(reopened.state().peers[0].fingerprint).toBe(
      b.service.state().device.fingerprint,
    );
    expect(reopened.state().device.fingerprint).toBe(
      a.service.state().device.fingerprint,
    );
    expect(JSON.stringify(reopened.state().jobs)).not.toContain("example.test");
  }, 20000);
  it("rejects a changed certificate before sending an offer, and forget revokes inbound trust", async () => {
    const a = await fixture("Left"),
      b = await fixture("Right"),
      impostor = await fixture("Impostor");
    await pair(a.service, b.service);
    // Synthetic tampering with an untrusted discovery address cannot bypass certificate pinning.
    (a.service as any).nearby.set(b.service.state().device.fingerprint, {
      ...b.service.state().device,
      host: "127.0.0.1",
      port: impostor.service.state().device.port,
      seenAt: Date.now(),
    });
    const bad = await a.service.sendText(
      b.service.state().device.fingerprint,
      "private text",
    );
    const failed = await waitFor(
      () => a.service.state().jobs.find((j) => j.id === bad)!,
      (j) => j.status === "error",
    );
    expect(failed.error).toContain("certificate changed");
    expect(impostor.service.state().jobs).toHaveLength(0);
    await a.service.forget(b.service.state().device.fingerprint);
    const denied = await b.service.sendText(
      a.service.state().device.fingerprint,
      "no trust",
    );
    const denial = await waitFor(
      () => b.service.state().jobs.find((j) => j.id === denied)!,
      (j) => j.status === "error",
    );
    expect(denial.error).toContain("Pair and confirm");
    expect(a.service.state().jobs).toHaveLength(1);
  }, 20000);
  it("detects corrupted bytes and occupied destinations without overwriting originals", async () => {
    const a = await fixture("Left"),
      b = await fixture("Right");
    await pair(a.service, b.service);
    const d = { ...b.service.state().device, host: "127.0.0.1" };
    const request = (route: string, body?: unknown, upload?: any) =>
      (a.service as any).request(d, route, body, undefined, upload);
    const payload = {
      files: [
        {
          name: "sample.bin",
          size: 4,
          sha256: createHash("sha256").update("good").digest("hex"),
        },
      ],
    };
    const first = await request("/offers", payload);
    await b.service.approve(first.id, true);
    const bad = path.join(a.dir, "bad.bin");
    await fs.writeFile(bad, "evil");
    await expect(
      request(`/offers/${first.id}/files/0`, undefined, {
        file: bad,
        size: 4,
        onBytes: () => {},
      }),
    ).rejects.toThrow("integrity");
    expect(await fs.readdir(b.receive)).toEqual([]);
    const second = await request("/offers", payload);
    await b.service.approve(second.id, true);
    await fs.writeFile(path.join(b.receive, "sample.bin"), "original");
    const good = path.join(a.dir, "good.bin");
    await fs.writeFile(good, "good");
    await expect(
      request(`/offers/${second.id}/files/0`, undefined, {
        file: good,
        size: 4,
        onBytes: () => {},
      }),
    ).rejects.toThrow();
    expect(await fs.readFile(path.join(b.receive, "sample.bin"), "utf8")).toBe(
      "original",
    );
    expect(await fs.readdir(b.receive)).toEqual(["sample.bin"]);
  }, 20000);
  it("aborts an in-flight upload without activating partial bytes, then retries after rejection", async () => {
    const a = await fixture("Left"),
      b = await fixture("Right");
    await pair(a.service, b.service);
    const d = { ...b.service.state().device, host: "127.0.0.1" };
    const source = path.join(a.dir, "large.bin");
    const bytes = Buffer.alloc(8 * 1024 * 1024, 31);
    await fs.writeFile(source, bytes);
    const payload = {
      files: [
        {
          name: "large.bin",
          size: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        },
      ],
    };
    const response = await (a.service as any).request(d, "/offers", payload);
    await b.service.approve(response.id, true);
    const controller = new AbortController();
    let sent = 0;
    await expect(
      (a.service as any).request(
        d,
        `/offers/${response.id}/files/0`,
        undefined,
        controller.signal,
        {
          file: source,
          size: bytes.length,
          onBytes: (n: number) => {
            sent += n;
            if (sent > 65536) controller.abort();
          },
        },
      ),
    ).rejects.toThrow();
    await waitFor(
      () => b.service.state().jobs.find((j) => j.id === response.id)!,
      (j) => j.status === "error",
    );
    await waitFor(
      () => fs.readdir(b.receive),
      (items) => items.length === 0,
    );
    expect((await fs.readFile(source)).equals(bytes)).toBe(true);
    const rejected = await a.service.sendText(
      b.service.state().device.fingerprint,
      "retry this",
    );
    const waiting = await waitFor(
      () => b.service.state().jobs[0],
      (j) => j.offer.text === "retry this",
    );
    await b.service.approve(waiting.id, false);
    await waitFor(
      () => a.service.state().jobs.find((j) => j.id === rejected)!,
      (j) => j.status === "error",
    );
    const retried = await a.service.retry(rejected);
    const again = await waitFor(
      () => b.service.state().jobs[0],
      (j) => j.id !== waiting.id && j.offer.text === "retry this",
    );
    await b.service.approve(again.id, true);
    await waitFor(
      () => a.service.state().jobs.find((j) => j.id === retried)!,
      (j) => j.status === "complete",
    );
  }, 20000);
  it("locks duplicate approval and preserves an accepted destination snapshot", async () => {
    const a = await fixture("Left"),
      b = await fixture("Right");
    await pair(a.service, b.service);
    const source = path.join(a.dir, "snapshot.txt");
    await fs.writeFile(source, "snapshot");
    const id = await a.service.sendFiles(b.service.state().device.fingerprint, [
      source,
    ]);
    const incoming = await waitFor(
      () => b.service.state().jobs[0],
      (j) => !!j,
    );
    const results = await Promise.allSettled([
      b.service.approve(incoming.id, true),
      b.service.approve(incoming.id, true),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const other = path.join(b.dir, "other");
    await fs.mkdir(other);
    await b.service.setDestination(other);
    await waitFor(
      () => a.service.state().jobs.find((j) => j.id === id)!,
      (j) => j.status === "complete",
    );
    expect(
      await fs.readFile(path.join(b.receive, "snapshot.txt"), "utf8"),
    ).toBe("snapshot");
    expect(await fs.readdir(other)).toEqual([]);
  }, 20000);
  it("refreshes an existing pinned endpoint after restart without asking to pair again", async () => {
    const a = await fixture("Left"),
      b = await fixture("Right");
    await pair(a.service, b.service);
    const identity = b.service.state().device.fingerprint;
    await b.service.stop();
    await b.service.enable(true);
    const port = b.service.state().device.port;
    await a.service.connect(`127.0.0.1:${port}`);
    (a.service as any).nearby.clear();
    expect(a.service.state().peers[0].port).toBe(port);
    expect(a.service.state().peers[0].fingerprint).toBe(identity);
    const id = await a.service.sendText(identity, "pinned reconnect");
    const received = await waitFor(
      () => b.service.state().jobs[0],
      (j) => !!j,
    );
    await b.service.approve(received.id, true);
    await waitFor(
      () => a.service.state().jobs.find((j) => j.id === id)!,
      (j) => j.status === "complete",
    );
    expect(a.service.state().pairs).toHaveLength(0);
  }, 20000);
  it("rejects linked sources and a receive root replaced after approval", async () => {
    const a = await fixture("Left"),
      b = await fixture("Right");
    await pair(a.service, b.service);
    const source = path.join(a.dir, "source.txt");
    await fs.writeFile(source, "preserve original");
    const linked = path.join(a.dir, "linked.txt");
    await fs.symlink(source, linked);
    const refused = await a.service.sendFiles(
      b.service.state().device.fingerprint,
      [linked],
    );
    await waitFor(
      () => a.service.state().jobs.find((j) => j.id === refused)!,
      (j) => j.status === "error",
    );
    expect(b.service.state().jobs).toHaveLength(0);
    const d = { ...b.service.state().device, host: "127.0.0.1" };
    const payload = {
      files: [
        {
          name: "source.txt",
          size: 17,
          sha256: createHash("sha256")
            .update("preserve original")
            .digest("hex"),
        },
      ],
    };
    payload.files[0].size = Buffer.byteLength("preserve original");
    const response = await (a.service as any).request(d, "/offers", payload);
    await b.service.approve(response.id, true);
    const moved = path.join(b.dir, "original-receive-root"),
      other = path.join(b.dir, "unauthorized-target");
    await fs.mkdir(other);
    await fs.rename(b.receive, moved);
    await fs.symlink(other, b.receive, "junction");
    await expect(
      (a.service as any).request(
        d,
        `/offers/${response.id}/files/0`,
        undefined,
        undefined,
        { file: source, size: payload.files[0].size, onBytes: () => {} },
      ),
    ).rejects.toThrow("folder changed");
    expect(await fs.readdir(other)).toEqual([]);
    expect(await fs.readFile(source, "utf8")).toBe("preserve original");
    await fs.unlink(b.receive);
    await fs.rename(moved, b.receive);
  }, 20000);
  it("binds a fresh receiver challenge even when a client repeats its pairing nonce", async () => {
    const a = await fixture("Left"),
      b = await fixture("Right");
    const endpoint = { ...b.service.state().device, host: "127.0.0.1" };
    const input = { device: a.service.state().device, nonce: "c".repeat(32) };
    const first = await (a.service as any).request(
      endpoint,
      "/pair/request",
      input,
    );
    const second = await (a.service as any).request(
      endpoint,
      "/pair/request",
      input,
    );
    expect(first.challenge).toMatch(/^[a-f0-9]{32}$/);
    expect(first.challenge).not.toBe(second.challenge);
    const reviews = b.service.state().pairs;
    expect(reviews).toHaveLength(2);
    expect(reviews[0].code).not.toBe(reviews[1].code);
    expect(b.service.state().peers).toHaveLength(0);
    await b.service.confirmPair(first.id, false);
    await b.service.confirmPair(second.id, false);
  }, 20000);
});
