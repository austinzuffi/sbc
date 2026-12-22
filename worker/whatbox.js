// Asking the club's server (Whatbox) for something, with the secret header its nginx wants.
// GRAB_ORIGIN (local testing only) replaces https://nginx.softboys.club.

export const KEY_HEADER = 'x-backstage-key';

export const whatbox = (env, path, init = {}) =>
  fetch(`${env.GRAB_ORIGIN || 'https://nginx.softboys.club'}${path}`, {
    cache: 'no-store', ...init, headers: { ...init.headers, [KEY_HEADER]: env.BACKSTAGE_KEY },
  });
