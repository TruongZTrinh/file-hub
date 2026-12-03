# File Hub

Independent local file transfer for Windows and Android, developed by TPT. **0.2.0 local preview** adds paired TLS transfers while preserving the existing authorized Windows organizer.

Open `artifacts/windows/file-hub-0.2.0-win32-x64/FileHub.exe` (keep the full folder), or install `artifacts/android/file-hub-0.2.0-preview.apk` on Android 8+. See [preview instructions](docs/PREVIEW_0.2.0.md), [validation](docs/VALIDATION_0.2.0.md) and [protocol/security boundaries](docs/TRANSFER_PROTOCOL.md). The 0.1.0 artifact is preserved. No owner production signing or public release is claimed.

Pair by comparing codes on both devices; approve each incoming transfer. Files, text and URLs stay on the LAN. Streaming SHA-256 checks preserve original bytes and existing destinations are never overwritten. Android supports system pickers and incoming native shares. Discovery has manual IPv4 fallback. Progress, cancellation, current-session retry, local history and receive destinations are implemented. Limits: 100 files, 8 GiB/file, 20 GiB/batch and 32 KiB text; multi-GiB throughput and physical-device/OEM acceptance remain unverified.

## Development

Node 22.12+, pnpm 10.23.0, Windows x64:

```powershell
pnpm.cmd install --frozen-lockfile
pnpm.cmd typecheck
pnpm.cmd test
pnpm.cmd build
pnpm.cmd start
pnpm.cmd verify:transfer
node scripts/verify-electron.mjs
```

Java interop verification runs the exact Android protocol engine against the desktop TLS engine. Set `JAVA_HOME` and `FILE_HUB_JSON_TEST_JAR` to an installed JDK 21 and local org.json JVM test jar, then run `pnpm.cmd verify:java`. The Android app uses its platform JSON implementation and has no runtime Maven dependency. Emulator-only helpers reject physical-device serials and keep fixture data inside this product.

Android builds require JDK 21 and Android SDK 35. Set `JAVA_HOME`, `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) and optionally `GRADLE_USER_HOME`, then run:

```powershell
.\android\gradlew.bat -p android :app:assembleRelease :app:lintRelease --no-daemon --max-workers=2
```

Use `--offline` when dependencies are already cached. Gradle 8.14.3/AGP 8.11.0 are pinned; paths derive from the repository/environment. Package a new versioned Windows folder using `pnpm.cmd package:preview`; existing artifact directories are refused. The portable package materializes its runtime dependencies and contains no pnpm junctions. Automated packaged QA uses an explicit `--user-data-dir` synthetic profile; normal launches retain the existing File Hub storage identity.

## Authorized organizer

Connected files retains root/index persistence, bounded enumeration, Windows folder watch/rescan, classification, search/filter/selection, streaming duplicate review and native-confirmed normalize/numbered renames. All operations stay in the selected real folder; symlinks/reparse traversal, stale plans and occupied names are rejected. Renderer Node integration stays disabled and all IPC validates sender/payload.

Scans stop at 10,000 files/depth 12, with 1,000 matches rendered. Duplicate hashing considers same-size candidates up to 500 MB each. SHA-256 matches never trigger deletion. Rename/undo uses exclusive hard links and preserves original bytes; unsupported filesystems fail safely. Undo remains limited to the latest batch/current session and is not a durable crash-recovery system. Local index/history metadata is unencrypted. Rehash after external changes.

[Backlog](docs/BACKLOG.md) records remaining physical-device, accessibility, large-file, archive/rules and recovery work. No remote service, account, paid AI API or unified platform is required.
