import test from 'node:test';
import assert from 'node:assert/strict';
import { createPace, createShow, loadPack, SCALES } from '../src/milkdrop.js';

const pack = await loadPack();
const sets = pack.getSets();
const run = (show, n) => Array.from({ length: n }, () => show.next().name);

test('the pack: every name in a set is a preset', () => {
  const all = pack.getPresets();
  assert.equal(Object.keys(all).length, 50);
  for (const names of Object.values(sets)) for (const n of names) assert.ok(all[n], n);
});

test('a station plays its own set, with every third one from the rest', () => {
  for (const station of ['ozric', 'jungle', 'avalon', 'blackberry', 'perfectbeat', 'lofi', 'folk']) {
    const show = createShow(pack);
    assert.equal(show.tune(`/${station}`, 'jelly'), true);
    run(show, 30).forEach((name, i) => assert.equal(sets[station].includes(name), i % 3 !== 2, `${station} ${i}`));
  }
});

test('the ansi and pirate sets join in with their theme', () => {
  const show = createShow(pack);
  show.tune('/lofi', 'pirate');
  const own = run(show, 60).filter((_, i) => i % 3 !== 2);
  assert.ok(own.every((n) => sets.lofi.includes(n) || sets.pirate.includes(n)));
  assert.ok(sets.lofi.every((n) => own.includes(n)) && sets.pirate.every((n) => own.includes(n)));
});

test('a station without a set gets all 50 before any repeats', () => {
  for (const mount of ['/live', '', undefined, '/constructor']) {
    const show = createShow(pack);
    show.tune(mount, 'ansi');
    assert.equal(new Set(run(show, 50)).size, 50);
  }
});

test('never the same one twice in a row, and only a new station changes the picture', () => {
  const show = createShow(pack);
  show.tune('/lofi', 'jelly');
  const names = run(show, 600);
  names.forEach((n, i) => assert.notEqual(n, names[i - 1]));
  assert.equal(show.tune('/lofi', 'jelly'), false);
  assert.equal(show.tune('/lofi', 'ansi'), false);
  assert.equal(show.tune('/folk', 'ansi'), true);
});

test('a preset that is too slow is not picked again, unless they all are', () => {
  const show = createShow(pack);
  show.tune('/lofi', 'jelly');
  show.skip(sets.lofi[0]);
  assert.ok(!run(show, 90).includes(sets.lofi[0]));
  sets.lofi.forEach((n) => show.skip(n));
  assert.ok(sets.lofi.includes(show.next().name));
});

test('pace: smaller step by step, then drop; a hidden tab does not count', () => {
  const did = [];
  const pace = createPace({ smaller: (s) => did.push(s), drop: () => did.push('drop') });
  let t = 1;
  const play = (fps, seconds) => { for (let i = 0; i < fps * seconds; i += 1) pace(t += 1000 / fps); };
  play(60, 30);
  assert.deepEqual(did, []);
  play(15, 6); play(60, 12);          // one slow stretch: a preset compiling
  assert.deepEqual(did, []);
  t += 60000; play(30, 20);           // hidden for a minute
  assert.deepEqual(did, []);
  play(12, 60);
  assert.deepEqual(did.slice(0, 4), [...SCALES.slice(1), 'drop']);
});
