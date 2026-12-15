# File Hub — User Flows & Navigation Architecture

**Product:** File Hub (Developed by TPT)  
**Scope:** Android Mobile (360–412dp) & Windows Desktop (1280px+)

---

## 1. Navigation Maps

### Android Mobile Navigation (Custom 5-Slot Bottom Bar)
- **Root Destinations:**
  1. **Home** (`Connected Workspace`) — Immediate send/receive, nearby & trusted devices, quick text share, active transfer bar, recent transfers.
  2. **Files** (`File Library`) — Compact virtualizable local workspace (Photos, Videos, Docs, Archives) + secondary Advanced File Tools.
  3. **Transfer** *(Central Primary Action FAB)* — Launches **Quick Send** staging flow from anywhere in the app.
  4. **History** (`Transfer History`) — Sent/received log with search, filters, retry, open, and non-destructive history deletion.
  5. **Devices** (`Device Discovery & Management`) — Live LAN discovery, QR pairing, manual IP fallback, trusted device rules.

### Windows Desktop Navigation (`240px` Fixed Sidebar)
- **Primary Action:** Top-pinned `Quick Send` button + drag-and-drop staging target.
- **Destinations:** `Home`, `Devices`, `Files`, `History`, `Settings`.
- **Utility Footer:** Local device identity (`Studio-Win11`), LAN IP (`192.168.1.18:53317`), and Theme toggle (Light/Dark).
- **Anchored Transfer Drawer:** Non-blocking active transfer progress pinned to bottom-right or collapsible side rail so desktop file browsing continues uninterrupted.

---

## 2. End-to-End Core User Flows

### Flow A: Immediate Local Send (Windows → Android → Content Hub)
1. **Stage Files (Windows):** User drags 3 product photos and 1 PDF brief onto the **Home** dropzone (or clicks `Quick Send`).
2. **Select Target:** User clicks `Minh's Pixel 8 Pro` (marked `Trusted · Online`).
3. **Receive Request (Android):** Compact **Receive Request** sheet appears on Android showing sender (`Studio-Win11`), thumbnails, `4 files · 64.8 MB`, and destination (`Device storage: Downloads` or `File Hub Library`).
4. **Accept & Stream:** User taps `Accept 4 files`. Both devices enter **Active Transfer**, displaying real-time speed (`142.8 MB/s`), per-file progress, and SHA-256 verification.
5. **Completion & Integration:** On **Transfer Completion**, user sees verified files, taps `Save to Downloads` (or `Save to Library`), and can tap `Import into Content Hub` to prepare captions and publish immediately—with zero cloud upload required.

### Flow B: Unpaired Device Discovery & Connection Fallback
1. User opens **Devices** (`Device Discovery`).
2. File Hub scans local Wi-Fi/LAN via mDNS without shifting layout height.
3. **Branch 1 (Found):** Unpaired device (`Lan-Surface-Pro`) appears with `Pair` action → **QR Pairing** or 6-digit PIN verification.
4. **Branch 2 (Different Subnet / Blocked mDNS):** Banner clearly explains `"No devices found on Office-5G. Ensure both devices share the same Wi-Fi or use Manual IP."` → User taps `Manual IP` or `QR Pairing` fallback.

### Flow C: Partial Failure & Recovery
1. During **Active Transfer**, 1 of 4 files fails due to brief Wi-Fi drop.
2. Completed files remain intact and verified (`SHA-256 ✓`).
3. **Transfer Completion** clearly separates `3 received` from `1 failed` and offers `Retry failed` to re-transfer only the missing item.
