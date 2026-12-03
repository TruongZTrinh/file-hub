# File Hub LAN protocol v1

Private local preview, 0.2.0. Both endpoints must run File Hub; this is not the LocalSend wire protocol.

## Identity and trust

Each installation has a persistent EC P-256 self-signed certificate. Windows encrypts its PEM identity using Electron safeStorage (Windows DPAPI); Android keeps a non-exportable signing key in Android Keystore. TLS 1.2 or newer encrypts each connection. The Java engine currently selects TLS 1.2 explicitly for interoperability. Android validates certificate strength, self-signature and validity; application authorization uses the exact SHA-256 certificate fingerprint, not public CA or hostname trust.

UDP multicast 239.255.83.74:53374 broadcasts only protocol, name, port and fingerprint, with TTL 1. Announcements are untrusted hints. Manual private IPv4 connection probes the actual TLS certificate, pins it before HTTP data is sent, and verifies /v1/hello. IPv6/public routing is not implemented. No automatic firewall configuration, relay, cloud service, telemetry or Internet upload exists.

Pairing POST /v1/pair/request carries the initiating endpoint and a random 128-bit nonce. Both screens independently derive the first 48 bits of SHA-256 over filehub-pair-v1, the sorted certificate fingerprints initiating nonce and receiver challenge, separated by newlines. The receiver contributes an independent random 128-bit challenge after receiving the request; it is included in both code calculations and returned with the request ID. This prevents either initiator from precomputing the entire pairing transcript offline. The user must compare all three hexadecimal groups on both screens. Both local confirmations are required before the initiating endpoint completes /v1/pair/finish. Pairing expires after two minutes, is capped at eight pending requests and never follows automatically from discovery. An attacker-controlled LAN advertisement can redirect/deny discovery, but cannot bypass an existing certificate pin or a correctly compared pairing code. A user accepting mismatching codes defeats the initial trust check.

Every privileged endpoint requires a TLS client certificate whose fingerprint is in the receiver's trusted-device set. Outbound requests finish pin verification before constructing/sending HTTP headers or bodies. Forgetting a device removes trust and cancels its active transfers. Explicit manual connection to a known fingerprint updates its verified address after restart without new pairing. Default app/storage identities remain unchanged.

## Transfers

POST /v1/offers contains either files[{name,size,sha256}] or text. Up to 100 unique case-folded filenames, 8 GiB/file, 20 GiB/batch, 32 KiB text and 64 KiB control JSON. Names reject traversal, separators, ADS, Windows reserved names and trailing dots/spaces. At most five active transfers. Pending offers expire after five minutes; active receiving refreshes the lease per chunk. Private-IP checks, connection/worker limits, header/body bounds and per-IP request rates limit unauthenticated resource use.

The receiver explicitly accepts or declines each offer; file approval captures the selected destination. GET /v1/offers/:id returns status. PUT /v1/offers/:id/files/:index streams an approved file with exact Content-Length; SHA-256 and size must match before activation. Cancellation uses POST /v1/offers/:id/cancel and closes/aborts active work. Text is displayed for review and copied only on an explicit action, never automatically executed/opened.

Windows stages exclusively named partials in its selected real receive root, checks canonical paths before IO, then exclusively hard-links the verified file into its final name. It never replaces an existing name. A filesystem without hard-link support fails safely; use a local NTFS receive folder in this preview. Android stages in app-private cache, creates a new SAF document after checking existing names, writes only the new document, and reads it back to verify size/SHA-256 before acknowledging success. SAF providers cannot generally provide an atomic visible rename: a new document may be visible while copying. Failure removes only that newly created document; a provider refusing cleanup is reported as a possible partial document. Original documents remain untouched.

Completed files in a partially failed/cancelled batch remain saved. Retry skips file uploads already acknowledged in the current session; an ambiguous lost acknowledgement may require checking receiver history or choosing a fresh destination. No byte-range/crash resume is claimed. After process restart, select the source files again. Local history retains the recent 100 jobs, names, sizes, peer, status and timestamps; text bodies are not retained on disk. History metadata is not an application-encrypted vault. Android uses temporary private snapshots for picked/shared sources; old outgoing snapshots are eligible for cleanup after 48 hours on a later inactive startup. OS cache eviction may require choosing the files again.

## Engineering references

- [Node TLS API](https://nodejs.org/api/tls.html)
- [Android Keystore digest authorization for TLS](https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec.Builder#setDigests(java.lang.String...)) explains why the key authorizes DIGEST_NONE: the TLS stack supplies the already-computed digest.
- [Android Storage Access Framework](https://developer.android.com/training/data-storage/shared/documents-files)

## Verification boundary

See VALIDATION_0.2.0.md for actual fixture, Electron, Java and emulator evidence. LAN discovery across two physical devices, OEM firewall/battery behavior, multi-GiB throughput, removable Windows filesystems, TalkBack and production signing remain separate acceptance work. No production-readiness percentage or security certification is claimed.
