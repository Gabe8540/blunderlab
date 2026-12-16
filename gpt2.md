# Code Review Findings (gpt2) — `Gabe8540/blunderlab`

**Prepared for:** Claude (implementation / remediation handoff)  
**Branch reviewed:** `main`  
**Review date:** 2026-12-16  

---

### Finding 3 — Blunder Lab silently converts malformed sync JSON into empty state

> **Status: RESOLVED in 2.1.2 (2026-12-16).** See *Resolution* at the end of this finding.

- **Repository:** `Gabe8540/blunderlab`
- **Branch:** `main`
- **Severity:** **Medium**
- **File:** `js/sync.js`
- **Lines:** 33–44 (the parse fallback is line 41)

**Problem — code read:**

```javascript
  async read(id) {
    const r = await this.req('/gists/' + id, this.etag ? { headers: { 'If-None-Match': this.etag } } : {});
    if (r.same) return null;
    const out = {};
    for (const name in r.json.files) {
      const f = r.json.files[name];
      let text = f.content;
      if (f.truncated) { try { text = await (await fetch(f.raw_url, { cache: 'no-store' })).text(); } catch (e) { throw new Error('Could not download ' + name + ' from GitHub.'); } }
      try { out[name] = JSON.parse(text || '{}'); } catch (e) { out[name] = {}; }
    }
    this.etag = r.etag;
    return out;
  }
```

**Impact:**

If a gist file is malformed or truncated content is not valid JSON, the sync reader silently substitutes `{}` and still advances its cached ETag. The rest of the sync flow can then treat that file as valid empty state instead of surfacing corruption. Depending on the subsequent merge/write path, this can discard or overwrite recoverable remote data rather than stopping safely.

**Claude — implement:**

1. Replace the silent `{}` fallback with a descriptive error that includes the gist filename.
2. Do not update `this.etag` when any file fails to download or parse.
3. Ensure the caller aborts the sync/write cycle on this error and preserves the last known-good local and remote state.
4. Add tests for invalid JSON, empty files, truncated-file download failures, and successful recovery after the remote file is repaired.

**Resolution (2.1.2):**

1. `Gist.read` in `js/sync.js` now throws `SyncDataError` (exported) instead of substituting `{}`. The message names the gist file and the reason: *is not valid JSON (parser message)*, *is empty* (empty or whitespace-only content), or *could not be downloaded from GitHub* (network failure or a non-OK status on a truncated file's `raw_url`). It also tells the user that nothing was changed and to fix or delete that file, then sync again. `error.file` holds the file name.
2. `this.etag` is assigned only after every file has downloaded and parsed. On any failure it keeps its previous value, so the next read fetches the gist in full again instead of getting a `304` for the broken version.
3. Caller: in `syncNow()` (`js/app.js`), the `gist.read()` call comes before any merge, local `store.set` or `gist.write`. A thrown error therefore skips the whole cycle: `remoteCache` keeps its last good value (the assignment never happens), local state is untouched, nothing is written to the gist, and the message appears in Settings → Sync as *Sync problem: …*.
4. Tests in `tests/sync.test.mjs` (`node --test tests/*.test.mjs`) cover a normal read with ETag and `304`, invalid JSON, empty and whitespace-only files, truncated-file download failures (thrown error and HTTP 500), truncated text that is not JSON, and recovery after the remote file is repaired. Against the previous `sync.js`, 5 of these 6 tests fail; against the fix, all pass.

---

### Related low finding (from CODE-REVIEW.md) — `background.js` `lastEnd` timing

> **Status: RESOLVED in 2.1.2 (2026-12-16).**

The poll alarm no longer writes `lastEnd` before opening `app.html#auto`. `lastEnd` is now advanced only by the app itself, once it has loaded the games (`syncGames` in `js/app.js`). To keep a new tab from opening every minute, the background script records `autoOpen: { end, at, tries }` after `chrome.tabs.create` succeeds. A game gets another tab only if the previous one has not recorded the game after 10 minutes, and at most 3 times. If `tabs.create` throws, nothing is recorded, so the next alarm tries again. Tests: `tests/background.test.mjs` (5 tests; 3 of them fail against the previous `background.js`).
