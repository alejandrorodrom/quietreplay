# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

[Español](./CHANGELOG.es.md)

## [2.1.2] - 2027-01-01

### Added

- After a save, the popup shows the file name, that it is in Downloads, **Open in viewer**, and **Show in folder**. If hiding was off, it says to review the file before sharing
- If the tab closed and QuietReplay saved the file, the next popup visit offers **Discard**
- Recovery checkpoints in IndexedDB are redacted like the ZIP and expire after a day. If the browser restarts, leftover copies wait until you save them or discard them
- `report.json` uses schema `quietreplay/v2` and includes a machine-readable `coverage` object: when capture started and stopped, why it stopped, whether a size cap dropped notes or bodies, bridge intervals, denied site access, and whether the video is in the file. Files named `quietreplay/v1` still open
- The saved-files page shows those gaps on the step timeline
- While recording, the popup can leave the video out of the ZIP
- When hiding and video are both on, QuietReplay warns in the popup, in Settings, and when saving
- The first time you record, QuietReplay asks whether to hide passwords and private details
- After a save, QuietReplay says if the video stayed in the file, if hiding was off, and if the network list or Copy as curl may contain secrets
- If Chrome restarts the recorder, QuietReplay restores the notes it still has. The window says some notes may be missing, and the report says what
- After a browser restart, a recovered recording waits in the popup until you save it or choose **Discard**
- The viewer can open the file that was just saved, or tell you its name and folder if it cannot

### Changed

- Page-world notes still use a handshake, a per-message counter, and a channel name that does not include the key. A hostile page can still forge or drop those notes
- Settings can be locked by organization policy (`storage.managed`)
- Recording and screenshot covering also run in frames the extension can enter. Frames without access are named in the report
- The viewer has a **Review before sharing** screen. The report lists **What was not hidden**
- Hitting 8,000 notes keeps the latest notes. Hitting the saved-page-data limit drops older request and response bodies and keeps the notes. The popup says which limit was hit
- Recovery copies key late response bodies by request id, so hiding can cover the stored keys
- Page notes travel with a handshake. The page still cannot be trusted for network, console, or errors
- Cross-origin navigation is recorded as its own stop reason
- The saved-page-data limit counts request bodies and XHR response bodies as well as fetch response bodies
- The saved-files badge says the private-details filter was applied when the file was saved, and that hiding does not cover the video
- Keyboard shortcuts leave the video out of the ZIP when hiding is on
- The page can no longer read the capture token from `window`. Clicks and keys are recorded only in the isolated bridge. Network, console, and page errors are marked as coming from the page
- Timeline times use the moment recording started, including after a size cap
- Closing the tab saves the recording and the report says the tab was closed
- Video and the network list are on unless you turn them off
- Checkpoints are written at least every 1.5 seconds while notes keep arriving
- The first hiding question starts recording after the choice, and it appears only when no earlier setting exists
- **View a saved file** is a full-width button under Record
- The readable report keeps the real stop reason and notes a QuietReplay restart on its own line
- Timeline gaps use real times. Unknown lengths are omitted. Site names no longer end in `/*`

### Fixed

