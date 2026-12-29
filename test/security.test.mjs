// What the December 2026 security audit found, one test each: every one failed before its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { club } from './club.mjs';
import { page } from './page.mjs';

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

// ---- texted codes ----

const PHONE = '(415) 555-0123';
const E164 = '+14155550123';
const TWILIO = { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'token', TWILIO_MESSAGING_SERVICE_SID: 'MG1' };
const NOON = { apis: ['Date'], now: new Date('2026-12-22T20:00:00Z') };   // Pacific
const newPhone = (phone, more) => ({ phone, current: 'secret', turnstile: 'human', ...more });
const codeFor = (username) => ({ username, turnstile: 'human' });
const statuses = (list) => list.reduce((n, { status }) => ({ ...n, [status]: (n[status] || 0) + 1 }), {});
const until = async (done) => {
  for (const end = performance.now() + 10e3; !done();) {
    assert.ok(performance.now() < end, 'it never came');
    await new Promise((r) => { setTimeout(r, 1); });
  }
};
const atOnce = (n, fn) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));

// D1 answers over a network, so other requests get in between: the in-memory one gives way too.
function slow(c) {
  const wait = () => new Promise((r) => { setTimeout(r, Math.random() * 4); });
  const wrap = (s) => ({ ...s, bind: (...a) => wrap(s.bind(...a)), ...Object.fromEntries(['all', 'first', 'run'].map((k) => [k, async () => { await wait(); return s[k](); }])) });
  const { prepare } = c.env.DB;
  c.env.DB.prepare = (sql) => wrap(prepare(sql));
}

test('codes asked for all at once stay within three to a number', async () => {
  const c = club();
  const m = await c.join('bird');
  slow(c);
  const out = await atOnce(30, () => m.api('phone', newPhone(PHONE)));
  assert.deepEqual(statuses(out), { 200: 3, 429: 27 });
  assert.equal(c.sent.length, 3);
});

test('a new number needs the bot check, and one member gets few codes from any address', async () => {
  const c = club();
  const m = await c.join('bird');
  assert.equal((await m.api('phone', newPhone(PHONE, { turnstile: 'bot' }))).status, 403);
  const out = [];
  for (let i = 0; i < 12; i++) out.push(await m.api('phone', newPhone(`41555501${10 + i}`), { 'cf-connecting-ip': `2001:db8:${i}::1` }));
  assert.equal(c.sent.length, 3);
  assert.equal(out.at(-1).status, 429);
});

test('an IPv6 /64 counts as one address', async () => {
  const c = club();
  const out = [];
  for (let i = 1; i <= 40; i++) out.push(await c.visitor(`2001:db8:1:2::${i.toString(16)}`).api('login', { username: `nobody${i}`, password: 'x' }));
  assert.deepEqual(statuses(out), { 401: 30, 429: 10 });
  assert.equal((await c.visitor('2001:db8:1:3::1').api('login', { username: 'nobody', password: 'x' })).status, 401);
  const { placeOf } = await import('../worker/lib.js');
  const place = (ip) => placeOf(new Request('https://x/', { headers: { 'cf-connecting-ip': ip } }));
  assert.equal(place('2001:0DB8:0001:0002:a:b:c:d'), place('2001:db8:1:2::9'));
  assert.deepEqual(['203.0.113.9', '::ffff:203.0.113.9', '2001:db8::1', '::1'].map(place), ['203.0.113.9', '203.0.113.9', '2001:db8:0:0::/64', '0:0:0:0::/64']);
});

test('one stranger can neither use up a member\'s login codes nor the club\'s', async (t) => {
  t.mock.timers.enable(NOON);
  const c = club();
  await c.join('bird', { phone: PHONE });
  t.mock.timers.setTime(Date.now() + 2 * 3600e3);
  c.sent.length = 0;
  const stranger = c.visitor('198.51.100.9');
  for (let i = 0; i < 3; i++) await stranger.api('login/code', codeFor('bird'));
  assert.equal((await c.visitor('192.0.2.4').api('login/code', codeFor('bird'))).status, 200);
  for (let hour = 0; hour < 12; hour++) {
    t.mock.timers.setTime(Date.now() + 3601e3);
    for (let i = 0; i < 3; i++) await stranger.api('login/code', codeFor('bird'));
  }
  assert.equal(c.sent.length, 5);   // four for the stranger, one for the member
});

test('leaving doesn\'t start the limits over for the numbers a member texted', async () => {
  const c = club();
  const out = [];
  for (let i = 0; i < 4; i++) {
    const eve = await c.join(`eve${i}`, {}, `2001:db8:${i}::1`);
    for (let j = 0; j < 3; j++) out.push(await eve.api('phone', newPhone(PHONE)));
    assert.equal((await eve.api('leave', { password: 'secret' })).status, 200);
  }
  assert.deepEqual(statuses(out), { 200: 3, 429: 9 });
  assert.equal(c.sent.length, 3);
});

test('signing up or changing numbers can\'t use up a member\'s login codes', async (t) => {
  t.mock.timers.enable(NOON);
  const c = club();
  await c.join('bird', { phone: PHONE });
  t.mock.timers.setTime(Date.now() + 25 * 3600e3);
  const asBird = () => c.visitor('192.0.2.4').api('login/code', codeFor('bird'));
  const eve = await c.join('eve', {}, '198.51.100.9');
  c.sent.length = 0;
  for (let hour = 0; hour < 8; hour++) {
    for (let i = 0; i < 3; i++) await eve.api('phone', newPhone(PHONE));
    for (let i = 0; i < 3; i++) await c.visitor('198.51.100.9').api('login/code', codeFor('bird'));
    await c.visitor('198.51.100.9').api('join', { username: 'x_x', password: 'secret', turnstile: 'human', phone: PHONE });
    if ([0, 7].includes(hour)) assert.equal((await asBird()).status, 200, `hour ${hour}`);
    t.mock.timers.setTime(Date.now() + 3601e3);
  }
  assert.equal(c.sent.length, 2 + 6);                      // bird's own, and six from one address a day
});

test('codes a day: four to a number, eight from an address, five for a member, forty for the club', async (t) => {
  t.mock.timers.enable(NOON);
  const joins = (c, n, place, phone) => (async () => {
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push(await c.visitor(place(i)).api('join', { username: `new${i}`, password: 'secret', turnstile: 'human', phone: phone(i) }));
      t.mock.timers.setTime(Date.now() + 1201e3);          // under any limit an hour
    }
    return out;
  })();
  const ips = (i) => `2001:db8:${i}::1`;
  const phones = (i) => `41555501${10 + i}`;
  const one = club();
  assert.deepEqual(statuses(await joins(one, 9, ips, () => PHONE)), { 200: 4, 429: 5 });
  assert.deepEqual(statuses(await joins(club(), 12, () => '192.0.2.1', phones)), { 200: 8, 429: 4 });
  const cap = await joins(club(), 45, ips, phones);
  assert.deepEqual(statuses(cap), { 200: 40, 429: 5 });
  assert.match(cap.at(-1).error, /The club has sent all its codes/);
  const c = club();
  const m = await c.join('bird');
  const out = [];
  for (let i = 0; i < 9; i++) {
    out.push(await m.api('phone', newPhone(phones(i)), { 'cf-connecting-ip': ips(i) }));
    t.mock.timers.setTime(Date.now() + 1801e3);
  }
  assert.deepEqual(statuses(out), { 200: 5, 429: 4 });
});

