# File Hub 0.3.0 QR pairing preview

Built 2026-12-14. Windows x64 portable app and Android 8.0+ APK. Development signing only; no public publication.

## Pair by scanning

1. Open File Hub on Windows and Android on the same private network. Enable transfers on both devices.
2. On Windows, choose **Show pairing QR**. If several network addresses are offered, choose the one on your phone's network.
3. On Android's **Devices** tab, choose **Scan pairing QR** and allow camera access. Point the camera at the full Windows QR code.
4. Compare every pairing-code group on both devices and choose **Codes match** on each device. Scanning starts pairing; it does not approve trust.
5. Choose a receive folder and send files or text as before. The receiver still approves each incoming offer.

QR codes expire after five minutes. Choose **Show a new code** if expired; check device clocks if a fresh code is rejected. The camera closes when the scanner is paused or cancelled. Permission denial and camera errors offer recovery; you can cancel and use discovery or manual IPv4 connection instead. Windows displays codes; this preview does not add Windows webcam scanning or Android QR display.

## Artifacts

- Windows: `artifacts/windows/file-hub-0.3.0-win32-x64/FileHub.exe`, or extract `artifacts/windows/file-hub-0.3.0-win32-x64.zip`. Keep the entire portable folder together.
- Android: `artifacts/android/file-hub-0.3.0-preview.apk`. The signing certificate matches this machine's rebuilt 0.2.0 APK, but differs from the original historical 0.2.0 certificate. An installation signed with a different key cannot be updated in place; retain that installation/data until an appropriate migration or matching signing key is available.

## Implementation and validation

The bounded JSON payload has exactly `protocol: "filehub-pair/1"`, a private canonical IPv4 address/port, a 64-character SHA-256 certificate fingerprint, and an integer expiry in epoch milliseconds. No file contents, private keys or trust tokens are included. The scanner decodes locally using [ZXing Android Embedded](https://github.com/journeyapps/zxing-android-embedded); Windows renders the code with [node-qrcode](https://github.com/soldair/node-qrcode). Camera frames are not saved or uploaded. Android checks the scanned fingerprint against the actual TLS certificate before fetching identity and requesting pairing. The existing independent nonce/challenge exchange and two-device confirmation are unchanged.

Validation recorded in `qr-pairing-validation.json` and `java-interop-validation.json`: actual Electron QR generation and native ZXing PNG decoding; real Java/Windows TLS exchange; malformed/public-address/expired/future/trailing-data/mismatched-certificate rejection; duplicate-scan handling; no trust before both confirmations; bidirectional byte-exact file and text transfers. The decoded PNG uses the same ZXing core version as the Android scanner; it does not exercise Android camera frames.

Rendered Windows QA covers 360/768/1440 widths in light/dark themes, with six zero-violation axe checks. Expiry/refresh, injected failure followed by successful retry, busy generation/cancellation, missing network, Escape dismissal and focus restoration were checked. Screenshots: `docs/screenshots/qr-pairing-*.png`. Typecheck and main/renderer production build passed. Synthetic suite: 19 passed, one blocked by Windows denying file symlink creation (`EPERM`); this pre-existing environment limitation is not reported as a passing safety test. Changed TypeScript/CSS/test/script files pass formatting; the full repository format check still flags ten untouched files.

The 0.3.0 portable package passed all 1,161 file hashes, two actual packaged endpoints, pairing, approval before writes, byte-exact transfer, reverse text/clipboard, renderer isolation and six responsive DOM/axe states. Its transfer regression omitted screenshots after background capture timeouts; the separate QR sheet checks above did capture and review screenshots. Evidence: `packaged-0.3.0-validation.json`. Artifact receipts record the base source commit plus `sourceDirty: true` because this feature is not committed.

Android release/debug builds and release lint passed. Native camera, permission dialogs, rotation, TalkBack and real phone scanning still require device acceptance: the isolated emulator could not boot because the host lacks hardware acceleration. No physical phone was operated on. Existing 0.2.0 transfer/storage/platform limits still apply; see `PREVIEW_0.2.0.md`.
