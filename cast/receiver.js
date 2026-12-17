// Soft Boys Club's own Cast receiver, at softboys.club/cast/. When the radio (src/cast.js) or
// pioneer (pioneer.softboys.club, _theme/player.js) casts, the Chromecast loads this page and
// plays on its own, so the phone or laptop can sleep.
//
// - Radio: the sender loads the station's Icecast stream; the screen shows what's on air
//   (status-json.xsl, every 15 s).
// - Pioneer: the sender loads its queue as pass addresses (https://pioneer.softboys.club/c/<pass>/...,
//   worker/pioneer.js), so the TV needs no login. When the last track starts, the TV picks the
//   next album itself, at random from the same folder (and grep scope) like player.js, so it
//   plays on with the phone off. Loudness leveling is on, as in pioneer.
// - Screens get MilkDrop (Butterchurn) from the sound; a Chromecast Audio just plays.
//
// The pioneer parts copy player.js (parseAlbum, parseTrack, the album pick, the lufs lookup):
// keep them in step. customData from the senders:
//   radio:   { kind: 'radio' }
//   pioneer: { kind: 'pioneer', base, scope: { dir, q } | null, recent: [album paths] }
// and each pioneer queue item: { album: '/Folder/Album/', queued?: true }

const { framework } = window.cast;
const { messages, events } = framework;
const context = framework.CastReceiverContext.getInstance();
const player = context.getPlayerManager();
const media = document.getElementById('media');
player.setMediaElement(media);

const $ = (id) => document.getElementById(id);

// ---------- sound: through Web Audio, for the leveling and for MilkDrop ----------

const TARGET = -16;       // LUFS, as in player.js
const UNMEASURED = -10;
let audio = null;         // { ctx, source, gain }
function sound() {
  if (audio) return audio;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  const source = ctx.createMediaElementSource(media);
  const gain = ctx.createGain();
  source.connect(gain).connect(ctx.destination);
  audio = { ctx, source, gain };
  return audio;
}
const setGain = (g) => { const a = sound(); if (a) a.gain.gain.setTargetAtTime(g, a.ctx.currentTime, 0.05); };
media.addEventListener('play', () => { const a = sound(); if (a && a.ctx.state !== 'running') a.ctx.resume(); });

// ---------- what's playing ----------

let mode = '';            // 'radio' | 'pioneer'
let pio = { base: '', scope: null, recent: [] };
let fadeTimer = 0;
function showNow(title, sub, art) {
  document.body.classList.add('on');
  $('title').textContent = title || '';
  $('sub').textContent = sub || '';
  if (art) $('art').src = art; else $('art').removeAttribute('src');
  const np = $('np');
  np.classList.add('fresh');
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => np.classList.remove('fresh'), 12000);
}

// what the sender says it is (a LOAD, or a QUEUE_LOAD from an older sender SDK)
const takeLoad = (req) => {
  const c = req.customData || {};
  mode = c.kind === 'pioneer' ? 'pioneer' : 'radio';
  if (mode === 'pioneer') pio = { base: c.base, scope: c.scope || null, recent: c.recent || [] };
  else setGain(1);
  return req;
};
player.setMessageInterceptor(messages.MessageType.LOAD, takeLoad);
player.setMessageInterceptor(messages.MessageType.QUEUE_LOAD, takeLoad);

player.addEventListener(events.EventType.PLAYER_LOAD_COMPLETE, () => {
  const info = player.getMediaInformation();
  const m = (info && info.metadata) || {};
  if (mode === 'radio') {
    showNow(m.title, 'Soft Boys Club Radio', '');
    watchStation(info && (info.contentUrl || info.contentId));
    return;
  }
  watchStation(null);
  showNow(m.title, [m.artist, m.albumName].filter(Boolean).join(' · '), m.images && m.images[0] && m.images[0].url);
  const item = player.getQueueManager().getCurrentItem();
  if (item) level(item);
  extendQueue();
});

