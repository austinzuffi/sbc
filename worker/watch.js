// The station watch: every 5 minutes (cron in wrangler.jsonc) check Icecast and mail the
// admin when a station has been off air for WATCH_GRACE minutes, and again when it's back.
//
// STATIONS (wrangler.jsonc var) lists the mounts that should always be on air. Icecast
// unreachable over https but fine over plain http (:24836) means its certificate broke.
// State lives in the watch table (migrations/0003_watch.sql).

import { sendAlert } from './alerts.js';

const HTTPS = 'https://icecast.softboys.club/status-json.xsl';
const PLAIN = 'http://icecast.softboys.club:24836/status-json.xsl';
const now = () => Math.floor(Date.now() / 1000);

async function readStatus(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000), cf: { cacheTtl: 0 } });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const sources = [].concat(((await res.json()).icestats || {}).source || []);
    return { mounts: new Set(sources.map((s) => new URL(s.listenurl).pathname.slice(1))) };
  } catch (e) {
    return { error: String((e && e.message) || e) };
  }
}

export async function watchStations(env) {
  const grace = Number(env.WATCH_GRACE || 10) * 60;
  const stations = String(env.STATIONS || '').split(/\s+/).filter(Boolean);
  const t = now();

  // What's wrong right now: key -> note (missing = fine)
  const problems = new Map();
  let status = await readStatus(HTTPS);
  if (status.error) {
    const plain = await readStatus(PLAIN);
    if (plain.error) {
      problems.set('icecast', `Icecast isn't answering (https: ${status.error}; http: ${plain.error}).`);
    } else {
      problems.set('icecast', `Icecast answers on http://…:24836 but not on https (${status.error}): ` +
        "likely the icecast.softboys.club certificate. The site's player uses https.");
      status = plain;
    }
  }
  if (status.mounts) {
    for (const m of stations) if (!status.mounts.has(m)) problems.set(`station:${m}`, `/${m} is off air.`);
  }

  const keys = ['icecast', ...stations.map((m) => `station:${m}`)];
  const rows = await env.DB.prepare(`SELECT * FROM watch WHERE key IN (${keys.map(() => '?').join(',')})`)
    .bind(...keys).all();
  const seen = new Map(rows.results.map((r) => [r.key, r]));

  const goneDown = [];
  const cameBack = [];
  const writes = [];
  for (const key of keys) {
    const row = seen.get(key);
    const note = problems.get(key);
    if (note) {
      const since = row && row.down_since ? row.down_since : t;
      const mail = !(row && row.mailed) && t - since >= grace;
      if (mail) goneDown.push({ key, note, since });
      writes.push(env.DB.prepare(
        'INSERT INTO watch (key, down_since, mailed, note) VALUES (?1, ?2, ?3, ?4) ' +
        'ON CONFLICT(key) DO UPDATE SET down_since = ?2, mailed = ?3, note = ?4'
      ).bind(key, since, mail || (row && row.mailed) ? 1 : 0, note));
    } else if (row && row.down_since) {
      if (row.mailed) cameBack.push({ key, note: row.note, since: row.down_since });
      writes.push(env.DB.prepare('UPDATE watch SET down_since = NULL, mailed = 0, note = NULL WHERE key = ?').bind(key));
    }
  }
  if (writes.length) await env.DB.batch(writes);

  const name = (k) => (k === 'icecast' ? 'Icecast' : `/${k.slice('station:'.length)}`);
  const ago = (s) => `${Math.round((t - s) / 60)} min`;
  const when = (s) => new Date(s * 1000).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short' });

  if (goneDown.length) {
    await sendAlert(env, `Off air: ${goneDown.map((d) => name(d.key)).join(', ')}`, [
      ...goneDown.map((d) => `${d.note}\nDown since ${when(d.since)} (${ago(d.since)}).`),
      '',
      'Restart one station: ~/softboys/radio/restart-station.sh <station>',
      'Its log: ~/softboys/radio/log/<station>.log  ·  Icecast: ~/var/log/icecast/error.log',
      "You'll get another mail when it's back.",
    ].join('\n\n'));
  }
  if (cameBack.length) {
    await sendAlert(env, `Back on air: ${cameBack.map((d) => name(d.key)).join(', ')}`,
      cameBack.map((d) => `${name(d.key)} is back after ${ago(d.since)} (${d.note})`).join('\n'));
  }
  console.log(`watch: ${problems.size ? [...problems.keys()].join(', ') : 'all on air'}`);
}
