import fs from "node:fs/promises";
import { constants, createReadStream } from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  createHash,
  randomBytes,
  randomUUID,
  X509Certificate,
} from "node:crypto";
import https from "node:https";
import tls from "node:tls";
import dgram from "node:dgram";
import type { IncomingMessage, ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { generate } from "selfsigned";
import { createPairingQr } from "./pairing-qr.js";
import type {
  Device,
  PairReview,
  TransferJob,
  TransferOffer,
  TransferState,
} from "./transfer-contracts.js";
import {
  device,
  fingerprint,
  filename,
  fp,
  lanHost,
  offer,
  pairCode,
  MAX_JSON,
  DISCOVERY_GROUP,
  DISCOVERY_PORT,
} from "./transfer-protocol.js";

interface Options {
  directory: string;
  name: string;
  seal: (text: string) => Buffer;
  unseal: (data: Buffer) => string;
  discovery?: boolean;
  host?: string;
}
interface Identity {
  key: string;
  cert: string;
}
interface Pair extends PairReview {
  nonce: string;
  challenge: string;
  localConfirmed: boolean;
}
interface Incoming {
  job: TransferJob;
  fingerprint: string;
  root: string | null;
  stage?: string;
  received: Set<number>;
  locked: boolean;
  expires: number;
  controller: AbortController;
}
interface Outgoing {
  job: TransferJob;
  device: Device;
  files: string[];
  controller: AbortController;
  remoteId?: string;
  acknowledged?: number;
}
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(Error("Cancelled."));
    const done = () => {
      signal?.removeEventListener("abort", abort);
      resolve();
    };
    const timer = setTimeout(done, ms);
    const abort = () => {
      clearTimeout(timer);
      reject(Error("Cancelled."));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
const active = (j: TransferJob) =>
  ["waiting", "ready", "transferring"].includes(j.status);
const cleanError = (e: unknown) =>
  e instanceof Error ? e.message.slice(0, 220) : "Transfer failed.";
function address(req: IncomingMessage) {
  return lanHost((req.socket.remoteAddress ?? "").replace(/^::ffff:/, ""));
}
function clientFingerprint(req: IncomingMessage) {
  const raw = (req.socket as tls.TLSSocket).getPeerCertificate().raw;
  if (!raw) throw Error("Client certificate required.");
  return fp(raw);
}
async function jsonBody(req: IncomingMessage) {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_JSON) throw Error("Request too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function reply(res: ServerResponse, value: unknown, status = 200) {
  if (res.destroyed) return;
  const data = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(data),
    "Cache-Control": "no-store",
    Connection: "close",
  });
  res.end(data);
}
function sameFile(a: import("node:fs").Stats, b: import("node:fs").Stats) {
  return (
    (!a.dev || !b.dev || a.dev === b.dev) &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.mtimeMs === b.mtimeMs
  );
}

