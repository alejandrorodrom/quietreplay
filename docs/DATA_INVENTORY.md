# Data inventory

[Español](./DATA_INVENTORY.es.md)

QuietReplay keeps data only on the computer. Nothing is sent to a QuietReplay server.

| Store | What | Lifetime |
|-------|------|----------|
| Downloads ZIP | Report, events, console, optional HAR, screenshots, optional video. Not encrypted unless you save a `.qrenc` copy | Until the user deletes the file |
| IndexedDB `quietreplay` / `sessions` | Recovery checkpoint while a tab is recording | Deleted on save, discard, or after retention (default 24 h) |
| IndexedDB `quietreplay-export` / `last` | Last saved ZIP for **Open in viewer** | Default 24 h, or `retentionHours` from organization policy. A row without `savedAt` is treated as expired. A ZIP already in Downloads is not deleted by this timer |
| IndexedDB `quietreplay-shots` / `shots` | Screenshots taken while a tab is recording. Not encrypted at rest | Deleted on save, discard, when the recovery copy expires, or by the same TTL when QuietReplay next starts or the popup asks for status |
| `chrome.storage.local` `quietreplay.settings` | User settings | Until the user changes them or uninstalls |
| `chrome.storage.managed` | Organization policy | Controlled by the administrator |
| `chrome.storage.session` armed + per-tab notes | In-session recovery if the service worker restarts | Cleared when the browser session ends |
| `chrome.storage.local` last-save notice | File name and folder shown in the popup | Until the next recording or Discard |

Page-world notes (console, errors, fetch, XHR) can contain whatever the page chose to log or send. Hiding, when on, covers common secret patterns. The video is the screen as seen.

When hiding is on, a value next to one of these document names, or stored under that field name, is covered: DNI, DNIe, NIE, NIF, CIF, TIE, cédula, CC, CI, DUI, DPI, CURP, INE, RG, documento de identidad, national ID, identity card, passport, pasaporte, passaporte, driver license, driving licence, licencia de conducir, CNH, RUC, RUT, RFC, NIT, CUIT, CUIL, CPF, CNPJ, SSN, SIN, TIN, EIN, ITIN, NINO, VAT, IVA, GST, TFN, PESEL, CNP, codice fiscale, BSN, HETU, PPS, Aadhaar, PAN, IBAN, SWIFT, BIC, CLABE, CCI, CBU, CVU, routing, ABA, sort code, account number, número de cuenta, NHS, NSS, IMSS, NUSS, seguro social, social security. A number with no label is not treated as a document from its length alone, except a valid IBAN, a card number, a punctuated CPF, and an 8-digit Peru DNI.

QuietReplay checks recovery expiry when it starts and when the popup asks for status. It does not use the `alarms` permission. IndexedDB copies and a standard ZIP are not encrypted at rest.
