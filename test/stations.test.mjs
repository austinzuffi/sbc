import test from 'node:test';
import assert from 'node:assert/strict';
import { keepSame, readStations } from '../src/stations.js';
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
