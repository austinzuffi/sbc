// Grab: an admin hears a song on the radio and wants it for DJing. The Worker asks Whatbox to
// put that song's album on pioneer as MP3s (radio/grab.sh in softboys-club does the work).
//
//   queueGrab: PUT nginx.softboys.club/grab/q/<mount>-<ms>, body = the title on screen. The
//              title, not "what's on now", picks the song: the server looks it up in the
//              station's recent history, so a press just after the song changed still works.
//   recentGrabs: GET nginx.softboys.club/grab/log.tsv, what came of the last grabs.
//
// Both carry BACKSTAGE_KEY, which is what lets nginx take them (same map as pioneer).
// GRAB_ORIGIN (local testing only) replaces https://nginx.softboys.club.

const KEY_HEADER = 'x-backstage-key';
const MOUNT = /^\/?([a-z0-9]{1,24})$/;
const RECENT_SECONDS = 6 * 3600;

const origin = (env) => env.GRAB_ORIGIN || 'https://nginx.softboys.club';

export async function queueGrab(env, body) {
  const m = MOUNT.exec(String(body.mount || ''));
  if (!m) return { status: 400, error: "That station can't be grabbed from." };
  const title = String(body.title || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 300);
  if (!env.BACKSTAGE_KEY) return { status: 503, error: 'Grabbing isn\'t set up (no BACKSTAGE_KEY).' };
  const res = await fetch(`${origin(env)}/grab/q/${m[1]}-${Date.now()}`, {
    method: 'PUT',
    headers: { [KEY_HEADER]: env.BACKSTAGE_KEY, 'content-type': 'text/plain; charset=utf-8' },
    body: title,
  });
  if (res.status === 404) return { status: 404, error: "That station can't be grabbed from." };
  if (!res.ok) throw new Error(`grab queue: nginx answered ${res.status}`);
  return { status: 202, ok: true, title };
}

export async function recentGrabs(env) {
  if (!env.BACKSTAGE_KEY) return [];
  const res = await fetch(`${origin(env)}/grab/log.tsv`, {
    headers: { [KEY_HEADER]: env.BACKSTAGE_KEY },
    cache: 'no-store',
  });
  if (res.status === 404) return [];            // nothing grabbed yet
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
  return out;
}
