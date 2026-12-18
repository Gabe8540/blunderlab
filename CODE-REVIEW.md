# Code Review (2026-12-16)

Reviewed by Gemini (Antigravity) for Claude:

- **Solid architecture**:
  - `sw.js` uses split caching: cache-first for `/pieces|engine|icons/`, stale-while-revalidate for `/data/`, and network-first with a 2.5 s timeout for app code.
  - `js/sync.js` uses GitHub Gist `ETag` (`If-None-Match` -> `304`), handles truncated gist files via `raw_url`, and merges state per-item (`mergeDaily`, `mergeState`, `mergeAc`, `mergeMonth`).
- **Low — `background.js` `lastEnd` timing** (**resolved in 2.1.2**; see gpt2.md): `chrome.alarms.onAlarm` updates `lastEnd` before opening `app.html#auto`. If `app.html` fails to load or the tab is closed immediately, that game won't auto-open again.

---

# Code Review (2026-12-18)

Reviewed by Gemini (Antigravity) — read-only review of `Gabe8540/blunderlab` (v2.1.2, `main`, public).

- **Scope:** 20 files inspected · 15 recent commits reviewed · Tests: Yes (11 `node:test`) · CI: No · README: Yes
- **Summary:** Clean, zero-build Chrome extension and offline PWA for chess.com game review using local Stockfish WASM and private GitHub Gist sync. No committed secrets or credentials found. Highest risk is the unvalidated JSONP `<script>` fallback in web-app mode without a CSP.

## Findings (14: 1 High, 3 Medium, 7 Low, 3 Info)

### High

1. **[security] JSONP `<script>` fallback runs on unvalidated remote URLs without CSP in web origin holding GitHub token** (`js/app.js`, lines 57-67, 73, 107-115, 1759-1764, 1825-1827)
   - In web-app mode (`!isExt`), `getJSON()` falls back to injecting `<script src="...">` when `fetch()` fails, passing URLs including entries returned verbatim in chess.com's remote `archives[]` array without verifying `https://api.chess.com/`. `index.html` also has no CSP meta tag. Because the user's GitHub PAT (`gist` scope) lives in plaintext IndexedDB (`syncToken`), a tampered archive URL or compromised JSONP response executes arbitrary JS in the same origin and can exfiltrate the token.
   - **Recommendation:** Restrict `jsonp()` to validated URLs with `origin === 'https://api.chess.com'` (and `https:` protocol), consider dropping JSONP, and add a strict CSP meta tag to `index.html`.

### Medium

2. **[bug] Unguarded `theirs.rv` / `x.rv` access during sync can throw `TypeError` and abort `syncNow()`** (`js/app.js`, lines 1503, 1534; also `js/sync.js:113`)
   - Guard against missing/null `rv` in `betterRv()` (or its caller) and `mergeMonth()`.
3. **[bug] Pasted games without a `Result` header misrecord outcome as `loss` (White) or `win` (Black) and skip `touchSync()`** (`js/app.js`, lines 2049, 2052)
   - Only derive win/loss when `hd.Result` is `'1-0'` or `'0-1'`, and call `touchSync()` after saving.
4. **[bug] Uncaught `URIError` on malformed `username` query parameter when adding training game by link** (`js/app.js`, lines 2096, 2099)
   - Wrap `decodeURIComponent(u)` in a `try/catch` and report a friendly error in `S.error`.

### Low

5. **[security] Minor unescaped HTML interpolations in `insightsBody()` and `scoutHTML()`** (`js/app.js`, lines 833, 1845) — wrap `k` and `last[k]` with `esc()`.
6. **[bug] `setHeaders()` mishandles `$` replacement sequences and newlines in PGN header values** (`js/app.js`, lines 1715-1718) — strip CR/LF and use replacer function `() => line`.
7. **[bug] `Gist.find()` only scans 300 gists; `raw_url` fetch lacks origin check** (`js/sync.js`, lines 31-36, 49-53) — paginate past page 3 and verify `https://gist.githubusercontent.com`.
8. **[bug] Calibration treats an entered accuracy of `0` as unset** (`js/app.js`, lines 441, 466) — check `!= null` instead of truthiness.
9. **[bug] Clocks keyed by FEN collide on repeated positions; `insights()` lacks `rv.colors` guard** (`js/review.js`, lines 54, 240, 253).
10. **[bug] Random fallback in `vizItem()` does not guard against early game over** (`js/academy.js`, lines 193, 203).
11. **[bug] Background poll misses end-of-month UTC games and skips Chess960** (`background.js`, lines 33, 35).

### Info

12. **[security] Sync setup recommends non-expiring classic GitHub token stored in browser storage** (`PHONE-AND-SYNC.txt`, lines 22-30; `js/app.js:1561`) — recommend an expiration period.
13. **[maintainability] Duplicate HTML entry points (`app.html`/`index.html` identical), review docs in repo root, unprotected branches** (`app.html`, lines 1-44).
14. **[testing] No CI workflow and limited unit test coverage outside `sync.js`/`background.js`** (`tests/`).

## Strengths

- Zero-build static architecture supporting both MV3 extension and offline PWA with split caching in `sw.js`.
- Strong extension CSP in `manifest.json` (`script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`) and minimal permissions.
- Recent 2.1.2 fixes properly addressed `SyncDataError` and `autoOpen` retry backoff, backed by 11 clean `node:test` tests.
- Consistent `esc()` escaping across nearly all HTML template rendering and clear licensing (`LICENSES.txt`).
