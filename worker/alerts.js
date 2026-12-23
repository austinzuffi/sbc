// Mail to the club's admin: an email when the Worker breaks, and the Monday email (the week backstage
// plus the radio's own report from Whatbox).
//
// Sent through Cloudflare Email Routing (the ALERT_MAIL send_email binding in wrangler.jsonc).
// It can only send to a verified destination address in Email Routing; that address is the
// ALERT_TO secret (npx wrangler secret put ALERT_TO), kept out of this public repo. Without
// it, or locally, alerts only go to the log.
//
// Errors are counted in the failures table ('error:<where>'), which keeps 8 days of rows: an
// email goes out at most once an hour for the same error ('mailed:error:<where>'), and the
// Monday email counts the rest.

import { EmailMessage } from 'cloudflare:email';
import { count, isLocal, note, now, uncount } from './lib.js';
import { whatbox } from './whatbox.js';

const FROM = 'alerts@softboys.club';

// Subject lines: plain ASCII as is, anything else MIME-encoded.
const header = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?utf-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(s)))}?=`);

export async function sendAlert(env, subject, text) {
  if (isLocal(env) || !env.ALERT_MAIL || !env.ALERT_TO) {
    console.log(`[alert] ${subject}\n${text}`);
    return;
  }
  const raw = [
    `From: Soft Boys Club <${FROM}>`,
    `To: <${env.ALERT_TO}>`,
    `Subject: ${header(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@softboys.club>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    text,
  ].join('\r\n');
  await env.ALERT_MAIL.send(new EmailMessage(FROM, env.ALERT_TO, raw));
  console.log(`alert mailed: ${subject}`);
}

const ERROR_MAILS_AN_HOUR = 5;   // different errors; the Monday email counts them all

// A cast pass in an address opens the archive for a day: never in a mail or the database.
const noPass = (s) => String(s).replace(/\/c\/\d+\.\d+\.[\w-]+/g, '/c/…');

// An unexpected error (not a wrong password or a bad form: those are Oops). Never throws.
export async function reportError(env, error, request) {
  try {
    const url = request ? new URL(request.url) : null;
    // The same error is one error whatever the address: only the API's own names are told apart.
    const route = url && url.pathname.startsWith('/api/') ? url.pathname.replace(/\/+$/, '') : '';
    const where = url ? `${request.method} ${url.hostname}${route}` : 'scheduled';
    const first = noPass((error && error.message) || error).split('\n')[0].slice(0, 160);
    const mailed = await firstThisHour(env, `error:${where} ${first}`.slice(0, 300));
    if (!mailed) return;
    try {
      await sendAlert(env, `softboys.club error: ${first}`.slice(0, 120), [
        `Where: ${where}`,
        ...(url ? [`Address: ${noPass(url.pathname).slice(0, 300)}`] : []),
        `When: ${new Date().toISOString()}`,
        '',
        noPass((error && error.stack) || error),
        '',
        'More of the same in the next hour are counted, not mailed: see the Monday email.',
        'Logs: Cloudflare dashboard > Workers & Pages > softboys-club > Logs.',
      ].join('\n'));
    } catch (e) {
      await mailed.undo();   // it didn't go: the next one tries again
      throw e;
    }
  } catch (e) {
    console.error('alert failed', e && e.stack || e);
  }
}

// Counts the error; null if a mail about it (or enough others) went out this hour. With the
// database down, which is worth a mail itself, this copy of the Worker remembers instead.
let blindMail = 0;
async function firstThisHour(env, key) {
  try {
    await note(env, key);
    const ids = await count(env, { [`mailed:${key}`]: 1, mailed: ERROR_MAILS_AN_HOUR }, 3600);
    return ids && { undo: () => uncount(env, ids) };
  } catch (e) {
    console.error("couldn't count the error", e && e.message);
    if (now() - blindMail < 3600) return null;
    blindMail = now();
    return { undo: () => { blindMail = 0; } };
  }
}

