---
name: "File Hub — Design System"
description: "Signature warm orange and amber cross-device transfer workspace with refined charcoal and neutral surfaces for Android and Windows."
---

## Overview

File Hub (developed by TPT) is an intelligent cross-device file productivity workspace built for effortless, zero-friction local-network transfers between Android phones, Windows laptops, and desktop computers. The visual language balances **industrial precision** with **approachable warmth**: crisp tonal layering, compact high-signal device and file rows, and a signature warm orange and amber brand accent that draws immediate focus to active transfer controls without visual clutter.

- **Brand Personality:** Fast, dependable, quiet, and deliberate.
- **Design Style:** Modern utilitarian productivity workspace — inspired by Raycast's command-speed clarity, Linear's crisp status hierarchy, and LocalSend/PairDrop's immediate local-network discovery.
- **Polarity:** Full first-class **Light** and **Dark** themes. Light mode uses warm alabaster surfaces (`#FFF8F5` / `#FFFFFF`) for daylight clarity; Dark mode uses refined warm charcoal (`#161311` / `#1E1B19`) to avoid pure-black halation.

## Colors

The color system pairs a high-energy **Warm Orange** primary (`#9F3D00` light / `#FFB596` dark) and **Amber** secondary (`#8E4F00` light / `#FFB877` dark) with warm neutral charcoal and stone surfaces. Semantic status colors (`success`, `warning`, `error`, `tertiary` for info/network) are reserved strictly for transfer states, connection health, and integrity verification—never for decoration.

```yaml
colors:
  brand-orange: "#E85D04"
  brand-amber: "#F48C06"
  light:
    primary: "#9F3D00"
    on-primary: "#FFFFFF"
    primary-container: "#C74E00"
    on-primary-container: "#FFFBFF"
    secondary: "#8E4F00"
    on-secondary: "#FFFFFF"
    secondary-container: "#FE9415"
    on-secondary-container: "#3B1E00"
    tertiary: "#005CAD"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#D5E3FF"
    on-tertiary-container: "#001C3B"
    success: "#146C2E"
    on-success: "#FFFFFF"
    success-container: "#C4EED0"
    on-success-container: "#072711"
    warning: "#8A4F00"
    on-warning: "#FFFFFF"
    warning-container: "#FFDCC1"
    on-warning-container: "#2E1600"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#410002"
    background: "#FFF8F5"
    on-background: "#1E1B19"
    surface: "#FFF8F5"
    surface-dim: "#E0D8D5"
    surface-bright: "#FFF8F5"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#FAF2EE"
    surface-container: "#F4ECE8"
    surface-container-high: "#EEE7E3"
    surface-container-highest: "#E9E1DD"
    on-surface: "#1E1B19"
    surface-variant: "#FFDBCD"
    on-surface-variant: "#594137"
    outline: "#8D7165"
    outline-variant: "#E1BFB2"
    inverse-surface: "#33302D"
    inverse-on-surface: "#F7EFEB"
    inverse-primary: "#FFB596"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#FFB596"
    on-primary: "#581E00"
    primary-container: "#F26411"
    on-primary-container: "#2A0B00"
    secondary: "#FFB877"
    on-secondary: "#4B2700"
    secondary-container: "#F18900"
    on-secondary-container: "#2E1600"
    tertiary: "#A6C8FF"
    on-tertiary: "#003060"
    tertiary-container: "#004787"
    on-tertiary-container: "#D5E3FF"
    success: "#6DD58C"
    on-success: "#0A3818"
    success-container: "#0F5223"
    on-success-container: "#C4EED0"
    warning: "#FFB877"
    on-warning: "#4B2700"
    warning-container: "#6C3A00"
    on-warning-container: "#FFDCC1"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#161311"
    on-background: "#E9E1DD"
    surface: "#161311"
    surface-dim: "#161311"
    surface-bright: "#3C3836"
    surface-container-lowest: "#100E0C"
    surface-container-low: "#1E1B19"
    surface-container: "#221F1D"
    surface-container-high: "#2D2927"
    surface-container-highest: "#383432"
    on-surface: "#E9E1DD"
    surface-variant: "#594137"
    on-surface-variant: "#E1BFB2"
    outline: "#A98A7E"
    outline-variant: "#4A3A33"
    inverse-surface: "#E9E1DD"
    inverse-on-surface: "#33302D"
    inverse-primary: "#A33E00"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

File Hub pairs **Plus Jakarta Sans** for crisp, modern geometric headings with **Be Vietnam Pro** for high-legibility UI copy, compact rows, and native Vietnamese diacritic support, and **JetBrains Mono** for transfer speeds, file sizes, SHA-256 hashes, IP/port addresses, and pairing codes. Numeric figures in transfer progress, sizes, and timestamps always use `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.6px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  title-lg:
    fontFamily: "Be Vietnam Pro"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Be Vietnam Pro"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Be Vietnam Pro"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Be Vietnam Pro"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Be Vietnam Pro"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  label-md:
    fontFamily: "Be Vietnam Pro"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Be Vietnam Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 15px
    letterSpacing: 0.1px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

