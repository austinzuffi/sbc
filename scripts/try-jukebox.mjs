// The front page with a working jukebox on your own computer, before (or without) the real station:
//
//   npm run try-jukebox [-- <softboys-club folder>]      then open http://localhost:3000
//
// It runs the station's own radio/jukebox.js from softboys-club (next to this repo unless you say
// where), so turns and Crate Brain's choices are the real ones. Songs last 40 seconds. The sound comes from
// the real stations, so it isn't the song the display says (SILENT=1: no sound at all).
// You are the member "tester"; open http://localhost:3000/api/visitor to be a visitor instead, until you
// log in at /join/ (any name). Two other members pick a song now and then.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const PORT = 8787, SECONDS = Number(process.env.SECONDS || 40);
const here = path.resolve(import.meta.dirname, '..');
const root = path.resolve(process.argv[2] || path.join(os.homedir(), 'src/softboys-club'));
const RADIO = fs.mkdtempSync(path.join(os.tmpdir(), 'try-jukebox-'));
const DIR = path.join(RADIO, 'jukebox'), MUSIC = path.join(RADIO, 'music'), PUBLIC = path.join(root, 'radio/jukebox-public');
fs.mkdirSync(path.join(DIR, 'q'), { recursive: true });
const crate = JSON.parse(fs.readFileSync(path.join(root, 'radio/jukebox-crate.json'), 'utf8'));
// jukebox.js only plays songs that are there: empty files will do
for (const { p } of Object.values(crate)) {
  fs.mkdirSync(path.dirname(path.join(MUSIC, p)), { recursive: true });
  fs.writeFileSync(path.join(MUSIC, p), '');
}
const ask = (what) => execFileSync('node', [path.join(root, 'radio/jukebox.js'), what], { env: { ...process.env, RADIO, MUSIC_DIR: MUSIC }, encoding: 'utf8' });
const state = () => JSON.parse(fs.readFileSync(path.join(DIR, 'state.json'), 'utf8'));
// a song here is shorter than the real one, and says so
const shorten = () => { const s = state(); s.now.secs = SECONDS; fs.writeFileSync(path.join(DIR, 'state.json'), JSON.stringify(s)); };

let timer;
const next = () => { ask('next'); shorten(); clearTimeout(timer); timer = setTimeout(next, SECONDS * 1000); };
const pick = (code, by) => {
  fs.writeFileSync(path.join(DIR, 'q', `${Date.now()}-${code}`), by);
  if (ask('look').trim() === 'cut') next();
  else shorten();
};
next();
const codes = Object.keys(crate);
const any = () => codes[Math.floor(Math.random() * codes.length)];
if (!process.env.ALONE) setInterval(() => { if (state().next.length < 3) pick(any(), Math.random() < .5 ? 'bird' : 'warlock'); }, 25e3).unref();

const source = (mount, name, genre, title, desc) => ({ listenurl: `http://localhost:${PORT}${mount}`, server_name: name, genre, title, server_description: desc, server_type: 'audio/mpeg' });
const stations = () => {
  const s = state();
  return { icestats: { source: [
    { ...source('/jukebox', 'jukebox', 'Anything', s.now.title, 'picked by the club, one song at a time'), playlist: { trackList: s.played.slice(0, 10).map((p) => ({ title: p.title })).reverse() } },
    source('/jungle', 'jungle', 'Jungle', 'Omni Trio - Renegade Snares', 'breaks all day'),
    source('/ozric', 'ozric', 'Psychedelic rock', 'Ozric Tentacles - Kick Muck', 'spores'),
    source('/lofi', 'lofi', 'jazz hop', 'Nujabes - Feather', 'for the evening'),
    source('/folk', 'folk', 'Folk, Roots & Bluegrass', 'Karen Dalton - Something on Your Mind', 'porch music'),
  ] } };
};

let user = { username: 'tester', number: 7, role: 'member', joined: 1767225600 };
const TYPES = { '.json': 'application/json', '.webp': 'image/webp' };
const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  let body = '';
  for await (const chunk of req) body += chunk;
  const say = (code, out) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }); res.end(JSON.stringify(out)); };
  const said = () => { try { return JSON.parse(body); } catch { return {}; } };
  if (pathname === '/status-json.xsl') return say(200, stations());
  if (pathname === '/jukebox/state.json') return say(200, state());
  if (pathname === '/api/visitor') { user = null; return say(200, {}); }
  if (pathname === '/api/status') return say(200, { user, open: true });
  if (pathname === '/api/login') { user = { username: said().username || 'tester', number: 8, role: 'member', joined: 1767225600 }; return say(200, { user, ok: true }); }
  if (pathname === '/api/logout') { user = null; return say(200, { ok: true }); }
  if (pathname === '/api/likes') return say(200, { likes: [] });
  if (pathname === '/api/jukebox' || pathname === '/api/jukebox/back') {
    if (!user) return say(401, { error: 'Log in first.' });
    const { code } = said();
    if (!Object.hasOwn(crate, code)) return say(400, { error: "That song isn't in the jukebox." });
    const back = pathname.endsWith('/back');
    if (!back && state().next.some((p) => p.code === code)) return say(409, { error: 'You already have that one in line.' });
    pick(code, back ? `-${user.username}` : user.username);
    return say(202, { ok: true });
  }
  if (!process.env.SILENT && /^\/(jukebox|jungle|ozric|lofi|folk)$/.test(pathname)) { res.writeHead(302, { location: `https://icecast.softboys.club${pathname}`, 'access-control-allow-origin': '*' }); return res.end(); }
  const file = /^\/jukebox\/((?:crate|stories)\.json|covers\/\d+\.webp)$/.exec(pathname);
  if (file && fs.existsSync(path.join(PUBLIC, file[1]))) {
    res.writeHead(200, { 'content-type': TYPES[path.extname(file[1])], 'access-control-allow-origin': '*' });
    return fs.createReadStream(path.join(PUBLIC, file[1])).pipe(res);
  }
  return say(404, { error: 'not here' });
});
server.listen(PORT, '127.0.0.1');

const vite = spawn('npx', ['vite', ...(process.env.VITE_ARGS || '').split(' ').filter(Boolean)], { cwd: here, stdio: 'inherit', env: { ...process.env, REACT_APP_ICECAST_URL: `http://localhost:${PORT}`, REACT_APP_JUKEBOX_URL: `http://localhost:${PORT}/jukebox` } });
const stop = () => { vite.kill(); fs.rmSync(RADIO, { recursive: true, force: true }); process.exit(); };
vite.on('exit', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