// The radio: what's on air, from Icecast's status page next to the stream.
let stationTimer = 0;
function watchStation(url) {
  clearInterval(stationTimer);
  if (!url) return;
  const stream = new URL(url);
  const look = () => fetch(`${stream.origin}/status-json.xsl`, { cache: 'no-store' })
    .then((r) => r.json())
    .then((j) => {
      const list = [].concat((j.icestats && j.icestats.source) || []);
      const s = list.find((x) => { try { return new URL(x.listenurl).pathname === stream.pathname; } catch { return false; } });
      const now = s && (s.title || s['display-title']);
      if (now && now !== $('sub').dataset.now) {
        $('sub').dataset.now = now;
        showNow($('title').textContent, now, '');
      }
    })
    .catch(() => {});
  look();
  stationTimer = setInterval(look, 15000);
}

// ---------- pioneer ----------

const AUDIO = /\.(mp3|flac|m4a|aac|ogg|oga|opus|wav)$/i;
const IMG = /\.(jpe?g|png|webp)$/i;
const TYPES = { mp3: 'audio/mpeg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav' };
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
const at = (path) => pio.base + path.replace(/^\//, '');                       // path → pass address
const pathOf = (u) => new URL(u).pathname.replace(/^\/c\/[^/]+/, '');           // pass address → path
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const lastName = (path) => decode(path.replace(/\/$/, '').split('/').pop());

// same as player.js parseAlbum
function parseAlbum(raw) {
  const year = (raw.match(/\b(19[4-9]\d|20[0-4]\d)\b/) || [])[1] || '';
  const s = raw
    .replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ')
    .replace(/\(([^)]*)\)/g, (m, inner) =>
      /flac|mp3|web|\bcd\b|vinyl|khz|bit\b|^\s*\d{4}[\d\s.-]*$/i.test(inner) || (/^[A-Z0-9 -]{4,}$/.test(inner) && /\d/.test(inner)) ? ' ' : m)
    .replace(/\b(web[- ]?flac|flac|mp3|320|v0)\b/gi, ' ')
    .replace(/\s-\s(19|20)\d{2}(?=\s-\s)/, ' ')
    .replace(/\s*-{2,}\s*/g, ' - ')
    .replace(/(\s-)+\s*(?=-\s)/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-_.]+|[\s\-_.]+$/g, '');
  const cut = s.indexOf(' - ');
  if (cut > 0) return { artist: s.slice(0, cut).trim(), title: s.slice(cut + 3).trim() || s, year };
  return { artist: '', title: s || raw, year };
}
// same as player.js parseTrack
function parseTrack(file) {
  const base = file.replace(/\.[^.]+$/, '');
  const m = base.match(/^(?:(\d)[-.])?(\d{1,3})(?:\s*[-._)]\s*|\s+)(.+)$/);
  return m ? { n: +m[2], title: m[3].trim() } : { n: null, title: base };
}

// A folder's entries from its fancyindex page, as paths.
async function listing(path) {
  const r = await fetch(at(path));
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
  return [...doc.querySelectorAll('#list tbody tr')].map((tr) => {
    const a = tr.querySelector('td.link a') || tr.querySelector('a');
    const href = a && a.getAttribute('href');
    if (!href || href === '../' || href.startsWith('?')) return null;
    const p = pathOf(new URL(href, at(path)).href);
    return { path: p, name: lastName(p), isDir: href.endsWith('/') };
  }).filter(Boolean);
}