File Hub adapts purposefully between **Android Mobile (360–412dp)** and **Windows Desktop (1280px+)**:

- **Android Mobile:** Single-column fluid layout with `16px` horizontal page margins, `16px`–`20px` section rhythm, and a **floating pill bottom navigation dock** hovering `16px` above the bottom edge featuring **Home**, **Files**, a central elevated gradient **Transfer** action, **History**, and **Devices**. Routine transfer status updates never shift header height or surrounding content.
- **Windows Desktop:** A fixed `240px` left navigation sidebar paired with a fluid multi-pane workspace (`max-w-7xl`), supporting drag-and-drop file staging, side-by-side device discovery, and an anchored active-transfer dock.
- **Compact Density:** Device and file rows use compact `52px`–`56px` heights with tonal separation rather than repetitive borders, keeping filenames bounded (`truncate`) and metadata shown once.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 16px
```

## Elevation & Depth

File Hub replaces repetitive 1px borders with **Tonal Surface Layering**, **Purposeful Soft Shadows**, and **Selective Warm Gradients**:
- **Tonal Layering:** Group content by stepping between `surface`, `surface-container-low`, and `surface-container-lowest` (light) or `surface-container` (dark), using soft ambient shadows (`shadow-sm` / `shadow-md`) instead of hard strokes.
- **Selective Gradients:** A signature warm orange-to-amber gradient (`from-brand-orange to-brand-amber`) is reserved strictly for the primary **Quick Send** hero card, the **Floating Transfer Action**, and active progress indicators.
- **Floating Navigation & Sheets:** The mobile bottom dock and incoming receive sheets float with warm-tinted elevation (`shadow-xl`) so primary transfer controls stand out effortlessly.

## Shapes

Corner radii are refined and tactile—soft squircles (`rounded-lg` / `rounded-xl`) for cards, floating docks, and action sheets, paired with pill-shaped (`rounded-full`) filter chips, status badges, and primary action buttons.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 16px
  lg: 20px
  xl: 28px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, purposeful, and never decorative. Interactive feedback (tapping a device, toggling selection, starting a transfer) responds in `120ms`. Bottom sheets and receive-request modals decelerate smoothly on entry (`240ms`) and accelerate on dismissal (`160ms`). Active transfer progress bars animate smoothly without triggering layout shifts, and `prefers-reduced-motion` disables non-essential transitions.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.05, 0.7, 0.1, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 0.8, 0.15)
```

## Voice & Content Strategy

- **Tone of Voice:** Clear, calm, and action-oriented. Never use marketing buzzwords ("Seamlessly", "Elevate", "Magic").
- **Capitalisation:** Sentence case for headings, labels, list items, and buttons (e.g., `Send 4 files`, `Accept to Downloads`, `Trust this device`). Proper nouns and acronyms (`File Hub`, `TPT`, `Wi-Fi`, `LAN`, `QR`, `SHA-256`) keep standard casing.
- **Terminology:** Use consistent terms across Android and Windows: `Nearby devices`, `Trusted devices`, `Quick Send`, `Receive request`, `Active transfer`, `File Library` (internal) vs. `Device storage` (system Downloads/Pictures/Documents).
- **Action Labels:** Use specific verb-object labels (`Send to Pixel 8`, `Save to Downloads`, `Open containing folder`, `Retry failed`) rather than generic `OK` or `Submit`.
- **Localization Readiness:** Designed for **English** and **Vietnamese** (`Tiếng Việt`) with flexible label widths that accommodate ~25% longer Vietnamese strings without wrapping or clipping.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **List** → `@components/list.html` — `list-single`, `list-two-line`, `list-leading-icon`, `list-trailing-action`, `list-interactive`, `list-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
