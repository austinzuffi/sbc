// What the December 2026 security audit found, one test each: every one failed before its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { club } from './club.mjs';

const P = 'https://pioneer.softboys.club';

// ---- the pioneer gate ----

test('the archive is fetched from its own address, whatever port or scheme was asked for', async () => {
  const c = club();
  const m = await c.join('bird');
  const { base } = await m.api('cast-pass');
  const pass = new URL(base).pathname;
  await m.go('https://pioneer.softboys.club:8443/A/?x=1');
  await m.go('http://pioneer.softboys.club:8080/A/?x=1');
  await c.visitor().go(`http://pioneer.softboys.club:8080${pass}A/?x=1`);
  assert.deepEqual(c.upstream.map((r) => r.url), Array(3).fill(`${P}/A/?x=1`));
});

test('only real share links are public, read only, and no old shared login goes along', async () => {
  const c = club();
  const v = c.visitor();
  const authorization = 'Basic b2xkOmxvZ2lu';
  for (const [method, path] of [['DELETE', '/s/..%2fAlbum/'], ['GET', '/s/..%2fAlbum/a.mp3'], ['DELETE', '/s/abcdefg'], ['GET', '/s/abcdefg/x']]) {
    const res = await v.go(P + path, { method, headers: { authorization, 'sec-fetch-dest': 'empty' } });
    assert.equal(res.status, 401, `${method} ${path}`);
  }
  assert.equal(c.upstream.length, 0);
  assert.equal((await v.go(`${P}/s/abcdefg`, { headers: { authorization } })).status, 200);
  assert.equal((await v.go(`${P}/s/abcdefgh.jpg`)).status, 200);
  assert.equal(c.upstream[0].headers.get('authorization'), null);
});
