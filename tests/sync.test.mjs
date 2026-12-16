// Run with: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Gist, SyncDataError } from '../js/sync.js';

// A fake GitHub: the gist's files, its ETag, and the raw URLs of truncated files.
function fakeGitHub(files, opts = {}) {
  const gh = { files, etag: opts.etag || '"v1"', raw: opts.raw || {}, calls: [] };
  globalThis.fetch = async (url, init = {}) => {
    gh.calls.push(url);
    if (url.startsWith('https://raw/')) {
      const r = gh.raw[url];
      if (r instanceof Error) throw r;
      if (typeof r === 'number') return { ok: false, status: r, text: async () => '' };
      return { ok: true, status: 200, text: async () => r };
    }
    const inm = init.headers && init.headers['If-None-Match'];
    if (inm && inm === gh.etag) return { status: 304, ok: false, headers: { get: () => gh.etag } };
    return { status: 200, ok: true, headers: { get: () => gh.etag }, json: async () => ({ files: gh.files }) };
  };
  return gh;
}
const file = content => ({ content, truncated: false });
const big = url => ({ content: '{"cut', truncated: true, raw_url: url });

test('reads and parses every file, and remembers the ETag', async () => {
  fakeGitHub({ 'state.json': file('{"a":1}'), 'rv-2026-12.json': file('{"g1":{}}') });
  const g = new Gist('t'), out = await g.read('id');
  assert.deepEqual(out, { 'state.json': { a: 1 }, 'rv-2026-12.json': { g1: {} } });
  assert.equal(g.etag, '"v1"');
  assert.equal(await g.read('id'), null, 'unchanged gist reads as null (304)');
});

test('invalid JSON throws an error naming the file and keeps the old ETag', async () => {
  const gh = fakeGitHub({ 'state.json': file('{"a":1}') });
  const g = new Gist('t');
  await g.read('id');
  gh.files = { 'state.json': file('{"a":1}'), 'rv-2026-11.json': file('{"broken": ') }; gh.etag = '"v2"';
  await assert.rejects(g.read('id'), e => e instanceof SyncDataError && e.file === 'rv-2026-11.json' && /not valid JSON/.test(e.message) && /Nothing was changed/.test(e.message));
  assert.equal(g.etag, '"v1"', 'ETag not advanced past the bad version');
});

test('an empty file is an error, not an empty state', async () => {
  fakeGitHub({ 'state.json': file('') });
  const g = new Gist('t');
  await assert.rejects(g.read('id'), e => e instanceof SyncDataError && e.file === 'state.json' && /is empty/.test(e.message));
  assert.equal(g.etag, '');
  fakeGitHub({ 'state.json': file('   \n') });
  await assert.rejects(g.read('id'), /is empty/);
});

test('a truncated file that fails to download throws and keeps the ETag', async () => {
  fakeGitHub({ 'hist.json': big('https://raw/hist') }, { raw: { 'https://raw/hist': new Error('network down') } });
  const g = new Gist('t');
  await assert.rejects(g.read('id'), e => e instanceof SyncDataError && e.file === 'hist.json' && /could not be downloaded/.test(e.message));
  assert.equal(g.etag, '');
  fakeGitHub({ 'hist.json': big('https://raw/hist') }, { raw: { 'https://raw/hist': 500 } });
  await assert.rejects(g.read('id'), /could not be downloaded from GitHub \(500\)/);
  assert.equal(g.etag, '');
});

test('a truncated file whose full text is not JSON throws', async () => {
  fakeGitHub({ 'hist.json': big('https://raw/hist') }, { raw: { 'https://raw/hist': '{"list": [1, 2' } });
  await assert.rejects(new Gist('t').read('id'), e => e.file === 'hist.json' && /not valid JSON/.test(e.message));
});

test('recovers once the remote file is repaired', async () => {
  const gh = fakeGitHub({ 'state.json': file('{oops') }, { etag: '"bad"' });
  const g = new Gist('t');
  await assert.rejects(g.read('id'));
  // the same broken version is fetched again in full (no If-None-Match), not skipped as "unchanged"
  await assert.rejects(g.read('id'));
  gh.files = { 'state.json': file('{"ok":true}') }; gh.etag = '"fixed"';
  assert.deepEqual(await g.read('id'), { 'state.json': { ok: true } });
  assert.equal(g.etag, '"fixed"');
});
