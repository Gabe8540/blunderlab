// Run with: node --test tests/*.test.mjs
// Loads background.js with a fake chrome API and a fake chess.com, then fires the poll alarm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
function load({ store, newest, createFails, appOpen, fetchFn, DateC }) {
  let alarm = null;
  const tabs = [];
  const chrome = {
    action: { onClicked: { addListener() {} } },
    runtime: { onInstalled: { addListener() {} }, onStartup: { addListener() {} }, getURL: p => 'chrome-extension://x/' + p,
      sendMessage: async () => { if (!appOpen) throw new Error('no receiver'); } },
    alarms: { get: (n, cb) => cb({}), create() {}, onAlarm: { addListener: f => { alarm = f; } } },
    storage: { local: { get: async keys => Object.fromEntries(keys.filter(k => k in store).map(k => [k, store[k]])), set: async o => Object.assign(store, o) } },
    tabs: { create: async o => { if (createFails) throw new Error('could not open'); tabs.push(o.url); return { id: 1 }; } }
  };
  const fetch = fetchFn || (async () => ({ ok: true, json: async () => ({ games: [{ rules: 'chess', end_time: newest / 1000 }] }) }));
  vm.runInNewContext(src, { chrome, fetch, Date: DateC || Date, Math, String, encodeURIComponent, console });
  return { fire: () => alarm({ name: 'poll' }), tabs, store };
}
const base = () => ({ settings: { user: 'someone' }, lastEnd: 1000 });

test('lastEnd is not moved when the tab opens; Blunder Lab moves it after loading the game', async () => {
  const b = load({ store: base(), newest: 5000 });
  await b.fire();
  assert.equal(b.tabs.length, 1);
  assert.equal(b.store.lastEnd, 1000);
  assert.equal(b.store.autoOpen.end, 5000);
});

test('the same game does not open a tab every minute', async () => {
  const b = load({ store: base(), newest: 5000 });
  await b.fire(); await b.fire(); await b.fire();
  assert.equal(b.tabs.length, 1);
});

test('if opening the tab fails, the game is tried again next time', async () => {
  const store = base();
  let b = load({ store, newest: 5000, createFails: true });
  await b.fire().catch(() => {});
  assert.equal(store.lastEnd, 1000);
  assert.equal(store.autoOpen, undefined);
  b = load({ store, newest: 5000 });
  await b.fire();
  assert.equal(b.tabs.length, 1);
});

test('a tab that never finished is retried after 10 minutes, at most 3 times', async () => {
  const store = base();
  store.autoOpen = { end: 5000, at: Date.now() - 11 * 60000, tries: 1 };
  let b = load({ store, newest: 5000 });
  await b.fire();
  assert.equal(b.tabs.length, 1);
  assert.equal(store.autoOpen.tries, 2);
  store.autoOpen = { end: 5000, at: Date.now() - 11 * 60000, tries: 3 };
  b = load({ store, newest: 5000 });
  await b.fire();
  assert.equal(b.tabs.length, 0);
});

test('nothing opens once Blunder Lab has recorded the game, or while it is open', async () => {
  let b = load({ store: Object.assign(base(), { lastEnd: 5000 }), newest: 5000 });
  await b.fire(); assert.equal(b.tabs.length, 0);
  b = load({ store: base(), newest: 5000, appOpen: true });
  await b.fire(); assert.equal(b.tabs.length, 0);
});

// A clock stuck at one moment, for the month-boundary test.
const fixedDate = iso => class extends Date { constructor(...a) { super(...(a.length ? a : [iso])); } static now() { return new Date(iso).getTime(); } };

test('just after midnight UTC on the 1st, a game that ended in last month still opens', async () => {
  const end = Date.UTC(2026, 10, 30, 23, 58), seen = [];
  const fetchFn = async url => { seen.push(url); return { ok: true, json: async () => ({ games: /\/2026\/11$/.test(url) ? [{ rules: 'chess', end_time: end / 1000 }] : [] }) }; };
  const b = load({ store: base(), fetchFn, DateC: fixedDate('2026-12-01T00:00:30Z') });
  await b.fire();
  assert.ok(seen.some(u => u.endsWith('/2026/12')) && seen.some(u => u.endsWith('/2026/11')));
  assert.equal(b.tabs.length, 1);
  assert.equal(b.store.autoOpen.end, end);
});

test('a Chess960 game opens a tab too; other variants do not', async () => {
  const mk = rules => async () => ({ ok: true, json: async () => ({ games: [{ rules, end_time: 5 }] }) });
  let b = load({ store: base(), fetchFn: mk('chess960') });
  await b.fire();
  assert.equal(b.tabs.length, 1);
  b = load({ store: base(), fetchFn: mk('crazyhouse') });
  await b.fire();
  assert.equal(b.tabs.length, 0);
});
