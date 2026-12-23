// A whole club in memory for the Worker tests: a real SQLite database with every migration
// applied, behind D1's interface, plus a browser that keeps its cookie. Nothing leaves the
// machine: fetch() is replaced, and an address the test didn't expect fails it.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { createHmac } from 'node:crypto';

// WORKER=/path/to/index.js runs the same tests against another copy of the Worker
const worker = (await import(process.env.WORKER || '../worker/index.js')).default;

const MIGRATIONS = new URL('../migrations/', import.meta.url);

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of readdirSync(MIGRATIONS).sort()) {
    db.exec(`BEGIN;${readFileSync(new URL(f, MIGRATIONS), 'utf8')};COMMIT;`);
  }
  const prepare = (sql, args = []) => {
    // D1 takes ?1, ?2; node:sqlite wants those as named parameters
    const numbered = /\?\d/.test(sql);
    const run = (how) => {
      const stmt = db.prepare(sql.replace(/\?(\d+)/g, ':p$1'));
      return numbered ? stmt[how](Object.fromEntries(args.map((a, i) => [`p${i + 1}`, a]))) : stmt[how](...args);
    };
    const all = () => ({ results: run('all').map((r) => ({ ...r })) });
    return {
      bind: (...a) => prepare(sql, a),
      all: async () => all(),
      first: async () => { const r = run('get'); return r ? { ...r } : null; },
      run: async () => ({ meta: { changes: Number(run('run').changes) } }),
      now: () => (/^\s*(SELECT|WITH)|\bRETURNING\b/i.test(sql) ? all() : { meta: { changes: Number(run('run').changes) } }),
    };
  };
  return {
    prepare,
    batch: async (list) => {
      db.exec('BEGIN');
      try { const out = list.map((s) => s.now()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    sql: (q, ...a) => db.prepare(q).all(...a).map((r) => ({ ...r })),
  };
}

const TWILIO = { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'token', TWILIO_MESSAGING_SERVICE_SID: 'MG1' };

export function club({ texts = true, ...extra } = {}) {
  const DB = d1();
  const sent = [];       // texts handed to Twilio: { to, body }
  const mail = [];       // admin mail
  const upstream = [];   // requests to Whatbox
  const routes = {};     // hostname -> (request) => Response, for a test to fill in
  const waits = [];
  const env = {
    DB, DOOR_OPEN: '1', TURNSTILE_SECRET: 's', TURNSTILE_SITE_KEY: 'k', BACKSTAGE_KEY: 'whatbox-key',
    JOIN_WELCOME: 'welcome', ALERT_TO: 'admin@example.com', STATIONS: 'jungle ozric', WATCH_GRACE: '10',
    ALERT_MAIL: { send: async (m) => mail.push(m.raw) },
    ASSETS: { fetch: async (r) => new Response(`asset ${new URL(r.url).pathname}`) },
    ...(texts ? TWILIO : {}), ...extra,
  };
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init && init.body ? { duplex: 'half', ...init } : init);
    const { hostname } = new URL(req.url);
    if (routes[hostname]) return routes[hostname](req);
    if (hostname === 'challenges.cloudflare.com') return Response.json({ success: (await req.formData()).get('response') === 'human' });
    if (hostname === 'api.twilio.com') {
      const f = await req.formData();
      sent.push({ to: f.get('To'), body: f.get('Body') });
      return Response.json({ sid: 'SM1' }, { status: 201 });
    }
    if (/^(pioneer|nginx)\.softboys\.club$/.test(hostname)) { upstream.push(req); return new Response('whatbox', { headers: { 'cache-control': 'max-age=60' } }); }
    throw new Error(`unexpected fetch: ${req.url}`);
  };
  const ctx = { waitUntil: (p) => waits.push(p) };
  const settle = async () => { while (waits.length) await waits.shift(); };

  const visitor = (ip = '203.0.113.1') => {
    let cookie = '';
    const go = async (url, init = {}) => {
      const headers = new Headers({ 'cf-connecting-ip': ip, ...init.headers });
      if (cookie) headers.set('cookie', `sbc_theme=pirate; ${cookie}`);
      const res = await worker.fetch(new Request(new URL(url, 'https://softboys.club'), { redirect: 'manual', ...init, headers }), env, ctx);
      const set = res.headers.get('set-cookie');
      if (set) cookie = /Max-Age=0/.test(set) ? '' : set.split(';')[0];
      await settle();
      return res;
    };
    const api = async (path, body, headers = {}) => {
      const res = await go(`/api/${path}`, body === undefined ? {} : {
        method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://softboys.club', ...headers }, body: JSON.stringify(body),
      });
      return { status: res.status, ...(await res.json()) };
    };
    return { go, api, get cookie() { return cookie; } };
  };
  const join = async (username, more = {}, ip) => {
    const v = visitor(ip);
    const out = await v.api('join', { username, password: 'secret', turnstile: 'human', ...more });
    if (out.id) await v.api('join/confirm', { id: out.id, code: lastCode() });
    return v;
  };
  const lastCode = () => /code is (\d{6})/.exec(sent.at(-1).body)[1];
  const admin = async (username, ...rest) => {
    const v = await join(username, ...rest);
    DB.sql("UPDATE users SET role = 'admin' WHERE username = ?", username);
    return v;
  };
  const cron = async (expr, time = Date.now()) => { await worker.scheduled({ cron: expr, scheduledTime: time }, env, ctx); await settle(); };
  // a text from a phone, signed the way Twilio signs it
  const textIn = async (from, body, more = {}) => {
    const url = 'https://softboys.club/api/sms';
    const p = { From: from, Body: body, ...more };
    const data = url + Object.keys(p).sort().map((k) => k + p[k]).join('');
    const res = await worker.fetch(new Request(url, {
      method: 'POST', body: new URLSearchParams(p),
      headers: { 'x-twilio-signature': createHmac('sha1', env.TWILIO_AUTH_TOKEN).update(data).digest('base64') },
    }), env, ctx);
    return { status: res.status, text: await res.text() };
  };
  return { env, sql: DB.sql, sent, mail, upstream, routes, waits, visitor, join, admin, lastCode, cron, textIn };
}
