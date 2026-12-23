// Password hashing, tokens and texted codes, all with WebCrypto (built into Workers).

const enc = new TextEncoder();

// 20,000 rounds keeps a password check near the free plan's 10 ms CPU limit. 100,000 (the
// Workers maximum) measured 24-45 ms CPU live on 2026-12-03. Each hash stores its own
// rounds, so changing this never breaks existing passwords.
export const PBKDF2_ROUNDS = 20000;

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function pbkdf2(password, salt, rounds) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ROUNDS);
  return `pbkdf2-sha256$${PBKDF2_ROUNDS}$${b64(salt)}$${b64(hash)}`;
}

export async function checkPassword(password, stored) {
  const [kind, rounds, salt, hash] = String(stored).split('$');
  if (kind !== 'pbkdf2-sha256') return false;
  const got = await pbkdf2(password, unb64(salt), Number(rounds));
  return same(b64(got), hash);
}

// A hash to compare against when the username doesn't exist, so a wrong username
// takes as long as a wrong password.
export const DUMMY_HASH = `pbkdf2-sha256$${PBKDF2_ROUNDS}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;

export async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

export const newToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

// 6 digits, no modulo bias worth caring about at this size.
export function newCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return String(n).padStart(6, '0');
}

// Codes are stored hashed with the row's phone and time, so the table alone doesn't give them away.
export const hashCode = (code, phone, createdAt) => sha256(`${phone}:${createdAt}:${code}`);

// Compare without stopping at the first difference.
export function same(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

// Cast passes (worker/pioneer.js): "<user id>.<expires>.<signature>", signed with a key only the
// Worker has, so a Chromecast can fetch pioneer without the member's login cookie. The member's
// password hash is signed along: a new password, or leaving, ends the pass.
const passSignature = async (secret, body) => (await hmac(secret, `cast:${body}`)).slice(0, 22);

export async function makePass(secret, user, expires) {
  const body = `${user.id}.${expires}`;
  return `${body}.${await passSignature(secret, `${body}.${user.pass_hash}`)}`;
}

// Whether the pass is genuine and not expired. hashOf(user id): their password hash, or null.
export async function checkPass(secret, pass, hashOf) {
  const m = /^(\d+)\.(\d+)\.([\w-]{22})$/.exec(pass || '');
  if (!m || !secret || Number(m[2]) < Date.now() / 1000) return false;
  const hash = await hashOf(Number(m[1]));
  return !!hash && same(await passSignature(secret, `${m[1]}.${m[2]}.${hash}`), m[3]);
}