// The Monday email: the week backstage, then the radio's report (collages, listeners), which
// Whatbox's radio/weekly.js writes at 14:45 UTC and nginx gives only to BACKSTAGE_KEY.
const WEEK = 7 * 86400;
export async function sendWeekly(env) {
  const since = now() - WEEK;
  const [joined, totals, logins, errors, codes, liked] = await Promise.all([
    env.DB.prepare(
      `SELECT username, phone IS NOT NULL AS phone, sms_consent_at IS NOT NULL AS texts
       FROM users WHERE created_at > ? ORDER BY created_at`
    ).bind(since).all(),
    env.DB.prepare(
      `SELECT COUNT(*) AS members, SUM(phone IS NOT NULL) AS phones,
              SUM(phone_confirmed IS NOT NULL AND sms_consent_at IS NOT NULL AND sms_opted_out_at IS NULL) AS texts FROM users`
    ).first(),
    env.DB.prepare(
      `SELECT substr(key, 7) AS username, COUNT(*) AS n FROM failures
       WHERE key LIKE 'login:%' AND at > ? GROUP BY key ORDER BY n DESC LIMIT 5`
    ).bind(since).all(),
    env.DB.prepare(
      `SELECT substr(key, 7) AS what, COUNT(*) AS n FROM failures
       WHERE key LIKE 'error:%' AND at > ? GROUP BY key ORDER BY n DESC LIMIT 10`
    ).bind(since).all(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM codes WHERE created_at > ?').bind(since).first(),
    env.DB.prepare(
      `SELECT MIN(title) AS title, MIN(station) AS station, COUNT(*) AS n FROM likes
       WHERE liked_at > ? GROUP BY song ORDER BY n DESC, MAX(liked_at) DESC LIMIT 10`
    ).bind(since).all(),
  ]);

  const newMembers = joined.results;
  const badLogins = logins.results.reduce((sum, r) => sum + r.n, 0);
  const errorCount = errors.results.reduce((sum, r) => sum + r.n, 0);
  console.log(`weekly: ${newMembers.length} new, ${badLogins} wrong passwords, ${errorCount} errors`);
  const radio = await radioReport(env);

  const lines = ['== Backstage (last 7 days) =='];
  lines.push(newMembers.length
    ? `New members (${newMembers.length}):\n` + newMembers.map((u) =>
      `  ${u.username}${u.phone ? ', gave a number' : ''}${u.texts ? ', wants texts' : ''}`).join('\n')
    : 'No new members.');
  lines.push(`Members: ${totals.members} (${totals.phones || 0} with a number, ${totals.texts || 0} on texts).`);
  if (liked.results.length) {
    lines.push('Liked songs, most liked first:\n' + liked.results.map((r) =>
      `  ${r.n} × ${r.title}${r.station ? ` (${r.station})` : ' (pioneer)'}`).join('\n'));
  }
  if (badLogins) {
    lines.push(`Wrong passwords: ${badLogins}\n` + logins.results.map((r) => `  ${r.username || '(blank)'}: ${r.n}`).join('\n'));
  }
  if (codes.n) lines.push(`Codes texted: ${codes.n}`);
  if (errorCount) {
    lines.push(`Errors: ${errorCount}\n` + errors.results.map((r) => `  ${r.n} × ${r.what}`).join('\n'));
  }
  lines.push('Logs: Cloudflare dashboard > Workers & Pages > softboys-club > Logs.');
  lines.push(radio.text);

  const subject = `SBC weekly: ${newMembers.length} new member${newMembers.length === 1 ? '' : 's'}, ${errorCount} error${errorCount === 1 ? '' : 's'}${radio.ok ? '' : ', no radio report'}`;
  await sendAlert(env, subject, lines.join('\n\n'));
}

// Whatbox's half of the Monday email. Never throws: a missing report is said in the email.
async function radioReport(env) {
  if (!env.BACKSTAGE_KEY) return { ok: false, text: '(No radio report: BACKSTAGE_KEY is not set.)' };
  try {
    const res = await whatbox(env, '/stats/weekly.txt');
    if (!res.ok) return { ok: false, text: `(No radio report: nginx answered ${res.status}. On Whatbox: node ~/softboys/radio/weekly.js --print)` };
    const text = (await res.text()).trim();
    // weekly.js runs at 14:45 UTC; a report older than a day means it didn't run this week
    const age = (Date.now() - Date.parse(res.headers.get('last-modified') || 0)) / 3600e3;
    const stale = age > 24 ? `(This radio report is ${Math.round(age / 24)} days old: weekly.js didn't run this week.)\n\n` : '';
    return { ok: !stale, text: stale + text };
  } catch (e) {
    return { ok: false, text: `(No radio report: ${String(e && e.message || e).slice(0, 200)})` };
  }
}
