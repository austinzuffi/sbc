import test from 'node:test';
import assert from 'node:assert/strict';
import { club } from './club.mjs';

const PHONE = '(415) 555-0123';
const E164 = '+14155550123';
const at = (iso) => ({ apis: ['Date'], now: new Date(iso) });
const NOON = '2026-12-22T20:00:00Z';    // Pacific
const NIGHT = '2026-12-22T08:00:00Z';

test('join without a number logs you in; status says who you are', async () => {
  const c = club();
  const v = await c.join('Bird');
  const s = await v.api('status');
  assert.equal(s.user.username, 'bird');
  assert.equal(s.user.phoneEnds, null);
  assert.equal(s.user.dispatcher, false);
  assert.equal((await c.visitor().api('status')).user, null);
});

test('join refuses bots, bad input, taken names and too many from one place', async () => {
  const c = club();
  const v = c.visitor();
  const join = (b) => v.api('join', { username: 'someone', password: 'secret', turnstile: 'human', ...b });
  assert.equal((await join({ turnstile: 'bot' })).status, 403);
  assert.equal((await join({ username: 'a' })).status, 400);
  assert.equal((await join({ password: '1234' })).status, 400);
  assert.equal((await join({ phone: '123' })).status, 400);
  assert.equal((await join({ smsConsent: true })).status, 400);
  assert.equal((await join({})).status, 200);
  assert.equal((await join({ username: 'SomeOne' })).status, 409);
  for (const n of [1, 2, 3, 4]) assert.equal((await join({ username: `user${n}` })).status, 200);
  assert.equal((await join({ username: 'user5' })).status, 429);
});

test('join with a number waits for the texted code', async () => {
  const c = club();
  const v = c.visitor();
  const out = await v.api('join', { username: 'bird', password: 'secret', turnstile: 'human', phone: PHONE, smsConsent: true });
  assert.equal(c.sql('SELECT * FROM users').length, 0);
  assert.equal(c.sent[0].to, E164);
  assert.equal((await v.api('join/confirm', { id: out.id, code: 'nope' })).status, 401);
  assert.equal((await v.api('join/confirm', { id: out.id, code: c.lastCode() })).status, 200);
  assert.equal((await v.api('join/confirm', { id: out.id, code: c.lastCode() })).status, 410);
  const { user } = await v.api('status');
  assert.deepEqual([user.phoneEnds, user.phoneConfirmed, user.texts], ['0123', true, true]);
});

test('a code gives out after five wrong tries', async () => {
  const c = club();
  const v = c.visitor();
  const { id } = await v.api('join', { username: 'bird', password: 'secret', turnstile: 'human', phone: PHONE });
  for (let i = 0; i < 5; i++) assert.equal((await v.api('join/confirm', { id, code: 'x' })).status, 401);
  assert.equal((await v.api('join/confirm', { id, code: c.lastCode() })).status, 429);
});

test('login, logout, and the brake on guessing', async () => {
  const c = club();
  await c.join('bird');
  const v = c.visitor();
  assert.equal((await v.api('login', { username: 'BIRD', password: 'secret' })).status, 200);
  assert.ok((await v.api('status')).user);
  await v.api('logout', {});
  assert.equal((await v.api('status')).user, null);
  for (let i = 0; i < 10; i++) assert.equal((await v.api('login', { username: 'bird', password: 'x' })).status, 401);
  assert.equal((await v.api('login', { username: 'bird', password: 'secret' })).status, 429);
});

test('login by texted code hides the number', async () => {
  const c = club();
  await c.join('bird', { phone: PHONE });
  const v = c.visitor();
  const out = await v.api('login/code', { username: 'bird', turnstile: 'human' });
  assert.match(out.phone, /-0123$/);
  assert.ok(!out.phone.includes('415'));
  assert.equal((await v.api('login/code/confirm', { id: out.id, code: c.lastCode() })).username, 'bird');
});

