// Small pure pieces behind puzzle rush, your own practice positions, backups, the update check and the accuracy tracker.
import { Chess } from './chess.js';

/* ---------- puzzle rush ---------- */

export const RUSH = { ms: 180000, strikes: 3, min: 5 };
// The puzzles for one run: clear-cut ones (the played move lost a lot) first, harder ones later, shuffled a little so
// no two runs are the same. r: a random function, given so tests can fix it.
export function rushPool(puzzles, r) {
  r = r || Math.random;
  return puzzles.filter(p => p && p.fen && Array.isArray(p.answers) && p.answers.length)
    .map(p => ({ p, k: -(p.loss || 0) + (r() - 0.5) * 0.3 })).sort((a, b) => a.k - b.k).map(x => x.p);
}
export const betterRush = (a, b) => (((a && a.n) || 0) >= ((b && b.n) || 0) ? a : b) || { n: 0, t: 0 };

/* ---------- positions you set up yourself ---------- */

export function placeToFen(at) { // { e4: 'P', ... } -> the piece part of a FEN
  let out = '';
  for (let r = 8; r >= 1; r--) {
    let gap = 0;
    for (const f of 'abcdefgh') { const p = at[f + r]; if (!p) { gap++; continue; } if (gap) { out += gap; gap = 0; } out += p; }
    out += (gap || '') + (r > 1 ? '/' : '');
  }
  return out;
}
export function fenToPlace(fen) {
  const at = {};
  fen.trim().split(/\s+/)[0].split('/').forEach((row, i) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { at['abcdefgh'[f] + (8 - i)] = ch; f++; } } });
  return at;
}
// A FEN as typed or built on the board: { fen } when it can be played from, otherwise { error } in plain words.
export function checkFen(text) {
  const p = String(text || '').trim().split(/\s+/), board = p[0] || '';
  const rows = board.split('/');
  if (rows.length !== 8 || rows.some(r => !/^[1-8pnbrqkPNBRQK]+$/.test(r) || [...r].reduce((a, c) => a + (/\d/.test(c) ? +c : 1), 0) !== 8)) return { error: 'That is not a full position. A FEN has eight rows separated by slashes.' };
  if ((board.match(/K/g) || []).length !== 1 || (board.match(/k/g) || []).length !== 1) return { error: 'Each side needs exactly one king.' };
  if (/[pP]/.test(rows[0] + rows[7])) return { error: 'Pawns can’t stand on the first or last row.' };
  const side = p[1] === 'b' ? 'b' : 'w', num = (x, d) => (/^\d+$/.test(x || '') ? x : d);
  const at = fenToPlace(board), rights = [['K', 'e1', 'h1', 'K', 'R'], ['Q', 'e1', 'a1', 'K', 'R'], ['k', 'e8', 'h8', 'k', 'r'], ['q', 'e8', 'a8', 'k', 'r']].filter(x => (p[2] || '').includes(x[0]) && at[x[1]] === x[3] && at[x[2]] === x[4]).map(x => x[0]).join('') || '-';
  let fen = [board, side, rights, /^[a-h][36]$/.test(p[3] || '') ? p[3] : '-', num(p[4], '0'), Math.max(1, +num(p[5], '1'))].join(' '), c;
  try { c = new Chess(fen); } catch (e) {
    fen = [board, side, rights, '-', '0', '1'].join(' '); // an odd en passant square or counter should not throw the position away
    try { c = new Chess(fen); } catch (e2) { return { error: 'That position is not possible in chess.' }; }
  }
  const king = Object.keys(at).find(s => at[s] === (side === 'w' ? 'k' : 'K'));
  if (c.isAttacked(king, side)) return { error: (side === 'w' ? 'Black' : 'White') + '’s king is in check, so it must be ' + (side === 'w' ? 'Black' : 'White') + '’s move.' };
  if (c.isGameOver()) return { error: 'The game is already over in that position.', over: c.isCheckmate() ? 'mate' : 'draw', fen };
  return { fen };
}

/* ---------- free play ---------- */

