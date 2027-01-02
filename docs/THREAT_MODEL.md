# Threat model

[Español](./THREAT_MODEL.es.md)

This is a STRIDE sketch for QuietReplay 2.1.2. It is not a certification.

| STRIDE | Example | Mitigation |
|--------|---------|------------|
| Spoofing | A hostile page forges console, network, or error notes | Isolated world records clicks and keys. Page-world notes are marked untrusted. Handshake, HMAC, and a per-message counter. MAIN cannot keep the key secret. |
| Tampering | The page drops or replays `qr-*` events | Replay counter. Isolated capture still runs if MAIN is hostile. Document that page-world notes are not trustworthy against a hostile page. |
| Repudiation | A shared ZIP is edited after save | `manifest.json` in the ZIP lists SHA-256 hashes of the files. |
| Information disclosure | Secrets in the ZIP, screenshots, video, or recovery copy | Optional hiding. Screenshot regions covered on the image. Recovery copies redacted. Last ZIP in IndexedDB expires. Video is never covered. |
| Denial of service | A busy page fills the note buffer | Caps keep the latest notes or drop older bodies. Coverage records the gap. |
| Elevation of privilege | The page reads extension storage | Content scripts do not expose `chrome.storage` to MAIN. Tokens stay in the isolated world and the service worker. |

## Out of scope

- A hostile page watching what the user types on that same page.
- Covering the tab video.
- Recording inside frames the extension cannot enter.
- Closed shadow DOM internals (clicks are attributed to the host).
