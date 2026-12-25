import test from 'node:test';
import assert from 'node:assert/strict';
import { keepSame, readStations, withKeys } from '../src/stations.js';
import { spotifyQuery } from '../src/spotify.js';

const source = (mount, more = {}) => ({ listenurl: `http://icecast:24836/${mount}`, server_name: mount, title: 'C', server_type: 'audio/mpeg', ...more });
const read = (s) => readStations({ icestats: { source: s } });

test('none, one or many stations', () => {
  assert.deepEqual(read(undefined), []);
  assert.equal(read(source('jungle'))[0].id, '/jungle');
  assert.deepEqual(read([source('a'), source('tv', { server_type: 'video/webm' })]).map((t) => t.kind), ['audio', 'video']);
});

test('recently played: newest first, without the song on now, in both of Icecast\'s shapes', () => {
  const titles = ['A', 'B', 'B', 'C'].map((title) => ({ title }));
  assert.deepEqual(read(source('x', { playlist: { trackList: titles } }))[0].recent, ['B', 'A']);
  assert.deepEqual(read(source('x', { playlist: { trackList: { track: titles } } }))[0].recent, ['B', 'A']);
  assert.deepEqual(read(source('x', { playlist: { trackList: { track: { title: 'A' } } } }))[0].recent, ['A']);
  assert.deepEqual(read(source('x'))[0].recent, []);
});

test('recently played: titles sent twice, blank ones, and odd characters', () => {
  const recent = (titles, title = 'C') => read(source('x', { title, playlist: { trackList: titles.map((t) => ({ title: t })) } }))[0].recent;
  // the song on now, sent twice, isn't also the song before it
  assert.deepEqual(recent(['A', 'B', 'C', 'C']), ['B', 'A']);
  // but it may have been on earlier too
  assert.deepEqual(recent(['C', 'B', 'C']), ['B', 'C']);
  // a blank between two of the same doesn't make them two songs
  assert.deepEqual(recent(['A', ' ', '', null, 'A', 'C ']), ['A']);
  assert.deepEqual(recent(['C']), []);
  // no title for the song on now: everything Icecast has was before it
  assert.deepEqual(recent(['A', 'B'], null), ['B', 'A']);
  assert.deepEqual(recent(['Golden Ivy - Vända Blad', '<b>&amp;</b> 東京', 'C']), ['<b>&amp;</b> 東京', 'Golden Ivy - Vända Blad']);
});

test('recently played: a song keeps its key when a newer one goes on top', () => {
  const keys = (recent) => withKeys(recent).map((r) => r.key);
  const before = keys(['B', 'A', 'B']);
  assert.equal(new Set(before).size, 3);
  assert.deepEqual(keys(['D', 'B', 'A', 'B']).slice(1), before);
  assert.deepEqual(keys(['A', 'B', 'A', 'B']).slice(1), before);
});

test('an unchanged list, or tape, stays the same object', () => {
  const list = () => read([source('a'), source('b')]);
  const first = list();
  assert.equal(keepSame(first, list()), first);
  const next = keepSame(first, read([source('a'), source('b', { title: 'D' })]));
  assert.notEqual(next, first);
  assert.equal(next[0], first[0]);
  assert.equal(next[1].title, 'D');
  assert.equal(keepSame(first, read([source('a')])).length, 1);
});

test('what Spotify is asked for', () => {
  assert.equal(spotifyQuery('Björk - Hunter [FLAC].flac'), 'Björk - Hunter');
});

test('a title that arrives as a number is still a title', () => {
  const [t] = readStations({ icestats: { source: { listenurl: 'http://x/a', title: 1979, playlist: { trackList: [{ title: 99 }, { title: 1979 }] } } } });
  assert.equal(t.title, '1979');
  assert.deepEqual(t.recent, ['99']);
});