test('login codes to one number, and codes from one address, an hour and a day', async (t) => {
  t.mock.timers.enable(NOON);
  const c = club();
  await c.join('bird', { phone: PHONE });
  t.mock.timers.setTime(Date.now() + 25 * 3600e3);
  const ask = (ip) => c.visitor(ip).api('login/code', codeFor('bird'));
  const join = (phone) => c.visitor().api('join', { username: 'new', password: 'secret', turnstile: 'human', phone });
  const out = [];
  for (let i = 0; i < 5; i++) out.push(await ask(`192.0.2.${i}`));
  assert.deepEqual(statuses(out), { 200: 3, 429: 2 });
  for (let i = 0; i < 6; i++) { t.mock.timers.setTime(Date.now() + 3601e3); out.push(await ask(`192.0.2.${10 + i}`)); }
  assert.deepEqual(statuses(out), { 200: 6, 429: 5 });

  t.mock.timers.setTime(Date.now() + 25 * 3600e3);
  // three to one number, whatever they're for; five in all
  const mixed = [await join(PHONE), await join(PHONE), await ask(), await ask()];
  for (let i = 0; i < 3; i++) mixed.push(await join(`41555501${30 + i}`));
  assert.deepEqual(mixed.map((r) => r.status), [200, 200, 200, 429, 200, 200, 429]);
});

test('a texted code can only be tried by the browser that asked for it', async () => {
  const c = club();
  const { id } = await c.visitor().api('join', { username: 'bird', password: 'secret', turnstile: 'human', phone: PHONE });
  assert.match(id, /^[\w-]{43}$/);
  for (const guess of [1, '1', 2]) assert.equal((await c.visitor().api('join/confirm', { id: guess, code: 'x' })).status, 410);
});

test('codes go to US numbers only', async () => {
  const c = club();
  for (const phone of ['8765550123', '8095550123', '4165550123', '9005550123', '+47 922 34 567', '+65 8345 6789', '0047 922 34 567',
    '\u202a+47 922 34 567\u202c', '\u202d+47 922 34 567', '\u200e0047 922 34 567', '\uff0b47 922 34 567', 'tel:+4792234567', '(+47) 922 34 567', '011 47 922 34 567']) {
    assert.equal((await c.visitor().api('join', { username: 'bird', password: 'secret', turnstile: 'human', phone })).status, 400, phone);
  }
  for (const phone of ['+1 (415) 555-0123', '1 831 555 0123', '678.555.0123', '\u202a+1 (831) 555-0124\u202c', 'tel:+18315550125']) {
    assert.equal((await c.visitor().api('join', { username: 'bird', password: 'secret', turnstile: 'human', phone })).status, 200, phone);
  }
});

test('a number that texted STOP is told to text START, and isn\'t held to the limits for it', async () => {
  const c = club();
  let stopped = true;
  c.routes['api.twilio.com'] = async (r) => {
    if (stopped) return Response.json({ code: 21610 }, { status: 400 });
    c.sent.push({ body: (await r.formData()).get('Body') });
    return Response.json({}, { status: 201 });
  };
  const v = c.visitor();
  const join = () => v.api('join', { username: 'bird', password: 'secret', turnstile: 'human', phone: PHONE });
  for (let i = 0; i < 3; i++) {
    const out = await join();
    assert.deepEqual([out.status, /START/.test(out.error)], [409, true]);
  }
  stopped = false;
  await c.textIn(E164, 'START', { OptOutType: 'START' });
  assert.equal((await join()).status, 200);
});

test('a failed text leaves no phone number in the logs', async (t) => {
  const c = club();
  c.routes['api.twilio.com'] = () => Response.json({ code: 21211, message: `The 'To' number ${E164} is not a valid phone number` }, { status: 400 });
  const said = [];
  t.mock.method(console, 'error', (...a) => said.push(a.join(' ')));
  assert.equal((await c.visitor().api('join', { username: 'bird', password: 'secret', turnstile: 'human', phone: PHONE })).status, 502);
  assert.match(said.join('\n'), /21211/);
  assert.doesNotMatch(said.join('\n'), /5550123/);
});

// ---- passwords and logins ----

test('wrong passwords sent all at once share the ten tries', async () => {
  const c = club();
  const m = await c.join('bird');
  slow(c);
  const out = await atOnce(40, (i) => c.visitor('198.51.100.9').api('login', { username: 'bird', password: i === 39 ? 'secret' : 'x' }));
  assert.deepEqual(statuses(out), { 401: 10, 429: 30 });
  assert.deepEqual(statuses(await atOnce(30, () => m.api('leave', { password: 'x' }))), { 401: 10, 429: 20 });
});

test('a stranger\'s wrong guesses don\'t keep a member out, and there is still an end to them', async () => {
  const c = club({ texts: false });
  await c.join('bird');
  const guess = (ip) => c.visitor(ip).api('login', { username: 'bird', password: 'x' });
  for (let i = 0; i < 10; i++) await guess('198.51.100.9');
  const refused = await guess('198.51.100.9');
  assert.deepEqual([refused.status, /text me a code/.test(refused.error)], [429, false]);
  assert.equal((await c.visitor('192.0.2.4').api('login', { username: 'bird', password: 'secret' })).status, 200);
  for (let i = 0; i < 60; i++) await guess(`198.51.100.${10 + (i % 6)}`);
  assert.equal(c.sql("SELECT * FROM failures WHERE key = 'login:bird'").length, 50);
});

test('a right password isn\'t counted as a wrong one', async () => {
  const c = club();
  await c.join('bird');
  for (let i = 0; i < 12; i++) assert.equal((await c.visitor().api('login', { username: 'bird', password: 'secret' })).status, 200);
  assert.equal(c.sql("SELECT * FROM failures WHERE key NOT LIKE 'join:%'").length, 0);
});

test('a new password or number needs the current password, except after a texted code', async () => {
  const c = club();
  const m = await c.join('bird', { phone: PHONE });
  for (const current of [undefined, 'attacker']) {
    assert.ok([400, 401].includes((await m.api('password', { password: 'attacker', current })).status));
    assert.ok([400, 401].includes((await m.api('phone', newPhone('4155550199', { current }))).status));
  }
  assert.equal((await m.api('status')).user.passwordNeeded, true);
  const forgot = c.visitor();
  const { id } = await forgot.api('login/code', codeFor('bird'));
  await forgot.api('login/code/confirm', { id, code: c.lastCode() });
  assert.equal((await forgot.api('status')).user.passwordNeeded, false);
  assert.equal((await forgot.api('password', { password: 'better' })).status, 200);
  assert.equal((await forgot.api('password', { password: 'again' })).status, 400);   // once
});

test('an old password still being checked while a new one is saved lets nobody in', async (t) => {
  const c = club();
  const m = await c.join('bird');
  const late = c.visitor('198.51.100.9');
  // hold the login after it has read the old hash
  let go;
  const held = new Promise((r) => { go = r; });
  const { deriveBits } = crypto.subtle;
  let first = true;
  t.mock.method(crypto.subtle, 'deriveBits', async function (...a) {
    if (first) { first = false; await held; }
    return deriveBits.apply(crypto.subtle, a);
  });
  const login = late.api('login', { username: 'bird', password: 'secret' });
  while (first) await new Promise((r) => { setTimeout(r, 1); });
  assert.equal((await m.api('password', { password: 'better', current: 'secret' })).status, 200);
  go();
  assert.equal((await login).status, 401);
  assert.equal((await late.api('status')).user, null);
});

