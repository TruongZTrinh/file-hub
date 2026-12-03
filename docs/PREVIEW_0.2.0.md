# File Hub 0.2.0 transfer preview

## Open

- Windows: artifacts/windows/file-hub-0.2.0-win32-x64/FileHub.exe. Keep the entire folder together; no Node or development server is needed.
- Android: artifacts/android/file-hub-0.2.0-preview.apk. Android 8.0/API 26 or later; universal Java APK, no native ABI restriction. Uses the development signing certificate, not an owner production key.

The older Windows 0.1.0 folder is preserved. No public release or installer publication is authorized.

## First transfer

1. Open File Hub on both devices on the same private Wi-Fi or wired LAN. Enable transfers. On Windows, allow the private-network firewall prompt if shown.
2. Discover the other device, or enter its displayed IPv4 address:port. Click Pair. Compare all three code groups on both screens and confirm only if they match.
3. On the receiving device, choose a receive folder. Android opens the system folder picker and requests access only to that folder; use a subfolder of Documents if Android disallows a storage root.
4. Send files or text from the paired device. Review and accept the incoming request. A completed file is acknowledged only after SHA-256 verification.
5. On Android, choose files with the system picker or use another app's Share menu and select File Hub, then choose the paired recipient and send. Text and links are also accepted by the share target.

Keep both apps open during preview transfers. Android runs a visible foreground service and offers a Turn off action in its notification. It does not automatically restart at boot. On Windows, opening the same profile again focuses the existing instance.

## Limits and recovery

Up to 100 files, 8 GiB each, 20 GiB per batch; text up to 32 KiB. These are enforced bounds, not benchmark claims. Android needs space for private staging/source snapshots and the final SAF document. Picked/shared files are copied into private temporary cache first. Choosing photos, videos, archives and arbitrary files preserves their bytes; no conversion or compression is performed.

Existing receive filenames are never overwritten. Rename the source or choose another receive folder after a conflict. Completed files from an interrupted batch are kept. Retry repeats the unacknowledged files from the current session; select sources again after restarting. There is no byte-range resume. Use a local NTFS receive folder on Windows; removable filesystems without hard-link support fail safely.

Transfer history is local metadata. Text bodies are not retained on disk, and received text is copied only when requested. Clearing app data/uninstalling removes trust and requires pairing again; Android documents saved through SAF remain in the chosen folder. Android backup is disabled to avoid restoring metadata without its Keystore identity.

The Connected files and Verified duplicates sections retain the existing authorized organizer workflow. Advanced archives/rules/automation remain outside this transfer milestone.
