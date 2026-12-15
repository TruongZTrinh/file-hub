import { describe, expect, it } from "vitest";
import {
  createPairingQr,
  pairingAddress,
  PAIRING_QR_LIFETIME,
} from "../src/pairing-qr.js";

describe("pairing QR addresses", () => {
  it("accepts canonical private addresses and rejects public, ambiguous and injected targets", () => {
    for (const address of [
      "192.168.1.7:53375",
      "10.0.0.2:1024",
      "172.31.1.2:65535",
      "169.254.1.2:53375",
    ])
      expect(pairingAddress(address)).toBe(address);
    for (const address of [
      "https://example.com",
      "8.8.8.8:53375",
      "172.32.0.1:53375",
      "0.0.0.0:53375",
      "192.168.1.256:53375",
      "192.168.01.1:53375",
      "192.168.1.1:1023",
      "192.168.1.1:65536",
      "192.168.1.1:53375/path",
      "192.168.1.1:53375\n",
      "192.168.1.1.evil:53375",
    ])
      expect(() => pairingAddress(address)).toThrow();
  });
  it("carries only a bounded connection hint, certificate identity and five-minute expiry", () => {
    const qr = createPairingQr("192.168.1.7:53375", "a".repeat(64), 1000);
    expect(JSON.parse(qr.payload)).toEqual({
      protocol: "filehub-pair/1",
      address: qr.address,
      fingerprint: "a".repeat(64),
      expires: 1000 + PAIRING_QR_LIFETIME,
    });
    expect(qr.payload.length).toBeLessThan(512);
    expect(() => createPairingQr(qr.address, "unverified")).toThrow();
  });
});
