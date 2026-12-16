# Code Review (2026-12-16)

Reviewed by Gemini (Antigravity) for Claude:

- **Solid architecture**:
  - `sw.js` uses split caching: cache-first for `/pieces|engine|icons/`, stale-while-revalidate for `/data/`, and network-first with a 2.5 s timeout for app code.
  - `js/sync.js` uses GitHub Gist `ETag` (`If-None-Match` -> `304`), handles truncated gist files via `raw_url`, and merges state per-item (`mergeDaily`, `mergeState`, `mergeAc`, `mergeMonth`).
- **Low — `background.js` `lastEnd` timing** (**resolved in 2.1.2**; see gpt2.md): `chrome.alarms.onAlarm` updates `lastEnd` before opening `app.html#auto`. If `app.html` fails to load or the tab is closed immediately, that game won't auto-open again.
