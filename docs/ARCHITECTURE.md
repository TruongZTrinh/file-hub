# Architecture and security boundary

`React renderer → frozen preload methods → validated main-process handlers → FileService → filesystem`

`core.ts` owns pure filename planning, extension classification and relative-path constraints. `filesystem.ts` owns native authorization, bounded directory enumeration, streamed hashes, exclusive renames and the latest-batch journal. `main.ts` owns the native directory picker, sender validation, native confirmations, watch lifecycle and app storage. `contracts.ts` describes only implemented operations; arbitrary filesystem paths, shell commands and raw IPC are not exposed by the renderer bridge.

The custom secure `app://file-hub` origin serves only built renderer assets. Node integration is disabled; context isolation, renderer sandboxing and web security remain enabled. Permissions, new windows, webviews and navigation are denied. CSP permits local scripts/styles/images and denies network connections. IPC requests must originate from the main window's top frame. Native rename confirmation derives folder/count/filenames from the main process plan, not renderer descriptions. Renderer strings use React text rendering, not HTML injection.

The root is canonicalized after a native folder selection. Each operation rechecks its live root, canonical parent/source and regular-file status. Linked entries are skipped, destinations use exclusive link creation, and stale size/mtime snapshots fail conservatively. This protects against renderer-supplied traversal and common stale/conflict conditions. Node path checks are not an OS handle-based sandbox against a malicious same-user process replacing directories between checks; do not claim that stronger guarantee.

Metadata snapshots are written via temporary file plus rename in app userData. Root/index metadata can be restored, while cached hashes are invalidated after restart. Undo remains session-scoped even though journal information is persisted for diagnosis; crash-recovery UX is explicitly pending. No data is uploaded, no content is automatically deleted, and no transfer/command execution service is opened.

Windows recursive `fs.watch` debounces rescans while the app runs. Watcher errors/platform differences can require manual Rescan; background/closed-app watching is not implemented. Hashes are reused across unchanged metadata scans, but the user can run hashing again; same-size timestamp-preserving external edits cannot be inferred from metadata alone.

The Content Hub discovery engine is media/caption/library-specific; copying it into this generic authority/rename service would duplicate unrelated lifecycle assumptions. No protected preview was modified and no shared business engine was cloned. Revisit shared extraction when a second consumer genuinely requires an identical contract.
