import test from 'node:test';
import assert from 'node:assert/strict';
import { JOIN, MOUNT, frontOf, keepPick, keptPick, nameTape, readCrate, search } from '../src/jukebox.js';
import { club } from './club.mjs';
import { page } from './page.mjs';

const crate = readCrate({
  scenes: ['dub', 'house', 'pop'],
  records: [{ id: 1, a: 'Beyoncé', t: 'One', s: 1, y: 2022, c: 1 }, { id: 2, a: 'Tubby', t: 'Dub Break', s: 0 }],
  songs: [['aaaaaaa', 1, 'Beyoncé', 'Break', 100, 120, '1A', [1]], ['bbbbbbb', 2, 'Tubby', 'Beyond', 90, 70, '', []]],
});

test('the crate: songs know their record and what follows them, and empty shelves are left out', () => {
  assert.equal(crate.song.get('aaaaaaa').next[0].title, 'Beyond');
  assert.equal(crate.song.get('bbbbbbb').record.title, 'Dub Break');
  assert.deepEqual(crate.shelves.map((s) => s.name), ['dub', 'house']);
  assert.match(crate.records[0].cover, /\/covers\/1\.webp$/);
  assert.equal(crate.records[1].cover, null);
});

test('search: every word, any order, no accents, and what starts with it first', () => {
  const codes = (text) => search(crate, text).map((s) => s.code);
  assert.deepEqual(codes('beyonce break'), ['aaaaaaa']);
  assert.deepEqual(codes('break'), ['aaaaaaa', 'bbbbbbb']);
  assert.deepEqual(codes('beyond'), ['bbbbbbb']);
  assert.deepEqual(codes('tubby nothing'), []);
  assert.deepEqual(codes('  '), []);
});

test('only ansi and pirate have a front of their own, and only the jukebox is renamed', () => {
  assert.equal(frontOf('ansi').door, 'get on aux');
  assert.equal(frontOf('pirate').front, 'pirate');
  for (const t of ['classic', 'jelly', 'oil']) assert.equal(frontOf(t).front, 'jukebox');
  const tracks = [{ id: MOUNT, station: 'jukebox' }, { id: '/folk', station: 'folk' }];
  assert.deepEqual(nameTape(tracks, 'ansi').map((t) => t.station), ['aux', 'folk']);
  assert.equal(nameTape(null, 'ansi'), null);
});

test("a visitor's pick waits while they join, once, and not for long", (t) => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  t.after(() => { delete globalThis.localStorage; });
  assert.equal(keptPick(), null);
  keepPick(crate.song.get('aaaaaaa'), 1000);
  assert.equal(keptPick(2000).code, 'aaaaaaa');
  assert.equal(keptPick(2000), null);
  keepPick(crate.song.get('aaaaaaa'), 1000);
  assert.equal(keptPick(1000 + 2 * 3600e3), null);
});

test('the door sends a visitor who picked a song back to the jukebox', async () => {
  const c = club();
  await c.join('friend');
  const p = await page(c.visitor(), `https://softboys.club${JOIN}`, ['club.js', 'join/door.js']);
  const form = p.$('#login-form');
  form.username.value = 'friend';
  form.password.value = 'secret';
  form.fire('submit');
  await p.settle();
  assert.deepEqual(p.went, ['https://softboys.club/?jukebox']);
});
