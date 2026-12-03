# File Hub 0.2.0 validation

Evidence dated 2026-12-03. Local preview, not a production-readiness or security certification.

## Automated source checks

- 17 Vitest fixture tests passed (7 original organizer and 10 transfer tests). Transfer cases use actual TLS sockets: confirmation on both endpoints, fresh receiver pairing challenge, multi-file/zero-byte delivery, reverse text, decline/cancel/retry, retained identity/history, certificate substitution rejection before data delivery, trust revocation, corrupt byte rejection, existing destinations, in-flight abort cleanup, duplicate approvals, receive-destination snapshots, linked source rejection and receive-root junction replacement. Synthetic files only. See tests/transfer.test.ts and docs/tests-0.2.0-final.log.
- Strict TypeScript, production renderer/main build and Prettier checks passed. See docs/typecheck-0.2.0-final.log, build-0.2.0-final.log and format-check-0.2.0-final.log.
- Two real Electron instances passed code comparison and both confirmations, explicit receive approval, byte-exact file delivery, reverse text/clipboard, renderer isolation and six 360/768/1440 light/dark axe states. See transfer-electron-validation.json and screenshots/transfer-*.png.
- Existing organizer regression passed actual Electron folder selection, scan/hash, duplicate review, cancelled/confirmed rename, undo and six width/theme accessibility states. Historical 0.1.0 reports/images are preserved; new report is organizer-0.2.0-validation.json.
- The exact TransferEngine.java shipped in Android also runs in a JVM harness against the Windows transport. Actual TLS pairing, two-way file byte checks, multiple/zero-byte files, text and receive approval passed after pairing hardening. See java-interop-validation.json. This is not a substitute for Android OS testing.
- Full and production npm audits are recorded in transfer-dependency-audit.json and transfer-production-audit.json; this does not audit the operating system, Android SDK or every native runtime component.

## Actual Android APK / emulator

Standalone release APK compiled with Gradle 8.14.3, AGP 8.11.0, JDK 21 and SDK 35. Release lint: 0 errors, 17 warnings (including target-SDK currency, custom certificate-trust implementation and resource/localization work). No lint warning was silently called a pass. See android-0.2.0-final-build.log and the generated release lint report.

A dedicated Android 15/API 35 x86_64 emulator with 16 KiB pages ran the actual APK. No connected physical phone was used. Real Android Keystore-backed TLS pairing codes were compared to the Windows endpoint, with independent initiating/receiving nonces, and both confirmations completed. The final APK then transferred 1,048,613 bytes Windows -> Android through an OS-granted SAF folder, and 49,152 bytes Android -> Windows through ACTION_OPEN_DOCUMENT; both were independently compared byte-for-byte. Native shared text also completed on this APK. See android-emulator-0.2.0-validation.json for the exact APK hash and fixture hashes.

During candidate QA, the Android Files application invoked the real system Sharesheet, File Hub appeared as a target, and a content-URI text file was copied and sent to Windows with byte equality. Native picker, share intent, generic foreground notification, retained Keystore identity, saved trust, and persisted SAF folder access were exercised across APK updates/emulator restart. Repeating a receive into an existing SAF filename failed and preserved its original SHA-256 (android-conflict-verification.json). These runs use emulator NAT plus ADB forwarding; they do not prove discovery across two physical LAN devices.

Emulator QA found and fixed two real OS-only issues: TLS uses Keystore's DIGEST_NONE authorization for precomputed digests, and app-owned cache aliases require canonicalization before traversal checks. JVM-only tests did not catch these issues.

Actual native light/dark, landscape and 130% font screenshots were self-reviewed. Fixed bottom navigation, visible active tab, explicit file review and readable folder labels were refined from rendered screenshots. Native TalkBack/accessibility certification is not claimed. Some earlier screenshots show candidate layouts; current UI evidence is named android-0.2.0-final-*.png.

## Packaged artifacts

The versioned Android/Windows receipts record source commit, hashes, package/version/signing and runtime contents. The Windows portable test uses the packaged FileHub.exe and two isolated explicit user-data profiles, verifies every packaged file hash and repeats the complete transfer UI flow. See windows-0.2.0-artifact.json, android-0.2.0-artifact.json and packaged-0.2.0-validation.json. Development signing only; the old 0.1.0 artifact is preserved.

## Remaining acceptance

Physical Windows/Android discovery, Wi-Fi/hotspot/firewall and OEM battery behavior; Android 8+ device compatibility; multi-GiB performance, full disks and hostile/failing document providers; prolonged/process-death behavior; TalkBack/keyboard/200% scaling; owner signing/installer policy and independent security review remain. Windows receive uses exclusive hard links and requires a supporting filesystem such as local NTFS. No byte-range resume, LocalSend protocol compatibility, relay or public release is claimed.
