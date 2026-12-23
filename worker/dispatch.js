// The dispatch desk: club texts, written by hand on vip.softboys.club/dispatch/ by admins.

import { isLocal, json, now, Oops } from './lib.js';
import { needAdmin } from './session.js';
import { sendText, stopStatements, textsLive, TWILIO_UNSUBSCRIBED } from './texts.js';

const MAX_CHARS = 400;             // what the dispatcher writes (before name + STOP line)
const MAX_REACH = 40;              // one send's texts must fit the Worker's subrequest limit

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

const REFUSAL = 'The dispatch desk is house only.';

export async function desk({ request, env }) {
  await needAdmin(request, env, REFUSAL);
  const [reach, recent] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(kind = 'text'), 0) AS text FROM (${PEOPLE})`),
    env.DB.prepare(
      `SELECT d.body, d.recipients, d.failed, d.sent_at, u.username AS sent_by
       FROM dispatches d LEFT JOIN users u ON u.id = d.sent_by ORDER BY d.sent_at DESC LIMIT 20`
    ),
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

export async function send({ request, env, body }) {
  const user = await needAdmin(request, env, REFUSAL);
  const message = String(body.body || '').trim();
  if (!message) throw new Oops(400, 'Write the text first.');
  if (message.length > MAX_CHARS) throw new Oops(400, `${MAX_CHARS} characters at most.`);
  if (!isLocal(env) && !textsLive(env)) throw new Oops(503, "Texting isn't set up.");
  if (quietHours()) throw new Oops(409, 'Texts go out 8 am to 9 pm Pacific. Send it in the morning.');

  const { results: people } = await env.DB.prepare(PEOPLE).all();
  // The page shows a count before sending: don't text more (or fewer) people than that.
  if (people.length !== Number(body.expect)) {
    throw new Oops(409, `The list changed: it's ${people.length} now. Check and send again.`);
  }
  if (!people.length) throw new Oops(409, 'Nobody is signed up for the texts yet.');
  if (people.length > MAX_REACH) {
    throw new Oops(413, `${people.length} people is more than one send can reach (${MAX_REACH}). Time to batch the sends.`);
  }

  // Logged first, so a send cut short still shows up. The same text twice in 10 minutes is a
  // double press, not a second dispatch: checked in the insert itself, so two presses arriving
  // together can't both get through.
  const text = fullText(message);
  const t = now();
  const row = await env.DB.prepare(
    `INSERT INTO dispatches (body, recipients, failed, sent_by, sent_at) SELECT ?1, ?2, 0, ?3, ?4
     WHERE NOT EXISTS (SELECT 1 FROM dispatches WHERE body = ?1 AND sent_at > ?5) RETURNING id`
  ).bind(text, people.length, user.id, t, t - 600).first();
  if (!row) throw new Oops(409, 'You sent that exact text a few minutes ago.');

  let failed = 0;
  const stopped = [];
  for (const p of people) {
    try {
      await sendText(env, p.phone, text);
    } catch (e) {
      failed++;
      console.error('dispatch text failed', p.kind, `…${p.phone.slice(-4)}`, e.message);
      // They texted STOP and we missed it: Twilio won't send, so the database learns it here.
      if (e.twilioCode === TWILIO_UNSUBSCRIBED) stopped.push(p.phone);
    }
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE dispatches SET failed = ? WHERE id = ?').bind(failed, row.id),
    ...stopped.flatMap((phone) => stopStatements(env, phone, t)),
  ]);
  return json({ ok: true, sent: people.length - failed, failed, stopped: stopped.length, text });
}