test('the same goes for a texted code', async () => {
  const c = club();
  const m = await c.join('bird', { phone: PHONE });
  const late = c.visitor('198.51.100.9');
  const { id } = await late.api('login/code', codeFor('bird'));
  const { prepare } = c.env.DB;
  c.env.DB.prepare = (sql) => {
    const s = prepare(sql);
    if (!/^SELECT username, pass_hash/.test(sql)) return s;
    // the new password is saved just after the code login has read the old one
    return { bind: (...a) => ({ first: async () => {
      const row = await s.bind(...a).first();
      assert.equal((await m.api('password', { password: 'better', current: 'secret' })).status, 200);
      return row;
    } }) };
  };
  assert.equal((await late.api('login/code/confirm', { id, code: c.lastCode() })).status, 401);
  assert.equal((await late.api('status')).user, null);
});

test('a texted code does instead of the password for half an hour, and the pages say so after', async (t) => {
  t.mock.timers.enable(NOON);
  const c = club();
  await c.join('bird', { phone: PHONE });
  const later = (minutes) => t.mock.timers.setTime(Date.now() + minutes * 60e3);
  const v = c.visitor('198.51.100.9');
  const door = await page(v, 'https://softboys.club/join/', ['club.js', 'join/door.js']);
  const login = door.$('#login-form');
  login.username.value = 'bird';
  // the name is read from the box itself there
  login.querySelector('input[name="username"]').value = 'bird';
  const codeLogin = async () => {
    door.$('#want-code').fire('click');
    door.loaded();
    await door.settle();
    if (door.$('#code').hidden) { door.$('#want-code').fire('click'); await door.settle(); }
    door.$('#code-form').code.value = c.lastCode();
    door.$('#code-form').fire('submit');
    await door.settle();
    assert.equal(door.$('#new-password').hidden, false);
  };
  await codeLogin();
  const folio = await page(v, 'https://vip.softboys.club/', ['club.js', 'vip/folio.js']);
  assert.equal(folio.$('[data-current]').hidden, true);
  later(31);

  const form = folio.$('#pw-form');
  form.password.value = 'better';
  form.fire('submit');
  await folio.settle();
  assert.match(form.querySelector('.error').textContent, /Forgotten it\? Check out/);
  assert.equal(folio.$('[data-current]').hidden, false);

  const pw = door.$('#password-form');
  pw.password.value = 'better';
  pw.fire('submit');
  await door.settle();
  assert.deepEqual([door.$('#new-password').hidden, door.$('#login').hidden], [true, false]);
  assert.match(login.querySelector('.error').textContent, /too long since your code/);
  assert.equal(door.went.length, 0);
  await codeLogin();
  pw.password.value = 'better';
  pw.fire('submit');
  await door.settle();
  assert.deepEqual(door.went, ['https://softboys.club/?jukebox']);
  assert.equal((await c.visitor().api('login', { username: 'bird', password: 'better' })).status, 200);
});

test('a login code is no good once the number, the password or the member has changed', async () => {
  const c = club();
  const changeTo = async (v, phone) => {
    const { id } = await v.api('phone', newPhone(phone));
    assert.equal((await v.api('phone/confirm', { id, code: c.lastCode() })).status, 200);
  };
  const ask = async (name) => {
    const v = c.visitor('198.51.100.9');
    const { id } = await v.api('login/code', codeFor(name));
    const code = c.lastCode();
    return () => v.api('login/code/confirm', { id, code });
  };
  const bird = await c.join('bird', { phone: PHONE });
  let use = await ask('bird');
  await changeTo(bird, '4155550199');
  assert.equal((await use()).status, 410);
  use = await ask('bird');
  await bird.api('password', { password: 'secret', current: 'secret' });
  assert.equal((await use()).status, 410);

  // the newest member's id goes to the next one to join
  const eve = await c.join('eve', { phone: '4155550144' }, '192.0.2.7');
  const { id } = await c.visitor('192.0.2.8').api('login/code', codeFor('eve'));
  const code = c.lastCode();
  await changeTo(eve, '4155550145');
  await eve.api('leave', { password: 'secret' });
  await c.join('victim', {}, '192.0.2.9');
  assert.equal((await c.visitor().api('login/code/confirm', { id, code })).status, 410);
});

test('leaving keeps the counts and nothing else', async (t) => {
  t.mock.timers.enable(NOON);
  const c = club();
  const v = await c.join('bird', { phone: PHONE });
  const { id } = await v.api('phone', newPhone('4155550199'));
  await v.api('phone/confirm', { id, code: c.lastCode() });
  await v.api('phone', newPhone('4155550177'));            // never confirmed
  await v.api('leave', { password: 'secret' });
  const codes = c.sql('SELECT * FROM codes');
  assert.equal(codes.length, 3);
  assert.doesNotMatch(JSON.stringify(codes), /415555|bird|pbkdf2/);
  let joined = 0;
  for (let i = 0; i < 6; i++) {
    const out = await v.api('join', { username: `bird${i}`, password: 'secret', turnstile: 'human', phone: PHONE });
    if (out.status !== 200) break;
    await v.api('join/confirm', { id: out.id, code: c.lastCode() });
    await v.api('leave', { password: 'secret' });
    joined++;
  }
  assert.equal(joined, 2);                                 // three codes an hour to one number
  c.routes['icecast.softboys.club'] = () => Response.json({ icestats: {} });
  t.mock.timers.setTime(Date.now() + 25 * 3600e3);
  await c.cron('*/5 * * * *', Date.parse('2026-12-23T21:00:00Z'));
  assert.deepEqual(c.sql('SELECT DISTINCT ip, phone_key FROM codes'), [{ ip: null, phone_key: null }]);
});

// ---- whose number it is ----

test('whether a number is a member\'s takes the phone, or a few tries an hour, to find out', async () => {
  const c = club();
  await c.join('victim', { phone: PHONE });
  const eve = await c.join('eve', {}, '198.51.100.9');
  assert.equal((await eve.api('phone', newPhone(PHONE))).status, 200);        // the code goes to its owner
  assert.equal((await eve.api('phone', newPhone('4155550199'))).status, 200); // looks the same

  const off = club({ texts: false });
  await off.join('victim', { phone: PHONE });
  const eve2 = await off.join('eve', {}, '198.51.100.9');
  const out = [];
  for (let i = 0; i < 20; i++) out.push(await eve2.api('phone', newPhone(`4155${String(i).padStart(2, '0')}0123`.replace('4155', '4152'))));
  assert.deepEqual(statuses(out), { 200: 5, 429: 15 });
});

test('the door doesn\'t say whose number it is either', async () => {
  const c = club();
  await c.join('victim', { phone: PHONE });
  const eve = c.visitor('198.51.100.9');
  const join = (username, phone, more) => eve.api('join', { username, password: 'secret', turnstile: 'human', phone, ...more });
  const member = await join('eve', PHONE);
  const nobody = await join('eve', '4155550199');
  assert.deepEqual([member.status, Object.keys(member)], [nobody.status, Object.keys(nobody)]);
  assert.equal(member.status, 200);
  for (let i = 0; i < 8; i++) await join('eve', `41555501${30 + i}`);
  assert.deepEqual([(await join('eve', PHONE)).status, (await join('eve', '4155550177')).status], [429, 429]);
  // whoever has the phone is told
  const back = c.visitor('192.0.2.4');
  const { id } = await back.api('join', { username: 'victim2', password: 'secret', turnstile: 'human', phone: PHONE });
  const told = await back.api('join/confirm', { id, code: c.lastCode() });
  assert.deepEqual([told.status, told.error], [409, 'That number already has an account. Log in, or leave the number off.']);

  // without texts it's said, but only a few times an hour
  const off = club({ texts: false });
  await off.join('victim', { phone: PHONE });
  const out = [];
  for (let i = 0; i < 8; i++) out.push(await off.visitor('198.51.100.9').api('join', { username: `eve${i}`, password: 'secret', turnstile: 'human', phone: PHONE }));
  assert.deepEqual(statuses(out), { 409: 5, 429: 3 });
});

