// The dispatch desk: club texts, written by hand on vip.softboys.club/dispatch/ by admins.

import { isLocal, json, now, Oops } from './lib.js';
import { needAdmin } from './session.js';
import { sendText, stopStatements, textsLive, TWILIO_UNSUBSCRIBED } from './texts.js';

const MAX_CHARS = 400;             // what the dispatcher writes (before name + STOP line)
const MAX_REACH = 40;              // one send's texts must fit the Worker's subrequest limit
const AT_ONCE = 5;                 // texts handed to Twilio together
const CUT_SHORT = 120;             // seconds after which a send still going has died
const DAY = 86400;                 // how long the rest can still be sent to

// Who gets a dispatch, each number once:
//   members: a confirmed number, the box ticked (or texted JOIN), not stopped;
//   texts-only: texted JOIN (subscribers), not stopped, and not already counted as a
//   member or stopped on their account. An unconfirmed number on an account says nothing about
//   whose it is, so it doesn't count.
const PEOPLE = `
  SELECT phone, 'member' AS kind FROM users WHERE phone IS NOT NULL AND phone_confirmed IS NOT NULL
    AND sms_consent_at IS NOT NULL AND sms_opted_out_at IS NULL
  UNION ALL
  SELECT s.phone, 'text' AS kind FROM subscribers s WHERE s.opted_out_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM users u WHERE u.phone = s.phone AND u.phone_confirmed IS NOT NULL
      AND (u.sms_opted_out_at IS NOT NULL OR u.sms_consent_at IS NOT NULL))`;

// Every dispatch starts with the club's name and ends with the way out.
function fullText(message) {
  const text = message.replace(/\r\n?/g, '\n');
  return `${/^soft boys club\b/i.test(text) ? '' : 'Soft Boys Club: '}${text}\nReply STOP to stop.`;
}

// Texts go out 8 am to 9 pm Pacific only.
function quietHours() {
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23',
  }).format(new Date()));
  return hour < 8 || hour >= 21;
}

// The same text was sent again since, to everyone on the list then: this one's rest is done with.
const SENT_AGAIN = 'EXISTS (SELECT 1 FROM dispatches n WHERE n.body = d.body AND n.id > d.id)';

const REFUSAL = 'The dispatch desk is house only.';

