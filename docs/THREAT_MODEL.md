# Threat model

[Español](./THREAT_MODEL.es.md)

This is a component sketch for QuietReplay 2.1.2. It is not a certification.

## Page MAIN world

A hostile page can forge, drop, or replay console, network, and error notes. Those notes stay marked untrusted and do not have integrity against a hostile page. The handshake key is delivered to MAIN and cannot stay secret there. Before injecting, QuietReplay checks that `__quietreplay_boot` is not already defined. If the page installed that hook first, QuietReplay does not hand over the key and coverage records `pageCaptureCompromised`. A page that wraps `Object.defineProperty` can still observe the hook: while the key passes through MAIN there is no integrity. The boot hook is non-configurable and runs once. Page notes use `dispatchEvent` from a clean `about:blank` realm when that iframe can be created. If that iframe cannot be created, coverage records that page capture was cut. A same-document reinjection keeps the live channel. A real document load gets a new channel and nonce. A sequence jump larger than 10,000 is rejected, so one huge `seq` cannot freeze later notes. If page notes or the heartbeat stop arriving, coverage records that the page capture was cut.

## Isolated bridge

Clicks and keys are recorded here. The page cannot read the capture token. With hiding on, an unknown field type is stored as `*`. A closed shadow host counts as a field. Closed shadow internals still cannot be named; the click is attributed to the host.

## Service worker and storage

Recovery checkpoints in IndexedDB `quietreplay` are redacted when hiding is on and expire by TTL. Screenshots live in `quietreplay-shots` and are merged back after a restart. The last ZIP in `quietreplay-export` expires by TTL; a row without `savedAt` is treated as expired. `retentionHours` does not delete a ZIP already in Downloads. If `storage.managed` cannot be read, the strictest policy is applied.

## Saved file

Optional hiding covers common secrets. Screenshots cover fields on the image; if covering fails, the screenshot is dropped. The video is never covered. `manifest.json` lists SHA-256 hashes of the files. **Review before sharing** reports what the open file contains. If policy sets `requireReviewBeforeShare`, Downloads waits until that review is saved, and the file that is downloaded is the reviewed copy.

## Out of scope

- A hostile page watching what the user types on that same page.
- Covering the tab video.
- Recording inside frames the extension cannot enter.
- Naming every control inside a closed shadow root.
- Capturing WebSocket frames. Server-sent events are noted without a body.
