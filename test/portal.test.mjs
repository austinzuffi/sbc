import test from 'node:test';
import assert from 'node:assert/strict';
import { about, genres, justPlayed } from '../src/Components/Portal/lists.js';
import { opensPortal } from '../src/layout.js';

const station = (id, ...recent) => ({ id, recent });

test('just played: the stations take turns, newest first', () => {
  const rows = justPlayed([station('/a', 'A1', 'A2', 'A3'), station('/b'), station('/c', 'C1', 'C2')]);
  assert.deepEqual(rows.map((r) => r.title), ['A1', 'C1', 'A2', 'C2', 'A3']);
  assert.equal(rows[1].station.id, '/c');
  assert.deepEqual(justPlayed([]), []);
  assert.deepEqual(justPlayed([station('/a')]), []);
});

test('just played: the same song twice still has a key of its own', () => {
  const rows = justPlayed([station('/a', 'X', 'Y', 'X'), station('/b', 'X')]);
  assert.equal(new Set(rows.map((r) => r.key)).size, 4);
});

test('genres as separate words', () => {
  assert.deepEqual(genres('techno electro house electronic'), ['techno', 'electro', 'house', 'electronic']);
  assert.deepEqual(genres('Jazz Hop, Chill Hop, LoFi & Jazzy Hip-Hop'), ['Jazz Hop', 'Chill Hop', 'LoFi', 'Jazzy Hip-Hop']);
  assert.deepEqual(genres('jazz hop'), ['jazz hop']);
  assert.deepEqual(genres('house house house'), ['house']);
  assert.deepEqual(genres(null), []);
  assert.deepEqual(genres(' '), []);
});

test("a description Icecast made up doesn't count", () => {
  assert.equal(about({ desc: 'Unspecified description' }), '');
  assert.equal(about({ desc: null }), '');
  assert.equal(about({ desc: ' Dusty loops ' }), 'Dusty loops');
});

test('the portal opens from the address, or as it was left while the theme is oil', () => {
  assert.equal(opensPortal('?portal', null, 'pirate'), true);
  assert.equal(opensPortal('', 'portal', 'oil'), true);
  assert.equal(opensPortal('', 'portal', 'walnut'), false);
  assert.equal(opensPortal('', 'normal', 'oil'), false);
  assert.equal(opensPortal('', null, 'oil'), false);
});