let genres = null;
const loadGenres = () => genres || (genres = fetch(at('/_theme/genres.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
const dirSearch = (name, g) => {
  const a = parseAlbum(name), t = g[name];
  return `${name} ${a.artist ? `${a.artist} - ${a.title}` : a.title} ${t ? [t.g, ...(t.s || [])].join(' ') : ''}`.toLowerCase();
};

// An album's tracks as Cast queue items; a CD1/CD2 album is followed one level down.
async function albumItems(albumPath) {
  const entries = await listing(albumPath);
  const meta = parseAlbum(lastName(albumPath));
  const cover = (list) => {
    const imgs = list.filter((e) => !e.isDir && IMG.test(e.name));
    const named = imgs.find((e) => /^(cover|folder|front|album)\b/i.test(e.name));
    return (named || (imgs.length === 1 ? imgs[0] : null) || {}).path || '';
  };
  const make = (list, art) => list.filter((e) => AUDIO.test(e.name)).sort((a, b) => byName(a.name, b.name))
    .map((e) => queueItem(e.path, { ...meta, title: parseTrack(e.name).title, album: meta.title, art }, albumPath));
  let items = make(entries, cover(entries));
  const dirs = entries.filter((e) => e.isDir).sort((a, b) => byName(a.name, b.name));
  if (!items.length && dirs.length && dirs.length <= 12) {
    for (const d of dirs) {
      const sub = await listing(d.path).catch(() => []);
      items = items.concat(make(sub, cover(entries) || cover(sub)));
    }
  }
  return items;
}

function queueItem(path, { title, artist, album, art }, albumPath) {
  const info = new messages.MediaInformation();
  info.contentId = at(path);
  info.contentUrl = info.contentId;
  info.contentType = TYPES[(path.match(/\.(\w+)$/) || [])[1]?.toLowerCase()] || 'audio/mpeg';
  info.streamType = messages.StreamType.BUFFERED;
  const meta = new messages.MusicTrackMediaMetadata();
  meta.title = title;
  meta.artist = artist;
  meta.albumName = album;
  if (art) meta.images = [new messages.Image(at(art))];
  info.metadata = meta;
  const item = new messages.QueueItem();
  item.media = info;
  item.autoplay = true;
  item.customData = { album: albumPath };
  return item;
}

// When the last track of the queue starts, add a random album from the same folder that hasn't
// played lately (within the grep scope the listener started from). Albums queued by hand are a
// detour: the pick follows the album before them.
let extending = false;
async function extendQueue() {
  const queue = player.getQueueManager();
  const items = queue.getItems() || [];
  if (extending || !items.length || queue.getCurrentItemIndex() < items.length - 1) return;
  extending = true;
  try {
    const from = [...items].reverse().find((it) => !(it.customData && it.customData.queued)) || items[items.length - 1];
    const album = from.customData && from.customData.album;
    if (!album || album === '/') return;
    const parent = album.replace(/[^/]+\/$/, '');
    let dirs = (await listing(parent)).filter((e) => e.isDir);
    const scope = pio.scope;
    if (scope && scope.dir === parent) {
      const g = await loadGenres();
      const inScope = dirs.filter((d) => dirSearch(d.name, g).includes(scope.q));
      if (inScope.length > 1) dirs = inScope;
    }
    const ahead = new Set(items.map((it) => it.customData && it.customData.album));
    const pool = dirs.filter((d) => d.path !== album && !ahead.has(d.path));
    let fresh = pool.filter((d) => !pio.recent.includes(d.path));
    if (!fresh.length) { fresh = pool; pio.recent = []; }
    fresh.sort(() => Math.random() - 0.5);
    for (const d of fresh.slice(0, 5)) {
      const next = await albumItems(d.path).catch(() => []);
      if (!next.length) continue;
      pio.recent = pio.recent.concat(d.path).slice(-100);
      queue.insertItems(next);
      return;
    }
  } catch (e) {
    console.error('next album', e);
  } finally {
    extending = false;
  }
}

// Loudness leveling: songs louder than TARGET are turned down to it (album figure first).
const shards = {};
async function hashOf(text, n) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').slice(0, n);
}
async function level(item) {
  const url = item.media && (item.media.contentUrl || item.media.contentId);
  let lufs = UNMEASURED;
  try {
    const album = decode(item.customData.album).replace(/^\/|\/$/g, '');
    const song = decode(pathOf(url)).slice(1).slice(album ? album.length + 1 : 0);
    const prefix = await hashOf(album, 2);
    const shard = await (shards[prefix] || (shards[prefix] = fetch(at(`/_theme/lufs/${prefix}.json`)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))));
    const e = shard[album];
    if (e) lufs = e.a ?? (e.t && e.t[song]) ?? UNMEASURED;
  } catch {}
  const now = player.getMediaInformation();
  if (now && (now.contentUrl || now.contentId) === url) setGain(Math.min(1, 10 ** ((TARGET - lufs) / 20)));
}

// ---------- the ansi sunset ----------
// The backdrop, drawn once at 1920x1080 and stretched to the screen: a pixel sun in the sunset colors
// with bands opening toward a neon horizon, a faint grid floor, a few stars and the pink glow.
// Same drawing as scripts/tv-wallpaper.html (the TV wallpaper), without its banner.
(function drawSunset() {
  const c = $('sunset').getContext('2d'), P = 8;
  const stops = [[0, '#ffd36e'], [0.3, '#ff8fc8'], [0.55, '#ff3fa4'], [0.82, '#b9a8ff'], [1, '#8fe0ff']];
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const col = (t) => {
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (t - a) / (b - a), x = rgb(ca), y = rgb(cb);
        return 'rgb(' + x.map((v, j) => Math.round(v + (y[j] - v) * k)) + ')';
      }
    }
    return stops[4][1];
  };
  c.fillStyle = '#0b0b0b';
  c.fillRect(0, 0, 1920, 1080);
  const g = c.createRadialGradient(960, 1180, 0, 960, 1180, 1100);
  g.addColorStop(0, 'rgba(255,63,164,.16)');
  g.addColorStop(1, 'rgba(255,63,164,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 1920, 1080);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(rnd() * 240) * P, y = Math.floor(rnd() * 80) * P;
    c.fillStyle = rnd() < 0.25 ? '#ffd36e' : '#3d3350';
    c.fillRect(x, y, P / 2, P / 2);
  }
  const cx = 1424, cy = 704, R = 328, H = 744;
  for (let y = cy - R; y < H; y += P) {
    for (let x = cx - R; x < cx + R; x += P) {
      const d = Math.hypot(x + P / 2 - cx, y + P / 2 - cy);
      if (d > R) continue;
      const t = (y - (cy - R)) / (H - (cy - R));
      if (y > cy - R * 0.35 && Math.floor((y - (cy - R * 0.35)) / P) % Math.max(2, Math.round(9 - 7 * t)) === 0) continue;
      if (d > R - P * 2 && (x / P + y / P) % 2 === 0) continue;
      c.fillStyle = col(t * 0.9);
      c.fillRect(x, y, P, P);
    }
  }
  c.fillStyle = '#ff3fa4';
  c.fillRect(0, H, 1920, P / 2);
  c.fillStyle = 'rgba(185,168,255,.22)';
  for (let k = 1, y = H; y < 1080; k++) { y = H + Math.round((k * k * 5.5) / P) * P; c.fillRect(0, y, 1920, 3); }
  c.strokeStyle = 'rgba(185,168,255,.22)';
  c.lineWidth = 3;
  for (let i = -12; i <= 12; i++) { c.beginPath(); c.moveTo(960 + i * 60, H + 4); c.lineTo(960 + i * 60 + i * (1080 - H) * 2.2, 1080); c.stroke(); }
})();

