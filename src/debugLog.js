// Debug log for casting, like pioneer's. Open softboys.club with ?debug once to switch it on for
// that browser (?debug=off to stop). It records what the radio and the Chromecast do and uploads
// it to nginx.softboys.club/debug/log-<device>-<browser>.json, saved on Whatbox in
// ~/softboys/radio/debug/, so a cast that misbehaves on a real speaker can be read afterwards.
// Off, every call here does nothing.

const DEBUG_KEY = 'sbc.debug';
const LOG_KEY = 'sbc.debuglog';
const URL_BASE = import.meta.env.REACT_APP_NEXT_URL || 'https://nginx.softboys.club';

const arg = new URLSearchParams(window.location.search).get('debug');
try {
  if (arg === 'off') {
    localStorage.removeItem(DEBUG_KEY);
    localStorage.removeItem(LOG_KEY);
  } else if (arg !== null) {
    localStorage.setItem(DEBUG_KEY, '1');
  }
} catch {
  // private browsing: no debug log
}

export const debugOn = (() => {
  try {
    return localStorage.getItem(DEBUG_KEY) === '1';
  } catch {
    return false;
  }
})();

const ua = navigator.userAgent;
export const debugDevice = [
  /Android/.test(ua) ? 'android' : /iPhone|iPad/.test(ua) ? 'ios' : 'desktop',
  /Firefox|FxiOS/.test(ua) ? 'firefox' : /EdgA?\//.test(ua) ? 'edge' : /Chrome|CriOS/.test(ua) ? 'chrome' : /Safari/.test(ua) ? 'safari' : 'other'
].join('-');

let entries = [];
try {
  entries = debugOn ? JSON.parse(localStorage.getItem(LOG_KEY)) || [] : [];
} catch {
  entries = [];
}

let saveTimer = 0;
let uploadTimer = 0;

// keepalive (for a page being hidden) only allows small bodies, so that send takes the tail
const upload = (keepalive = false) => {
  if (!debugOn) return;
  const body = JSON.stringify({
    device: debugDevice,
    ua,
    page: window.location.href,
    sent: new Date().toISOString(),
    entries: keepalive ? entries.slice(-200) : entries
  });
  fetch(`${URL_BASE}/debug/log-${debugDevice}.json`, {
    method: 'PUT',
    body,
    keepalive,
    headers: { 'Content-Type': 'application/json' }
  }).catch(() => {});
};

// one line: the event, then anything worth knowing about it
export const dlog = (ev, details) => {
  if (!debugOn) return;
  const now = new Date();
  entries.push({
    t: `${now.toTimeString().slice(0, 8)}.${String(now.getMilliseconds()).padStart(3, '0')}`,
    ev,
    ...(details === undefined ? {} : { d: details }),
    hid: document.hidden ? 1 : 0
  });
  if (entries.length > 1500) entries = entries.slice(-1500);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(entries));
    } catch {
      // full or blocked: the upload still has it
    }
  }, 500);
  clearTimeout(uploadTimer);
  uploadTimer = setTimeout(() => upload(), 4000);
};

if (debugOn) {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) upload(true);
  });
  dlog('page', { url: window.location.href, ua });
  console.info(`sbc debug log on (${debugDevice}); ?debug=off to stop`);
}
