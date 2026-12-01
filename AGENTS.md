# File Hub

Standalone authorized file automation, not arbitrary filesystem access. Preserve originals until a reviewed operation is explicitly confirmed. All paths must be checked against the selected real root immediately before IO. Reject symlinks/reparse traversal, stale plans, occupied destinations and Windows reserved filenames. Never overwrite originals. Renderer has no Node access; IPC must validate both sender and payload. Never expose arbitrary shell/IPC primitives. Tests mutate only synthetic temporary directories within this product.

Keep domain planning separate from filesystem/Electron/UI. No private file contents in logs or external services. Existing Content/Account previews are protected. Use actual rendered QA and meaningful conflict/path/race/undo tests, typecheck and production build. Document unsupported archive formats, transfer and platform gaps rather than fake controls.