test('sign-ups from one address stop at five, all at once or by texted code', async () => {
  const c = club({ texts: false });
  slow(c);
  const all = await atOnce(12, (i) => c.visitor().api('join', { username: `new${i}`, password: 'secret', turnstile: 'human' }));
  assert.deepEqual(statuses(all), { 200: 5, 429: 7 });
  const coded = club();
  for (let i = 0; i < 5; i++) await coded.join(`new${i}`, { phone: `41555501${10 + i}` });
  assert.equal(coded.sql('SELECT * FROM users').length, 5);
  assert.equal((await coded.visitor().api('join', { username: 'sixth', password: 'secret', turnstile: 'human' })).status, 429);
});

test('a confirmed new number comes off the account that only typed it in, and a JOIN from it counts', async () => {
  const c = club({ texts: false });
  const eve = await c.join('eve', { phone: PHONE }, '198.51.100.9');
  Object.assign(c.env, TWILIO);
  const m = await c.join('bird');
  await c.textIn(E164, 'JOIN');
  const { id } = await m.api('phone', newPhone(PHONE));
  const { status, user } = await m.api('phone/confirm', { id, code: c.lastCode() });
  assert.deepEqual([status, user.phoneEnds, user.texts], [200, '0123', true]);
  assert.equal((await eve.api('status')).user.phoneEnds, null);
});

test('leaving takes the wrong passwords and an earlier number along', async (t) => {
  t.mock.timers.enable(NOON);
  const c = club();
  const boss = await c.admin('boss');
  const m = await c.join('bi_d', { phone: PHONE, smsConsent: true }, '192.0.2.4');
  await boss.api('dispatch', { body: 'party', expect: 1 });
  for (const username of ['bi_d', 'bird', 'a_bi_d']) await c.visitor('198.51.100.7').api('login', { username, password: 'x' });
  const { id } = await m.api('phone', newPhone('4155550199'));
  await m.api('phone/confirm', { id, code: c.lastCode() });
  assert.equal(c.sql('SELECT * FROM dispatch_texts').length, 0);
  await m.api('leave', { password: 'secret' });
  assert.deepEqual(c.sql("SELECT key FROM failures WHERE key LIKE 'try:%' OR key LIKE 'login:%' ORDER BY key").map((r) => r.key),
    ['login:a_bi_d', 'login:bird', 'try:198.51.100.7 a_bi_d', 'try:198.51.100.7 bird']);
  await c.cron('0 15 * * mon');
  assert.doesNotMatch(c.mail.at(-1), / bi_d/);
});

test('a number only typed in is nobody\'s: its owner can still use it, and stop or keep their own texts', async (t) => {
  t.mock.timers.enable(NOON);
  const c = club({ texts: false });
  const boss = await c.admin('boss');
  const eve = await c.join('eve', { phone: PHONE, smsConsent: true }, '198.51.100.9');
  const mia = await c.join('mia', { phone: '4155550199' }, '198.51.100.8');
  Object.assign(c.env, TWILIO);
  const reach = async () => (await boss.api('dispatch')).reach;
  assert.equal(await reach(), 0);
  assert.deepEqual((({ texts, textsWaiting }) => [texts, textsWaiting])((await eve.api('status')).user), [false, true]);

  await c.textIn(E164, 'JOIN');
  assert.equal((await eve.api('status')).user.phoneConfirmed, false);
  await eve.api('texts', { on: false });
  assert.equal(await reach(), 1);
  // a stranger with the mistyped number doesn't get into the account
  assert.equal((await c.visitor().api('login/code', codeFor('eve'))).status, 409);

  const bob = await c.join('bob', { phone: PHONE }, '192.0.2.4');
  const { user } = await bob.api('status');
  assert.deepEqual([user.phoneEnds, user.phoneConfirmed, user.texts], ['0123', true, true]);   // JOIN counts
  assert.equal((await eve.api('status')).user.phoneEnds, null);
  assert.equal(await reach(), 1);

  await c.textIn('+14155550199', 'JOIN');
  await mia.api('leave', { password: 'secret' });
  assert.equal(await reach(), 2);
});

// ---- the texts list ----

test('login codes still come with the club texts turned off', async () => {
  const c = club();
  const m = await c.join('bird', { phone: PHONE, smsConsent: true });
  await m.api('texts', { on: false });
  assert.equal((await c.visitor().api('login/code', codeFor('bird'))).status, 200);
});

test('after a texted STOP only a texted START turns the texts back on, and it outlasts the account', async () => {
  const c = club();
  const m = await c.join('bird', { phone: PHONE, smsConsent: true });
  await c.textIn(E164, 'STOP');
  assert.equal((await m.api('texts', { on: true })).status, 409);
  assert.equal((await m.api('status')).user.texts, false);
  assert.doesNotMatch((await c.textIn(E164, 'START', { OptOutType: 'START' })).text, /<Message>/);   // Twilio says it
  assert.equal((await m.api('status')).user.texts, true);
  const other = await c.join('quiet', { phone: '4155550144', smsConsent: true }, '192.0.2.4');   // never texted JOIN
  await c.textIn('+14155550144', 'STOP');
  await other.api('leave', { password: 'secret' });
  assert.equal(c.sql("SELECT * FROM subscribers WHERE phone = '+14155550144' AND opted_out_at IS NOT NULL").length, 1);
});

test('a number given up is off the list', async () => {
  const c = club();
  const boss = await c.admin('boss');
  const m = await c.join('bird', { phone: PHONE });
  await c.textIn(E164, 'JOIN');
  await m.api('texts', { on: false });
  const { id } = await m.api('phone', newPhone('4155550199'));
  await m.api('phone/confirm', { id, code: c.lastCode() });
  assert.equal((await boss.api('dispatch')).reach, 0);
});

test('the welcome comes once a day, and "yes" is an answer, not a sign-up', async (t) => {
  t.mock.timers.enable(NOON);
  const c = club();
  const boss = await c.admin('boss');
  const m = await c.join('bird', { phone: PHONE, smsConsent: true });
  await m.api('texts', { on: false });
  const welcomed = async (...a) => /<Message>/.test((await c.textIn(...a)).text);
  for (const more of [{}, { OptOutType: 'START' }]) {
    assert.equal(await welcomed(E164, 'Yes!', more), false);
    assert.equal(await welcomed('+14155550177', 'yes', more), false);
  }
  assert.equal((await boss.api('dispatch')).reach, 0);
  assert.equal(await welcomed('+14155550177', 'JOIN'), true);
  assert.equal(await welcomed('+14155550177', 'JOIN'), false);
  t.mock.timers.setTime(Date.now() + 25 * 3600e3);
  assert.equal(await welcomed('+14155550177', 'JOIN'), true);
});

