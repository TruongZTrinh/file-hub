# File Hub — Complete Interaction Specification

**Product:** File Hub (Developed by TPT)  
**Platforms:** Android (360–412dp) & Windows Desktop (1280px+)  
**Themes:** Light & Dark (`DESIGN.md` semantic tokens)  
**Locales:** English (`en`) & Vietnamese (`vi`)  

---

## 1. Core Design Principles & Layout Stability
1. **Zero Header/Layout Shift:** Routine transfer progress updates (speed ticks, percentage increments, remaining time) update inside fixed-height slots (`min-h-[56px]`) using `tabular-nums` so headers and surrounding lists never jump.
2. **Bounded Filenames:** Long filenames truncate cleanly (`truncate`) while preserving file extension, type icon, and size metadata once per row.
3. **Explicit Trust Boundaries:** Accepting an incoming transfer only writes to the user-selected destination (`Device storage: Downloads` or `File Hub Library`). It never grants background filesystem or unrelated device access.
4. **Supported Controls Only:** Transfer UI only presents `Cancel` and `Retry failed` when the local-network session supports them—no fake pause/resume buttons if the underlying stream is non-resumable.

---

## 2. Interactive Element Matrix

| Screen / Surface | Element | Trigger | Action | Destination | Presentation | Expected Result | Dismissal / Nav | States |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Bottom Nav (Android)** | `Home`, `Files`, `History`, `Devices` | Tap | Switch primary destination | Respective root tab | In-place tab swap | Active indicator moves; scroll preserved | N/A (root tab) | Default, Active (`aria-current="page"`) |
| **Bottom Nav (Android)** | Central `Transfer` FAB | Tap | Open Quick Send staging | `Quick Send` | Modal sheet / Task Flow | Opens native-integrated picker & device target | Back button / Swipe down | Default, Active transfer badge dot |
| **Windows Sidebar** | Nav items (`Home`, `Devices`, `Files`, `History`, `Settings`) | Click | Switch workspace pane | Main content pane | In-place pane swap | Sidebar stays fixed (`240px`); active item highlighted | N/A | Default, Hover, Active |
| **Home** | Connection Status Pill | Tap / Click | Inspect local network & IP | Network Diagnostics sheet | Bottom sheet (Android) / Popover (Win) | Shows SSID, local IP (`192.168.1.42`), port `53317` | Tap outside / Close | `LAN Ready` (success), `Scanning` (amber), `Offline` (error) |
| **Home** | `Quick Send` Card | Tap / Click | Launch file & text staging | `Quick Send` | Task Flow | Opens media/file/folder/text picker | Back / Cancel | Default, Hover |
| **Home** | `Quick Receive` Toggle | Tap / Click | Toggle visibility on LAN | In-place state | Inline status toggle | Broadcasts mDNS presence (`Visible to nearby`) | Toggle off | `Visible` (primary), `Hidden` (neutral) |
| **Home** | Quick Text / URL Bar | Enter / Send icon | Send clipboard/URL snippet | Target device sheet or direct send | Inline + target picker | Sends UTF-8 text/URL immediately to selected device | Clears input on success | Empty, Typing, Sending, Sent toast, Error |
| **Home** | Nearby Device Row | Tap / Click | Start Quick Send pre-targeted to device | `Quick Send` (pre-selected) | Task Flow | Skips device selection step | Back | `Online`, `Trusted`, `Busy`, `Unavailable` |
| **Device Discovery** | `Scan again` | Tap / Click | Trigger mDNS + UDP broadcast | In-place list | Inline linear progress | Refreshes nearby Android & Windows peers | Auto-completes | `Scanning` (fixed-height bar), `Idle`, `No peers` |
| **Device Discovery** | `QR Pairing` | Tap / Click | Show/scan 6-digit pairing QR | QR Pairing dialog | Centered dialog | Displays ephemeral LAN key & camera scanner | `Close` / Esc | Generating, Active, Verified, Expired |
| **Device Discovery** | `Manual IP` | Tap / Click | Connect via IPv4 + Port | Manual Connect dialog | Centered dialog | Validates `192.168.x.x:53317` and pings peer | `Cancel` / Esc | Idle, Connecting, Reachable, Unreachable error |
| **Quick Send** | Category Tabs (`Photos`, `Videos`, `Docs`, `Files`, `Folder`, `Text`) | Tap / Click | Filter or open native picker | Native system picker / inline | Tab switch / System sheet | Launches Android Photo Picker / SAF or Windows Explorer | System cancel | Selected, Unselected |
| **Quick Send** | `Send N files` CTA | Tap / Click | Dispatch transfer request to peer | `Active Transfer` | Task Flow | Sends metadata manifest; awaits peer approval | `Cancel` aborts | Disabled (0 files), Ready, Waiting approval, Error |
| **Receive Request** | `Trust this device` Toggle | Toggle | Save peer fingerprint for receive-only auto-approval | Local trust store | Inline switch | Future transfers from this peer skip prompt (receive-only) | Persists | Off, On |
| **Receive Request** | `Accept N files` | Tap / Click | Begin receiving stream | `Active Transfer` | Sheet → Task Flow | Streams files to chosen destination with SHA-256 check | N/A | Ready, Starting |
| **Receive Request** | `Decline` | Tap / Click | Reject incoming manifest | Previous screen | Dismisses sheet | Sends HTTP 403 decline; deletes temp metadata | Immediate close | Default |
| **Active Transfer** | `Cancel transfer` | Tap / Click | Abort active stream | Confirmation / Cancelled state | Inline confirmation | Closes socket cleanly; removes partial `.tmp` files | `Done` | Active, Confirming, Cancelled |
| **Active Transfer** | `Retry failed` | Tap / Click | Re-queue only failed items | In-place queue | Inline update | Re-transfers failed files without re-sending completed ones | N/A | Available on partial failure |
| **Completion** | `Save to Downloads` vs `Save to Library` | Tap / Click | Commit files to target storage | System storage / Internal Library | Inline action | Clearly separates OS public storage from File Hub internal workspace | Toast confirmation | Ready, Saved (`Saved ✓`) |
| **Completion** | `Import into Content Hub` | Tap / Click | Hand off received media via intent/IPC | Content Hub app (external) | App switch / Share sheet | Passes verified local URIs to Content Hub for captioning | Returns to File Hub | Available when media verified, Unavailable if failed |
| **Transfer History** | Filter Pills (`All`, `Received`, `Sent`, `Failed`) | Tap | Filter transfer log | In-place list | Inline filter | Updates list immediately; preserves scroll | N/A | Selected (gradient pill), Unselected |
| **Transfer History** | `Delete` / `Clear log` | Tap | Remove log entry or clear history | Confirmation snackbar/dialog | Inline confirmation | Removes log entries only; underlying files remain on disk | `Undo` / Dismiss | Default, Confirming, Empty state |
| **File Library** | View Toggle (`List` / `Grid`) | Tap | Switch layout density | In-place view | Instant layout swap | Toggles between compact virtualizable rows and thumbnail grid | N/A | List active, Grid active |
| **File Library** | `More` (`more_vert`) | Tap | Open file contextual actions | Bottom sheet menu | Modal bottom sheet | Shows `Open with`, `Share`, `Save to device`, `Rename`, `Delete` | Tap outside / Swipe down | Default |
| **Advanced Tools** | Tool Row (`Batch rename`, `Extract`, `Duplicates`, `Rules`) | Tap | Launch dry-run preview sheet | Tool preview sheet | Task Flow / Sheet | Computes non-destructive preview before any file mutation | `Cancel` / Back | Ready, Previewing, Applied (with Undo) |
| **Settings** | `Theme` / `Language` | Tap | Switch Light/Dark or `en`/`vi` | Selection sheet | Bottom sheet | Applies theme polarity or Vietnamese/English strings immediately | Tap outside | Light, Dark, System; English, Tiếng Việt |
| **Settings** | `Reset pairing keys` | Tap | Revoke trusted device certificates | Destructive confirmation dialog | Centered dialog | Clears local trust store; requires re-pairing on next transfer | `Cancel` / Esc | Default, Confirming, Reset complete |

---

## 3. Localization Readiness (English & Vietnamese)

| Key | English (`en`) | Vietnamese (`vi`) |
| :--- | :--- | :--- |
| `nav.home` | Home | Trang chủ |
| `nav.files` | Files | Tệp tin |
| `nav.transfer` | Transfer | Truyền tệp |
| `nav.history` | History | Lịch sử |
| `nav.devices` | Devices | Thiết bị |
| `status.lan_ready` | LAN Ready | Sẵn sàng mạng LAN |
| `action.quick_send` | Quick Send | Gửi nhanh |
| `action.quick_receive` | Quick Receive | Nhận nhanh |
| `action.accept_files` | Accept {n} files | Nhận {n} tệp |
| `action.decline` | Decline | Từ chối |
| `action.save_downloads` | Save to Downloads | Lưu vào Tải xuống |
| `action.save_library` | Save to Library | Lưu vào Thư viện |
| `action.import_content_hub` | Import into Content Hub | Nhập vào Content Hub |
