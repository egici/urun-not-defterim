# End-to-end tests

`run_test.py` loads the extension into Playwright's Chromium (headless) and checks it like a user would:

1. Installs the **original release** (the repository's root commit, 2.8), seeds old-format data, then upgrades the same extension in place to the **working tree** (2.9) and checks the data migration (old base64 keys moved to the legacy bucket, backup kept, ASIN and lower-case keys untouched, idempotent, unique ids for records from different old keys, one-time fix of already-migrated duplicate ids without data loss).
2. Page keys: Amazon marketplaces (`amazon.ca`, `.com`, `.com.tr`, `.co.uk`, `smile.`…) and Keepa get the ASIN key; any other site – even with a `/dp/<ASIN>` URL – gets its own `url:` key.
3. On-page panel: notes of site A never appear on site B, the badge shows no note text, notes are rendered as text (no HTML/script), and page scripts cannot read the closed shadow root.
4. CSV export (full note text, formula-injection guard, leading `'` escaped) and import (duplicate ASINs, `.xlsx` via SheetJS, byte-exact round trip of an exported file incl. `'=ABC`, `=ABC`, `'normal`; other files keep a leading `'`).
5. Storage errors (simulated quota error): the popup shows an error, nothing is reported as saved.
6. Delete buttons ask for confirmation exactly once and remove only the clicked record even if ids are duplicated; deleting an old alarm record keeps the page's current alarm (popup and service-worker path, with and without stored `recordId`); a fired one-time alarm stays in the alarm history; alarm ids are escaped in HTML attributes.

The tests run a local HTTP server on `127.0.0.1` and serve `https://www.amazon.com.tr/…` from a Playwright route – **no request leaves your computer**.

## Run

Requirements: Python 3.9+, `git`, and:

```
pip install playwright openpyxl
python -m playwright install chromium
```

From the repository root:

```
python tests/run_test.py
```

The last line prints `SUMMARY <passed> / <total>`; the exit code is non-zero if any check fails.

Optional environment variables:

| Variable | Meaning |
|---|---|
| `UND_TEST_WORKDIR` | Folder for the temporary extension copy, browser profile and artifacts (default: a new temp folder). |
| `CHROMIUM_PATH` | Use this Chromium binary instead of Playwright's bundled one. Branded Google Chrome does not allow `--load-extension`; use Chromium. |
| `UND_OLD_REF` | Git ref of the "old" version to upgrade from (default: the root commit). |

The `tests/` folder is excluded from the store package (`.gitattributes` `export-ignore`).
