# Architecture

[Español](./ARCHITECTURE.es.md)

QuietReplay is a Manifest V3 Chromium extension that records user activity on
a normal web page and writes a local ZIP (HAR and video are on by default).
Nothing is uploaded to QuietReplay servers.

## High-level components

```text
┌─────────────┐     messages      ┌──────────────────┐
│ Popup /     │ ◄───────────────► │ Background       │
│ Options UI  │                   │ (service worker) │
└─────────────┘                   └────────┬─────────┘
                                           │
                    ┌──────────────────────┼──────────────────────┐
                    ▼                      ▼                      ▼
             ┌────────────┐         ┌────────────┐         ┌────────────┐
             │ Bridge /   │         │ Offscreen  │         │ Downloads  │
             │ content    │         │ (video)    │         │ (ZIP file) │
             └────────────┘         └────────────┘         └────────────┘
                    │
                    ▼
             Page DOM events, console, network notes
```

| Piece | Role |
|-------|------|
| **Background** (`entrypoints/background.ts`) | Session state, arm/stop, assemble package, permissions, toolbar badge |
| **Bridge** (`entrypoints/bridge.ts`) | Page-side capture hooks; talks to background |
| **Popup / Options** | User controls, settings, language |
| **Viewer** | Local UI to open a saved package |
| **Offscreen document** | Tab video capture via `tabCapture` (on unless turned off) |
| **`lib/*`** | Pure helpers: HAR, ZIP, redact, settings, selectors, buffers |

## Data flow

1. User presses **Record** → background arms the active tab and injects/enables bridge.
2. Bridge observes page interactions; background buffers structured events.
3. Tab video, on unless turned off, runs in an offscreen document.
4. **Stop and save** → build HAR/report ZIP in memory → `downloads` API writes to disk.
5. Closing the tab saves an in-progress recording; reload does not stop it. If the service worker restarts, notes are restored from IndexedDB.

## Trust boundaries

| Boundary | Trust |
|----------|-------|
| Extension process ↔ web page | Page is untrusted; bridge must not exfiltrate; CSP `connect-src 'none'` |
| Extension ↔ disk | User-controlled Downloads folder |
| Extension ↔ network | **None** for QuietReplay backends; page may still make its own requests |
| Settings storage | `chrome.storage.local` for the user; `chrome.storage.managed` for organization policy, which wins |
| MAIN world | Untrusted. Console, errors, fetch and XHR notes can be forged. The HMAC key cannot stay secret in MAIN |
| Isolated bridge | Clicks, keys, and the first `env` note. The page cannot read the capture token |
| `chrome.storage.session` | Per-tab note mirror for service-worker restarts. No request bodies |
| IndexedDB `quietreplay` | Recovery checkpoints, redacted when hiding is on, expired by TTL |
| IndexedDB `quietreplay-export` | Last saved ZIP for **Open in viewer**, expired by TTL |
| IndexedDB `quietreplay-shots` | Screenshots for the active recording, merged back after a service-worker restart |

## Build

- Tooling: [WXT](https://wxt.dev/) + TypeScript + pnpm.
- Production artifact: Chrome MV3 directory / ZIP from `pnpm run zip`.
- CI: lint, typecheck, unit tests, no-network check, Playwright e2e.
