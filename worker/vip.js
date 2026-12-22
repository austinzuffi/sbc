// vip.softboys.club: the member's folio and, for admins, the dispatch desk (pages in
// public/vip/), only for someone logged in.

import { isLocal, text } from './lib.js';
import { currentUser, isAdmin } from './session.js';

export const VIP = 'vip.softboys.club';

// The only files served there: the folio's own from public/vip/, the shared ones from the root.
const OWN = ['/', '/folio.css', '/folio-receipt.css', '/folio.js', '/dispatch/', '/dispatch/dispatch.js'];
const SHARED = ['/door.css', '/door-receipt.css', '/look.js', '/club.js', '/favicon-32x32.png'];

export async function vip(request, env, url, path) {
  const user = await currentUser(request, env);
  if (!user) {
    const login = isLocal(env) ? '/join/?login'
      : `https://softboys.club/join/?login&next=${encodeURIComponent(`https://${VIP}/`)}`;
    return Response.redirect(new URL(login, url), 302);
  }
  const page = path.replace(/\/index\.html$/, '/');
  if (/^\/dispatch(\/|$)/.test(page) && !isAdmin(user)) return text(404, 'Not found.');
  if (page === '/dispatch') return Response.redirect(new URL(`${url.pathname}/`, url), 301);
  const asset = OWN.includes(page) ? `/vip${page}` : SHARED.includes(page) ? page : null;
  if (!asset) return text(404, 'Not found.');
  const res = await env.ASSETS.fetch(new Request(new URL(asset, url), request));
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'private, no-cache');
  out.headers.set('x-frame-options', 'DENY');
  return out;
}
