import { createHash } from "node:crypto";
import { isIP } from "node:net";
import type { Device, TransferOffer } from "./transfer-contracts.js";
export const MAX_FILE = 8 * 1024 ** 3;
export const MAX_TOTAL = 20 * 1024 ** 3;
export const MAX_JSON = 64 * 1024;
export const DISCOVERY_PORT = 53374;
export const DISCOVERY_GROUP = "239.255.83.74";
export const fp = (raw: Buffer) =>
  createHash("sha256").update(raw).digest("hex");
export function fingerprint(value: unknown): string {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value))
    throw Error("Invalid device identity.");
  return value;
}
export function lanHost(host: unknown): string {
  if (typeof host !== "string" || isIP(host) !== 4)
    throw Error("Use a local IPv4 address.");
  const [a, b] = host.split(".").map(Number);
  if (
    !(
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    )
  )
    throw Error("Only private LAN addresses are allowed.");
  return host;
}
export function device(value: unknown, host?: string): Device {
  const d = value as Device;
  if (
    !d ||
    typeof d !== "object" ||
    typeof d.name !== "string" ||
    !d.name.trim() ||
    d.name.length > 60 ||
    /[\u0000-\u001f\u007f]/.test(d.name) ||
    !Number.isInteger(d.port) ||
    d.port < 1024 ||
    d.port > 65535
  )
    throw Error("Invalid device announcement.");
  return {
    name: d.name,
    fingerprint: fingerprint(d.fingerprint),
    host: lanHost(host ?? d.host),
    port: d.port,
    seenAt: Date.now(),
  };
}
export function filename(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value ||
    Buffer.byteLength(value, "utf8") > 180 ||
    /[<>:"/\\|?*\u0000-\u001f\u007f]/.test(value) ||
    /[. ]$/.test(value) ||
    value === "." ||
    value === ".." ||
    /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(value) ||
    value.startsWith(".filehub-")
  )
    throw Error("Unsupported filename. Rename it before sending.");
  return value;
}
export function offer(value: unknown): TransferOffer {
  const o = value as TransferOffer;
  if (
    !o ||
    !Array.isArray(o.files) ||
    o.files.length > 100 ||
    (o.text !== undefined &&
      (typeof o.text !== "string" ||
        Buffer.byteLength(o.text, "utf8") > 32768 ||
        !o.text.trim())) ||
    (!o.files.length && !o.text) ||
    (o.files.length && o.text !== undefined)
  )
    throw Error("Send 1-100 files or up to 32 KiB of text.");
  let total = 0;
  const names = new Set<string>();
  const files = o.files.map((f) => {
    if (
      !f ||
      !Number.isSafeInteger(f.size) ||
      f.size < 0 ||
      f.size > MAX_FILE ||
      !/^[a-f0-9]{64}$/.test(f.sha256)
    )
      throw Error("Invalid file size or SHA-256.");
    const name = filename(f.name);
    const folded = name.toLowerCase();
    if (names.has(folded)) throw Error("Duplicate filenames in this batch.");
    names.add(folded);
    total += f.size;
    return { name, size: f.size, sha256: f.sha256 };
  });
  if (total > MAX_TOTAL) throw Error("Batch exceeds 20 GiB.");
  if (
    o.watchId !== undefined &&
    (files.length !== 1 ||
      typeof o.watchId !== "string" ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(o.watchId))
  )
    throw Error("Invalid watched-folder transfer.");
  return {
    files,
    ...(o.text === undefined ? {} : { text: o.text }),
    ...(o.watchId === undefined ? {} : { watchId: o.watchId }),
  };
}
export function pairCode(
  a: string,
  b: string,
  nonce: string,
  challenge: string,
): string {
  fingerprint(a);
  fingerprint(b);
  if (!/^[a-f0-9]{32}$/.test(nonce) || !/^[a-f0-9]{32}$/.test(challenge))
    throw Error("Invalid pairing nonce.");
  return createHash("sha256")
    .update(["filehub-pair-v1", ...[a, b].sort(), nonce, challenge].join("\n"))
    .digest("hex")
    .slice(0, 12)
    .toUpperCase()
    .match(/.{4}/g)!
    .join(" ");
}
