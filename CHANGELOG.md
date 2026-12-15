# Changelog

## 0.4.0 preview - 2026-12-14

Android can watch one selected local folder and send new stable files to a paired PC while transfers are enabled. Existing contents form a baseline; originals are preserved. Private snapshots, persistent delivery IDs, verified-completion history, offline backoff, pause/retry and permission/conflict recovery support the workflow. Windows adds explicit automatic saving per paired phone, revocation on receive-folder changes and durable duplicate-delivery receipts. Manual incoming offers still need approval. Feedback overlays content with dismissible errors and accessible Android timeout handling. See docs/PREVIEW_0.4.0.md for setup and native acceptance gaps.

## 0.3.0 preview - 2026-12-14

Windows can show a pairing QR code; Android can scan it with the camera to connect and start code comparison. QR payloads carry a private network address, certificate fingerprint and five-minute expiry. The scanned identity is checked against TLS before pairing; two-sided confirmation remains required. Includes camera permission/retry/cancel handling and an accessible light/dark QR sheet with address selection and refresh. See docs/PREVIEW_0.3.0.md for usage and validation limits.

## 0.2.0 preview - 2026-12-03

Windows/Android direct LAN file and text transfer with pinned TLS identities, two-sided pairing, explicit approval, streaming SHA-256 verification, cancellation, file-level retry, local history and selected destinations. Native Android pickers, SAF and Sharesheet support. Existing Windows organizer preserved. Separate portable/APK previews with actual packaged two-instance and Android emulator evidence; physical LAN/OEM/multi-GiB acceptance remains pending. See docs/PREVIEW_0.2.0.md and docs/VALIDATION_0.2.0.md.

## 0.1.0 preview — 2026-12-01

First local Windows file automation preview: authorized persistent indexing/watch, candidate content hashes, previewed normalization/numbering, native confirmation, no-overwrite operations and session undo. Isolated Electron runtime, seven filesystem/planning tests and actual responsive/a11y evidence. Archive extraction, transfers, companion and production signing remain pending.
