# Security Policy

## Supported versions

Only the latest release receives fixes.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Use GitHub's
[private vulnerability reporting](../../security/advisories/new) ("Report a vulnerability" on the Security tab) for this repository.
You can expect a first reply within 7 days.

## Scope notes

- The extension makes no network requests and stores data only in `chrome.storage.local` ([PRIVACY.md](PRIVACY.md)).
- Its content script runs on all `http`/`https` pages to show your notes; issues that let a web page read or change your stored notes, or let stored/imported data execute script, are in scope.
- Bundled third-party libraries: Papa Parse 5.0.2 and SheetJS CE 0.20.3 ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