test('a new password logs out the other devices, not this one', async () => {
  const c = club();
  const here = await c.join('bird');
  const there = c.visitor();
  await there.api('login', { username: 'bird', password: 'secret' });
  assert.equal((await here.api('password', { password: 'better', current: 'secret' })).status, 200);
  assert.ok((await here.api('status')).user);
  assert.equal((await there.api('status')).user, null);
});

test('changing the number needs a code and drops the texts opt-in', async () => {
  const c = club();
  const v = await c.join('bird', { phone: PHONE, smsConsent: true });
  const other = await c.join('warlock');
  const { id } = await v.api('phone', { phone: '4155550199', current: 'secret', turnstile: 'human' });
  assert.equal((await other.api('phone/confirm', { id, code: c.lastCode() })).status, 410);
  const { user } = await v.api('phone/confirm', { id, code: c.lastCode() });
  assert.deepEqual([user.phoneEnds, user.texts], ['0199', false]);
  assert.equal((await v.api('texts', { on: true })).texts, true);
  assert.equal((await v.api('texts', { on: false })).texts, false);
});

test('posts only from our own pages, as JSON, and small', async () => {
  const c = club();
  const v = c.visitor();
  assert.equal((await v.api('login', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await v.api('login', {}, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await v.api('login', { username: 'x'.repeat(5000) })).status, 413);
  assert.equal((await v.api('nothing')).status, 404);
});

test('dispatch: admins only, to everyone opted in once, never at night or twice', async (t) => {
  t.mock.timers.enable(at(NOON));
  const c = club();
  const boss = await c.admin('boss');
  const m = await c.join('bird', { phone: PHONE, smsConsent: true });
  await c.join('quiet', { phone: '4155550144' });
  await c.textIn('+14155550177', 'Join!');
  await c.textIn(E164, 'JOIN');            // also a member: counted once
  assert.equal((await m.api('dispatch')).status, 403);
  const desk = await boss.api('dispatch');
  assert.deepEqual([desk.reach, desk.textOnly, desk.quiet], [2, 1, false]);
  c.sent.length = 0;
  assert.equal((await boss.api('dispatch', { body: 'party', expect: 5 })).status, 409);
  const out = await boss.api('dispatch', { body: 'party', expect: 2 });
  assert.deepEqual([out.sent, out.failed], [2, 0]);
  assert.equal(c.sent[0].body, 'Soft Boys Club: party\nReply STOP to stop.');
  assert.equal((await boss.api('dispatch', { body: 'party', expect: 2 })).status, 409);
  t.mock.timers.setTime(Date.parse(NIGHT) + 86400e3);
  assert.equal((await boss.api('dispatch', { body: 'again', expect: 2 })).status, 409);
});

test('dispatch learns from Twilio who stopped', async (t) => {
  t.mock.timers.enable(at(NOON));
  const c = club();
  const boss = await c.admin('boss');
  await c.join('bird', { phone: PHONE, smsConsent: true });
  c.routes['api.twilio.com'] = () => Response.json({ code: 21610 }, { status: 400 });
  const out = await boss.api('dispatch', { body: 'hi', expect: 1 });
  assert.deepEqual([out.sent, out.failed, out.stopped], [0, 1, 1]);
  assert.equal((await boss.api('dispatch')).reach, 0);
});

test('texts in: JOIN, STOP, START, and nothing unsigned', async () => {
  const c = club();
  const m = await c.join('bird', { phone: PHONE, smsConsent: true });
  assert.match((await c.textIn('+14155550177', 'join')).text, /welcome/);
  await c.textIn(E164, 'STOP');
  assert.equal((await m.api('status')).user.texts, false);
  assert.equal((await c.visitor().api('login/code', { username: 'bird', turnstile: 'human' })).status, 409);
  await c.textIn(E164, 'start');
  assert.equal((await m.api('status')).user.texts, true);
  await c.textIn('+14155550177', 'STOP');
  assert.ok(!/<Message>/.test((await c.textIn('+14155550177', 'JOIN')).text));   // Twilio welcomes these itself
  const res = await c.visitor().go('/api/sms', { method: 'POST', body: new URLSearchParams({ From: E164, Body: 'STOP' }) });
  assert.equal(res.status, 403);
});

test('pioneer: members get through with the key, others go to the door', async () => {
  const c = club();
  const P = 'https://pioneer.softboys.club';
  const out = await c.visitor().go(`${P}/Album/`);
  assert.equal(out.status, 302);
  assert.match(out.headers.get('location'), /softboys\.club\/join\/\?next=/);
  assert.equal((await c.visitor().go(`${P}/a.mp3`, { headers: { 'sec-fetch-dest': 'audio' } })).status, 401);
  assert.equal(c.upstream.length, 0);
  const m = await c.join('bird');
  const res = await m.go(`${P}/a.mp3`, { headers: { range: 'bytes=0-1', 'x-backstage-key': 'forged' } });
  assert.equal(res.headers.get('cache-control'), 'private, max-age=60');
  const up = c.upstream.at(-1).headers;
  assert.deepEqual([up.get('x-backstage-key'), up.get('range')], ['whatbox-key', 'bytes=0-1']);
  assert.ok(!up.get('cookie').includes('sbc_session'));
  assert.equal((await m.go(`${P}/Album/`, { method: 'DELETE' })).status, 403);
  assert.equal((await (await c.admin('boss')).go(`${P}/Album/`, { method: 'DELETE' })).status, 200);
  await c.visitor().go(`${P}/s/abcdefg`, { headers: { 'x-backstage-key': 'forged' } });
  assert.equal(c.upstream.at(-1).headers.get('x-backstage-key'), null);
});

test('a cast pass reads, only reads, and only while genuine', async () => {
  const c = club();
  assert.equal((await c.visitor().api('cast-pass')).status, 401);
  const { base } = await (await c.join('bird')).api('cast-pass');
  const tv = c.visitor();
  const res = await tv.go(`${base}Album/a.mp3`);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(new URL(c.upstream.at(-1).url).pathname, '/Album/a.mp3');
  assert.equal((await tv.go(`${base}Album/`, { method: 'DELETE' })).status, 405);
  assert.equal((await tv.go(`${base.replace('/c/1.', '/c/2.')}Album/`)).status, 401);
});

test('a cast pass never sends the key to another host', async () => {
  const c = club();
  const { base } = await (await c.join('bird')).api('cast-pass');
  for (const path of ['/evil.example/x', './/evil.example/x', '%2e//evil.example/x', '\\evil.example/x']) {
    const sent = c.upstream.length;
    // a harness without this host may refuse the fetch; where it went is what counts
    c.routes['evil.example'] = async () => new Response('evil');
    await c.visitor().go(base + path);
    assert.equal(c.upstream.length, sent + 1, path);
    assert.equal(new URL(c.upstream.at(-1).url).hostname, 'pioneer.softboys.club', path);
  }
});

test('the folio is for members, the desk for admins', async () => {
  const c = club();
  const V = 'https://vip.softboys.club';
  assert.equal((await c.visitor().go(`${V}/`)).status, 302);
  const m = await c.join('bird');
  assert.equal(await (await m.go(`${V}/`)).text(), 'asset /vip/');
  assert.equal((await m.go(`${V}/dispatch/`)).status, 404);
  assert.equal((await m.go(`${V}/secrets`)).status, 404);
  assert.equal((await (await c.admin('boss')).go(`${V}/dispatch/`)).status, 200);
  assert.equal((await m.go('/vip/')).status, 301);
});

test('grab: admins only, and the log comes back newest first', async () => {
  const c = club();
  const t = Math.floor(Date.now() / 1000);
  c.routes['nginx.softboys.club'] = async (r) => (r.method === 'PUT'
    ? new Response(null, { status: /\/q\/jungle-/.test(r.url) ? 201 : 404 })
    : new Response(`${t - 9}\tjungle\tA - B\tconverting\tAlbum\n${t}\tjungle\ta - b\ton pioneer\tAlbum\n1\tjungle\told\tfailed\t\n`));
  assert.equal((await (await c.join('bird')).api('grab', { mount: '/jungle', title: 'x' })).status, 403);
  const boss = await c.admin('boss');
  assert.equal((await boss.api('grab', { mount: '/jungle', title: 'A - B' })).status, 202);
  assert.equal((await boss.api('grab', { mount: '/nope', title: 'A - B' })).status, 404);
  const { grabs } = await boss.api('grab');
  assert.deepEqual(grabs.map((g) => g.status), ['on pioneer']);
});

test('station watch: one mail when it goes, one when it is back', async (t) => {
  t.mock.timers.enable(at(NOON));
  const c = club();
  let mounts = ['ozric'];
  c.routes['icecast.softboys.club'] = () => Response.json({ icestats: { source: mounts.map((m) => ({ listenurl: `http://x/${m}` })) } });
  const tick = async () => { await c.cron('*/5 * * * *', Date.now()); t.mock.timers.setTime(Date.now() + 300e3); };
  await tick(); await tick();
  assert.equal(c.mail.length, 0);
  await tick(); await tick();
  assert.equal(c.mail.length, 1);
  assert.match(c.mail[0], /Off air: \/jungle/);
  mounts = ['ozric', 'jungle'];
  await tick(); await tick();
  assert.equal(c.mail.length, 2);
  assert.match(c.mail[1], /Back on air: \/jungle/);
});

test('the Monday email', async () => {
  const c = club();
  await c.join('bird', { phone: PHONE, smsConsent: true });
  c.routes['nginx.softboys.club'] = () => new Response('radio report', { headers: { 'last-modified': new Date().toUTCString() } });
  await c.cron('0 15 * * mon');
  assert.match(c.mail[0], /SBC weekly: 1 new member, 0 errors/);
  assert.match(c.mail[0], /bird, gave a number, wants texts/);
  assert.match(c.mail[0], /radio report/);
});

test('a crash is mailed once an hour and answered politely', async () => {
  const c = club({ ASSETS: { fetch: async () => { throw new Error('boom'); } } });
  assert.equal((await c.visitor().go('/')).status, 500);
  await c.visitor().go('/');
  assert.equal(c.mail.length, 1);
});

// ---- new in 1.0 ----

test('garbled characters stay out of what people read', async () => {
  const c = club();
  await c.join('bird', { phone: PHONE });
  const v = c.visitor();
  assert.equal((await v.api('login/code', { username: 'bird', turnstile: 'human' })).phone, '(•••) •••-0123');
  assert.match((await v.api('join', { username: 'x' })).error, /3–20/);
});

test('guesses sent all at once share the five tries', async () => {
  const c = club();
  const v = c.visitor();
  const { id } = await v.api('join', { username: 'bird', password: 'secret', turnstile: 'human', phone: PHONE });
  const out = await Promise.all(Array.from({ length: 20 }, () => v.api('join/confirm', { id, code: 'x' })));
  assert.equal(out.filter((o) => o.status === 401).length, 5);
});

test('likes: one row per song, only your own, and playable once pioneer has it', async () => {
  const c = club();
  const bird = await c.join('bird');
  const other = await c.join('warlock');
  assert.equal((await c.visitor().api('likes', { title: 'x' })).status, 401);
  assert.equal((await bird.api('likes', { title: ' ' })).status, 400);
  await bird.api('likes', { title: 'Björk - Hunter', station: 'Jungle' });
  await bird.api('likes', { title: 'björk - hunter [FLAC]', path: '/Homogenic/01 Hunter.mp3' });
  await bird.api('likes', { title: 'A - B' });
  const { likes } = await bird.api('likes');
  assert.deepEqual(likes.map((l) => l.title), ['A - B', 'Björk - Hunter']);
  assert.deepEqual([likes[1].station, likes[1].path], ['Jungle', 'Homogenic/01 Hunter.mp3']);
  await other.api('likes/remove', { id: likes[0].id });
  assert.equal((await bird.api('likes')).likes.length, 2);
  await bird.api('likes/remove', { id: likes[0].id });
  await bird.api('likes/remove', { title: 'BJÖRK - Hunter' });
  assert.equal((await bird.api('likes')).likes.length, 0);
  assert.equal((await other.api('likes')).likes.length, 0);
});

test('leaving takes everything with it, but remembers a STOP', async () => {
  const c = club();
  const v = await c.join('bird', { phone: PHONE, smsConsent: true });
  await v.api('likes', { title: 'A - B' });
  await c.textIn(E164, 'JOIN');
  await c.textIn(E164, 'STOP');
  assert.equal((await v.api('leave', { password: 'wrong' })).status, 401);
  assert.equal((await v.api('leave', { password: 'secret' })).status, 200);
  for (const table of ['users', 'sessions', 'likes']) assert.equal(c.sql(`SELECT * FROM ${table}`).length, 0, table);
  assert.deepEqual(c.sql('SELECT DISTINCT phone, payload, user_id FROM codes'), [{ phone: 'gone', payload: null, user_id: null }]);
  assert.equal(c.sql('SELECT * FROM subscribers').length, 1);
  assert.equal(v.cookie, '');
  assert.equal((await (await c.admin('boss')).api('leave', { password: 'secret' })).status, 409);
});

test('the hourly tidy forgets old codes, failures and logins', async (t) => {
  t.mock.timers.enable(at('2026-12-22T20:00:00Z'));
  const c = club();
  c.routes['icecast.softboys.club'] = () => Response.json({ icestats: {} });
  const v = c.visitor();
  await v.api('join', { username: 'bird', password: 'secret', turnstile: 'human', phone: PHONE });
  await v.api('login', { username: 'nobody', password: 'x' });
  t.mock.timers.setTime(Date.now() + 1800e3);
  await c.cron('*/5 * * * *', Date.now());            // half past: not yet
  assert.match(c.sql('SELECT payload FROM codes')[0].payload, /pass_hash/);
  await c.cron('*/5 * * * *', Date.now() + 1800e3);
  assert.equal(c.sql('SELECT payload FROM codes')[0].payload, null);
  t.mock.timers.setTime(Date.now() + 9 * 86400e3);
  await c.cron('*/5 * * * *', Date.parse('2027-01-01T00:00:00Z'));
  assert.equal(c.sql('SELECT * FROM codes').length + c.sql('SELECT * FROM failures').length, 0);
});

test('the Monday email says what people liked', async () => {
  const c = club();
  for (const name of ['bird', 'warlock']) await (await c.join(name)).api('likes', { title: 'A - B', station: 'Jungle' });
  await c.cron('0 15 * * mon');
  assert.match(c.mail[0], /2 × A - B \(Jungle\)/);
});

test('every file the vip pages ask for is served there', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const boss = await club().admin('boss');
  for (const page of ['', 'dispatch/']) {
    const html = readFileSync(new URL(`../public/vip/${page}index.html`, import.meta.url), 'utf8');
    const files = [...html.matchAll(/<(?:link|script)[^>]+(?:href|src)="([^":]+)"/g)].map((m) => m[1]);
    assert.ok(files.length > 4);
    for (const f of files) {
      const res = await boss.go(new URL(f, `https://vip.softboys.club/${page}`).href);
      assert.equal(res.status, 200, `${page}${f}`);
      assert.ok(existsSync(new URL(`../public${(await res.text()).replace('asset ', '')}`, import.meta.url)), f);
    }
  }
});

test('a missing built file is a 404 nobody keeps, not the front page', async () => {
  const page = new Response('<!DOCTYPE html>', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable' } });
  const c = club({ ASSETS: { fetch: async (r) => (/main-new\.js$/.test(r.url) ? new Response('js', { headers: { 'content-type': 'text/javascript' } }) : page.clone()) } });
  const gone = await c.visitor().go('/assets/main-old.js');
  assert.equal(gone.status, 404);
  assert.equal(gone.headers.get('cache-control'), 'no-store');
  assert.equal((await c.visitor().go('/assets/main-new.js')).status, 200);
  assert.equal((await c.visitor().go('/anything')).status, 200);
});
