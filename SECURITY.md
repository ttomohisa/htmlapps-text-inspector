# Security and privacy

Text Inspector is designed as a local-only browser utility.

- Runtime CSP uses `connect-src 'none'`.
- No analytics, telemetry, account, API, CDN, remote font, or external runtime dependency is used.
- The browser stores the shared draft in `localStorage`. After a failed save or conflicting edit, the tab may also keep the unsaved text and its previous saved version in `sessionStorage` for recovery on reload.
- Clearing site data can remove drafts. Closing the tab can discard its temporary copy.
- Clipboard write occurs only after the user presses Copy.

Browser storage is unsuitable for archiving sensitive or irreplaceable writing. Use Save .txt to keep an independent copy.
