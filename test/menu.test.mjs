import test from 'node:test';
import assert from 'node:assert/strict';
import { LETTERS, NUMBERS, PAGE, dayOf, labelOf, placeOf, rackOf, requestMenu, split, wallPages } from '../src/menu.js';
import { readCrate } from '../src/jukebox.js';

// 12 kinds of 4 records with 5 songs each; every song goes well into the next three
const scenes = Array.from({ length: 12 }, (_, i) => `kind ${i}`);
const records = Array.from({ length: 48 }, (_, i) => ({ id: i + 1, a: `artist ${i}`, t: `record ${i}`, s: i % 12 }));
const songs = records.flatMap((r) => Array.from({ length: 5 }, (_, n) => [`c${r.id}-${n}`, r.id, r.a, `song ${n}`, 200, 120, '8A', []]));
songs.forEach((s, i) => { s[7] = [1, 2, 3].map((n) => (i + n) % songs.length); });
const crate = readCrate({ scenes, records, songs });
const goesWell = [{ code: 'c1-0', title: 'artist 0 - song 0' }, { code: 'c2-0', title: 'artist 1 - song 0' }];

test('a letter and a number are one title, and every pair is used once', () => {
  const seen = new Set();
  for (let page = 0; page < 10; page++) for (let i = 0; i < PAGE; i++) {
    const label = labelOf(page, i);
    assert.deepEqual(placeOf(label[0], label[1]), { page, i });
    seen.add(label);
  }
  assert.equal(seen.size, LETTERS.length * NUMBERS.length);
  assert.equal(labelOf(0, 0), 'A1');
  assert.equal(labelOf(5, 9), 'B0');
  assert.equal(placeOf('I', '1'), null);
});

test('the wall box: what goes well first, then nine kinds of music, no song twice on a page', () => {
  const pages = wallPages(crate, goesWell, 100);
  assert.equal(pages.length, 10);
  assert.deepEqual(pages[0].songs.slice(0, 2).map((s) => s.code), ['c1-0', 'c2-0']);
  for (const { songs: on } of pages) {
    assert.equal(on.length, PAGE);
    assert.equal(new Set(on.map((s) => s.code)).size, PAGE);
  }
  for (const page of pages.slice(1)) {
    assert.ok(page.songs.every((s) => s.record.scene === page.name));
    assert.equal(new Set(page.songs.slice(0, 4).map((s) => s.record.id)).size, 4);   // all four records before a second song
  }
  assert.equal(new Set(pages.map((p) => p.name)).size, 10);
});

test('everyone has the same titles on the same day, and others the next', () => {
  const codes = (day) => wallPages(crate, goesWell, day).slice(1).flatMap((p) => p.songs.map((s) => s.code)).join();
  assert.equal(codes(100), codes(100));
  assert.notEqual(codes(100), codes(101));
  assert.equal(dayOf(new Date('2026-12-29T00:00:00Z')), dayOf(new Date('2026-12-29T23:59:59Z')));
});

test("before the crate is there, the first page has the station's own titles", () => {
  assert.deepEqual(wallPages(null, goesWell, 1), [{ name: null, songs: [{ code: 'c1-0', artist: 'artist 0', title: 'song 0' }, { code: 'c2-0', artist: 'artist 1', title: 'song 0' }] }]);
  assert.deepEqual(split('No artist'), { artist: '', title: 'No artist' });
  assert.deepEqual(split('A - B - C'), { artist: 'A', title: 'B - C' });
});

test('the request channel: a record keeps its number, and the song changes with the day', () => {
  const one = requestMenu(crate, 7), two = requestMenu(crate, 8);
  assert.equal(one.length, 48);
  assert.equal(one[0].number, '101');
  assert.deepEqual(one.map((m) => m.number), two.map((m) => m.number));
  assert.ok(one.every((m) => m.song.record.id + 100 === Number(m.number)));
  assert.ok(one.some((m, i) => m.song.code !== two[i].song.code));
});

test('the pages of covers fit their window, two leaves on a wide one', () => {
  for (const [w, h] of [[1040, 430], [940, 230], [1700, 700], [700, 300], [360, 500], [2400, 1100], [660, 120]]) {
    const { leaves, cols, rows, cover } = rackOf(w, h, false);
    assert.equal(leaves, w >= 640 ? 2 : 1);
    assert.ok(cols * (cover + 10) <= w / leaves, `${w}x${h}: ${cols} of ${cover} across`);
    if (cover > 40) assert.ok(rows * (cover + 10 + 42) <= h, `${w}x${h}: ${rows} of ${cover} down`);
    assert.ok(cols * rows >= 2);
  }
  assert.deepEqual(rackOf(366, 0, true), { leaves: 1, cols: 3, rows: 3, cover: 104 });
});
