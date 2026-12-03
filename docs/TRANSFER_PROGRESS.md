# File Hub transfer implementation checkpoint

Resumed 2026-12-03 (Asia/Bangkok). Source work is in progress; no 0.2.0 artifact has been staged yet.

Implemented source: Windows/Electron transfer screen and restricted IPC; TLS device identities protected with Windows safeStorage; LAN discovery and manual IPv4 connection; two-sided pairing code confirmation; per-offer approval; bounded streamed multi-file transfer, SHA-256 verification, exclusive destination creation, cancellation, retry of unacknowledged files, and local history. Existing organizer retained.

Android companion: standalone Java app (com.personal.filehub, 0.2.0/code 1), Android Keystore identity, same wire protocol, foreground service, system file/folder pickers, content-URI share target, private send snapshots and receive staging, verified SAF document creation, configurable destination, progress/cancel/history. No broad storage permission. OS backup disabled.

Observed checks: 14 fixture tests passed; earlier two real Electron instances passed pairing, file approval/byte comparison, reverse text, isolation and six width/theme axe states. The actual Java engine passed bidirectional JVM/Windows TLS interop including zero-byte files. Android release build and lint completed. Full and production dependency audit recorded zero advisories after adding selfsigned.

Android emulator QA found and fixed two issues absent from JVM tests: Keystore TLS signatures require DIGEST_NONE authorization, and OS-owned cache aliases must be canonicalized before traversal checks. Real APK pairing and SAF folder permission were exercised. Receive-file flow must now be rerun against the latest APK; do not claim it passed yet.

Next: restart the dedicated FileHubTransferQA emulator only; do not operate on any connected physical phone. Resume the synthetic Windows fixture, verify APK transfers in both directions, native sharing, restart/trust persistence and actual screenshots. Then run final regressions, commit source, package distinct Android/Windows previews, verify packaged launch/hashes and update the priority feature matrix/checkpoints. Preserve artifacts/windows/file-hub-0.1.0-win32-x64 and the original untracked docs/dependency-audit.json.

QA helpers live in scripts/android-ui-qa.py and scripts/android-qa-control.mjs. Emulator serial is fixed to emulator-5580 and helpers verify ro.kernel.qemu=1. Test files/data stay in .test-tmp and .test-runtime. No public publication, physical-device acceptance, production signing or large-file throughput verification is claimed.
