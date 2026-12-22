// Grab: an admin hears a song on the radio and wants it for DJing. The Worker asks Whatbox to
// put that song's album on pioneer as MP3s (radio/grab.sh in softboys-club does the work).
//
//   grab:  PUT nginx.softboys.club/grab/q/<mount>-<ms>, body = the title on screen. The
//              title, not "what's on now", picks the song: the server looks it up in the
//              station's recent history, so a press just after the song changed still works.
//   grabs: GET nginx.softboys.club/grab/log.tsv, what came of the last grabs.
//
// Both carry BACKSTAGE_KEY, which is what lets nginx take them (same map as pioneer).

import { json, Oops } from './lib.js';
import { needAdmin } from './session.js';
import { whatbox } from './whatbox.js';

const MOUNT = /^\/?([a-z0-9]{1,24})$/;
const RECENT_SECONDS = 6 * 3600;

// Admins only: a grab fills pioneer for everyone. Widen here to let members grab.
const needGrabber = (request, env) => needAdmin(request, env, "Only the club's admins can grab.");
const NO_GRAB = "That station can't be grabbed from.";

export async function grab({ request, env, body }) {
  await needGrabber(request, env);
  const m = MOUNT.exec(String(body.mount || ''));
  if (!m) throw new Oops(400, NO_GRAB);
  const title = String(body.title || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 300);
  if (!env.BACKSTAGE_KEY) throw new Oops(503, "Grabbing isn't set up (no BACKSTAGE_KEY).");
  const res = await whatbox(env, `/grab/q/${m[1]}-${Date.now()}`, {
    method: 'PUT', headers: { 'content-type': 'text/plain; charset=utf-8' }, body: title,
  });
  if (res.status === 404) throw new Oops(404, NO_GRAB);
  if (!res.ok) throw new Error(`grab queue: nginx answered ${res.status}`);
  return json({ ok: true, title }, 202);
}

export async function grabs({ request, env }) {
  await needGrabber(request, env);
  if (!env.BACKSTAGE_KEY) return json({ grabs: [] });
  const res = await whatbox(env, '/grab/log.tsv');
  if (res.status === 404) return json({ grabs: [] });   // nothing grabbed yet
  if (!res.ok) throw new Error(`grab log: nginx answered ${res.status}`);
  const since = Date.now() / 1000 - RECENT_SECONDS;
  // newest first, one entry per song: the latest thing said about it
  const seen = new Set();
  const out = [];
  for (const line of (await res.text()).trim().split('\n').reverse()) {
    const [time, mount, title, status, folder] = line.split('\t');
    if (!status || Number(time) < since) continue;
    const key = `${mount}\t${title.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      time: Number(time), mount, title, status, folder: folder || null,
      link: folder ? `https://pioneer.softboys.club/${encodeURIComponent(folder)}/` : null,
    });
  }
  return json({ grabs: out });
}