export class TransferService {
  private autoReceivePeers = new Set<string>();
  private watchReceipts = new Map<
    string,
    { peer: string; watchId: string; id: string; signature: string }
  >();
  private identity!: Identity;
  private self!: Device;
  private server?: https.Server;
  private udp?: dgram.Socket;
  private tick?: ReturnType<typeof setInterval>;
  private destination: string | null = null;
  private peers = new Map<string, Device>();
  private nearby = new Map<string, Device>();
  private pairs = new Map<string, Pair>();
  private incoming = new Map<string, Incoming>();
  private outgoing = new Map<string, Outgoing>();
  private history: TransferJob[] = [];
  private notice = "Transfers are off. Enable on a trusted private network.";
  private limits = new Map<string, { at: number; count: number }>();
  private persistQueue: Promise<void> = Promise.resolve();
  private lifecycleQueue: Promise<void> = Promise.resolve();
  constructor(private options: Options) {}
  async init() {
    await fs.mkdir(this.options.directory, { recursive: true });
    const file = path.join(this.options.directory, "identity-v1.bin");
    try {
      this.identity = JSON.parse(this.options.unseal(await fs.readFile(file)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT")
        throw Error("Cannot unlock File Hub identity. No keys were replaced.");
      const keys = await generate([{ name: "commonName", value: "File Hub" }], {
        keyType: "ec",
        curve: "P-256",
        algorithm: "sha256",
        notAfterDate: new Date(Date.now() + 10 * 365 * 86400000),
        extensions: [
          { name: "basicConstraints", cA: false },
          { name: "keyUsage", digitalSignature: true },
          { name: "extKeyUsage", serverAuth: true, clientAuth: true },
        ],
      });
      this.identity = { key: keys.private, cert: keys.cert };
      await fs.writeFile(
        file,
        this.options.seal(JSON.stringify(this.identity)),
        { flag: "wx", mode: 0o600 },
      );
    }
    this.self = {
      name: this.options.name.slice(0, 60),
      fingerprint: fp(new X509Certificate(this.identity.cert).raw),
      host: "127.0.0.1",
      port: 53375,
    };
    // A corrupt state must be reviewed, never silently discarded with a fresh identity.
    try {
      const file = path.join(this.options.directory, "transfers-v1.json");
      const stat = await fs.stat(file);
      if (stat.size > 16 * 1024 ** 2)
        throw Error("Transfer state is too large.");
      const saved = JSON.parse(await fs.readFile(file, "utf8"));
      if (saved.version !== 1) throw Error("Unsupported transfer state.");
      this.destination =
        typeof saved.destination === "string" ? saved.destination : null;
      for (const p of (saved.peers ?? []).slice(0, 100)) {
        const d = device(p);
        this.peers.set(d.fingerprint, d);
      }
      for (const id of (saved.autoReceivePeers ?? []).slice(0, 100))
        if (this.peers.has(fingerprint(id))) this.autoReceivePeers.add(id);
      for (const receipt of (saved.watchReceipts ?? []).slice(-5000)) {
        if (
          this.peers.has(receipt.peer) &&
          /^[a-f0-9-]{36}$/.test(receipt.watchId) &&
          /^[a-f0-9-]{36}$/.test(receipt.id) &&
          /^[a-f0-9]{64}$/.test(receipt.signature)
        )
          this.watchReceipts.set(`${receipt.peer}:${receipt.watchId}`, receipt);
      }
      this.history = (saved.history ?? [])
        .slice(0, 100)
        .map((j: TransferJob) => ({
          ...j,
          offer: offer(j.offer),
          status: active(j) ? "error" : j.status,
          error: active(j) ? "Interrupted. Send again to retry." : j.error,
        }));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT")
        throw Error(
          "Cannot read transfer history. Existing data was preserved.",
        );
    }
  }
  private persist() {
    const data = JSON.stringify({
      version: 1,
      destination: this.destination,
      autoReceivePeers: [...this.autoReceivePeers],
      watchReceipts: [...this.watchReceipts.values()],
      peers: [...this.peers.values()],
      history: this.history
        .filter((j) => j.offer.files.length || j.offer.text !== undefined)
        .slice(0, 100)
        .map((j) => ({
          ...j,
          offer: {
            files: j.offer.files,
            ...(j.offer.watchId ? { watchId: j.offer.watchId } : {}),
            ...(j.offer.text !== undefined
              ? { text: "[Text not retained in history]" }
              : {}),
          },
        })),
    });
    const write = async () => {
      const target = path.join(this.options.directory, "transfers-v1.json");
      const temp = target + ".tmp-" + randomUUID();
      await fs.writeFile(temp, data, { flag: "wx", mode: 0o600 });
      await fs.rename(temp, target);
    };
    const next = this.persistQueue.then(write);
    this.persistQueue = next.catch(() => {
      this.notice =
        "Could not save transfer history. Check available disk space.";
    });
    return next;
  }
  state(): TransferState {
    const now = Date.now();
    return structuredClone({
      autoReceivePeers: [...this.autoReceivePeers],
      enabled: !!this.server,
      device: this.self,
      addresses: Object.values(os.networkInterfaces())
        .flat()
        .filter(
          (v): v is os.NetworkInterfaceInfo =>
            !!v && v.family === "IPv4" && !v.internal,
        )
        .map((v) => `${v.address}:${this.self.port}`),
      destination: this.destination,
      nearby: [...this.nearby.values()].filter(
        (d) => now - (d.seenAt ?? 0) < 20000,
      ),
      peers: [...this.peers.values()],
      pairs: [...this.pairs.values()]
        .filter((p) => p.expires > now)
        .map(({ nonce, challenge, localConfirmed, ...p }) => p),
      jobs: this.history.slice(0, 100),
      notice: this.notice,
    });
  }
  async setDestination(root: string) {
    const real = await fs.realpath(root);
    if (real !== path.resolve(root) || (await fs.lstat(root)).isSymbolicLink())
      throw Error("Choose a real local folder, not a linked folder.");
    if (!(await fs.stat(real)).isDirectory()) throw Error("Choose a folder.");
    if (this.destination !== real) this.autoReceivePeers.clear();
    this.destination = real;
    await this.persist();
  }
  private async checkRoot(root: string) {
    if (
      (await fs.realpath(root)) !== root ||
      (await fs.lstat(root)).isSymbolicLink()
    )
      throw Error("Receive folder changed. Select it again.");
  }
  enable(value: boolean) {
    const next = this.lifecycleQueue.then(() => this.enableNow(value));
    this.lifecycleQueue = next.catch(() => {});
    return next;
  }
  private async enableNow(value: boolean) {
    if (!value) {
      await this.stop();
      this.notice = "Transfers are off.";
      return;
    }
    if (this.server) return;
    const server = https.createServer(
      {
        key: this.identity.key,
        cert: this.identity.cert,
        minVersion: "TLSv1.2",
        requestCert: true,
        rejectUnauthorized: false,
        sessionTimeout: 1,
      },
      (req, res) => {
        void this.route(req, res).catch((e) => {
          if (!res.headersSent) reply(res, { error: cleanError(e) }, 400);
          else res.destroy();
        });
      },
    );
    server.requestTimeout = 120000;
    server.headersTimeout = 10000;
    server.maxConnections = 24;
    server.keepAliveTimeout = 1000;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, this.options.host ?? "0.0.0.0", () => {
        server.removeListener("error", reject);
        resolve();
      });
    });
    server.on("error", () => {
      this.notice =
        "LAN listener error. Disable then enable transfers to retry.";
    });
    this.server = server;
    this.self.port = (server.address() as import("node:net").AddressInfo).port;
    this.notice =
      "Ready on this LAN. Compare pairing codes before trusting a device.";
    if (this.options.discovery !== false) this.startDiscovery();
    this.tick = setInterval(() => {
      this.announce();
      void this.expire();
    }, 4000);
    this.tick.unref();
  }
  private startDiscovery() {
    const udp = dgram.createSocket({ type: "udp4", reuseAddr: true });
    this.udp = udp;
    udp.on("error", () => {
      this.notice =
        "Automatic discovery unavailable. Connect using a local IP address.";
    });
    udp.on("message", (data, remote) => {
      try {
        if (data.length > 1024) return;
        const msg = JSON.parse(data.toString());
        if (msg.protocol !== "filehub/1") return;
        const d = device(msg.device, remote.address);
        if (d.fingerprint === this.self.fingerprint) return;
        if (this.nearby.size >= 100 && !this.nearby.has(d.fingerprint)) return;
        this.nearby.set(d.fingerprint, d);
        if (msg.probe) this.announce(false);
      } catch {
        /* Untrusted LAN advertisements are hints, never authorization. */
      }
    });
    udp.bind(DISCOVERY_PORT, () => {
      try {
        udp.addMembership(DISCOVERY_GROUP);
        udp.setMulticastTTL(1);
        this.announce(true);
      } catch {
        this.notice = "Discovery blocked by the network. Use manual address.";
      }
    });
  }
  private announce(probe = false) {
    try {
      this.udp?.send(
        Buffer.from(
          JSON.stringify({ protocol: "filehub/1", device: this.self, probe }),
        ),
        DISCOVERY_PORT,
        DISCOVERY_GROUP,
        () => {},
      );
    } catch {
      /* Manual pairing remains available. */
    }
  }
  discover() {
    this.announce(true);
  }
  private async expire() {
    for (const [id, p] of this.pairs)
      if (p.expires < Date.now()) this.pairs.delete(id);
    for (const x of this.incoming.values())
      if (active(x.job) && x.expires < Date.now()) {
        x.controller.abort();
        x.job.status = "error";
        x.job.error = "Transfer timed out. Send again to retry.";
        await this.cleanup(x);
      }
    for (const [id, x] of this.incoming)
      if (!active(x.job) && x.expires < Date.now()) this.incoming.delete(id);
    for (const [id, d] of this.nearby)
      if (Date.now() - (d.seenAt ?? 0) > 20000) this.nearby.delete(id);
    for (const [id, x] of this.outgoing)
      if (!active(x.job) && !this.history.includes(x.job))
        this.outgoing.delete(id);
  }
  private async connectTLS(d: Device, pin = true): Promise<tls.TLSSocket> {
    return new Promise((resolve, reject) => {
      const socket = tls.connect({
        host: lanHost(d.host),
        port: d.port,
        key: this.identity.key,
        cert: this.identity.cert,
        rejectUnauthorized: false,
        minVersion: "TLSv1.2",
      });
      socket.setTimeout(10000, () =>
        socket.destroy(Error("Connection timed out.")),
      );
      socket.once("error", reject);
      socket.once("secureConnect", () => {
        try {
          const raw = socket.getPeerCertificate().raw;
          if (!raw || (pin && fp(raw) !== d.fingerprint))
            throw Error(
              "Device certificate changed. Forget and pair again after checking both devices.",
            );
          socket.removeListener("error", reject);
          socket.setTimeout(0);
          resolve(socket);
        } catch (e) {
          socket.destroy();
          reject(e);
        }
      });
    });
  }
  private async request(
    d: Device,
    route: string,
    body?: unknown,
    signal?: AbortSignal,
    upload?: { file: string; size: number; onBytes: (n: number) => void },
  ): Promise<any> {
    if (signal?.aborted) throw Error("Cancelled.");
    const socket = await this.connectTLS(d);
    if (signal?.aborted) {
      socket.destroy();
      throw Error("Cancelled.");
    }
    // Construct the HTTP request only AFTER the advertised/persisted certificate is pinned.
    const agent = new https.Agent({ keepAlive: false, maxCachedSessions: 0 });
    agent.createConnection = () => socket;
    const data =
      body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    try {
      return await new Promise((resolve, reject) => {
        const req = https.request(
          {
            host: d.host,
            port: d.port,
            path: "/v1" + route,
            method: upload ? "PUT" : data ? "POST" : "GET",
            agent,
            signal,
            headers: {
              "Content-Type": upload
                ? "application/octet-stream"
                : "application/json",
              ...(upload
                ? { "Content-Length": String(upload.size) }
                : data
                  ? { "Content-Length": data.length }
                  : {}),
            },
            timeout: 120000,
          },
          async (res) => {
            try {
              let n = 0;
              const chunks: Buffer[] = [];
              for await (const c of res) {
                n += c.length;
                if (n > MAX_JSON) throw Error("Response too large.");
                chunks.push(c);
              }
              const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
              if (res.statusCode !== 200)
                throw Error(result.error ?? "Remote operation failed.");
              resolve(result);
            } catch (e) {
              reject(e);
            }
          },
        );
        req.on("error", reject);
        req.on("timeout", () => req.destroy(Error("Transfer timed out.")));
        if (upload) {
          void (async () => {
            const st = await fs.lstat(upload.file);
            if (
              !st.isFile() ||
              st.isSymbolicLink() ||
              (await fs.realpath(upload.file)) !== upload.file ||
              st.size !== upload.size
            )
              throw Error("Selected file changed or became a link.");
            const handle = await fs.open(
              upload.file,
              constants.O_RDONLY | constants.O_NOFOLLOW,
            );
            try {
              if (!sameFile(st, await handle.stat()))
                throw Error("Selected file changed.");
              const stream = handle.createReadStream();
              const count = new Transform({
                transform(chunk, _enc, cb) {
                  upload.onBytes(chunk.length);
                  cb(null, chunk);
                },
              });
              await pipeline(stream, count, req, { signal });
            } finally {
              await handle.close().catch(() => {});
            }
          })().catch((e) => {
            req.destroy(e);
            reject(e);
          });
        } else req.end(data);
      });
    } finally {
      agent.destroy();
      socket.destroy();
    }
  }
  pairingQr(address: string) {
    if (!this.server) throw Error("Enable transfers first.");
    if (!this.state().addresses.includes(address))
      throw Error("This network address changed. Choose an available address.");
    return createPairingQr(address, this.self.fingerprint);
  }
  async connect(addressValue: string) {
    if (!this.server) throw Error("Enable transfers first.");
    const match = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{4,5})$/.exec(
      addressValue.trim(),
    );
    if (!match)
      throw Error(
        "Enter a local IPv4 address and port, for example 192.168.1.5:53375.",
      );
    const probe = device({
      name: "Unverified",
      fingerprint: "0".repeat(64),
      host: match[1],
      port: Number(match[2]),
    });
    const socket = await this.connectTLS(probe, false);
    const actual = fp(socket.getPeerCertificate().raw);
    socket.destroy();
    const hello = await this.request(
      { ...probe, fingerprint: actual },
      "/hello",
    );
    const remote = device(hello, probe.host);
    if (remote.fingerprint !== actual) throw Error("Identity mismatch.");
    this.nearby.set(remote.fingerprint, remote);
    if (this.peers.has(remote.fingerprint)) {
      this.peers.set(remote.fingerprint, remote);
      await this.persist();
    }
  }
  async pair(id: string) {
    if (!this.server) throw Error("Enable transfers first.");
    const d = this.nearby.get(fingerprint(id)) ?? this.peers.get(id);
    if (!d) throw Error("Device no longer visible. Discover or connect again.");
    if (this.pairs.size >= 8)
      throw Error("Finish or reject existing pairing requests first.");
    const nonce = randomBytes(16).toString("hex");
    const response = await this.request(d, "/pair/request", {
      device: this.self,
      nonce,
    });
    if (typeof response.id !== "string" || !/^[a-f0-9-]{36}$/.test(response.id))
      throw Error("Invalid pairing response.");
    this.pairs.set(response.id, {
      id: response.id,
      device: d,
      nonce,
      challenge: response.challenge,
      code: pairCode(
        this.self.fingerprint,
        d.fingerprint,
        nonce,
        response.challenge,
      ),
      direction: "out",
      approved: false,
      localConfirmed: false,
      expires: Date.now() + 120000,
    });
  }
  async confirmPair(id: string, accept: boolean) {
    const p = this.pairs.get(id);
    if (!p || p.expires < Date.now())
      throw Error("Pairing expired. Start again.");
    if (!accept) {
      this.pairs.delete(id);
      return;
    }
    p.localConfirmed = true;
    p.approved = true;
    if (p.direction === "in") return;
    // The remote side must also confirm the same code; no automatic trust on discovery.
    try {
      while (p.expires > Date.now() && this.pairs.has(id)) {
        const result = await this.request(p.device, "/pair/finish", { id });
        if (result.accepted) {
          if (this.peers.size >= 100 && !this.peers.has(p.device.fingerprint))
            throw Error("Trusted device limit reached.");
          this.peers.set(p.device.fingerprint, p.device);
          await this.persist();
          this.pairs.delete(id);
          return;
        }
        await sleep(750);
      }
      throw Error("Pairing expired or rejected.");
    } catch (e) {
      p.approved = false;
      throw e;
    }
  }
  async forget(id: string) {
    fingerprint(id);
    this.peers.delete(id);
    this.autoReceivePeers.delete(id);
    for (const [key, receipt] of this.watchReceipts)
      if (receipt.peer === id) this.watchReceipts.delete(key);
    for (const p of this.pairs.values())
      if (p.device.fingerprint === id) this.pairs.delete(p.id);
    for (const x of this.incoming.values())
      if (x.fingerprint === id && active(x.job)) await this.cancel(x.job.id);
    for (const x of this.outgoing.values())
      if (x.device.fingerprint === id && active(x.job))
        await this.cancel(x.job.id);
    await this.persist();
  }
  private peer(id: string) {
    const p = this.peers.get(fingerprint(id));
    if (!p) throw Error("Pair with this device first.");
    const fresh = this.nearby.get(id);
    return fresh ? { ...p, host: fresh.host, port: fresh.port } : p;
  }
  async setAutoReceive(id: string, enabled: boolean) {
    fingerprint(id);
    if (!this.peers.has(id)) throw Error("Pair with this device first.");
    if (enabled) {
      if (!this.destination) throw Error("Choose a receive folder first.");
      await this.checkRoot(this.destination);
      this.autoReceivePeers.add(id);
    } else {
      this.autoReceivePeers.delete(id);
      for (const incoming of this.incoming.values())
        if (
          incoming.fingerprint === id &&
          incoming.job.offer.watchId &&
          active(incoming.job)
        )
          await this.cancel(incoming.job.id);
    }
    try {
      await this.persist();
    } catch (error) {
      this.autoReceivePeers.delete(id);
      throw error;
    }
  }
  private addJob(job: TransferJob) {
    if (this.history.filter(active).length >= 5)
      throw Error(
        "At most five pending transfers. Finish or cancel one first.",
      );
    this.history.unshift(job);
    this.history = this.history.slice(0, 100);
  }
  async sendFiles(id: string, selected: string[]) {
    if (!Array.isArray(selected) || !selected.length || selected.length > 100)
      throw Error("Select 1-100 files.");
    const controller = new AbortController();
    const pending: TransferJob = {
      id: randomUUID(),
      peer: this.peer(id).name,
      direction: "out",
      offer: { files: [] },
      status: "waiting",
      bytes: 0,
      total: 0,
      date: Date.now(),
    };
    this.addJob(pending);
    const out: Outgoing = {
      job: pending,
      device: this.peer(id),
      files: selected.map((p) => path.resolve(p)),
      controller,
    };
    this.outgoing.set(pending.id, out);
    void (async () => {
      try {
        const files = [];
        for (const selectedPath of selected) {
          controller.signal.throwIfAborted();
          const full = path.resolve(selectedPath);
          const stat = await fs.lstat(full);
          if (
            !stat.isFile() ||
            stat.isSymbolicLink() ||
            (await fs.realpath(full)) !== full
          )
            throw Error("Select regular files, not linked files.");
          filename(path.basename(full));
          // Validate limits before hashing large files.
          files.push({
            name: path.basename(full),
            size: stat.size,
            sha256: "0".repeat(64),
          });
          offer({ files });
          const hash = createHash("sha256");
          const handle = await fs.open(
            full,
            constants.O_RDONLY | constants.O_NOFOLLOW,
          );
          try {
            if (!sameFile(stat, await handle.stat()))
              throw Error("Selected file changed.");
            const stream = handle.createReadStream({
              signal: controller.signal,
            });
            let hashed = 0;
            for await (const c of stream) {
              hashed += c.length;
              if (hashed > stat.size)
                throw Error("File size changed while hashing.");
              hash.update(c);
            }
          } finally {
            await handle.close().catch(() => {});
          }
          if (!sameFile(stat, await fs.lstat(full)))
            throw Error("File changed while hashing. Send it again.");
          files[files.length - 1].sha256 = hash.digest("hex");
        }
        pending.offer = offer({ files });
        pending.total = files.reduce((n, f) => n + f.size, 0);
        await this.runSend(out);
      } catch (e) {
        this.fail(out.job, e);
        await this.persist();
      }
    })();
    return pending.id;
  }
  async sendText(id: string, text: string) {
    const payload = offer({ files: [], text });
    const d = this.peer(id);
    const job: TransferJob = {
      id: randomUUID(),
      peer: d.name,
      direction: "out",
      offer: payload,
      status: "waiting",
      bytes: 0,
      total: 0,
      date: Date.now(),
    };
    this.addJob(job);
    const out: Outgoing = {
      job,
      device: d,
      files: [],
      controller: new AbortController(),
    };
    this.outgoing.set(job.id, out);
    void this.runSend(out).catch(async (e) => {
      this.fail(job, e);
      await this.persist();
    });
    return job.id;
  }
  private fail(job: TransferJob, e: unknown) {
    if (job.status !== "cancelled") {
      job.status = "error";
      job.error = cleanError(e);
    }
  }
  private async runSend(out: Outgoing) {
    if (!this.server) throw Error("Enable transfers first.");
    const { job, controller } = out;
    const result = await this.request(
      out.device,
      "/offers",
      job.offer,
      controller.signal,
    );
    if (typeof result.id !== "string" || !/^[a-f0-9-]{36}$/.test(result.id))
      throw Error("Invalid transfer response.");
    out.remoteId = result.id;
    const deadline = Date.now() + 5 * 60000;
    while (true) {
      controller.signal.throwIfAborted();
      if (Date.now() > deadline)
        throw Error("Receiver did not approve in time.");
      const state = await this.request(
        out.device,
        `/offers/${result.id}`,
        undefined,
        controller.signal,
      );
      if (state.status === "ready" || state.status === "complete") break;
      if (state.status !== "waiting")
        throw Error(state.error || `Receiver ${state.status}.`);
      await sleep(750, controller.signal);
    }
    job.status = "transferring";
    await this.persist();
    for (let i = 0; i < job.offer.files.length; i++) {
      await this.request(
        out.device,
        `/offers/${result.id}/files/${i}`,
        undefined,
        controller.signal,
        {
          file: out.files[i],
          size: job.offer.files[i].size,
          onBytes: (n) => {
            job.bytes += n;
          },
        },
      );
      out.acknowledged = i + 1;
    }
    const final = await this.request(
      out.device,
      `/offers/${result.id}`,
      undefined,
      controller.signal,
    );
    if (final.status !== "complete")
      throw Error("Receiver did not confirm integrity.");
    job.status = "complete";
    await this.persist();
  }
  async retry(id: string) {
    const old = this.outgoing.get(id);
    if (!old || active(old.job))
      throw Error(
        "Only finished transfers from this session can be retried. Otherwise choose the files again.",
      );
    const peer = old.device.fingerprint;
    if (old.job.offer.text !== undefined)
      return this.sendText(peer, old.job.offer.text);
    const remaining = old.files.slice(old.acknowledged ?? 0);
    if (!remaining.length)
      throw Error(
        "All uploads were acknowledged. Check receiver history before sending another copy.",
      );
    return this.sendFiles(peer, remaining);
  }
  async approve(id: string, accept: boolean) {
    const x = this.incoming.get(id);
    if (!x || x.job.status !== "waiting" || x.locked)
      throw Error("This request is no longer waiting.");
    x.locked = true;
    try {
      if (!accept) {
        x.job.status = "rejected";
        await this.persist();
        return;
      }
      if (x.job.offer.files.length) {
        if (!this.destination) throw Error("Choose a receive folder first.");
        const root = this.destination;
        await this.checkRoot(root);
        const free = await fs.statfs(root);
        if (
          Number(free.bavail) * Number(free.bsize) <
          x.job.total + 16 * 1024 ** 2
        )
          throw Error("Not enough free space in the receive folder.");
        for (const f of x.job.offer.files) {
          try {
            await fs.lstat(path.join(root, f.name));
            throw Error(
              "A file with this name already exists. Change destination or rename before retrying.",
            );
          } catch (e) {
            if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
          }
        }
        x.root = root;
        x.stage = await fs.mkdtemp(path.join(root, ".filehub-"));
        await this.checkRoot(root);
        if ((await fs.realpath(x.stage)) !== x.stage)
          throw Error("Receive staging folder changed.");
        x.controller.signal.throwIfAborted();
        x.job.status = "ready";
      } else {
        x.controller.signal.throwIfAborted();
        x.job.status = "complete";
      }
      x.expires = Date.now() + 5 * 60000;
      await this.persist();
    } catch (e) {
      if (x.stage) await this.cleanup(x);
      throw e;
    } finally {
      x.locked = false;
      if (x.controller.signal.aborted) await this.cleanup(x);
    }
  }
  async cancel(id: string) {
    const x = this.incoming.get(id);
    if (x && active(x.job)) {
      x.job.status = "cancelled";
      x.controller.abort();
      if (!x.locked) await this.cleanup(x);
      await this.persist();
      return;
    }
    const out = this.outgoing.get(id);
    if (out && active(out.job)) {
      out.job.status = "cancelled";
      out.controller.abort();
      if (out.remoteId)
        void this.request(
          out.device,
          `/offers/${out.remoteId}/cancel`,
          {},
        ).catch(() => {});
      await this.persist();
    }
  }
  private async cleanup(x: Incoming) {
    if (!x.stage || !x.root) return;
    try {
      await this.checkRoot(x.root);
      if ((await fs.realpath(x.stage)) !== x.stage) return;
      for (let i = 0; i < x.job.offer.files.length; i++)
        await fs.unlink(path.join(x.stage, `${i}.part`)).catch(() => {});
      await fs.rmdir(x.stage);
      x.stage = undefined;
    } catch {
      /* Only this transfer's partial files may be removed. Existing/final files remain. */
    }
  }
  private async upload(x: Incoming, index: number, req: IncomingMessage) {
    if (
      x.locked ||
      x.job.status !== "ready" ||
      !x.root ||
      !x.stage ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= x.job.offer.files.length ||
      x.received.has(index)
    )
      throw Error("Transfer is not ready for this file.");
    const file = x.job.offer.files[index];
    if (
      req.headers["content-length"] !== String(file.size) ||
      req.headers["transfer-encoding"]
    )
      throw Error("File length differs from the approved offer.");
    x.locked = true;
    x.job.status = "transferring";
    const temp = path.join(x.stage, `${index}.part`);
    try {
      await this.checkRoot(x.root);
      if ((await fs.realpath(x.stage)) !== x.stage)
        throw Error("Receive staging folder changed.");
      const handle = await fs.open(
        temp,
        constants.O_WRONLY |
          constants.O_CREAT |
          constants.O_EXCL |
          constants.O_NOFOLLOW,
        0o600,
      );
      let bytes = 0;
      const hash = createHash("sha256");
      try {
        for await (const chunk of req) {
          x.controller.signal.throwIfAborted();
          bytes += chunk.length;
          if (bytes > file.size) throw Error("Received too many bytes.");
          hash.update(chunk);
          await handle.writeFile(chunk);
          x.job.bytes += chunk.length;
          x.expires = Date.now() + 5 * 60000;
        }
        if (bytes !== file.size || hash.digest("hex") !== file.sha256)
          throw Error("SHA-256 integrity check failed. No file was saved.");
        await handle.sync();
      } finally {
        await handle.close();
      }
      x.controller.signal.throwIfAborted();
      await this.checkRoot(x.root);
      if ((await fs.realpath(x.stage)) !== x.stage)
        throw Error("Staging folder changed.");
      // link is atomic and exclusive: EEXIST leaves both original and received bytes intact.
      const destination = path.join(x.root, file.name);
      await fs.link(temp, destination);
      await fs.unlink(temp);
      x.received.add(index);
      (x.job.saved ??= []).push(destination);
      x.job.status = x.controller.signal.aborted
        ? "cancelled"
        : x.received.size === x.job.offer.files.length
          ? "complete"
          : "ready";
      if (x.job.status === "complete" || x.controller.signal.aborted)
        await this.cleanup(x);
      if (x.job.status === "complete" && x.job.offer.watchId) {
        const receipt = {
          peer: x.fingerprint,
          watchId: x.job.offer.watchId,
          id: x.job.id,
          signature: fp(Buffer.from(JSON.stringify(x.job.offer))),
        };
        this.watchReceipts.set(`${receipt.peer}:${receipt.watchId}`, receipt);
        if (this.watchReceipts.size > 5000)
          this.watchReceipts.delete(this.watchReceipts.keys().next().value!);
      }
      await this.persist();
    } catch (e) {
      this.fail(x.job, e);
      await this.cleanup(x);
      await this.persist();
      throw e;
    } finally {
      x.locked = false;
    }
  }
  private async route(req: IncomingMessage, res: ServerResponse) {
    address(req);
    if (req.url?.includes("?") || !req.url?.startsWith("/v1/"))
      return reply(res, { error: "Unknown endpoint." }, 404);
    const ip = address(req);
    let rate = this.limits.get(ip);
    if (!rate || Date.now() - rate.at > 60000) {
      if (this.limits.size > 200) this.limits.clear();
      rate = { at: Date.now(), count: 0 };
      this.limits.set(ip, rate);
    }
    if (++rate.count > 600)
      return reply(res, { error: "Rate limit. Try again later." }, 429);
    const url = req.url.slice(3);
    if (url === "/hello" && req.method === "GET") return reply(res, this.self);
    const remote = clientFingerprint(req);
    if (url === "/pair/request" && req.method === "POST") {
      if (this.pairs.size >= 8) throw Error("Too many pairing requests.");
      const input = await jsonBody(req);
      const d = device(input.device, ip);
      if (d.fingerprint !== remote) throw Error("Client identity mismatch.");
      const id = randomUUID();
      const challenge = randomBytes(16).toString("hex");
      const code = pairCode(
        this.self.fingerprint,
        remote,
        input.nonce,
        challenge,
      );
      this.pairs.set(id, {
        id,
        device: d,
        nonce: input.nonce,
        challenge,
        code,
        direction: "in",
        approved: false,
        localConfirmed: false,
        expires: Date.now() + 120000,
      });
      return reply(res, { id, challenge });
    }
    if (url === "/pair/finish" && req.method === "POST") {
      const input = await jsonBody(req);
      const p = this.pairs.get(input.id);
      if (
        !p ||
        p.expires < Date.now() ||
        p.direction !== "in" ||
        p.device.fingerprint !== remote
      )
        throw Error("Pairing expired or rejected.");
      if (!p.localConfirmed) return reply(res, { accepted: false });
      if (this.peers.size >= 100 && !this.peers.has(remote))
        throw Error("Trusted device limit reached.");
      this.peers.set(remote, p.device);
      await this.persist();
      this.pairs.delete(p.id);
      return reply(res, { accepted: true });
    }
    if (!this.peers.has(remote))
      return reply(
        res,
        { error: "Pair and confirm on both devices first." },
        403,
      );
    if (url === "/offers" && req.method === "POST") {
      const payload = offer(await jsonBody(req));
      if (payload.watchId) {
        const receipt = this.watchReceipts.get(`${remote}:${payload.watchId}`);
        if (receipt) {
          if (receipt.signature !== fp(Buffer.from(JSON.stringify(payload))))
            throw Error(
              "Watched file differs from the completed transfer. Review the source file.",
            );
          return reply(res, { id: receipt.id, complete: true });
        }
        for (const existing of this.incoming.values()) {
          if (
            existing.fingerprint === remote &&
            existing.job.offer.watchId === payload.watchId &&
            active(existing.job)
          ) {
            if (JSON.stringify(existing.job.offer) !== JSON.stringify(payload))
              throw Error("Watched file changed during transfer.");
            return reply(res, { id: existing.job.id });
          }
        }
      }
      const job: TransferJob = {
        id: randomUUID(),
        peer: this.peers.get(remote)!.name,
        direction: "in",
        offer: payload,
        status: "waiting",
        bytes: 0,
        total: payload.files.reduce((n, f) => n + f.size, 0),
        date: Date.now(),
      };
      this.addJob(job);
      this.incoming.set(job.id, {
        job,
        fingerprint: remote,
        root: null,
        received: new Set(),
        locked: false,
        expires: Date.now() + 5 * 60000,
        controller: new AbortController(),
      });
      await this.persist();
      if (payload.watchId && this.autoReceivePeers.has(remote)) {
        try {
          await this.approve(job.id, true);
        } catch (error) {
          this.fail(job, error);
          await this.persist();
        }
      }
      return reply(res, { id: job.id });
    }
    const match =
      /^\/offers\/([a-f0-9-]{36})(?:\/(cancel|files\/(\d{1,3})))?$/.exec(url);
    const x = match ? this.incoming.get(match[1]) : undefined;
    if (!x || x.fingerprint !== remote)
      return reply(res, { error: "Unknown transfer." }, 404);
    if (!match![2] && req.method === "GET")
      return reply(res, { status: x.job.status, error: x.job.error });
    if (match![2] === "cancel" && req.method === "POST") {
      await jsonBody(req);
      await this.cancel(x.job.id);
      return reply(res, { cancelled: true });
    }
    if (match![3] !== undefined && req.method === "PUT") {
      await this.upload(x, Number(match![3]), req);
      return reply(res, { verified: true });
    }
    return reply(res, { error: "Unknown endpoint." }, 404);
  }
  async stop() {
    if (this.tick) clearInterval(this.tick);
    this.tick = undefined;
    const udp = this.udp;
    this.udp = undefined;
    try {
      udp?.close();
    } catch {}
    for (const x of this.incoming.values())
      if (active(x.job)) await this.cancel(x.job.id);
    for (const x of this.outgoing.values())
      if (active(x.job)) await this.cancel(x.job.id);
    const server = this.server;
    this.server = undefined;
    server?.closeAllConnections();
    if (server) await new Promise<void>((r) => server.close(() => r()));
    this.pairs.clear();
    await this.persistQueue;
  }
}
