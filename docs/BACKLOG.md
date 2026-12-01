# File Hub backlog

0.1.0 preview checkpoint, 2026-12-01.

Implemented: authorized root/index persistence, bounded streaming enumeration, recursive Windows watch/rescan, classification, candidate SHA-256 duplicate review, search/filters/selection, normalize/numbered previews, native explicit confirmation, cancellation and conservative latest-batch session undo. Seven tests, typechecks/build, live Electron workflow and six responsive/a11y states passed. Windows preview is local only.

## Next functional milestones

- Safe streamed ZIP extraction into a new exclusive destination with traversal, symlink, entry/size/ratio bounds and cancellation. Add RAR/7z only with justified dependencies/license review.
- User-defined Downloads organization rules using the same preview/conflict/journal service; preserve originals until approval.
- Crash-recoverable journal/history and multiple batches; inspect ambiguous partial operations instead of guessing rollback.
- Authenticated local pairing, explicit file/text transfer approval, integrity verification and transfer history; Windows/Android companion after protocol acceptance.
- Controlled Content Hub import handoff via implemented approved metadata contracts.

## Quality / limitations

- Hashing limit 500 MB/file, scan 10,000/depth12 and rendered 1,000-match limit are visible product bounds, not large-library benchmarks.
- Harden watcher recovery/error reporting, reconnect behavior and global limits on total hash work.
- Preserve cached index but invalidate hash evidence on restart; timestamp-preserving external edits still require explicit rehash.
- Improve exact-byte display for tiny files, narrow-window appearance access and full localization.
- Replace the provisional original folder mark with the approved suite when located; Windows executable resource customization/owner signing remains open.
- Verify personal-folder UX/removable filesystems, keyboard/screen readers, 200% scaling and interrupted/crash behavior manually.

Do not treat this narrow automation preview as the full File Hub/transfer scope completed. Continue Dev Hub/Prompt Hub independently while these later milestones remain queued.
