# File Hub backlog

0.2.0 transfer milestone, 2026-12-03. See PREVIEW_0.2.0.md, VALIDATION_0.2.0.md and TRANSFER_PROTOCOL.md for current implementation/evidence. This supersedes the 0.1.0 transfer-missing paragraph; existing organizer behavior remains.

## Transfer acceptance and follow-ups

- Verify discovery and firewall behavior across two physical Windows/Android devices on ordinary Wi-Fi, hotspot and wired LANs. Manual IPv4 fallback is implemented; no IPv6/relay/Internet mode.
- Verify OEM Android battery/background restrictions, Android 8+ compatibility, notification behavior, TalkBack/keyboard, font scaling and long-running transfers. Emulator evidence does not replace this.
- Benchmark multi-GiB video/archive batches, quotas/full disks, lost Wi-Fi, provider errors and process death. Current streaming limits are not throughput evidence.
- Improve durable byte-range resume and ambiguous lost-acknowledgement recovery. Current retry skips acknowledged files within the session; complete files stay saved and existing names are never overwritten.
- Windows receive currently requires hard-link-capable storage such as local NTFS. Add a separately reviewed safe fallback before claiming FAT/exFAT/removable destinations.
- Full localization/resource extraction and history virtualization at the 100-job cap. Android uses native controls and system appearance; native assistive-technology acceptance remains.
- Owner production signing, installer/update policy and independent security review before public distribution.

## Organizer follow-ups

- Streamed archive extraction with traversal/symlink/entry/size/ratio bounds; RAR/7z only with justified dependencies/license review.
- Downloads rules through reviewed previews; durable crash-recovery journal and multiple undo batches.
- Watcher recovery, large-library performance and explicit rehash guidance after external edits.
- Content Hub handoff only through implemented, approved metadata contracts.

Do not expand to other ecosystem applications as part of this File Hub transfer milestone.
