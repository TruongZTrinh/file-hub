# File Hub

An independent, local Windows workbench for authorized folder indexing, content duplicate review and previewed batch renaming. Developed by TPT.

**0.1.0 local preview.** Connect a folder, search/filter indexed files, compare same-size candidates with streamed SHA-256, select files, preview normalization or numbered names, then confirm the actual batch in the native dialog. Cancel preserves your selection. Undo restores the latest batch only when the metadata/path checks still allow it.

## Windows preview

Run `artifacts/windows/file-hub-0.1.0-win32-x64/FileHub.exe`. Keep the entire folder together; it includes Electron and the built app. Node/pnpm and a development server are not required for normal preview use. See [artifact receipt](docs/windows-preview.json), [validation](docs/VALIDATION.md) and [limitations](docs/BACKLOG.md). No owner Authenticode signature or public distribution is claimed.

## Development

Node 22.12+, pnpm 10.23.0, Windows x64:

```powershell
pnpm.cmd install --frozen-lockfile
pnpm.cmd exec install-electron
pnpm.cmd typecheck
pnpm.cmd test
pnpm.cmd build
pnpm.cmd start
```

Electron 45.5.0 uses the included `install-electron` CLI to obtain its runtime in this environment. Run `node scripts/verify-electron.mjs` for actual Electron workflow/isolation/responsive tests using synthetic fixtures. Package a new versioned directory with `pnpm.cmd package:preview`; the script refuses an existing artifact directory.

## Boundaries

All operations stay in the explicitly connected real folder. Hidden/system/dependency folders and linked entries are skipped. Scans stop at 10,000 files/depth 12; lists show at most 1,000 matches until filters narrow them. Duplicate hashing considers same-size candidates up to 500 MB each. SHA-256 matches are observations, never a deletion instruction. Cached metadata is local and unencrypted; file contents are not copied into the index or uploaded. Rehash after changes; external processes can change files between checks.

Renames use exclusive hard-link creation followed by unlink only after explicit confirmation. An existing destination is never replaced. Filesystems without hard-link support will safely fail the affected rename. Undo is limited to the current session/latest batch and checks size/mtime and occupied paths; it is not a durable backup or a complete crash-recovery system. A crash between filesystem mutation and journal persistence may require manual filename recovery. Original bytes remain at the linked target.

ZIP/RAR/7z extraction, Downloads rules, LAN pairing/transfer, Android companion and cross-product import are remaining milestones. No fake controls represent those features. Linux/macOS and real personal-folder acceptance are not verified. Both web-like screenshots and desktop operations come from the actual Electron application; there is no hosted website.

Sources/architecture: [design](docs/DESIGN.md), [architecture/security](docs/ARCHITECTURE.md), [backlog](docs/BACKLOG.md). Application source has no public redistribution license selected; dependency/runtime notices are retained in the local preview. No repository or release was published.
