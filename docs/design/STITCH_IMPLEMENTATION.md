# File Hub Stitch implementation

Updated 2026-12-14. The authoritative references are `docs/design/stitch-export/`. The Android designs target the existing native Android client; the Windows workspace design targets the existing Electron app. Existing transfer, organizer, pairing, and storage services remain the source of truth.

## Checklist

- [x] Shared orange/amber design tokens, light/dark surfaces, native spacing, and 48dp Android action targets. The export contains no bundled font files, so native Android uses the platform sans-serif face; Windows keeps local/system fallbacks.
- [x] Android connected workspace with live network state, Quick Send, nearby/trusted peers, incoming review entry, and recent transfers.
- [x] Android five-slot navigation: Home, Files, Transfer, History, Devices, with Transfer emphasized.
- [x] Android Quick Send using existing SAF picker, selected-file staging, paired-device selection, text/URL and send actions.
- [x] Android active transfer progress, incoming request sheet, retry, cancellation, approval, and verified completion from the live engine.
- [x] Android File Library limited to saved receive URIs, with search, type filters, list/grid, incremental rows, Open with, and Share.
- [x] Android discovery, QR/manual pairing, trusted devices, and receive destination settings.
- [x] Android transfer history search, direction/status filters, and live progress refresh without rebuilding the list on each byte update.
- [x] Android settings for supported preferences and pairing reset, without unsupported language/device controls.
- [x] Windows transfer workspace palette and connected-workspace heading adapted to the export; existing organizer/actions remain intact.
- [ ] Responsive/mobile browser layout, keyboard/screen-reader access, and full-system-theme verification.
- [ ] Rendered Android and Windows screenshots compared against Stitch references. No usable emulator/ADB session was available in this environment, and source screenshots are not a substitute for device rendering.
- [ ] Full Android Gradle debug build, Windows production build, and targeted security/path/transfer checks.

## Progress evidence

- Native Android views now use the Stitch warm surface palette, compact five-slot navigation, bounded filenames, 48dp action targets, search/type filters, short content-height receive request sheet, and fixed-row progress updates.
- Files are discovered only from saved receive content URIs recorded by the transfer engine. The view offers incremental chunks of up to 40 rows and a 120-file metadata cap; opening and sharing use Android's chooser.
- Windows shared CSS now uses warm light/dark tokens, larger touch targets, and softer cards. The transfer workspace title follows the approved connected workspace hierarchy.
- `tsc --noEmit`: passed. Prettier check for changed desktop UI/CSS: passed.
- `vitest run`: 21/22 tests passed; the symlink-protection test could not create its synthetic symlink because Windows returned `EPERM` in the sandbox.
- A direct `javac` syntax compile of `MainActivity` against the Android 35 API and existing debug project classes passed. This does not replace a full Gradle Android build.
- ADB could not start because the environment attempted to create `\.android` outside the writable workspace. No emulator render or screenshot comparison was completed.
- No release APK/AAB or production deployment was built by this implementation pass.

## Known capability constraints

- Android does not currently expose a separately managed File Hub Library. The mobile Files view will only list verified receive URIs retained in transfer history; it will not scan arbitrary device folders or claim ownership of external files.
- Advanced rename/extract/rules tools are Windows organizer features. Do not add pretend Android controls for them.
- Android currently saves verified files directly to the user-selected SAF destination during receive. A post-transfer Save to Downloads/Save to Library choice is incompatible with this existing flow and needs a deliberate backend/storage design change.
- Import into Content Hub, physical camera/QR flows, performance under multi-gigabyte batches, and native platform pickers must be checked on an Android device/emulator; a web preview is not evidence for these.