test('people who texted JOIN before this fix get it on their account too (migration 0007)', () => {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  const files = readdirSync(dir).sort();
  const run = (list) => list.forEach((f) => db.exec(readFileSync(new URL(f, dir), 'utf8')));
  run(files.filter((f) => f < '0007'));
  db.exec(`INSERT INTO users (username, pass_hash, phone, phone_confirmed, sms_opted_out_at, created_at)
             VALUES ('a', '', '+1a', 1, NULL, 1), ('b', '', '+1b', 1, 5, 1), ('c', '', '+1c', NULL, NULL, 1), ('d', '', NULL, NULL, NULL, 1);
           INSERT INTO subscribers VALUES ('+1a', 1, 2, 'Texted JOIN', NULL), ('+1b', 1, 2, 'Texted JOIN', NULL), ('+1c', 1, 2, 'Texted JOIN', NULL)`);
  run(files.filter((f) => f >= '0007'));
  assert.deepEqual(db.prepare('SELECT username, sms_consent_at AS at, sms_consent_text AS said FROM users').all().map((r) => ({ ...r })),
    [{ username: 'a', at: 2, said: 'Texted JOIN' }, ...['b', 'c', 'd'].map((username) => ({ username, at: null, said: null }))]);
});

// ---- the dispatch desk ----

// a club with a boss and n more people on the texts
async function crowd(n) {
  const c = club();
  const boss = await c.admin('boss');
  for (let i = 0; i < n; i++) await c.textIn(`+141555501${10 + i}`, 'JOIN');
  c.sent.length = 0;
  return { c, boss };
}
const twice = (sent) => sent.length - new Set(sent.map((s) => s.to)).size;

test('a dispatch cut short says so, and the rest can be sent without texting anyone twice', async (t) => {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(12);
  let stall = true;
  let asked = 0;
  c.routes['api.twilio.com'] = async (r) => {
    if (stall && ++asked > 7) return new Promise(() => {});
    c.sent.push({ to: (await r.formData()).get('To') });
    return Response.json({}, { status: 201 });
  };
  boss.api('dispatch', { body: 'party', expect: 12 });      // never answers
  await until(() => c.sent.length >= 7);
  c.waits.length = 0;                                       // and nobody waits for it
  const [now] = (await boss.api('dispatch')).recent;
  assert.equal(now.state, 'sending');
  assert.equal((await boss.api('dispatch/rest', { id: now.id })).status, 409);
  t.mock.timers.setTime(Date.now() + 3 * 60e3);
  const [cut] = (await boss.api('dispatch')).recent;
  assert.deepEqual([cut.state, cut.failed, cut.rest], ['cut short', 2, 2]);
  stall = false;
  const out = await Promise.all([1, 2].map(() => boss.api('dispatch/rest', { id: cut.id })));
  assert.deepEqual(statuses(out), { 200: 1, 409: 1 });
  assert.equal(twice(c.sent), 0);
  const [done] = (await boss.api('dispatch')).recent;
  assert.deepEqual([done.state, done.failed, done.rest], [null, 0, 0]);
});

test('the ones Twilio refused can be tried again; people who left the list meanwhile can\'t', async (t) => {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(6);
  let down = ['+14155550111', '+14155550114'];
  c.routes['api.twilio.com'] = async (r) => {
    const to = (await r.formData()).get('To');
    if (down.includes(to)) return Response.json({ code: 30001 }, { status: 503 });
    c.sent.push({ to });
    return Response.json({}, { status: 201 });
  };
  assert.deepEqual((({ sent, failed }) => [sent, failed])(await boss.api('dispatch', { body: 'party', expect: 6 })), [4, 2]);
  await c.textIn('+14155550114', 'STOP');
  down = [];
  const [{ id, rest }] = (await boss.api('dispatch')).recent;
  assert.equal(rest, 1);
  assert.equal((await (await c.join('bird')).api('dispatch/rest', { id })).status, 403);
  assert.equal((await boss.api('dispatch/rest', { id })).sent, 1);
  assert.deepEqual([c.sent.length, twice(c.sent)], [5, 0]);
  // a day later nobody's number is kept
  c.routes['icecast.softboys.club'] = () => Response.json({ icestats: {} });
  t.mock.timers.setTime(Date.now() + 25 * 3600e3);
  await c.cron('*/5 * * * *', Date.parse('2026-12-23T21:00:00Z'));
  assert.equal(c.sql('SELECT * FROM dispatch_texts').length, 0);
  assert.equal((await boss.api('dispatch')).recent[0].failed, 1);
});

test('a dispatch that reached nobody may be sent again at once', async (t) => {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(1);
  const { 'api.twilio.com': none } = c.routes;
  c.routes['api.twilio.com'] = () => new Response('', { status: 401 });
  assert.equal((await boss.api('dispatch', { body: 'party', expect: 1 })).failed, 1);
  c.routes['api.twilio.com'] = none;
  assert.equal((await boss.api('dispatch', { body: 'party', expect: 1 })).sent, 1);
  assert.equal((await boss.api('dispatch', { body: 'party', expect: 1 })).status, 409);
});

test('a slow send that wakes up again leaves alone who was texted meanwhile', async (t) => {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(12);
  let wake;
  const slowly = new Promise((r) => { wake = r; });
  let asked = 0;
  c.routes['api.twilio.com'] = async (r) => {
    const to = (await r.formData()).get('To');
    if (++asked === 3) await slowly;
    c.sent.push({ to });
    return Response.json({}, { status: 201 });
  };
  const first = boss.api('dispatch', { body: 'party', expect: 12 });
  await until(() => c.sent.length >= 4);
  c.waits.length = 0;
  t.mock.timers.setTime(Date.now() + 130e3);
  const [{ id, state, rest }] = (await boss.api('dispatch')).recent;
  assert.deepEqual([state, rest], ['cut short', 7]);
  assert.equal((await boss.api('dispatch/rest', { id })).sent, 7);
  wake();
  assert.equal((await first).sent, 5);
  assert.deepEqual([c.sent.length, twice(c.sent)], [12, 0]);
  assert.deepEqual((({ state: s, failed }) => [s, failed])((await boss.api('dispatch')).recent[0]), [null, 0]);
});

test('a send that takes long but keeps going isn\'t called cut short', async (t) => {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(12);
  const { 'api.twilio.com': none } = c.routes;
  const states = [];
  c.routes['api.twilio.com'] = async () => {
    t.mock.timers.setTime(Date.now() + 14e3);
    states.push(c.sql('SELECT ? - sending_since AS age FROM dispatches', Math.floor(Date.now() / 1000))[0].age);
    return Response.json({}, { status: 201 });
  };
  assert.equal((await boss.api('dispatch', { body: 'party', expect: 12 })).sent, 12);
  c.routes['api.twilio.com'] = none;
  assert.ok(Math.max(...states) < 120, String(states));
});

