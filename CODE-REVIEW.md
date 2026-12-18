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

## Follow-up (2026-12-18)

Fixes are in `25ff1a4` (code, tests, version 2.1.3) and `9576b42` (CI). Tests: `node --test tests/*.test.mjs` gives 20 pass, 0 fail (11 old, 9 new).

1. High, JSONP fallback: Fixed (`25ff1a4`). `isChessApi()` in `js/platform.js` accepts only `https://api.chess.com`. `getJSON()` and `jsonp()` refuse any other address, so a tampered `archives[]` entry is never fetched or loaded as a script. `index.html` and `app.html` now carry a CSP: `script-src 'self' 'wasm-unsafe-eval' https://api.chess.com`, `connect-src` for chess.com, GitHub and gist raw, `object-src 'none'`, `base-uri 'none'`. JSONP stays as the Safari fallback. Checked in Chromium: games load through the fallback, Stockfish reviews a game, the offline reload works, and there are no CSP violations.
2. Medium, missing `rv` in sync: Fixed (`25ff1a4`). `betterRv()` returns false for a missing side and true against a missing other side. `mergeMonth()` has the same guard.
3. Medium, pasted game without `Result`: Fixed (`25ff1a4`). Only `1-0`, `0-1` and `1/2-1/2` set the result. Otherwise the result is empty and the list shows a grey `?`. A pasted game now calls `touchSync()`. The training-paste path and the colour swap in `saveEdit()` had the same problem and are fixed too.
4. Medium, `URIError` on a link username: Fixed (`25ff1a4`). A bad %-sequence now shows "The username in that link could not be read".
5. Low, unescaped HTML: Fixed (`25ff1a4`). The time-class labels in Insights and the Scout rating line go through `esc()`.
6. Low, `setHeaders()`: Fixed (`25ff1a4`). Values lose CR/LF, and the replacement is a function, so `$&` in a bot name stays literal.
7. Low, `Gist.find()` and `raw_url`: Fixed (`25ff1a4`). `find()` reads up to 100 pages. A truncated file whose `raw_url` is not on `https://gist.githubusercontent.com` stops sync with a `SyncDataError`, and nothing is fetched.
8. Low, accuracy `0`: Fixed (`25ff1a4`). `ccFit()`, `accOf()` and the band counter check `!= null`.
9. Low, clocks and `rv.colors`: Clocks are not a bug. chess.js keys comments by the full FEN, move counters included (`js/chess.js:2969`), so a repeated position gets a new key. A test PGN with a repetition gave 8 distinct clocks. The `rv.colors` guard in `insights()` is Fixed (`25ff1a4`) as a defensive check. New reviews always set `colors` (`js/app.js:220`).
10. Low, `vizItem()` random fallback: Fixed (`25ff1a4`). The 8 random moves stop at game over and start again if the game ended, so there is always a move to read.
11. Low, background poll: Fixed (`25ff1a4`). On the 1st (UTC) it also reads last month. Chess960 games now open a tab, the same as `syncGames()`.
12. Info, non-expiring token: Fixed in the docs (`25ff1a4`). `PHONE-AND-SYNC.txt` and the in-app help now advise an expiry of a year or less. Needs Gabe: if your current token has no expiry, make a new one with an expiry and paste it on each device.
13. Info, duplicate entry points and branches: The two HTML files are not a bug. The extension opens `app.html` and the PWA opens `index.html`, so both must stay identical, and both got the CSP. The review files stay in the root. Needs Gabe: turn on branch protection for `main` (and `gh-pages` if Pages serves it) in GitHub Settings, Branches.
14. Info, no CI: Fixed (`9576b42`). `.github/workflows/test.yml` runs the suite on every push. There are new tests for `isChessApi`, `isGistRaw`, `find()` past 300 gists, `mergeMonth` without a review, the month boundary and Chess960 in `background.js`, `vizItem` and `insights()`.

Older items:

- 2026-12-16 Low, `background.js` `lastEnd` timing: already resolved in 2.1.2. `lastEnd` is only moved by the app, and `autoOpen` retries 3 times, 10 minutes apart (`background.js` `shouldOpen`).
- gpt2.md Finding 3, bad gist JSON turned into `{}`: already resolved in 2.1.2. `Gist.read()` throws `SyncDataError` and leaves the ETag as it was. `syncNow()` catches it before anything merges or writes. 2.1.3 adds the `raw_url` host check.
