// Backstage: pioneer.softboys.club through the Worker. The Worker checks the club login and
// passes the archive through from Whatbox, Range requests and all. Whatbox's nginx skips its
// browser password box only for requests carrying the Worker's secret header (BACKSTAGE_KEY).
//
// While the door is closed, someone without a club login is passed through without the key,
// so nginx asks for the old shared logins as before. Once the door opens they go to /join/.
//
// Settings: BACKSTAGE_KEY (secret, also in ~/.config/nginx/backstage-key.conf on Whatbox),
// PIONEER_ORIGIN (local testing only: where to fetch from instead of pioneer itself).

const KEY_HEADER = 'x-backstage-key';

export async function pioneer(request, env, { currentUser, doorOpen, cookieName }) {
  const url = new URL(request.url);
  const user = await currentUser(request, env);
  const publicPath = url.pathname.startsWith('/s/');   // share-link previews stay public

  const headers = new Headers(request.headers);
  headers.delete(KEY_HEADER);                           // never trust one from outside
  dropCookie(headers, cookieName);                      // the club login stays with the Worker

  if (user) {
    // [ rm -rf ] deletes whole albums: admins only.
    if (request.method === 'DELETE' && user.role !== 'admin') {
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

  const target = env.PIONEER_ORIGIN ? new URL(url.pathname + url.search, env.PIONEER_ORIGIN) : url;
  const res = await fetch(target, {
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

function dropCookie(headers, name) {
  const kept = (headers.get('cookie') || '').split(/;\s*/).filter((c) => c && !c.startsWith(name + '='));
  if (kept.length) headers.set('cookie', kept.join('; '));
  else headers.delete('cookie');
}

const text = (status, body) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
