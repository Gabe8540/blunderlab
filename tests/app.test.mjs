// Run with: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isChessApi } from '../js/platform.js';
import { vizItem } from '../js/academy.js';
import { insights } from '../js/review.js';

test('only https api.chess.com addresses may be read (and so loaded as a script)', () => {
  assert.equal(isChessApi('https://api.chess.com/pub/player/x/games/2026/12'), true);
  assert.equal(isChessApi('http://api.chess.com/pub/player/x'), false);
  assert.equal(isChessApi('https://api.chess.com.evil.example/pub'), false);
  assert.equal(isChessApi('https://evil.example/?u=https://api.chess.com/'), false);
  assert.equal(isChessApi('https://user:pw@api.chess.com/pub'), false);
  assert.equal(isChessApi('javascript:alert(1)'), false);
  assert.equal(isChessApi('/pub/player/x'), false);
  assert.equal(isChessApi(undefined), false);
});

test('a visualization drill with no games always has moves to read', () => {
  for (let i = 0; i < 300; i++) {
    const it = vizItem([], 1 + (i % 13));
    assert.ok(it.seq.length >= 1);
    assert.ok(it.ask.length >= 1);
  }
});

test('insights skip a review with no colours and a game with no result without breaking the totals', () => {
  const games = [{ id: 'a', color: 'w', result: 'win', opening: 'X' }, { id: 'b', color: 'b', result: '', opening: 'Y' }];
  const reviews = { a: { acc: { w: 80 }, recs: [{ cls: 'best', phase: 'opening', loss: 0, tags: [] }] } };
  const out = insights(games, reviews);
  assert.equal(out.total.n, 2);
  assert.equal(out.total.win, 1);
  assert.equal(out.total.loss, 0);
  assert.ok(!('' in out.total));
});
