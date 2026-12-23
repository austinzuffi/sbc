// Once an hour (the watch's cron), throw out what the club no longer needs to hold on to:
//   - a texted code's payload, once it can't be used: a sign-up's carries a password hash
//   - the address a code was asked from and its number's hash, after a day (as far as the limits look back)
//   - codes and counted failures after 8 days (the Monday email looks back a week)
//   - who a dispatch was for, after a day; one that was cut short is closed as it stands
//   - logins that have run out

import { now } from './lib.js';

export async function tidy(env) {
  const t = now();
  const old = t - 8 * 86400;
  await env.DB.batch([
    env.DB.prepare('UPDATE codes SET payload = NULL WHERE payload IS NOT NULL AND (used_at IS NOT NULL OR expires_at < ?)').bind(t),
    env.DB.prepare('UPDATE codes SET ip = NULL, phone_key = NULL WHERE (ip IS NOT NULL OR phone_key IS NOT NULL) AND created_at < ?').bind(t - 86400),
    env.DB.prepare('DELETE FROM codes WHERE created_at < ?').bind(old),
    env.DB.prepare(
      `UPDATE dispatches SET sending_since = NULL,
         failed = (SELECT COUNT(*) FROM dispatch_texts WHERE dispatch_id = dispatches.id AND NOT tried),
         unsure = (SELECT COUNT(*) FROM dispatch_texts WHERE dispatch_id = dispatches.id AND tried = 2)
       WHERE sending_since < ?`
    ).bind(t - 86400),
    env.DB.prepare('DELETE FROM dispatch_texts WHERE dispatch_id IN (SELECT id FROM dispatches WHERE sent_at < ? AND sending_since IS NULL)').bind(t - 86400),
    env.DB.prepare('DELETE FROM failures WHERE at < ?').bind(old),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(t),
  ]);
}
