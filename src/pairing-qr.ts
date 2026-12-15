import type { PairingQr } from "./transfer-contracts.js";

export const PAIRING_QR_LIFETIME = 5 * 60 * 1000;

export function pairingAddress(value: string): string {
  const match = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{4,5})$/.exec(value);
  if (!match) throw Error("Choose a private IPv4 address and port.");
  const parts = match[1].split(".");
  const octets = parts.map(Number);
  const [a, b] = octets;
  if (
    octets.some((n, i) => n > 255 || String(n) !== parts[i]) ||
    !(
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    ) ||
    Number(match[2]) < 1024 ||
    Number(match[2]) > 65535
  )
    throw Error("Choose a private IPv4 address and port.");
  return value;
}

export function createPairingQr(
  address: string,
  fingerprint: string,
  now = Date.now(),
): PairingQr {
  pairingAddress(address);
  if (!/^[a-f0-9]{64}$/.test(fingerprint))
    throw Error("Invalid device identity.");
  const expires = now + PAIRING_QR_LIFETIME;
  return {
    address,
    expires,
    payload: JSON.stringify({
      protocol: "filehub-pair/1",
      address,
      fingerprint,
      expires,
    }),
  };
}
