# Privacy Policy

QuietReplay does not collect, send, or sell your data.

[Español](./PRIVACY.es.md)

## What it does

- It runs inside Chrome, on your computer.
- It records a page only after you press **Record**.
- It saves a file to your Downloads folder.
- The first time you record, it asks whether to hide passwords and private text in the saved file, and blur fields in screenshots. That option stays off until you turn it on. The video is the screen as you saw it. You can leave the video out of the saved file.
- If a recording hits a size limit, QuietReplay keeps the latest notes, or drops older request bodies when that is the limit that was hit. The saved report says that this happened.
- If hiding is off, the saved network list and Copy as curl may contain Authorization headers, cookies, and API keys.
- While a tab is recording, QuietReplay keeps a recovery copy of the notes in IndexedDB in this browser so they can be restored if Chrome restarts the recorder. That copy uses the same hiding as the saved file when hiding is on, including request addresses used to match late response bodies. It is deleted when you save, discard, or close the recording, and when it is a day old. If the browser starts again, QuietReplay keeps that copy until you save it to Downloads or discard it, then deletes the recovery copy. It is not uploaded.
- Network, console, and page-error notes come from the page. A hostile page can forge those notes, drop them, or replay them. The handshake and the per-message counter raise the bar; they do not make page-world notes trustworthy against a hostile page. Clicks and keys are recorded in the isolated bridge.
- After a save, QuietReplay keeps the last ZIP in IndexedDB (`quietreplay-export`) so **Open in viewer** can open it. That copy expires after a day, or sooner if the organization set a shorter retention. A ZIP already in Downloads stays until you delete it. If organization policy asks for a review before sharing, the ZIP is held in this store until you save the review. If policy turns recovery copies off, the last ZIP is not kept after that review. It is not uploaded.
- While a tab is recording, screenshots are also kept in IndexedDB (`quietreplay-shots`) so they can be put back if Chrome restarts the recorder. They are not encrypted at rest. They are deleted when the recording is saved or discarded, and they follow the same retention timer as the recovery copy.
- Screenshots cover password fields even when hiding is off. When hiding is on, text fields are covered too. A closed shadow host is covered when the fields inside cannot be read. If covering fails, that screenshot is left out. Visible text that is not in a field, iframes the extension cannot enter, and the video can still show what was on the screen.
- An unlabeled Peru RUC or an unlabeled 11-digit Brazil CPF stays visible. The same numbers next to their labels are covered when hiding is on.
- When hiding is on, QuietReplay covers a value that sits next to a known document name, or that is stored under that field name. The names are: DNI, DNIe, NIE, NIF, CIF, TIE, cédula, CC, CI, DUI, DPI, CURP, INE, RG, documento de identidad, national ID, identity card, passport, pasaporte, passaporte, driver license, driving licence, licencia de conducir, CNH, RUC, RUT, RFC, NIT, CUIT, CUIL, CPF, CNPJ, SSN, SIN, TIN, EIN, ITIN, NINO, VAT, IVA, GST, TFN, PESEL, CNP, codice fiscale, BSN, HETU, PPS, Aadhaar, PAN, IBAN, SWIFT, BIC, CLABE, CCI, CBU, CVU, routing, ABA, sort code, account number, número de cuenta, NHS, NSS, IMSS, NUSS, seguro social, and social security. A bare number is not guessed from its length, except for the format checks already listed (valid IBAN, card number, punctuated CPF, and an 8-digit Peru DNI).
- If organization policy cannot be read, QuietReplay waits up to 5 seconds on startup and 2 seconds later, retries, and then uses the strictest settings: hiding forced on, video off, network bodies off, recovery copies off, and review before sharing on.
- After a browser restart, leftover recovery copies wait in the popup until you save them or choose **Discard**.

## What it does not do

- It does not ask for an account.
- It sends nothing online: no statistics and no crash reports.
- A click is saved as the name of the button or link, not as the text inside a box.
- Each key you press is noted. In a password box the note is `*`. In other boxes it is the key itself, unless you turned on **Hide passwords and private details**, which also uses `*` for letters typed in text boxes.
- That option is off until you choose. It covers common private text in the file and blurs fields in screenshots. The video is the screen as you saw it.
- Your settings stay in this browser. They are not copied to your Google account.

## Permissions

Chrome lets QuietReplay work on the tab you are viewing, save the file, remember your settings, and record that tab’s video. When you press Record it may ask for access to that site so the recording continues if you reload the page. Chrome 116 or newer is required.

## Contact

Questions: write on the project page. For security reports, use [SECURITY.md](./SECURITY.md).