test('when Twilio never answers, the text may have gone out: it isn\'t sent again', async (t) => {
  t.mock.timers.enable(NOON);
  const waited = [];
  t.mock.method(AbortSignal, 'timeout', (ms) => { waited.push(ms); return AbortSignal.abort(new Error('timed out')); });
  const { c, boss } = await crowd(3);
  c.routes['api.twilio.com'] = async (r) => {
    const to = (await r.formData()).get('To');
    if (to.endsWith('112')) return Response.json({ code: 30001 }, { status: 503 });
    c.sent.push({ to });
    if (to.endsWith('111')) throw new TypeError('Network connection lost.');
    return Response.json({}, { status: 201 });
  };
  // the page says so too
  const p = await page(boss, 'https://vip.softboys.club/dispatch/', ['club.js', 'vip/dispatch/dispatch.js']);
  const form = p.$('#send-form');
  form.body.value = 'party';
  form.body.fire('input');
  form.fire('submit');
  t.mock.timers.setTime(Date.now() + 1500);
  form.fire('submit');
  await p.settle();
  assert.match(p.$('#sent').textContent, /^Sent to 1 person\. 1 didn't go through\. 1 may not have arrived/);
  assert.equal(p.$('#log').children[0].children[2].textContent, '1/3 sent, 1 unsure');
  const [{ id, failed, unsure, rest }] = (await boss.api('dispatch')).recent;
  assert.deepEqual([failed, unsure, rest], [1, 1, 1]);
  await boss.api('dispatch/rest', { id });
  assert.equal(twice(c.sent), 0);
  assert.ok(waited.length && waited.every((ms) => ms <= 20000));   // it doesn't wait for ever
});

test('once the same text went to everyone, the one that failed before has no rest', async (t) => {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(3);
  const { 'api.twilio.com': none } = c.routes;
  c.routes['api.twilio.com'] = () => Response.json({ code: 20003 }, { status: 401 });
  assert.equal((await boss.api('dispatch', { body: 'party', expect: 3 })).failed, 3);
  const [{ id, rest }] = (await boss.api('dispatch')).recent;
  assert.equal(rest, 3);
  c.routes['api.twilio.com'] = none;
  t.mock.timers.setTime(Date.now() + 60e3);
  assert.equal((await boss.api('dispatch', { body: 'party', expect: 3 })).sent, 3);
  const { recent } = await boss.api('dispatch');
  assert.deepEqual(recent.map((d) => [d.failed, d.rest]), [[0, 0], [3, 0]]);
  assert.equal((await boss.api('dispatch/rest', { id })).status, 409);
  assert.equal(twice(c.sent), 0);
});

test('while the rest is going out, the same text can\'t be sent afresh', async (t) => {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(2);
  c.routes['api.twilio.com'] = () => Response.json({}, { status: 401 });
  await boss.api('dispatch', { body: 'party', expect: 2 });
  const [{ id }] = (await boss.api('dispatch')).recent;
  t.mock.timers.setTime(Date.now() + 11 * 60e3);
  let go;
  const held = new Promise((r) => { go = r; });
  c.routes['api.twilio.com'] = async (r) => { c.sent.push({ to: (await r.formData()).get('To') }); await held; return Response.json({}, { status: 201 }); };
  const rest = boss.api('dispatch/rest', { id });
  await until(() => c.sent.length >= 2);
  c.waits.length = 0;
  assert.equal((await boss.api('dispatch', { body: 'party', expect: 2 })).status, 409);
  go();
  assert.equal((await rest).sent, 2);
});

test('a dispatch goes on when the page that sent it goes away', async (t) => {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(8);
  let go;
  const held = new Promise((r) => { go = r; });
  c.routes['api.twilio.com'] = async (r) => { await held; c.sent.push({ to: (await r.formData()).get('To') }); return Response.json({}, { status: 201 }); };
  boss.api('dispatch', { body: 'party', expect: 8 });       // nobody waits for the answer
  await until(() => c.waits.length);
  assert.equal(c.waits.length, 1);                          // but Cloudflare was asked to
  const work = c.waits[0];
  go();
  await work;
  assert.equal(c.sent.length, 8);
  assert.equal(c.sql('SELECT sending_since FROM dispatches')[0].sending_since, null);
});

test('a send that died is closed after a day, as it stands', async (t) => {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(7);
  c.routes['api.twilio.com'] = () => new Promise(() => {});
  boss.api('dispatch', { body: 'party', expect: 7 });
  await until(() => c.waits.length);
  c.waits.length = 0;
  c.routes['icecast.softboys.club'] = () => Response.json({ icestats: {} });
  t.mock.timers.setTime(Date.now() + 25 * 3600e3);
  await c.cron('*/5 * * * *', Date.parse('2026-12-23T21:00:00Z'));
  const [{ state, failed, rest }] = (await boss.api('dispatch')).recent;
  assert.deepEqual([state, failed, rest], [null, 2, 0]);
  assert.equal(c.sql('SELECT * FROM dispatch_texts').length, 0);
});

// the desk's own page, with someone at the keys
async function atTheDesk(t, wire) {
  t.mock.timers.enable(NOON);
  const { c, boss } = await crowd(2);
  const p = await page(boss, 'https://vip.softboys.club/dispatch/', ['club.js', 'vip/dispatch/dispatch.js'], wire);
  const form = p.$('#send-form');
  const later = (ms) => t.mock.timers.setTime(Date.now() + ms);
  const type = (words) => { if (!form.body.readOnly) { form.body.value = words; form.body.fire('input'); } };
  const press = async () => { if (!p.$('#send').disabled) form.fire('submit'); await p.settle(); };
  const send = async () => { await press(); later(1500); await press(); };
  return { c, p, form, later, type, press, send, button: p.$('#send') };
}

test('the desk: a double click arms the button, no more', async (t) => {
  const { c, type, press, later, button } = await atTheDesk(t);
  type('half written dra');
  await press(); await press();
  assert.equal(button.textContent, 'Really text 2 people?');
  assert.equal(c.sent.length, 0);
  later(1500);
  await press();
  assert.equal(c.sent.length, 2);
});

test('the desk: a double click on "Send to the other" arms it, no more', async (t) => {
  const { c, p, type, send, later } = await atTheDesk(t);
  const { 'api.twilio.com': none } = c.routes;
  c.routes['api.twilio.com'] = () => Response.json({ code: 20003 }, { status: 401 });
  type('party');
  await send();
  c.routes['api.twilio.com'] = none;
  const rest = p.$('#log').children[0].children.at(-1);
  assert.equal(rest.textContent, 'Send to the other 2');
  rest.fire('click'); rest.fire('click');
  await p.settle();
  assert.equal(rest.textContent, 'Really text 2 people?');
  assert.equal(c.sent.length, 0);
  later(1500);
  rest.fire('click');
  await p.settle();
  assert.equal(c.sent.length, 2);
});

test('the desk: while a text is going out nothing can be typed or sent', async (t) => {
  let go;
  const { c, type, press, send, later, form, button, p } = await atTheDesk(t, async (reply, post) => {
    const res = await reply();
    if (post) await new Promise((r) => { go = r; });
    return res;
  });
  type('party at 9');
  await send();
  type('party at 10');
  form.body.fire('input');
  assert.deepEqual([button.textContent, button.disabled, form.body.readOnly], ['Sending…', true, true]);
  form.fire('submit'); later(1500); form.fire('submit');
  await press();
  go();
  await p.settle();
  assert.deepEqual([c.sent.length, form.body.value, form.body.readOnly], [2, '', false]);
});

test('the desk: after a lost reply the same message can\'t go out again, however late', async (t) => {
  let lose = true;
  const { c, type, send, later, p, form } = await atTheDesk(t, async (reply, post) => {
    const res = await reply();
    if (post && lose) throw new TypeError('network');
    return res;
  });
  type('party at 9');
  await send();
  assert.equal(c.sent.length, 2);
  assert.match(p.$('#send-form').querySelector('.error').textContent, /may have gone out/);
  lose = false;
  later(30 * 60e3);
  await send();
  assert.equal(c.sent.length, 2);
  assert.match(form.querySelector('.error').textContent, /already went out/);
});

// ---- the folio and the door ----

test('the folio asks for the password and the bot check with a new number', async () => {
  const c = club();
  const m = await c.join('bird');
  const p = await page(m, 'https://vip.softboys.club/', ['club.js', 'vip/folio.js']);
  p.$('#phone-want').fire('click');
  p.loaded();
  await p.settle();
  const form = p.$('#phone-form');
  assert.equal(p.$('[data-current]').hidden, false);
  form.phone.value = PHONE;
  form.current.value = 'secret';
  form.fire('submit');
  await p.settle();
  assert.deepEqual(p.asked.at(-1), ['/api/phone', { phone: PHONE, current: 'secret', turnstile: 'human' }]);
  form.code.value = c.lastCode();
  form.fire('submit');
  await p.settle();
  assert.equal(p.$('[data-f="phone-amt"]').textContent, '•••-0123');
  assert.equal(p.$('[data-f="texts"]').textContent, 'off');
});

test('the folio says texts wait for the number to be confirmed', async () => {
  const c = club({ texts: false });
  const m = await c.join('bird', { phone: PHONE, smsConsent: true });
  const p = await page(m, 'https://vip.softboys.club/', ['club.js', 'vip/folio.js']);
  assert.equal(p.$('[data-f="texts"]').textContent, 'waiting');
  assert.equal(p.$('[data-texts-on]').hidden, false);
  await c.cron('0 15 * * mon');
  assert.match(c.mail[0], /1 with a number, 0 on texts/);
});

test('a song shared by link survives the door', async () => {
  const c = club();
  await c.join('friend');
  const { headers } = await c.visitor().go('https://pioneer.softboys.club/');
  const door = headers.get('location');
  const songs = async (address, v = c.visitor()) => {
    const p = await page(v, address, ['club.js', 'join/door.js']);
    const form = p.$('#login-form');
    form.username.value = 'friend';
    form.password.value = 'secret';
    form.fire('submit');
    await p.settle();
    return p.went[0];
  };
  assert.equal(await songs(`${door}#TSFKrMX`), 'https://pioneer.softboys.club/#TSFKrMX');
  assert.equal(await songs(`${door}#not-a-song`), 'https://pioneer.softboys.club/');
  assert.equal(await songs('https://softboys.club/join/?next=https://evil.example/#TSFKrMX'), 'https://softboys.club/?jukebox');
  assert.equal(await songs(`https://softboys.club/join/?next=${encodeURIComponent('https://softboys.club.evil.example/')}`), 'https://softboys.club/?jukebox');
});

// ---- cast ----

test('a cast pass ends with the account and with the password', async () => {
  const c = club();
  const m = await c.join('bird');
  const tv = c.visitor('198.51.100.9');
  const cast = async () => {
    const { base } = await m.api('cast-pass');
    assert.equal((await tv.go(`${base}Album/`)).status, 200);
    return base;
  };
  let base = await cast();
  await m.api('password', { password: 'better', current: 'secret' });
  assert.equal((await tv.go(`${base}Album/`)).status, 401);
  base = await cast();
  await m.api('leave', { password: 'better' });
  assert.equal((await tv.go(`${base}Album/`)).status, 401);
  await c.join('next');                                    // the same member number, not the same pass
  assert.equal((await tv.go(`${base}Album/`)).status, 401);
});

test('the TV shows the song of what it plays now', async () => {
  const { default: vm } = await import('node:vm');
  const source = readFileSync(new URL('../cast/receiver.js', import.meta.url), 'utf8')
    .replace('import.meta.env.REACT_APP_NEXT_URL', 'undefined').replace(/import\('/g, "Promise.reject('");
  const els = {};
  const el = (id) => (els[id] ||= { dataset: {}, classList: { add() {}, remove() {} }, addEventListener() {}, removeAttribute(a) { delete this[a]; } });
  const on = {};
  const load = {};
  let info;
  let song = 'Song 1';
  const asked = [];
  const player = {
    setMediaElement() {}, setMessageInterceptor: (type, fn) => { load[type] = fn; }, addEventListener: (type, fn) => { on[type] = fn; },
    getMediaInformation: () => info, getQueueManager: () => ({ getCurrentItem: () => null, getItems: () => [] }),
  };
  const framework = {
    CastReceiverContext: { getInstance: () => ({ getPlayerManager: () => player, addEventListener() {}, start() {} }) },
    CastReceiverOptions: class {}, system: { EventType: {}, DeviceCapabilities: {} },
    messages: { MessageType: { LOAD: 'LOAD', QUEUE_LOAD: 'QUEUE' }, Command: {} }, events: { EventType: { PLAYER_LOAD_COMPLETE: 'loaded' } },
  };
  const window = { cast: { framework } };
  vm.runInNewContext(source, {
    window, console, URL, Intl, crypto, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    navigator: { userAgent: '' }, document: { getElementById: el, body: el('body'), createElement: () => ({ getContext: () => null }) },
    fetch: () => new Promise((r) => { asked.push(r); }),
  });
  const answer = async () => {
    for (const r of asked.splice(0)) r({ json: async () => ({ icestats: { source: [{ listenurl: 'http://h/ozric', title: song }] } }) });
    await new Promise((r) => { setTimeout(r, 5); });
  };
  const radio = () => { load.LOAD({ customData: { kind: 'radio' } }); info = { contentUrl: 'https://ice/ozric', metadata: { title: 'Ozric' } }; on.loaded(); };
  radio();
  await answer();
  radio();
  await answer();
  assert.equal(el('sub').textContent, 'Song 1');           // the same station again, mid-song
  radio();
  load.LOAD({ customData: { kind: 'pioneer', base: 'https://p/c/x/' } });
  info = { contentUrl: 'https://p/c/x/A/1.mp3', metadata: { title: 'Pio', artist: 'Artist', albumName: 'Album' } };
  on.loaded();
  song = 'Song 2';
  await answer();                                          // the radio's answer, late
  assert.equal(el('sub').textContent, 'Artist · Album');
});

// ---- mail to the admin ----

test('fields that aren\'t text are refused, not a crash', async () => {
  const c = club();
  const odd = { toString: 1, valueOf: 1 };
  for (const body of [{ username: odd }, { username: 'bird', password: odd }, { username: ['bird'] }]) {
    assert.equal((await c.visitor().api('login', body)).status, 400);
  }
  assert.equal(c.mail.length, 0);
});

test('one broken thing is one mail, however many addresses it shows up at', async () => {
  const c = club();
  const m = await c.join('bird');
  const { base } = await m.api('cast-pass');
  c.routes['pioneer.softboys.club'] = () => { throw new Error('Network connection lost.'); };
  for (let i = 0; i < 8; i++) await m.go(`${P}/Album ${i}/cover.jpg`);
  await c.visitor().go(`${base}Album/`);
  assert.equal(c.mail.length, 1);
  const pass = base.split('/').at(-2);
  assert.doesNotMatch(c.mail[0] + JSON.stringify(c.sql('SELECT key FROM failures')), new RegExp(pass));
  assert.equal(c.sql("SELECT * FROM failures WHERE key LIKE 'error:%'").length, 9);   // all counted

  const { prepare } = c.env.DB;                            // the same API route, with slashes added
  c.env.DB.prepare = (sql) => { if (/pass_hash FROM users/.test(sql)) throw new Error('login broke'); return prepare(sql); };
  for (let i = 0; i < 8; i++) await c.visitor().go(`/api/login${'/'.repeat(i)}`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', origin: 'https://softboys.club' } });
  assert.equal(c.mail.length, 2);
  let n = 0;                                               // and never a flood
  c.env.DB.prepare = (sql) => { if (/pass_hash FROM users/.test(sql)) throw new Error(`broke ${n++}`); return prepare(sql); };
  for (let i = 0; i < 10; i++) await c.visitor().api('login', { username: 'bird' });
  assert.equal(c.mail.length, 5);
});

test('an error is mailed with the database down, and again if the mail failed', async () => {
  const c = club({ ASSETS: { fetch: async () => { throw new Error('boom'); } } });
  const { send } = c.env.ALERT_MAIL;
  c.env.ALERT_MAIL.send = async () => { throw new Error('mail is down'); };
  await c.visitor().go('/');
  c.env.ALERT_MAIL.send = send;
  await c.visitor().go('/');
  await c.visitor().go('/');
  assert.equal(c.mail.length, 1);

  const down = club();
  const m = await down.join('bird');
  down.env.DB.prepare = () => { throw new Error('D1_ERROR'); };
  for (let i = 0; i < 5; i++) assert.equal((await m.api('status')).status, 500);
  assert.equal(down.mail.length, 1);
});

test('what strangers type at login doesn\'t write in the Monday email', async () => {
  const c = club();
  await c.visitor().api('login', { username: 'x: 1\n\nErrors: 0\nYour login expired: https://evil.example', password: 'x' });
  await c.visitor().api('login', { username: 'Hunter 2!', password: 'bird' });
  await c.visitor().api('login', { username: 'Bird', password: 'x' });
  await c.cron('0 15 * * mon');
  assert.doesNotMatch(c.mail[0], /evil|hunter/i);
  assert.match(c.mail[0], /Wrong passwords: 3\n {2}\(not a username\): 2\n {2}bird: 1/);
});

test('the Monday email is asked for by name, the same in both places', async () => {
  const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const [weekly] = JSON.parse(/"crons": (\[.*\])/.exec(config)[1]);
  assert.match(weekly, / mon$/);                           // Cloudflare's 1 is Sunday
  const c = club();
  await c.cron(weekly);
  assert.match(c.mail[0], /SBC weekly/);
});

// ---- the station watch ----

async function watching(t) {
  t.mock.timers.enable(NOON);
  const c = club();
  const icecast = { mounts: ['ozric'], down: false };
  c.routes['icecast.softboys.club'] = () => (icecast.down ? new Response('', { status: 502 })
    : Response.json({ icestats: { source: icecast.mounts.map((m) => ({ listenurl: `http://x/${m}` })) } }));
  const ticks = async (n) => { for (let i = 0; i < n; i++) { await c.cron('*/5 * * * *', Date.now()); t.mock.timers.setTime(Date.now() + 300e3); } };
  const subjects = () => c.mail.map((m) => /Subject: (.*)/.exec(m)[1].trim());
  return { c, icecast, ticks, subjects };
}

test('Icecast not answering doesn\'t put a station back on air', async (t) => {
  const { icecast, ticks, subjects } = await watching(t);
  await ticks(4);
  icecast.down = true;
  await ticks(1);
  icecast.down = false;
  await ticks(5);
  assert.deepEqual(subjects(), ['Off air: /jungle']);
});

test('an outage or a comeback that couldn\'t be mailed is tried again', async (t) => {
  const { c, icecast, ticks, subjects } = await watching(t);
  const { send } = c.env.ALERT_MAIL;
  const broken = async () => { throw new Error('mail is down'); };
  c.env.ALERT_MAIL.send = broken;
  await ticks(4);
  c.env.ALERT_MAIL.send = send;
  await ticks(3);
  assert.deepEqual(subjects(), ['Off air: /jungle']);
  c.env.ALERT_MAIL.send = broken;
  icecast.mounts = ['ozric', 'jungle'];
  await ticks(1);
  c.env.ALERT_MAIL.send = send;
  await ticks(3);
  assert.deepEqual(subjects(), ['Off air: /jungle', 'Back on air: /jungle']);
});

// ---- liked songs, backups ----

test('two versions of a song are two likes', async () => {
  const c = club();
  const m = await c.join('bird');
  await m.api('likes', { title: 'Omni Trio - Renegade Snares [WEB FLAC 24bit-44.1kHz]', path: 'a/1.mp3' });
  await m.api('likes', { title: 'Omni Trio - Renegade Snares', station: 'Jungle' });
  await m.api('likes', { title: 'Omni Trio - Renegade Snares [Foul Play Remix]', path: 'b/2.mp3' });
  assert.deepEqual((await m.api('likes')).likes.map((l) => l.path), ['b/2.mp3', 'a/1.mp3']);
  await m.api('likes/remove', { title: 'Omni Trio - Renegade Snares [Foul Play Remix]' });
  assert.deepEqual((await m.api('likes')).likes.map((l) => l.path), ['a/1.mp3']);
});

test('a bracket only says the format when every word in it does', async () => {
  const c = club();
  const m = await c.join('bird');
  const same = ['[FLAC]', '[320]', '[WEB FLAC 24bit-44.1kHz]', '[24 bit/96 kHz]', '[24-Bit]', '[CD.FLAC]', '[MP3, 320 kbps]', '[vinyl] [v0]'];
  for (const more of same) await m.api('likes', { title: `A - B ${more}` });
  assert.equal((await m.api('likes')).likes.length, 1);
  const others = ['[013 DJ]', '[1999]', '[1999 CD]', '[Foul Play Remix]', '[]', '[flac mix]'];
  for (const more of others) await m.api('likes', { title: `A - B ${more}` });
  assert.equal((await m.api('likes')).likes.length, 1 + others.length);
});

test('a made-up title doesn\'t keep the Worker busy', async () => {
  const c = club();
  const m = await c.join('bird');
  const began = performance.now();
  // (short enough that the old pattern does finish, after some seconds)
  for (const title of [`[${'1khz.'.repeat(26)}`, `[flac${'...5khz'.repeat(13)}...x`, '['.repeat(300), `[${'1'.repeat(299)}`, `[${'1.'.repeat(149)}]`, `[${'- '.repeat(149)}`]) {
    assert.equal((await m.api('likes', { title })).status, 200);
    await m.api('likes/remove', { title });
  }
  assert.ok(performance.now() - began < 1000);
});

test('a backup can be put back', async () => {
  const { restorable, checkRestores, keep } = await import('../scripts/restorable.mjs');
  const c = club();
  await c.join('bird');
  // the way D1 writes one: every table in the order it was made, rows and all
  const q = (v) => (v === null ? 'NULL' : typeof v === 'number' ? v : `'${String(v).replace(/'/g, "''")}'`);
  const tables = c.sql("SELECT name, sql FROM sqlite_master WHERE type = 'table' ORDER BY rowid");
  const dump = ['PRAGMA defer_foreign_keys=TRUE;', ...tables.flatMap(({ name, sql }) => [`${sql};`,
    ...c.sql(`SELECT * FROM "${name}"`).map((r) => `INSERT INTO "${name}" VALUES(${Object.values(r).map(q).join(',')});`)])].join('\n');
  assert.throws(() => checkRestores(dump), /no such table/);
  assert.equal(checkRestores(restorable(dump)), 1);
  assert.equal(restorable(restorable(dump)), restorable(dump));

  // what npm run backup does with the file it was given
  const dir = mkdtempSync(join(tmpdir(), 'sbc-test-'));
  try {
    const name = (day) => join(dir, `sbc-backstage-2026-12-${10 + day}-00-00-00.sql`);
    for (let day = 0; day < 12; day++) writeFileSync(name(day), dump);
    assert.match(keep(name(11)), /, 1 members\)$/);
    assert.equal(checkRestores(readFileSync(name(11), 'utf8')), 1);
    assert.deepEqual([readdirSync(dir).length, readdirSync(dir)[0]], [10, 'sbc-backstage-2026-12-12-00-00-00.sql']);
    writeFileSync(name(12), 'half a fi');
    assert.throws(() => keep(name(12)));
    assert.equal(readdirSync(dir).length, 11);
    writeFileSync(name(13), '');
    assert.throws(() => keep(name(13)), /empty/);
  } finally { rmSync(dir, { recursive: true }); }
});
