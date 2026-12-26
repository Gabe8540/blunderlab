// Run with: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rushPool, betterRush, placeToFen, fenToPlace, checkFen, newer, freeMove, makeBackup, readBackup, within } from '../js/extras.js';
import { mergeState, same } from '../js/sync.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('a board turns into a FEN and back', () => {
  assert.equal(placeToFen(fenToPlace(START)), START.split(' ')[0]);
  assert.equal(placeToFen({}), '8/8/8/8/8/8/8/8');
  assert.equal(placeToFen({ e1: 'K', e8: 'k', a4: 'P' }), '4k3/8/8/8/P7/8/8/4K3');
});
test('positions that can be played are accepted, with castling rights that fit the pieces', () => {
  assert.equal(checkFen(START).fen, START);
  assert.equal(checkFen('4k3/8/8/8/P7/8/8/4K3').fen, '4k3/8/8/8/P7/8/8/4K3 w - - 0 1');
  assert.equal(checkFen('4k3/8/8/8/P7/8/8/4K3 w KQkq - 0 1').fen, '4k3/8/8/8/P7/8/8/4K3 w - - 0 1');
  assert.ok(checkFen('1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1').fen);
});
test('impossible positions get a reason', () => {
  assert.match(checkFen('').error, /eight rows/);
  assert.match(checkFen('hello').error, /eight rows/);
  assert.match(checkFen('9/8/8/8/8/8/8/4K2k w - - 0 1').error, /eight rows/);
  assert.match(checkFen('8/8/8/8/8/8/8/4K3 w - - 0 1').error, /one king/);
  assert.match(checkFen('P3k3/8/8/8/8/8/8/4K3 w - - 0 1').error, /first or last row/);
  assert.match(checkFen('4k3/8/8/8/8/8/8/K3R3 w - - 0 1').error, /Black’s king is in check/);
  assert.match(checkFen('8/8/8/8/8/8/4k3/4K3 w - - 0 1').error, /in check/); // kings touching
  assert.match(checkFen('k7/2Q5/1K6/8/8/8/8/8 b - - 0 1').error, /already over/); // stalemate
});
test('versions compare by number, not by text', () => {
  assert.equal(newer('2.10.0', '2.9.3'), true);
  assert.equal(newer('2.2.0', '2.2.0'), false);
  assert.equal(newer('2.1.9', '2.2'), false);
  assert.equal(newer('', '2.2'), false);
  assert.equal(newer('<b>9</b>', '2.2'), false);
});
test('a rush uses only complete puzzles, clearest ones first', () => {
  const P = [{ fen: 'a', answers: ['e2e4'], loss: 0.1 }, { fen: 'b', answers: ['e2e4'], loss: 0.9 }, { fen: 'c', answers: [] }, null];
  assert.deepEqual(rushPool(P, () => 0.5).map(p => p.fen), ['b', 'a']);
  assert.equal(betterRush({ n: 3 }, { n: 7 }).n, 7);
  assert.equal(betterRush(undefined, undefined).n, 0);
});
test('a backup leaves the GitHub token out and reads back', () => {
  const all = { settings: { user: 'x' }, syncToken: 'ghp_secret', syncGist: 'g1', games: [{ id: 'a', pgn: '1. e4' }, { id: 'bad' }], 'rv:a': { recs: [], evals: [] }, 'rv:b': 'junk',
    puzzles: { p1: { fen: START, seen: 2 }, m1: { fen: START, made: true } } };
  const text = makeBackup(all, 5);
  assert.ok(!text.includes('ghp_secret') && !text.includes('syncGist'));
  const b = readBackup(text);
  assert.deepEqual([b.at, b.games.length, Object.keys(b.reviews), Object.keys(b.state.puzzles)], [5, 1, ['a'], ['p1']]);
  assert.throws(() => readBackup('nope'), /not a Blunder Lab backup/);
  assert.throws(() => readBackup('{"a":1}'), /not a Blunder Lab backup/);
  assert.throws(() => readBackup('{"app":"blunder-lab","v":2,"data":{}}'), /newer version/);
});
test('loading a backup keeps the side with more practice', () => {
  const b = readBackup(makeBackup({ puzzles: { p: { fen: START, seen: 1 } } }, 1));
  assert.equal(mergeState({ puzzles: { p: { fen: START, seen: 4 } } }, b.state).puzzles.p.seen, 4);
});
test('positions and the best rush sync, removals included', () => {
  const a = { pos: { x: { id: 'x', fen: START, t: 1 }, y: { id: 'y', fen: START, t: 5 } }, rush: { n: 4, t: 1 } }, b = { pos: { x: { id: 'x', removed: true, t: 2 } }, rush: { n: 9, t: 2 } };
  const m = mergeState(a, b);
  assert.equal(m.pos.x.removed, true); assert.equal(m.pos.y.fen, START); assert.equal(m.rush.n, 9);
  assert.ok(same(m, mergeState(b, a)));
  assert.deepEqual(mergeState(null, {}).pos, {}); // a gist from an older version
});
test('the tracker counts what lands inside each limit', () => {
  assert.deepEqual(within([0.05, 0.1, 0.9, 4], [0.1, 1, 5]).map(x => x.n), [2, 3, 4]);
});

test('free play: legal moves by the rules, including promotion choice and castling', () => {
  const m = freeMove(START, 'e2', 'e4', 'q', true);
  assert.equal(m.san, 'e4'); assert.equal(m.c, 'w'); assert.equal(m.fen.split(' ')[1], 'b');
  assert.equal(freeMove(START, 'e2', 'e5', 'q', true), null);
  assert.equal(freeMove(START, 'e7', 'e5', 'q', true), null); // not Black's turn
  assert.equal(freeMove('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7', 'a8', 'n', true).san, 'a8=N');
  assert.equal(freeMove('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1', 'g1', 'q', true).san, 'O-O');
});
test('free play with the rules off: any piece anywhere, but kings stay on the board', () => {
  const m = freeMove(START, 'a1', 'd5', 'q', false);
  assert.equal(m.san, 'Ra1→d5'); assert.equal(m.fen.split(' ')[1], 'b'); assert.equal(m.fen.split(' ')[2], 'Kkq');
  assert.ok(checkFen(m.fen).fen);
  assert.equal(freeMove(START, 'e7', 'e4', 'q', false).fen.split(' ')[1], 'w'); // out of turn: the other side is next
  assert.equal(freeMove(START, 'd1', 'e8', 'q', false), null);
  assert.equal(freeMove(START, 'e4', 'e5', 'q', false), null); // empty square
  assert.equal(freeMove(START, 'e2', 'e4', 'q', false).san, 'e4'); // a legal move is still written normally
  const bad = freeMove('4k3/8/8/8/8/8/8/K6R w - - 0 1', 'h1', 'h8', 'q', false); // legal check
  assert.equal(bad.san, 'Rh8+');
  assert.match(checkFen(freeMove(bad.fen, 'a1', 'a2', 'q', false).fen).over || 'none', /none/);
  assert.equal(checkFen('k7/2Q5/1K6/8/8/8/8/8 b - - 0 1').over, 'draw');
});