// One move from a position. rules: true plays it by the rules of chess; false moves any piece to any square and hands
// the turn to the other side. Returns { fen, san, c (who moved), from, to } or null when it can't be done.
export function freeMove(fen, from, to, promo, rules) {
  const at = fenToPlace(fen), p = at[from], t = at[to], f = fen.split(' ');
  if (!p || from === to) return null;
  const c = p === p.toUpperCase() ? 'w' : 'b', last = p.toLowerCase() === 'p' && to[1] === (c === 'w' ? '8' : '1');
  let ch = null;
  try { ch = new Chess(fen); } catch (e) { /* an impossible position: only a free move can leave it */ }
  if (ch && c === f[1]) { try { const m = ch.move({ from, to, promotion: last ? promo || 'q' : undefined }); return { fen: m.after, san: m.san, c, from, to }; } catch (e) { /* not legal */ } }
  if (rules || (t && t.toLowerCase() === 'k')) return null; // kings are never taken, so there is always a game to go on with
  delete at[from]; at[to] = last ? (c === 'w' ? (promo || 'q').toUpperCase() : promo || 'q') : p;
  const home = { K: ['e1', 'h1', 'K', 'R'], Q: ['e1', 'a1', 'K', 'R'], k: ['e8', 'h8', 'k', 'r'], q: ['e8', 'a8', 'k', 'r'] };
  const rights = [...(f[2] || '')].filter(x => home[x] && at[home[x][0]] === home[x][2] && at[home[x][1]] === home[x][3]).join('') || '-';
  return { fen: [placeToFen(at), c === 'w' ? 'b' : 'w', rights, '-', '0', String((+f[5] || 1) + (c === 'b' ? 1 : 0))].join(' '), san: (/p/i.test(p) ? '' : p.toUpperCase()) + from + '→' + to, c, from, to };
}

/* ---------- versions ---------- */

// Is version a newer than b? "2.10.0" is newer than "2.9.3".
export function newer(a, b) {
  if (!/^\d+(\.\d+)*$/.test(a || '') || !/^\d+(\.\d+)*$/.test(b || '')) return false;
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/* ---------- backup file ---------- */

const SECRET = ['syncToken', 'syncGist']; // never written to a file
export function makeBackup(all, now) {
  const data = {};
  for (const k in all) if (!SECRET.includes(k)) data[k] = all[k];
  return JSON.stringify({ app: 'blunder-lab', v: 1, at: now, data });
}
export function readBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch (e) { throw new Error('That file is not a Blunder Lab backup.'); }
  if (!b || b.app !== 'blunder-lab' || !b.data || typeof b.data !== 'object') throw new Error('That file is not a Blunder Lab backup.');
  if (b.v > 1) throw new Error('That backup was made by a newer version of Blunder Lab. Update this one first.');
  const d = b.data, arr = x => (Array.isArray(x) ? x : []), obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), reviews = {};
  for (const k in d) if (k.startsWith('rv:') && d[k] && Array.isArray(d[k].recs) && Array.isArray(d[k].evals)) reviews[k.slice(3)] = d[k];
  const games = arr(d.games).filter(g => g && g.id && typeof g.pgn === 'string'), puzzles = {};
  for (const k in obj(d.puzzles)) if (d.puzzles[k] && d.puzzles[k].fen && !d.puzzles[k].made) puzzles[k] = d.puzzles[k];
  const s = obj(d.settings);
  return { at: b.at || 0, games, reviews, hist: arr(d.hist).filter(h => h && h.id), histUser: typeof d.histUser === 'string' ? d.histUser : '',
    state: { user: { v: s.user || '', t: s.userT || 0 }, puzzles, goals: d.goals, act: obj(d.act), daily: d.daily, train: arr(d.trainGames).filter(g => g && g.id), opProg: obj(d.opProg),
      rep: d.rep, calib: obj(d.calib), endProg: obj(d.endProg), pasted: games.filter(g => g.pasted), ac: d.ac, pos: obj(d.pos), rush: d.rush } };
}

/* ---------- how close the estimates land ---------- */

export const WITHIN = { acc: [0.1, 1, 3, 5], gr: [1, 50, 100, 200] };
// errs: how far each estimate was from chess.com's number. Counts how many landed inside each limit.
export const within = (errs, limits) => limits.map(l => ({ l, n: errs.filter(e => e <= l + 1e-9).length }));
