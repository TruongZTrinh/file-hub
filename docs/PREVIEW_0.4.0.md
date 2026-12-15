# File Hub 0.4.0 watched-folder preview

Built 2026-12-14 for Windows x64 and Android 8.0+. Local development previews; not a published or production-signed release.

## Set up automatic folder copying

1. Open File Hub on Android and Windows. Enable transfers, connect on the same private network, pair and confirm matching codes. QR pairing works as before. Resolve any connection timeout before expecting automatic delivery.
2. On Windows, choose **Choose receive folder**. Under **Save watched-folder files automatically**, enable your paired phone. This explicitly allows watched-file requests from that phone to save into this folder without asking each time.
3. On Android, open **Send → Automatic sending → Folder and PC settings**. Choose **Choose source folder**, select a local folder through Android's system picker, and choose the receiving PC. Select the folder where the other app saves or moves its files, for example your Screenshots folder.
4. Choose **Start automatic sending**. Files already present become a baseline and are not sent. New files added directly to the selected folder settle for at least five seconds before being copied and sent, usually on a subsequent five-second scan.
5. Keep transfers enabled on both devices. Use **Pause automatic sending**, **Resume automatic sending** or **Retry now** as needed. Choosing another source folder or PC starts a new baseline rather than sending existing contents to the new destination.

This copies files; originals remain on the phone. It does not move/delete originals, mirror edits/deletions, scan subfolders or watch app-private/cloud folders. Select a local internal-storage or SD-card folder. Hidden files and `.tmp`, `.part`, `.partial` and `.crdownload` files are skipped. Android may disallow selecting a storage root; choose a specific subfolder.

Changing the Windows receive folder clears automatic-saving permissions; enable the phone again after reviewing the new destination. Forgetting the phone removes its permission. Turning automatic saving off cancels active watched requests from that phone. Ordinary file/text offers still require approval.

## Recovery and limits

- Offline connections remain queued with backoff from 15 seconds to five minutes. A completed transfer is remembered only after the receiver verifies and acknowledges its bytes. Durable per-file delivery IDs and Windows completion receipts let identical retries finish without writing another copy, including after a Windows restart.
- Existing destination filenames are never overwritten. A conflict pauses automatic sending. Rename the source file or choose a different Windows receive folder, enable the phone for that folder, then resume/retry. Already saved files remain intact.
- Revoked source-folder permission, removed pairing and non-network transfer failures pause with an actionable error. Re-select the source folder or re-pair as instructed. Cancellation pauses automatic sending instead of immediately retrying against the user's cancellation.
- Files need stable provider size/modification metadata. A file that changes during snapshot waits to settle again. Changes that retain both identical size and modification metadata cannot reliably be detected. This is a quiescence heuristic, not a filesystem-close notification.
- Maximum 10,000 source entries/history records, 16 MiB journal, 8 GiB per file and one watched transfer at a time. Windows remembers the latest 5,000 completed watched delivery IDs. These are safety bounds, not throughput benchmarks. Android needs space for private source snapshots. Abrupt process death can leave temporary app-cache snapshots; clear app cache only with transfers stopped if storage recovery is needed. Never clear app data casually, since that also removes identity/trust/history.
- Monitoring runs in the visible foreground transfer service and stops when transfers are off or Android stops that service. Saved configuration resumes when you next enable transfers; there is no boot-time restart. Android 15 places a six-hour background budget on data-sync foreground services, and OEM restrictions may also stop them. See [Android foreground-service limits](https://developer.android.com/develop/background-work/services/fgs/timeout). Do not treat this preview as guaranteed unattended 24-hour synchronization.

## Artifacts

- Windows: extract `artifacts/windows/file-hub-0.4.0-win32-x64.zip`, then run `FileHub.exe` with the whole folder retained.
- Android: `artifacts/android/file-hub-0.4.0-preview.apk`, version code 3. Same local development certificate as this machine's 0.3.0 build; the original historical 0.2.0 signing key differs. Do not uninstall an existing differently signed installation without reviewing its data/trust implications.

## Evidence and remaining native acceptance

The actual coordinator passed 32 assertions against synthetic files: baseline exclusion, stable writes, snapshot races, offline backoff, persistent retry identity, restart deduplication, pause during snapshot/ledger commit, cancellation, moved-out queue entries, source preservation, filename conflicts, revoked access and failed/corrupt journal handling. See `folder-watch-validation.json` and `scripts/verify-watch.mjs`. JVM source adapters are synthetic; this is not a real Android DocumentsProvider test.

The exact Android Java transport exchanged real TLS traffic with Windows and verified automatic watched-file delivery, duplicate-ID acknowledgement without a second file, changed-content rejection, normal approvals, QR pairing and bidirectional byte-exact transfers. Evidence: `java-interop-validation.json`. TypeScript suite: 21 passed; one pre-existing symlink test is blocked by Windows EPERM. Types/main/renderer production build and Android debug/release builds and lint passed (release lint: 0 errors, 27 warnings).

Windows renderer QA covered widths 360/768/1440 in light/dark themes, six zero-violation axe states, busy/success/error/cancelled settings actions, repeated success timer reset, persistent error dismissal and stable header height. Screenshots: `screenshots/auto-save-*.png`. These actual Electron renderer checks use synthetic IPC settings and picker cancellation, with real backend checks reported separately. See `auto-save-ui-validation.json`. The 0.4.0 portable package also passed all 1,161 file hashes and actual packaged two-endpoint transfer regression; see `packaged-0.4.0-validation.json`.

Android SAF grants, native folder picking, narrow-width/large-text overlays, Samsung/OEM lifecycle behavior, TalkBack and real folder-to-PC delivery still require native acceptance. No personal phone or files were accessed. Hardware acceleration is unavailable on the host, and the attempted isolated software emulator did not become available. The Android UI has compiled and linted, but is not claimed to have rendered native QA. QR camera and prior physical-LAN acceptance gaps also remain. Changed TypeScript/CSS/test/script files are formatted; the full repository formatter still flags pre-existing untouched files.
