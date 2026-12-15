<p align="center">
  <img src="docs/assets/file-hub-icon.png" width="88" alt="File Hub icon" />
</p>

# File Hub

**Your files. Next device.**

A standalone Windows and Android application for direct local-network file and text transfer. Compare pairing codes, approve incoming offers, and verify file integrity before acknowledging completion. The Windows client also includes an authorized folder organizer with reviewed renames and duplicate detection.

[![Validate](https://github.com/TruongZTrinh/file-hub/actions/workflows/validate.yml/badge.svg)](https://github.com/TruongZTrinh/file-hub/actions/workflows/validate.yml)

Part of [Productivity Suite](https://github.com/TruongZTrinh/productivity-suite), developed by [TruongZTrinh](https://github.com/TruongZTrinh).

## Preview

**0.4.0 development preview - Windows x64 and Android 8.0/API 26+.** No account, cloud relay, or external service is required. Both endpoints must run File Hub; the protocol is not compatible with LocalSend.

New: choose a **watched folder** on Android to send new files to a paired PC automatically. Windows can explicitly allow automatic saving from that phone into its receive folder. Originals stay on Android. See the [0.4.0 guide and validation limits](docs/PREVIEW_0.4.0.md). QR pairing remains available; earlier transfer screenshots and 0.2.0 validation below remain historical evidence.

<img src="docs/screenshots/packaged-transfer-light-1440.png" width="840" alt="Packaged Windows File Hub with paired devices, receive-folder selection and verified synthetic transfer history" />

<p>
  <img src="docs/screenshots/android-0.2.0-final-activity-light.png" width="240" alt="Android emulator transfer activity showing completed synthetic transfers to and from a Windows QA endpoint" />
</p>

Screenshots come from packaged-desktop and emulator testing with synthetic transfer data. This GitHub publication contains source and validation documentation; executables/APKs are not committed. Historical artifact links refer to local preview outputs, not published downloads. See [preview instructions](docs/PREVIEW_0.2.0.md) and [validation](docs/VALIDATION_0.2.0.md).

## Features

- **Direct transfer:** files, text, and URLs over private Wi-Fi or wired LAN, with discovery and manual IPv4 connection.
- **Explicit trust:** pinned TLS identities, pairing codes compared and confirmed on both devices, and approval for each incoming offer.
- **QR pairing:** scan the Windows QR with Android to connect without typing an address; QR scanning preserves two-sided code confirmation.
- **Watched folder:** automatically copy new stable files from one selected Android folder to a paired PC, with durable delivery IDs, retry/backoff and explicit per-phone automatic saving on Windows.
- **Verified bytes:** streamed file data, size/SHA-256 verification, and rejection of occupied destination filenames.
- **Transfer controls:** progress, cancellation, current-session retry, receive-folder selection, and local metadata history.
- **Android integration:** Keystore-backed identity, system file/folder pickers, incoming Sharesheet support, and a visible transfer service notification.
- **Windows organizer:** authorized folder scan/watch, classification, search/filter/selection, duplicate review, and native-confirmed rename/undo.
- **Readable UI:** light/dark themes and responsive desktop layouts, with native Android navigation.

## Engineering decisions

| Decision                                           | Reason                                                                                                            |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Persistent identities and certificate pins         | Keep trust tied to the paired installation rather than an untrusted LAN announcement.                             |
| Independent nonces and two-sided code confirmation | Require a fresh pairing transcript and a human comparison before trusting a peer.                                 |
| Recipient approval and destination snapshots       | Bind each accepted offer to the reviewed target folder.                                                           |
| Streaming plus SHA-256 verification                | Check delivered bytes without buffering the entire transfer in memory.                                            |
| Exclusive destination creation                     | Fail safely on naming conflicts and preserve existing files.                                                      |
| Isolated Electron renderer and validated IPC       | Keep filesystem and network authority in the main process.                                                        |
| Native Android engine with a JVM interop harness   | Exercise the same transport implementation against the Windows engine, then test OS-specific behavior separately. |

Windows protects the TLS identity through Electron safeStorage/DPAPI; Android uses a non-exportable Keystore key. TLS encrypts traffic in transit. History and organizer metadata are not an application-encrypted vault. See the [protocol and trust model](docs/TRANSFER_PROTOCOL.md) and [organizer architecture](docs/ARCHITECTURE.md).

## Build and run: Windows

Requirements: **Windows x64, Node.js 22.12+, and pnpm 10.23.0**.

```sh
git clone https://github.com/TruongZTrinh/file-hub.git
cd file-hub
pnpm install --frozen-lockfile
pnpm exec install-electron
pnpm build
pnpm start
```

On Windows PowerShell, use `pnpm.cmd` if execution policy blocks `pnpm.ps1`. The install-electron command ensures the native Electron runtime is present.

To produce a new versioned portable folder after building:

```sh
pnpm package:preview
```

The output is `artifacts/windows/file-hub-0.4.0-win32-x64/`. Run `FileHub.exe` with the entire folder retained. The packager refuses to overwrite an existing versioned folder and materializes runtime dependencies without pnpm junctions.

## Build Android

Requirements: **JDK 21 and Android SDK 35**. Set `JAVA_HOME` and `ANDROID_HOME` or `ANDROID_SDK_ROOT`; optionally set `GRADLE_USER_HOME`.

From Windows PowerShell:

```powershell
.\android\gradlew.bat -p android :app:assembleRelease :app:lintRelease --no-daemon --max-workers=2
```

Gradle 8.14.3 and Android Gradle Plugin 8.11.0 are pinned. Output: `android/app/build/outputs/apk/release/app-release.apk`. Add `--offline` only when dependencies have already been cached. The current release build uses development signing, not an owner production key.

## First transfer

1. Open File Hub on both devices on the same private network and enable transfers. If Windows prompts, allow access on the intended private network.
2. Discover the peer or enter its displayed IPv4 address and port. Compare all pairing-code groups on both devices and confirm only when they match.
3. Choose a receive folder. On Android, grant access through the system folder picker.
4. Send files or text. Review and approve the offer on the receiving device.
5. Wait for verified completion. Keep both apps open during preview transfers.

Received text and URLs are copied only on request; they are not automatically executed or opened.

## Organizer behavior

The Windows organizer operates inside a folder selected through the native picker. It rechecks live canonical paths, rejects symlink/reparse traversal, stale plans and occupied destinations, and requires native confirmation for renames. Duplicate hashes support review and never trigger deletion.

Enumeration is bounded to 10,000 files/depth 12, with up to 1,000 matches rendered. Duplicate hashing considers same-size candidates up to 500 MB each. Rename/undo uses exclusive hard links; use a supporting filesystem such as local NTFS. Undo is limited to the latest batch/current session and is not durable crash recovery. Watch/rescan runs while the app is open.

## Checks and evidence

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm verify:transfer
node scripts/verify-electron.mjs
```

For Java interoperability, set `JAVA_HOME` to JDK 21 and `FILE_HUB_JSON_TEST_JAR` to a local `org.json` JVM test jar, then run `pnpm verify:java` after building. This Windows harness uses the exact Android transport source; the Android app uses its platform JSON implementation. Synthetic emulator helpers reject physical-device serials.

The 0.2.0 milestone recorded **17 passing tests** (7 organizer and 10 transfer), strict types/build/format checks, two-instance Electron transfer flows, organizer regression, Java TLS interop, and packaged Windows verification. The final APK transferred 1,048,613 bytes Windows to Android and 49,152 bytes Android to Windows, independently checked byte-for-byte. These are recorded earlier results, not a claim that the first GitHub CI run has passed.

Native pairing, SAF/picker behavior, shared text, and candidate Sharesheet/conflict flows were exercised on an Android 15 emulator. Desktop/emulator UI screenshots were self-reviewed. CI runs source checks and Electron organizer verification; it does not establish physical Android compatibility. Full details: [validation](docs/VALIDATION_0.2.0.md), [protocol](docs/TRANSFER_PROTOCOL.md), and [backlog](docs/BACKLOG.md).

The secret scanner has exact historical-fingerprint exceptions in `.gitleaksignore` for reviewed SHA-256 package-manifest entries. No file, directory, or detection rule is broadly excluded.

## Limits and remaining acceptance

- Enforced bounds: **100 files, 8 GiB/file, 20 GiB/batch, and 32 KiB text**. These limits are not throughput benchmarks.
- Retry operates within the current session; there is no byte-range resume. Select source files again after restarting.
- Windows receiving requires exclusive hard-link support, such as local NTFS. Android providers may expose a newly created partial document while copying; cleanup failures are reported.
- Android snapshots picked/shared sources into private staging storage, so sufficient temporary space is required. No boot-time automatic service restart is implemented.
- Physical LAN discovery, Wi-Fi/hotspot/firewall behavior, OEM background behavior, Android 8+ device coverage, multi-GiB/full-disk performance, TalkBack, extended lifecycle recovery, and independent security review remain open.

No cloud relay, IPv6/public routing, automatic firewall configuration, or LocalSend protocol compatibility is implemented. Preview evidence does not establish production readiness.

## Repository structure

```text
src/                    Electron main/preload, React UI, organizer and TLS engine
android/                Native Android client, transport, Keystore and SAF integration
tests/                  Synthetic organizer/transfer tests and Java interop harness
scripts/                Packaging, interop and isolated UI verification helpers
docs/                   Protocol, architecture, validation records and screenshots
```
