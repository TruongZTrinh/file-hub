# File Hub 0.1.0 design and acceptance

Audience: one person cleaning Downloads and preparing file batches. Primary workflow: connect a folder → inspect indexed files → select → preview normalized names → explicitly apply → inspect result/undo. An amber action accent, ink text and quiet neutral surfaces distinguish this utility from the other products. Use system typography, tabular byte counts, restrained boundaries and compact rows. A conventional folder tree would recreate a generic file manager; choose a work queue with a file table and operation inspector. No decorative dashboard metrics.

Semantic light/dark tokens, 44px labelled controls, keyboard-accessible selection, wrapping filter/action rows and a responsive stacked inspector. Show connected root, scan state and operation conflicts before actions. Empty/error/cancel states explain recovery. Show only indexed metadata and actual hashes/results. No content uploads or fake transfer/archive controls.

The inspected Content Hub discovery engine couples caption parsing/media grouping to its library and managed-copy lifecycle. File Hub's generic filesystem authority, hashing and rename journal have different invariants; do not copy the caption engine or alter its protected preview. Extract a genuinely common capability later only when both consumers need the same contract.

Preview acceptance: authorized persistent indexing and Windows folder watching, streamed candidate duplicate hashing, bounded scans/cancel, conflict/stale/symlink-safe normalize/numbered rename previews, explicit confirmation and conservative undo; isolation/IPC security tests and actual Electron rendered QA. ZIP/RAR/7z, authenticated transfer/Android companion, richer rules and crash-recovery UI remain later milestones. Keep that distinction explicit.

Four UI skills guide this implementation; use the installed references, local Web Interface Guidelines and actual captures for self-review. No approved File Hub icon asset was found in the inspected existing products; use a provisional original folder mark until owner brand review.

Runtime references: [Electron security checklist](https://www.electronjs.org/docs/latest/tutorial/security), [restricted IPC](https://www.electronjs.org/docs/latest/tutorial/ipc). Local-only preview; no publishing.
