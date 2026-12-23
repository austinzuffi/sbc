// Backstage: pioneer.softboys.club through the Worker. The Worker checks the club login and
// passes the archive through from Whatbox, Range requests and all. Whatbox's nginx skips its
// browser password box only for requests carrying the Worker's secret header (BACKSTAGE_KEY).
//
// While the door is closed, someone without a club login is passed through without the key,
// so nginx asks for the old shared logins as before. Once the door opens they go to /join/.
//
// Settings: BACKSTAGE_KEY (secret, also in ~/.config/nginx/backstage-key.conf on Whatbox),
// PIONEER_ORIGIN (local testing only: where to fetch from instead of pioneer itself).

import { checkPass, makePass } from './crypto.js';
import { doorOpen, isLocal, json, now, Oops, text } from './lib.js';
import { COOKIE, currentUser, isAdmin, needUser } from './session.js';
import { KEY_HEADER } from './whatbox.js';

const PASS_PATH = /^\/c\/([^/]+)(\/.*)$/;
// Share-link previews and their covers, the only thing here for everyone (nginx: location ^~ /s/).
// Exact, because nginx reads %2f as a slash: /s/..%2fAlbum/ would be an album.
const PUBLIC_PATH = /^\/s\/([\w-]{7}|[\w-]{8}\.(jpe?g|png|webp))$/;

// Where the archive is: never taken from the visitor's address, whose port or scheme could
// send the key somewhere else.
const originOf = (env) => env.PIONEER_ORIGIN || 'https://pioneer.softboys.club';

export async function pioneer(request, env) {
  const url = new URL(request.url);
  const pass = PASS_PATH.exec(url.pathname);
  if (pass) return viaPass(request, env, url, pass[1], pass[2]);
  const user = await currentUser(request, env);
  const publicPath = ['GET', 'HEAD'].includes(request.method) && PUBLIC_PATH.test(url.pathname);

  const headers = new Headers(request.headers);
  headers.delete(KEY_HEADER);                           // never trust one from outside
  dropCookie(headers);                                  // the club login stays with the Worker
  if (doorOpen(env)) headers.delete('authorization');   // the old shared logins are for a closed door

  if (user) {
    // [ rm -rf ] deletes whole albums: admins only.
    if (request.method === 'DELETE' && !isAdmin(user)) {
      return text(403, "Only the club's admins can delete albums.");
    }
    if (env.BACKSTAGE_KEY) {
      headers.set(KEY_HEADER, env.BACKSTAGE_KEY);
      headers.delete('authorization');
    }
  } else if (!publicPath && doorOpen(env)) {
    const page = request.method === 'GET' && (request.headers.get('sec-fetch-dest') || 'document') === 'document';
    if (page) {
      return Response.redirect(`https://softboys.club/join/?next=${encodeURIComponent(url.href)}`, 302);
    }
    return text(401, 'Log in at softboys.club/join first.');
  }
  // Not logged in and the door closed: on to nginx without the key, which asks for the
  // shared logins as it always has.

  const res = await fetch(at(originOf(env), url.pathname, url.search), {
    method: request.method,
    headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    redirect: 'manual',
    // Never from Cloudflare's cache: it keys on the address only, so a song fetched for a
    // member could otherwise be handed to someone without a login.
    cache: 'no-store',
  });

  // Logged-in pages are per person: keep shared caches out of them.
  if (user) {
    const out = new Response(res.body, res);
    const cc = res.headers.get('cache-control');
    out.headers.set('cache-control', cc ? `private, ${cc}` : 'private');
    return out;
  }
  return res;
}

// The Cast receiver (softboys.club/cast/) on a TV has no login cookie. A member's sender asks
// /api/cast-pass for a pass and the TV fetches /c/<pass>/<path>: read only (listings, songs,
// covers, _theme data), open to any origin so the receiver page can read it, until it expires
// or the member leaves or changes their password.
const CAST_PASS_HOURS = 24;   // how long a TV can play pioneer after the member last cast

// GET /api/cast-pass
export async function castPass({ request, env }) {
  const user = await needUser(request, env);
  if (!env.BACKSTAGE_KEY) throw new Oops(503, 'Casting pioneer is not set up here.');
  const expires = now() + CAST_PASS_HOURS * 3600;
  const origin = isLocal(env) ? new URL(request.url).origin : 'https://pioneer.softboys.club';
  return json({ base: `${origin}/c/${await makePass(env.BACKSTAGE_KEY, user, expires)}/`, expires });
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'range',
  'access-control-expose-headers': 'content-length, content-range, accept-ranges',
};

async function viaPass(request, env, url, pass, path) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!['GET', 'HEAD'].includes(request.method)) return text(405, 'Read only.');
  const hashOf = async (id) => (await env.DB.prepare('SELECT pass_hash FROM users WHERE id = ?').bind(id).first())?.pass_hash;
  if (!(await checkPass(env.BACKSTAGE_KEY, pass, hashOf))) return text(401, 'This cast pass has expired. Cast again from pioneer.');

  const headers = new Headers(request.headers);
  dropCookie(headers);
  headers.delete('authorization');
  headers.set(KEY_HEADER, env.BACKSTAGE_KEY);
  const origin = originOf(env);
  const res = await fetch(at(origin, path, url.search), { method: request.method, headers, redirect: 'manual', cache: 'no-store' });

  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  out.headers.set('cache-control', 'private, no-store');
  // nginx's own redirects (a folder without its slash) stay inside the pass
  const to = res.headers.get('location');
  if (to) {
    const next = new URL(to, origin);
    if (next.hostname === new URL(origin).hostname) out.headers.set('location', `/c/${pass}${next.pathname}${next.search}`);
  }
  return out;
}

// A path on this origin and no other. new URL(path, origin) would read '//host/x' as another
// host, and the request carries the key.
function at(origin, path, search) {
  const target = new URL(origin);
  target.pathname = path;
  target.search = search;
  return target;
}

function dropCookie(headers) {
  const kept = (headers.get('cookie') || '').split(/;\s*/).filter((c) => c && !c.startsWith(`${COOKIE}=`));
  if (kept.length) headers.set('cookie', kept.join('; '));
  else headers.delete('cookie');
}