// ---------- MilkDrop ----------

// MilkDrop only shows while it really draws something: its canvas starts invisible over the sunset
// and fades in once a small sample of its picture is lit (on the Shield on 12/16 it ran without an
// error but stayed black). What happened goes to the debug drop on Whatbox
// (nginx.softboys.club/debug/log-cast-receiver.json, like the site's ?debug logs): the error if it
// can't start, or a status about 15 s in.
const DEBUG_BASE = import.meta.env.REACT_APP_NEXT_URL || 'https://nginx.softboys.club';
function report(data) {
  const body = JSON.stringify({
    when: new Date().toISOString(), ua: navigator.userAgent,
    webgl2: !!document.createElement('canvas').getContext('webgl2'), webgl: !!document.createElement('canvas').getContext('webgl'),
    caps: context.getDeviceCapabilities ? context.getDeviceCapabilities() : null,
    audio: audio ? audio.ctx.state : 'none', media: { paused: media.paused, time: Math.round(media.currentTime) }, ...data,
  });
  fetch(`${DEBUG_BASE}/debug/log-cast-receiver.json`, { method: 'PUT', body, headers: { 'Content-Type': 'application/json' } }).catch(() => {});
}
function noPicture(why) {
  console.error('MilkDrop', why);
  report({ why: String((why && (why.stack || why.message)) || why) });
}

