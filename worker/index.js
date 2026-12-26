// The Worker behind softboys.club. Every request runs it first (run_worker_first):
//   pioneer.softboys.club  the archive, behind the club login      pioneer.js
//   vip.softboys.club      the member's folio, the dispatch desk   vip.js
//   /api/*                 accounts, texts, likes, grab, jukebox   ROUTES below
//   the rest               the front page (static files in dist/)
// and two crons: the station watch every 5 minutes (watch.js, tidy.js) and the Monday email
// (alerts.js).
//
// Plan: docs/backstage-plan.md in the private softboys-club repo. Tests: npm test.
//
// Settings (wrangler.jsonc vars, or .dev.vars locally):
//   DOOR_OPEN = "1"         sign-up works (off: closed). Texted codes also need the Twilio
//                           secrets (textsLive): without them, numbers are saved unconfirmed
//   TURNSTILE_SITE_KEY      the bot check's public key
//   DAILY_CODE_CAP          most codes texted per 24 h, whole site (default 40)
//   LOCAL = "1"             .dev.vars only: localhost may post, host-only cookie, and
//                           nothing is texted: the code comes back in the reply
//   PIONEER_ORIGIN          local only: where the pioneer gate fetches from
// Secrets (npx wrangler secret put NAME): ALERT_TO (admin mail, worker/alerts.js),
//   TURNSTILE_SECRET, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID,
//   BACKSTAGE_KEY (the header Whatbox's nginx lets through without its password box)

import { checkOrigin, isLocal, json, Oops, readBody } from './lib.js';
import * as accounts from './accounts.js';
import * as dispatch from './dispatch.js';
import { like, likes, unlike } from './likes.js';
import { setTexts, smsIn } from './texts.js';
import { grab, grabs } from './grab.js';
import { pick, takeBack } from './jukebox.js';
import { castPass, pioneer } from './pioneer.js';
import { vip, VIP } from './vip.js';
import { reportError, sendWeekly } from './alerts.js';
import { watchStations } from './watch.js';
import { tidy } from './tidy.js';

const WEEKLY_CRON = '0 15 * * mon';   // Mondays 15:00 UTC; must match wrangler.jsonc

const ROUTES = {
  'GET /api/status': accounts.status,
  'POST /api/join': accounts.join,
  'POST /api/join/confirm': accounts.joinConfirm,
  'POST /api/login': accounts.login,
  'POST /api/login/code': accounts.loginCode,
  'POST /api/login/code/confirm': accounts.loginCodeConfirm,
  'POST /api/logout': accounts.logout,
  'POST /api/password': accounts.setPassword,
  'POST /api/phone': accounts.setPhone,
  'POST /api/phone/confirm': accounts.setPhoneConfirm,
  'POST /api/leave': accounts.leave,
  'POST /api/texts': setTexts,
  'GET /api/dispatch': dispatch.desk,
  'POST /api/dispatch': dispatch.send,
  'POST /api/dispatch/rest': dispatch.sendRest,
  'GET /api/likes': likes,
  'POST /api/likes': like,
  'POST /api/likes/remove': unlike,
  'GET /api/cast-pass': castPass,
  'POST /api/grab': grab,
  'GET /api/grab': grabs,
  'POST /api/jukebox': pick,
  'POST /api/jukebox/back': takeBack,
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const isApi = url.pathname.startsWith('/api/');
    try {
      return await (isApi ? api(request, env, ctx, url) : page(request, env, url));
    } catch (e) {
      if (e instanceof Oops) return json({ error: e.message, ...e.more }, e.status);
      // Anything that breaks unexpectedly is mailed to the admin.
      console.error(e.stack || e);
      ctx.waitUntil(reportError(env, e, request));
      const sorry = 'Something went wrong. Try again in a minute.';
      return isApi ? json({ error: sorry }, 500) : new Response(sorry, { status: 500 });
    }
  },

  // Crons in wrangler.jsonc.
  async scheduled(event, env, ctx) {
    const jobs = event.cron === WEEKLY_CRON ? [sendWeekly] : [watchStations];
    if (event.cron !== WEEKLY_CRON && new Date(event.scheduledTime).getUTCMinutes() < 5) jobs.push(tidy);
    for (const job of jobs) ctx.waitUntil(job(env).catch((e) => reportError(env, e, null)));
  },
};

function page(request, env, url) {
  // Locally every request arrives as softboys.club; x-test-host: pioneer|vip stands in.
  const testHost = isLocal(env) && request.headers.get('x-test-host');
  const host = ['pioneer', 'vip'].includes(testHost) ? `${testHost}.softboys.club` : url.hostname;
  if (host === 'pioneer.softboys.club') return pioneer(request, env);
  if (host === VIP) return vip(request, env, url, url.pathname);
  if (/^\/vip(\/|$)/.test(url.pathname)) {
    // Locally there's no vip.softboys.club: /vip/ stands in, with the same login check.
    if (!isLocal(env)) return Response.redirect(`https://${VIP}/`, 301);
    if (url.pathname === '/vip') return Response.redirect(new URL('/vip/', url), 301);
    return vip(request, env, url, url.pathname.slice('/vip'.length));
  }
  return file(request, env, url);
}

// The page's own files. One that isn't there (asked for in the middle of a deploy, or by a page
// open since before it) would be answered with the front page, which _headers then has the browser
// keep for a year as if it were the script: a blank page until the cache is cleared.
async function file(request, env, url) {
  const res = await env.ASSETS.fetch(request);
  if (url.pathname.startsWith('/assets/') && /^text\/html/i.test(res.headers.get('content-type') || '')) {
    return new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
  }
  return res;
}

// /api/* answers on every address (softboys.club, pioneer, vip): one login cookie.
async function api(request, env, ctx, url) {
  const route = `${request.method} ${url.pathname.replace(/\/+$/, '')}`;
  // Texts to the club number, from Twilio: signed by Twilio, not posted from our pages.
  if (route === 'POST /api/sms') return smsIn(request, env);
  const post = request.method === 'POST';
  if (post) checkOrigin(request, env);
  const handler = ROUTES[route];
  if (!handler) throw new Oops(404, 'Not found.');
  return handler({ request, env, ctx, body: post ? await readBody(request) : {} });
}
