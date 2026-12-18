// Clicking the toolbar icon opens Blunder Lab. On a chess.com game page it opens that game.
chrome.action.onClicked.addListener(async function (tab) {
  const m = /^https:\/\/www\.chess\.com\/(?:analysis\/)?game\/(?:(?:live|daily)\/)?(\d+)/.exec((tab && tab.url) || '');
  const url = chrome.runtime.getURL('app.html') + (m ? '#game=' + m[1] : '');
  const open = await chrome.tabs.query({ url: chrome.runtime.getURL('app.html') + '*' });
  if (open.length && !m) { chrome.tabs.update(open[0].id, { active: true }); chrome.windows.update(open[0].windowId, { focused: true }); }
  else chrome.tabs.create({ url: url });
});
chrome.runtime.onInstalled.addListener(function (info) {
  if (info.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('app.html') });
});

// Once a minute, look for a game that has just finished on chess.com (played on any device).
// If Blunder Lab is open it checks for itself; if not, it is opened in a background tab and reviews the game there.
function schedule() { chrome.alarms.get('poll', a => { if (!a) chrome.alarms.create('poll', { periodInMinutes: 1 }); }); }
chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(schedule);
schedule();
// Open a tab for this game? Not while one opened for it in the last 10 minutes may still be working, and at most 3 times.
const RETRY_MS = 10 * 60000, MAX_TRIES = 3;
function shouldOpen(auto, end, now) {
  if (!auto || auto.end !== end) return true;
  return auto.tries < MAX_TRIES && now - auto.at >= RETRY_MS;
}
chrome.alarms.onAlarm.addListener(async function (alarm) {
  if (alarm.name !== 'poll') return;
  try { await chrome.runtime.sendMessage({ type: 'blunderlab-ping' }); return; } catch (e) { /* no Blunder Lab tab is open */ }
  const d = await chrome.storage.local.get(['settings', 'lastEnd', 'autoOpen']), s = d.settings || {};
  const user = (s.user || '').trim().toLowerCase();
  if (s.auto === false || !d.lastEnd || !user) return;
  try {
    const now = new Date(), month = t => 'https://api.chess.com/pub/player/' + encodeURIComponent(user) + '/games/' + t.getUTCFullYear() + '/' + String(t.getUTCMonth() + 1).padStart(2, '0');
    const urls = [month(now)];
    if (now.getUTCDate() <= 1) urls.push(month(new Date(now.getTime() - 2 * 864e5))); // a game that ended late on the last day sits in last month
    let games = [];
    for (const url of urls) {
      const r = await fetch(url, { credentials: 'omit' });
      if (r.ok) games = games.concat((await r.json()).games || []);
    }
    games = games.filter(g => !g.rules || g.rules === 'chess' || g.rules === 'chess960');
    const newest = games.reduce((a, g) => Math.max(a, (g.end_time || 0) * 1000), 0);
    if (newest > d.lastEnd && shouldOpen(d.autoOpen, newest, Date.now())) {
      // lastEnd is only moved by Blunder Lab itself once it has loaded the game. Here we just note that a tab was
      // opened for it, so it isn't opened again every minute; if the tab fails or is closed first, it is tried again later.
      await chrome.tabs.create({ url: chrome.runtime.getURL('app.html') + '#auto', active: false });
      const a = d.autoOpen && d.autoOpen.end === newest ? d.autoOpen : { end: newest, tries: 0 };
      await chrome.storage.local.set({ autoOpen: { end: newest, at: Date.now(), tries: a.tries + 1 } });
    }
  } catch (e) { /* offline: try again next minute */ }
});