const unwrap = (mod) => { let m = mod; while (m && m.default && !m.createVisualizer && !m.getPresets) m = m.default; return m; };
let vizStarted = false;
async function startViz() {
  const a = sound();
  if (vizStarted) return;
  vizStarted = true;
  if (!a) return noPicture('no Web Audio');
  try {
    const [butterchurn, pack] = (await Promise.all([import('butterchurn'), import('butterchurn-presets')])).map(unwrap);
    const canvas = $('viz');
    canvas.style.opacity = '0';
    canvas.style.transition = 'opacity 1.5s';
    // Chromecast GPUs are small: drawn at most 960 px across on a coarse mesh, 30 frames a second,
    // stretched to the screen (MilkDrop is soft anyway)
    const ratio = Math.min(1, 960 / (canvas.clientWidth || 960));
    canvas.width = Math.round((canvas.clientWidth || 960) * ratio);
    canvas.height = Math.round((canvas.clientHeight || 540) * ratio);
    const v = butterchurn.createVisualizer(a.ctx, canvas, { width: canvas.width, height: canvas.height, pixelRatio: 1, meshWidth: 32, meshHeight: 24 });
    v.connectAudio(a.source);
    const all = pack.getPresets();
    const names = Object.keys(all).sort(() => Math.random() - 0.5);
    let i = 0;
    v.loadPreset(all[names[0]], 0);
    setInterval(() => { i = (i + 1) % names.length; v.loadPreset(all[names[i]], 2.7); }, 30000);
    // a 16x9 copy of the picture, read right after a frame is drawn: how lit is it?
    const probe = document.createElement('canvas');
    probe.width = 16;
    probe.height = 9;
    const pc = probe.getContext('2d', { willReadFrequently: true });
    const seen = [];
    let last = 0, frames = 0, lastCheck = 0;
    const started = Date.now();
    const draw = (t = 0) => {
      requestAnimationFrame(draw);
      if (t - last < 31) return;
      last = t;
      v.render();
      frames++;
      if (t - lastCheck < 1000) return;
      lastCheck = t;
      let lit = 0;
      try {
        pc.drawImage(canvas, 0, 0, 16, 9);
        const d = pc.getImageData(0, 0, 16, 9).data;
        let sum = 0;
        for (let k = 0; k < d.length; k += 4) sum += d[k] + d[k + 1] + d[k + 2];
        lit = sum / (16 * 9 * 3);
      } catch (e) { lit = -1; }
      seen.push(Math.round(lit));
      canvas.style.opacity = lit > 6 ? '1' : '0';
      if (seen.length === 15) report({ status: 'running', brightness: seen, frames, seconds: Math.round((Date.now() - started) / 1000), canvas: [canvas.width, canvas.height] });
    };
    draw();
  } catch (e) {
    noPicture(e);
  }
}

context.addEventListener(framework.system.EventType.READY, () => {
  const caps = context.getDeviceCapabilities();
  if (!caps || caps[framework.system.DeviceCapabilities.DISPLAY_SUPPORTED] !== false) startViz();
});
// and with the first song, in case READY never reached us (the Shield showed no picture on 12/16)
player.addEventListener(events.EventType.PLAYING, () => {
  const caps = context.getDeviceCapabilities && context.getDeviceCapabilities();
  if (!caps || caps[framework.system.DeviceCapabilities.DISPLAY_SUPPORTED] !== false) startViz();
});

const options = new framework.CastReceiverOptions();
options.skipPlayersLoad = true;  // plain audio files and Icecast: no Shaka or MPL needed
options.supportedCommands = messages.Command.ALL_BASIC_MEDIA | messages.Command.QUEUE_NEXT | messages.Command.QUEUE_PREV;
context.start(options);