export async function desk({ request, env }) {
  await needAdmin(request, env, REFUSAL);
  const [reach, recent] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(kind = 'text'), 0) AS text FROM (${PEOPLE})`),
    env.DB.prepare(
      // failed: not reached (so far). unsure: Twilio never answered. rest: how many of the failed
      // can still be sent to.
      `SELECT d.id, d.body, d.recipients, d.unsure, d.sent_at, u.username AS sent_by,
         CASE WHEN d.sending_since IS NULL THEN d.failed
           ELSE (SELECT COUNT(*) FROM dispatch_texts x WHERE x.dispatch_id = d.id AND NOT x.tried) END AS failed,
         CASE WHEN d.sending_since > ?1 THEN 'sending' WHEN d.sending_since IS NOT NULL THEN 'cut short' END AS state,
         (SELECT COUNT(*) FROM dispatch_texts x WHERE x.dispatch_id = d.id AND NOT x.tried AND d.sent_at > ?2 AND NOT ${SENT_AGAIN}
           AND x.phone IN (SELECT phone FROM (${PEOPLE}))) AS rest
       FROM dispatches d LEFT JOIN users u ON u.id = d.sent_by ORDER BY d.sent_at DESC LIMIT 20`
    ).bind(now() - CUT_SHORT, now() - DAY),
  ]);
  return json({
    reach: reach.results[0].n,
    textOnly: reach.results[0].text,
    textsLive: textsLive(env),
    quiet: quietHours(),
    max: MAX_CHARS,
    recent: recent.results,
  });
}

function needTexting(env) {
  if (!isLocal(env) && !textsLive(env)) throw new Oops(503, "Texting isn't set up.");
  if (quietHours()) throw new Oops(409, 'Texts go out 8 am to 9 pm Pacific. Send it in the morning.');
}

export async function send({ request, env, ctx, body }) {
  const user = await needAdmin(request, env, REFUSAL);
  const message = String(body.body || '').trim();
  if (!message) throw new Oops(400, 'Write the text first.');
  if (message.length > MAX_CHARS) throw new Oops(400, `${MAX_CHARS} characters at most.`);
  needTexting(env);

  const { results: people } = await env.DB.prepare(PEOPLE).all();
  // The page shows a count before sending: don't text more (or fewer) people than that.
  if (people.length !== Number(body.expect)) {
    throw new Oops(409, `The list changed: it's ${people.length} now. Check and send again.`);
  }
  if (!people.length) throw new Oops(409, 'Nobody is signed up for the texts yet.');
  if (people.length > MAX_REACH) {
    throw new Oops(413, `${people.length} people is more than one send can reach (${MAX_REACH}). Time to batch the sends.`);
  }

  // Logged first, with everyone it's for, so a send cut short still shows up. The same text twice
  // in 10 minutes (or while it's going out) is a double press, not a second dispatch (unless it
  // reached nobody), and the same id is the same message however late: checked in the insert itself, so two presses
  // arriving together can't both get through.
  const text = fullText(message);
  const t = now();
  const sendId = String(body.id || '').slice(0, 64) || crypto.randomUUID();
  const [logged] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO dispatches (body, recipients, failed, sent_by, sent_at, sending_since, send_id) SELECT ?1, ?2, 0, ?3, ?4, ?4, ?6
       WHERE NOT EXISTS (SELECT 1 FROM dispatches WHERE send_id = ?6
         OR (body = ?1 AND (sending_since > ?7 OR (sent_at > ?5 AND (sending_since IS NOT NULL OR failed < recipients))))) RETURNING id`
    ).bind(text, people.length, user.id, t, t - 600, sendId, t - CUT_SHORT),
    env.DB.prepare(
      `INSERT INTO dispatch_texts (dispatch_id, phone) SELECT d.id, p.value FROM dispatches d, json_each(?2) p
       WHERE d.send_id = ?1 AND d.sent_at = ?3 AND NOT EXISTS (SELECT 1 FROM dispatch_texts x WHERE x.dispatch_id = d.id)`
    ).bind(sendId, JSON.stringify(people.map((p) => p.phone)), t),
  ]);
  if (!logged.results.length) {
    const same = await env.DB.prepare('SELECT 1 FROM dispatches WHERE send_id = ?').bind(sendId).first();
    throw new Oops(409, same ? 'That one already went out: see "Sent before".' : 'You sent that exact text a few minutes ago.');
  }
  return deliver(env, ctx, logged.results[0].id, text, people.map((p) => p.phone));
}

// POST /api/dispatch/rest { id }: to whoever a dispatch of the last day didn't reach.
export async function sendRest({ request, env, ctx, body }) {
  await needAdmin(request, env, REFUSAL);
  needTexting(env);
  const t = now();
  // Taken in one step, so two presses can't both send it.
  const row = await env.DB.prepare(
    `UPDATE dispatches AS d SET sending_since = ?2 WHERE id = ?1 AND sent_at > ?3 AND (sending_since IS NULL OR sending_since <= ?4)
       AND NOT ${SENT_AGAIN}
       AND EXISTS (SELECT 1 FROM dispatch_texts WHERE dispatch_id = ?1 AND NOT tried) RETURNING id, body`
  ).bind(Number(body.id) || 0, t, t - DAY, t - CUT_SHORT).first();
  if (!row) throw new Oops(409, 'Nobody is left to send that one to, or it is still going out.');
  const { results } = await env.DB.prepare(
    `SELECT phone FROM dispatch_texts WHERE dispatch_id = ? AND NOT tried AND phone IN (SELECT phone FROM (${PEOPLE}))`
  ).bind(row.id).all();
  return deliver(env, ctx, row.id, row.body, results.map((r) => r.phone));
}

// Sends it and says how it went. Under waitUntil, so it carries on if the page goes away.
async function deliver(env, ctx, id, text, phones) {
  const work = textAll(env, id, text, phones);
  ctx.waitUntil(work.catch(() => {}));
  return json({ ok: true, ...(await work), text });
}

async function textAll(env, id, text, phones) {
  const mark = (list, tried) => env.DB.prepare(
    'UPDATE dispatch_texts SET tried = ? WHERE dispatch_id = ? AND phone IN (SELECT value FROM json_each(?))'
  ).bind(tried, id, JSON.stringify(list)).run();
  const sent = [];
  const refused = [];
  const unsure = [];
  const stopped = [];
  for (let i = 0; i < phones.length; i += AT_ONCE) {
    // Marked before they're texted, and only the ones nobody has marked yet: cut off here, a few
    // may miss it, but nobody gets it twice, even if a send thought dead wakes up again.
    const [, claimed] = await env.DB.batch([
      env.DB.prepare('UPDATE dispatches SET sending_since = ? WHERE id = ? AND sending_since IS NOT NULL').bind(now(), id),
      env.DB.prepare(
        `UPDATE dispatch_texts SET tried = 1 WHERE dispatch_id = ? AND NOT tried
           AND phone IN (SELECT value FROM json_each(?)) RETURNING phone`
      ).bind(id, JSON.stringify(phones.slice(i, i + AT_ONCE))),
    ]);
    const no = [];
    const maybe = [];
    await Promise.all(claimed.results.map(({ phone }) => sendText(env, phone, text).then(() => sent.push(phone), (e) => {
      (e.refused ? no : maybe).push(phone);
      console.error('dispatch text failed', `…${phone.slice(-4)}`, e.message);
      // They texted STOP and we missed it: Twilio won't send, so the database learns it here.
      if (e.twilioCode === TWILIO_UNSUBSCRIBED) stopped.push(phone);
    })));
    if (no.length) await mark(no, 0);
    if (maybe.length) await mark(maybe, 2);
    refused.push(...no);
    unsure.push(...maybe);
  }
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE dispatches SET sending_since = NULL,
         failed = (SELECT COUNT(*) FROM dispatch_texts WHERE dispatch_id = ?1 AND NOT tried),
         unsure = (SELECT COUNT(*) FROM dispatch_texts WHERE dispatch_id = ?1 AND tried = 2) WHERE id = ?1`
    ).bind(id),
    ...stopped.flatMap((phone) => stopStatements(env, phone, now())),
  ]);
  return { sent: sent.length, failed: refused.length, unsure: unsure.length, stopped: stopped.length };
}