- With hiding on, keys typed inside a closed shadow root are stored as `*`, even when the host is a plain `div`
- Screenshots cover a closed shadow host when the inner fields cannot be read, and a screenshot that cannot be covered is left out of the ZIP
- Screenshots are kept in a separate IndexedDB store so a recovered ZIP can include them after the recorder restarts
- **Review before sharing** reports what the open file actually contains. A share copy is rewritten, and the status line says whether the video was left out
- If organization policy asks for a review before sharing, the ZIP stays out of Downloads until that review is saved
- If the organization policy cannot be read, QuietReplay uses the strictest settings and says so
- Page notes use a new channel after each injection. A huge sequence jump is rejected. If page notes stop arriving, the report says so
- With hiding on, SAML responses, spaced IBANs, short base64 JSON, CDATA JSON, and full-width keys are covered. A bare 11-digit id, a short SKU, and a 44-character hash stay visible
- With hiding on, keys typed inside shadow DOM and custom elements are stored as `*`, and `contenteditable` notes no longer keep the typed text
- Screenshots cover fields on the captured image. The page itself is not blurred, so recording no longer flickers
- The report again includes the page address, title, and browser details
- Restarting QuietReplay no longer claims that a size cap trimmed the start of the session
- Two tabs recording at once keep both recovery note copies
- With hiding on, recovery copies no longer keep raw tokens in IndexedDB body keys
- Console lines keep Basic and Bearer credentials fully covered
- The popup again warns that the network list and Copy as curl can include secrets when hiding is off, and shows every save notice
- A click from a few seconds before Chrome restarted QuietReplay is kept when the recovery copy still has it
- A recovery ZIP is kept if the download fails, and is marked when the video was lost
- The viewer no longer opens as an empty page after **Open in viewer**
- A busy page can no longer keep the recovery checkpoint from being written
- An old session no longer comes back after a browser restart because a tab id was reused
- The page cannot replace the capture channel after the first handshake. Page notes keep the untrusted mark
- Hiding covers Basic credentials in free text, XML bodies, credential headers, `credentials.value` JSON, URL-encoded query tokens, and `token:` in console lines
- With “Hide passwords and private details” on, letters typed in text areas and `contenteditable` fields are stored as `*`
- Form bodies (`application/x-www-form-urlencoded`) and `{name, value}` fields hide values of sensitive keys
- Console lines and failed requests hide secrets in URLs and in logged JSON objects
- Saved URLs hide `code`, `state`, `key`, `sig` and `signature`, hash tokens, URL passwords, and keep repeated query parameters
- Common API-key request headers such as `api-key` and `x-goog-api-key` are hidden
- Development dependencies flagged by `pnpm audit` are updated: `cross-spawn`, `ws`, `css-what`, `minimatch`, and `@isaacs/nonrecursive-glob-match`
- `htmlparser2` is overridden to 12 and `domutils` to 4.1.2, so the remaining `domutils` advisories from WXT’s HTML parser no longer apply
- Shortcut saves no longer put an uncovered video in the ZIP while hiding is on
- A slow request can keep its response body after later notes arrive
- Hiding covers base64 text bodies, multipart forms, `csrf` fields, JWTs in the URL path, `X-Signature` and `X-Otp`, and labeled Peru DNI and mobile numbers
- `report.json` coverage can be `null` when a file was assembled without a live session. A bodies cap is reported as dropped bodies, not as a trimmed start
- Settings no longer tells you to uncheck a box that lives only in the popup. Warning text uses a visible notice style. Timeline gaps show their time and length
- The last screenshot of **Stop and save** is taken while hiding can still cover fields, including frames and closed shadow roots
- Restarting QuietReplay no longer claims that a size cap or a missing screenshot trimmed the session
- If organization policy asks for a review before sharing, the copy that reaches Downloads is the reviewed copy, and **Save together** waits for that review
- A share copy rewrites the readable report and the file hashes. The status line lists what the copy contains
- After a browser restart, a recovered recording waits until you save it or discard it
- Screenshots cover password fields even when hiding is off. An unlabeled Peru RUC or Brazil CPF stays visible; labeled values are still covered
- A same-page `pushState` keeps console, network, and navigation notes
- Restarting QuietReplay while a file is saving no longer drops that session because an earlier download finished
- After a browser restart, a failed organization-policy read is retried, and a recovered file can be saved unless review is required
- If the page defined the capture boot hook first, QuietReplay does not hand over the note key and the report says so
- When hiding is on, a value next to a known document name is covered. The name list is in the privacy policy
- A reviewed copy is released only when it matches the held original. The share copy keeps the language of the original report
- Frames QuietReplay cannot enter are named with their frame id. **REC!** also appears when notes could not be saved

## [2.1.1] - 2026-11-26

### Added

- The saved-files page shows the QuietReplay logo next to the title

## [2.1.0] - 2026-11-26

### Added

- Page to open saved QuietReplay files on this computer, rename them, and save several recordings as one file (`quietreplay-bundle/v1`)

### Changed

- Popup, settings, and the saved-files page use everyday words, and the README describes every control on those screens
- The saved-files page shows the whole video. The screenshot strip is gone; the count stays under **At a glance**, and the pictures stay in the file

### Removed

- Screenshot strip on the saved-files page

## [2.0.0] - 2026-11-26

### Changed

- Recording keeps the whole session from **Record** to **Stop and save** (no timed buffer window)
- Popup, settings, and the Chrome description now use everyday language: the main action is **Record**
- Hiding passwords and private information stays off until you turn it on
- The readable report describes clicks in words, without page codes
- Report steps name the key that was pressed, and click labels use button text / input labels (aria-label, `<label>`, placeholder, field shells) without reading typed values
- Report JSON and Markdown include every step, error, and failed request (no caps)
- Capture keeps the full session: no event/screenshot/video/body/console size caps

### Removed

- Settings option for buffer duration (30s–5m)

## [1.0.0] - 2026-11-25

### Added

- Local Chrome MV3 bug-capture extension (start / stop / save) with circular buffer
- Console, errors, clicks, navigation, screenshots; video and network bodies on by default
- Popup shows clear recording / stopped state; capture survives reloads until stopped
- Network capture (fetch/XHR) and HAR 1.2; extension `chrome-extension://` traffic excluded
- Optional obfuscation (redaction + input blur), off by default
- Tab video via `tabCapture` + offscreen MediaRecorder
- Options page: buffer duration, network bodies, video, obfuscation, download folder, extra rules, language ES/EN
- ZIP export: `report.json`, `report.md`, `console.json`, `events.json`, `network.har`, screenshots, optional `video.webm`
- Zero-network CI check, unit tests, Playwright e2e
- Bilingual docs (EN/ES), SECURITY, CONTRIBUTING, PRIVACY, community templates

## [0.1.0] - 2026-11-25

### Added

- Initial scaffold and core capture pipeline (superseded by 1.0.0 in the same release train)
