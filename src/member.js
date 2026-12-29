// Who's logged in, asked once for the whole page (GET /api/status, worker/accounts.js), and the
// songs they've liked. A visitor without a login costs one request and sees nothing different.
//
// Liked songs live on the member's folio (vip.softboys.club), shared with pioneer's [like].

import { useSyncExternalStore } from 'react';

const ASK_AGAIN = 60000;   // back on this tab, perhaps after logging in: ask again, at most this often

// asked: whether the Worker has said who it is yet
let snapshot = { user: null, liked: new Set(), asked: false };

// a member's own page
export const FOLIO = 'https://vip.softboys.club/';
// The door, open at 'login' or 'join', and then back here. On your own computer it finds its own way back.
export const loginAddress = (what, host = globalThis.location?.hostname) => `/join/?${what}${/(^|\.)softboys\.club$/.test(host || '') ? `&next=${encodeURIComponent('https://softboys.club/')}` : ''}`;
const listeners = new Set();
const set = (next) => {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((l) => l());
};
const subscribe = (l) => {
  listeners.add(l);
  start();
  return () => listeners.delete(l);
};
export const useMember = () => useSyncExternalStore(subscribe, () => snapshot);

// Calls /api/<path>; throws with the Worker's own words when it says no.
export const api = async (path, body) => {
  const res = await fetch(`/api/${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true,       // the Spotify app may take over the screen while this is on its way
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || String(res.status));
  return out;
};

export const songKey = (title) => (title || '').trim().toLowerCase();

let asked = 0;
const ask = async () => {
  asked = Date.now();
  try {
    const { user } = await api('status');
    set(user ? { user } : { user: null, liked: new Set() });
    if (user) set({ liked: new Set((await api('likes')).likes.map((l) => songKey(l.title))) });
  } catch {
    // no answer: carry on as a visitor, or as whoever it was
  }
  set({ asked: true });
};

export const logout = async () => {
  await api('logout', {});
  set({ user: null, liked: new Set() });
};

let started = false;
function start() {
  if (started) return;
  started = true;
  ask();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - asked > ASK_AGAIN) ask();
  });
}

// Keeps a song on the member's list. True if it's newly there, false if it already was (or
// nobody is logged in).
export const likeSong = async (title, station) => {
  const key = songKey(title);
  if (!snapshot.user || !key || snapshot.liked.has(key)) return false;
  set({ liked: new Set(snapshot.liked).add(key) });
  try {
    await api('likes', { title, station });
    return true;
  } catch (e) {
    const liked = new Set(snapshot.liked);
    liked.delete(key);
    set({ liked });
    throw e;
  }
};
