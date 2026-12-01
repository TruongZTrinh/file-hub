# File Hub 0.1.0 verification — 2026-12-01

Local self-review, not a security/accessibility certification or personal-data acceptance.

- 7 Vitest tests passed: traversal/device-name normalization, persistent metadata and hash invalidation, candidate hashes, preview/apply/undo, occupied destinations, stale sources, changed undo targets, directory junction escape and case-insensitive conflicts.
- Strict TypeScript and compiled main/production Vite renderer build passed.
- Actual Electron workflow passed: native selected fixture folder → scan → SHA-256 duplicates → preview → cancel confirmation → apply → undo → rescan. Renderer `require`/`process` unavailable; actual preferences verify nodeIntegration false, contextIsolation true and sandbox true.
- Six actual renderer states at 360/768/1440 px, light/dark: no horizontal overflow or detected WCAG-tagged axe violations. See [structured evidence](electron-validation.json) and `electron-qa-accepted.log`. Axe uses its installed `setLegacyMode()` because Electron does not support the wrapper's extra browser-page creation; production isolation/CSP were not weakened.
- Windows runtime packaging completed: [receipt](windows-preview.json). The runnable directory includes its Electron runtime and built assets. Source Electron execution was verified; the copied executable's normal personal-folder workflow is left for owner acceptance.
- Actual screenshots were inspected: [desktop light](screenshots/files-light-1440.png), [phone-width dark](screenshots/files-dark-360.png), [tablet dark](screenshots/files-dark-768.png). All visible files are synthetic test data.

## Discovered and fixed

Top-level await on app readiness interfered with the Playwright startup hook; startup now attaches a non-blocking readiness callback and explicitly creates its isolated QA data directory. The first axe strategy attempted an unsupported new page; changed to the correct installed single-page API. A real cancellation race exposed selection clearing after a native dialog was cancelled; cancellation is now a typed result preserving selection/preview. Native confirmation includes authoritative root/count/filenames. Directory enumeration was changed to streaming `opendir` to bound large-directory memory.

## Not verified / limits

Owner personal folders, very large histories/file sets, removable filesystems, OS sleep/watch recovery, cross-platform binaries, crash recovery, production signing and complete manual accessibility remain pending. No archive extraction, LAN/device transfer or Android companion is claimed. Races against a malicious same-user filesystem process are outside the current path-check guarantee. Small sizes are rounded in the current kilobyte display; exact bytes remain in the index. Narrow-window appearance switching currently requires widening the window to reveal the rail control.

No real user files were renamed or deleted during automation. Temporary cleanup checks keep test removal within this product's `.test-tmp` directory. No repository, package or workspace contents were publicly published.
