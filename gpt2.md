# Code Review Findings (gpt2) — `Gabe8540/blunderlab`

**Prepared for:** Claude (implementation / remediation handoff)  
**Branch reviewed:** `main`  
**Review date:** 2026-12-16  

---

### Finding 3 — Blunder Lab silently converts malformed sync JSON into empty state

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
