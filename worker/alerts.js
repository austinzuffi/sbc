// Mail to the club's admin: an email when the Worker breaks, and a morning digest.
//
// Sent through Cloudflare Email Routing (the ALERT_MAIL send_email binding in wrangler.jsonc).
// It can only send to a verified destination address in Email Routing; that address is the
// ALERT_TO secret (npx wrangler secret put ALERT_TO), kept out of this public repo. Without
// it, or locally, alerts only go to the log.
//
// Errors are counted in the failures table ('error:<where>'), which keeps a day of rows: an
// email goes out at most once an hour for the same error, and the digest counts the rest.

import { EmailMessage } from 'cloudflare:email';

const FROM = 'alerts@softboys.club';
const now = () => Math.floor(Date.now() / 1000);

// Subject lines: plain ASCII as is, anything else MIME-encoded.
const header = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?utf-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(s)))}?=`);

export async function sendAlert(env, subject, text) {
  if (env.LOCAL === '1' || !env.ALERT_MAIL || !env.ALERT_TO) {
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

// An unexpected error (not a wrong password or a bad form: those are Oops). Never throws.
export async function reportError(env, error, request) {
  try {
    const url = request ? new URL(request.url) : null;
    const where = url ? `${request.method} ${url.hostname}${url.pathname.replace(/\/[^/]*\.(mp3|flac|jpg|png)$/i, '/…')}` : 'scheduled';
    const first = String((error && error.message) || error).split('\n')[0].slice(0, 160);
    const key = `error:${where} ${first}`.slice(0, 300);
    const t = now();
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM failures WHERE key = ? AND at > ?').bind(key, t - 3600).first();
    await env.DB.prepare('INSERT INTO failures (key, at) VALUES (?, ?)').bind(key, t).run();
    if (row.n > 0) return;   // already mailed this hour; the digest has the count
    await sendAlert(env, `softboys.club error: ${first}`.slice(0, 120), [
      `Where: ${where}`,
      `When: ${new Date().toISOString()}`,
      '',
      String((error && error.stack) || error),
      '',
      'More of the same in the next hour are counted, not mailed: see the morning digest.',
      'Logs: Cloudflare dashboard > Workers & Pages > softboys-club > Logs.',
    ].join('\n'));
  } catch (e) {
    console.error('alert failed', e && e.stack || e);
  }
}

// The morning digest: what happened backstage in the last 24 hours. Skipped on a quiet day.
export async function sendDigest(env) {
  const since = now() - 86400;
  const [joined, totals, logins, errors, codes] = await Promise.all([
    env.DB.prepare(
      `SELECT username, phone IS NOT NULL AS phone, sms_consent_at IS NOT NULL AS texts
       FROM users WHERE created_at > ? ORDER BY created_at`
    ).bind(since).all(),
    env.DB.prepare(
      `SELECT COUNT(*) AS members, SUM(phone IS NOT NULL) AS phones,
              SUM(sms_consent_at IS NOT NULL AND sms_opted_out_at IS NULL) AS texts FROM users`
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
  ]);

  const newMembers = joined.results;
  const badLogins = logins.results.reduce((sum, r) => sum + r.n, 0);
  const errorCount = errors.results.reduce((sum, r) => sum + r.n, 0);
  console.log(`digest: ${newMembers.length} new, ${badLogins} wrong passwords, ${errorCount} errors`);
  if (!newMembers.length && badLogins < 5 && !errorCount) return;   // quiet day

  const lines = [];
  lines.push(newMembers.length
    ? `New members (${newMembers.length}):\n` + newMembers.map((u) =>
      `  ${u.username}${u.phone ? ', gave a number' : ''}${u.texts ? ', wants texts' : ''}`).join('\n')
    : 'No new members.');
  lines.push(`Members: ${totals.members} (${totals.phones || 0} with a number, ${totals.texts || 0} on texts).`);
  if (badLogins) {
    lines.push(`Wrong passwords: ${badLogins}\n` + logins.results.map((r) => `  ${r.username || '(blank)'}: ${r.n}`).join('\n'));
  }
  if (codes.n) lines.push(`Codes texted: ${codes.n}`);
  if (errorCount) {
    lines.push(`Errors: ${errorCount}\n` + errors.results.map((r) => `  ${r.n} × ${r.what}`).join('\n'));
  }
  lines.push('Logs: Cloudflare dashboard > Workers & Pages > softboys-club > Logs.');

  const subject = `Backstage: ${newMembers.length} new, ${errorCount} error${errorCount === 1 ? '' : 's'}`;
  await sendAlert(env, subject, lines.join('\n\n'));
}
