import test from 'node:test';
import assert from 'node:assert/strict';
import { club } from './club.mjs';

const song = (n, by) => ({ code: `song00${n}`, title: `A - ${n}`, by });

// the club with a jukebox: what was put in its queue lands in puts
function withJukebox(state) {
  const c = club(), puts = [];
  c.routes['nginx.softboys.club'] = async (r) => {
    assert.ok(r.headers.get('x-backstage-key'));
    if (r.method !== 'PUT') return state ? Response.json(state) : new Response('', { status: 404 });
    puts.push([new URL(r.url).pathname.replace(/\d{13}/, 'MS'), await r.text()]);
    return new Response(null, { status: 201 });
  };
  return { c, puts };
}

test('jukebox: members pick, visitors log in first', async () => {
  const { c, puts } = withJukebox({ now: song(1, null), next: [] });
  assert.equal((await c.visitor().api('jukebox', { code: 'song002' })).status, 401);
  assert.equal((await (await c.join('bird')).api('jukebox', { code: 'song002', by: 'boss' })).status, 202);
  assert.deepEqual(puts, [['/jukebox/q/MS-song002', 'bird']]);
});

test('jukebox: no odd codes, no song twice, five in line each', async () => {
  const { c, puts } = withJukebox({ now: null, next: [1, 2, 3, 4, 5].map((n) => song(n, 'bird')) });
  const bird = await c.join('bird'), cat = await c.join('cat');
  for (const code of ['', '../../x', 'toolong1', undefined]) assert.equal((await cat.api('jukebox', { code })).status, 400);
  assert.equal((await cat.api('jukebox', { code: 'song001' })).status, 409);
  assert.equal((await bird.api('jukebox', { code: 'song009' })).status, 409);
  assert.equal((await cat.api('jukebox', { code: 'song009' })).status, 202);
  assert.equal(puts.length, 1);
});

test('jukebox: you take back your own song, on or in line, and only yours', async () => {
  const { c, puts } = withJukebox({ now: song(1, 'bird'), next: [song(2, 'bird'), song(3, 'cat')] });
  const bird = await c.join('bird');
  assert.equal((await bird.api('jukebox/back', { code: 'song003' })).status, 409);
  assert.equal((await bird.api('jukebox/back', { code: 'song001' })).status, 202);
  assert.equal((await bird.api('jukebox/back', { code: 'song002' })).status, 202);
  assert.deepEqual(puts.map((p) => p[1]), ['-bird', '-bird']);
});

test('jukebox: says so when it is off, and slows down a button masher', async () => {
  const off = withJukebox(null);
  assert.equal((await (await off.c.join('bird')).api('jukebox', { code: 'song001' })).status, 503);
  const { c } = withJukebox({ now: null, next: [] });
  const bird = await c.join('bird');
  for (let i = 0; i < 40; i++) assert.equal((await bird.api('jukebox', { code: 'song001' })).status, 202);
  assert.equal((await bird.api('jukebox', { code: 'song001' })).status, 429);
});
