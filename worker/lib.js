// Small things every part of the Worker uses: answers, errors, and checks on what comes in.

export const now = () => Math.floor(Date.now() / 1000);

// Something the visitor can act on, said on the page. Anything else thrown is a crash: it is
// mailed to the admin (alerts.js) and the page only says "Something went wrong". more: anything
// else the page needs to know, sent along.
export class Oops extends Error {
  constructor(status, message, more) { super(message); this.status = status; this.more = more; }
}

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

export const text = (status, body) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

export const ipOf = (request) => request.headers.get('cf-connecting-ip') || '';

// Who the per-address limits count: an IPv6 connection usually has a whole /64 to itself, so
// that's one address here.
export function placeOf(request) {
  const ip = ipOf(request).toLowerCase();
  if (!ip.includes(':')) return ip;
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1);   // ::ffff:1.2.3.4
  const [head, tail] = ip.split('::').map((part) => (part ? part.split(':') : []));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

export const isTaken = (e) => /UNIQUE/i.test(String(e && e.message));

// ---- switches ----

export const isLocal = (env) => env.LOCAL === '1';
export const doorOpen = (env) => env.DOOR_OPEN === '1';
export function needDoorOpen(env) {
  if (!doorOpen(env)) throw new Oops(403, "Sign-up isn't open yet. Check back soon.");
}

// ---- what comes in ----

const ORIGINS = ['softboys.club', 'www.softboys.club', 'pioneer.softboys.club', 'vip.softboys.club']
  .map((host) => `https://${host}`);

// Form posts only from our own pages.
export function checkOrigin(request, env) {
  if (ORIGINS.includes(request.headers.get('origin'))) return;
  if (isLocal(env)) return;  // wrangler dev rewrites Origin to the live host
  throw new Oops(403, 'Wrong origin.');
}

export async function readBody(request) {
  if (!(request.headers.get('content-type') || '').includes('application/json')) throw new Oops(415, 'Send JSON.');
  const body = await request.text();
  if (body.length > 4000) throw new Oops(413, 'Too much.');
  let out;
  try { out = JSON.parse(body) || {}; } catch { throw new Oops(400, 'Bad JSON.'); }
  // Every field our pages send is plain text, a number or a yes/no.
  if (Object.values(out).some((v) => v && typeof v === 'object')) throw new Oops(400, 'Bad JSON.');
  return out;
}

export const isUsername = (s) => /^[a-z0-9_]{3,20}$/.test(s);
export function cleanUsername(s) {
  const u = String(s || '').trim().toLowerCase();
  if (!isUsername(u)) throw new Oops(400, 'Username: 3–20 letters, numbers or _.');
  return u;
}

export function cleanPassword(s) {
  const p = String(s || '');
  if (p.length < 5) throw new Oops(400, 'Password: 5 characters or more.');
  if (p.length > 200) throw new Oops(400, 'Password: 200 characters at most.');
  return p;
}

// US numbers only, stored as +1XXXXXXXXXX.
export const US_PHONE = /^\+1[2-9]\d{2}[2-9]\d{6}$/;
// +1 is shared: these area codes are Canada, the Caribbean and Bermuda, then personal and pay
// numbers. A text there costs more, which is what SMS pumping is after.
const NOT_US = new Set((
  '204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 387 403 416 418 428 431 437 438 450 468 474 ' +
  '506 514 519 548 568 579 581 584 587 600 604 613 622 633 639 644 647 655 672 677 683 688 705 709 742 753 778 780 782 807 819 825 ' +
  '867 873 879 902 905 942 ' +
  '242 246 264 268 284 345 441 473 649 658 664 721 758 767 784 809 829 849 868 869 876 ' +
  '500 521 522 523 524 525 526 527 528 529 533 544 566 577 588 700 710 900').split(' '));
export function cleanPhone(s) {
  // Digits and + only: copied from a contacts app, a number can have invisible marks around it, and
  // some keyboards have a wide + of their own.
  const typed = String(s || '').normalize('NFKC').replace(/[^\d+]/g, '');
  const phone = `+1${typed.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')}`;
  // +47 922 34 567 has ten digits too, but it isn't 479-223-4567
  const abroad = /\+(?!1)|^(00|011)/.test(typed);
  if (abroad || !US_PHONE.test(phone) || NOT_US.has(phone.slice(2, 5))) throw new Oops(400, 'Mobile number: a US number, like (555) 555-0123.');
  return phone;
}

// Cloudflare Turnstile: the bot check, before anything gets texted or made.
export async function needHuman(request, env, token) {
  if (!env.TURNSTILE_SECRET) throw new Oops(503, 'The bot check is not set up yet.');
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(token || ''), remoteip: ipOf(request) }),
  });
  const out = await res.json().catch(() => ({}));
  if (!out.success) throw new Oops(403, 'The bot check failed. Reload the page and try again.');
}

// ---- counting (the failures table): wrong passwords, sign-ups per address, errors ----
// Rows are kept 8 days (tidy.js), so the Monday email can count a week.

export async function countSince(env, key, seconds) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM failures WHERE key = ? AND at > ?')
    .bind(key, now() - seconds).first();
  return row.n;
}

export const note = (env, key) =>
  env.DB.prepare('INSERT INTO failures (key, at) VALUES (?, ?)').bind(key, now()).run();

// Counts a try before it's made, and only while every limit has room: checked in the insert
// itself, so tries sent all at once can't get past. limits: { key: most in that time }.
// Returns the rows counted, for uncount() when the try was fine after all; null = no more.
export async function count(env, limits, seconds) {
  const t = now();
  const { results } = await env.DB.prepare(
    `INSERT INTO failures (key, at) SELECT k.key, ?2 FROM json_each(?1) k
     WHERE NOT EXISTS (SELECT 1 FROM json_each(?1) l
       WHERE (SELECT COUNT(*) FROM failures f WHERE f.key = l.key AND f.at > ?3) >= l.value)
     RETURNING rowid AS id`
  ).bind(JSON.stringify(limits), t, t - seconds).all();
  return results.length ? results.map((r) => r.id) : null;
}

export const uncount = (env, ids) =>
  env.DB.prepare('DELETE FROM failures WHERE rowid IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).run();
