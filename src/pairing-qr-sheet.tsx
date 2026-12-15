import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { PairingQr } from "./transfer-contracts.js";

export function PairingQrSheet({
  addresses,
  onClose,
}: {
  addresses: string[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [address, setAddress] = useState(addresses[0] ?? "");
  const [qr, setQr] = useState<PairingQr | null>(null);
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [generation, setGeneration] = useState(0);
  const [now, setNow] = useState(Date.now());
  const addressKey = addresses.join(",");
  const available = addresses.includes(address);
  const expired = !!qr && now >= qr.expires;
  const close = () => {
    dialog.current?.close();
    onClose();
  };

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!available) setAddress(addresses[0] ?? "");
  }, [addressKey, address, available]);
  useEffect(() => {
    let active = true;
    setQr(null);
    setImage("");
    setError("");
    if (available) {
      void window.transfers
        .pairingQr(address)
        .then(async (value) => {
          const data = await QRCode.toDataURL(value.payload, {
            width: 320,
            margin: 4,
            errorCorrectionLevel: "M",
            color: { dark: "#000000", light: "#ffffff" },
          });
          if (active) {
            setQr(value);
            setImage(data);
            setNow(Date.now());
          }
        })
        .catch((e) => {
          if (active)
            setError(
              e instanceof Error
                ? e.message
                : "Could not create a QR code. Try again.",
            );
        });
    }
    return () => {
      active = false;
    };
  }, [address, available, generation]);

  return (
    <dialog
      ref={dialog}
      className="pairing-qr-sheet"
      aria-labelledby="pairing-qr-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            close();
        }
      }}
    >
      <div className="qr-sheet-heading">
        <h2 id="pairing-qr-title">Pair with your phone</h2>
        <button autoFocus onClick={close}>
          Close
        </button>
      </div>
      <p>
        In File Hub on Android, enable transfers and choose{" "}
        <strong>Scan pairing QR</strong>.
      </p>
      {addresses.length > 1 ? (
        <label className="qr-network">
          Network address
          <select
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          >
            {addresses.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <small>Choose the address on the same network as your phone.</small>
        </label>
      ) : available ? (
        <p className="qr-network">
          <code>{address}</code>
        </p>
      ) : null}
      <div className="qr-image-area" aria-busy={available && !image && !error}>
        {!available ? (
          <p>
            Connect this PC to a private Wi-Fi or wired network, then try again.
          </p>
        ) : error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : expired ? (
          <p role="status">
            This QR code expired. Show a new code to continue.
          </p>
        ) : image ? (
          <img
            src={image}
            width="320"
            height="320"
            alt="File Hub pairing QR code for this PC"
          />
        ) : (
          <p role="status">Creating pairing QR…</p>
        )}
      </div>
      <p className="helper">
        Keep both devices on the same private network. After scanning, compare
        and confirm the pairing codes on both devices.
      </p>
      <div className="qr-sheet-footer">
        <span className="helper">
          {image && !expired ? "Valid for 5 minutes." : ""}
        </span>
        <button
          disabled={!available || (!image && !error)}
          onClick={() => setGeneration((n) => n + 1)}
        >
          Show a new code
        </button>
      </div>
    </dialog>
  );
}
