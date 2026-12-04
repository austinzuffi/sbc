// Make a backstage account by hand (before the door opens, or for someone without a code).
//
//   node scripts/add-member.mjs <username> [us-mobile] [--admin] [--local]
//
// Asks for the password without showing it, hashes it the way the Worker does, and adds the
// account to the live D1 database (--local: the wrangler dev one). The number counts as
// confirmed, with no texts consent: they can opt in to texts themselves later.
// Run it in your own terminal so the password stays with you.

import { execSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashPassword } from '../worker/crypto.js';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [username, phoneIn] = args.filter((a) => !a.startsWith('--')).map((a) => a.trim());

if (!username) {
  console.error('usage: node scripts/add-member.mjs <username> [us-mobile] [--admin] [--local]');
  process.exit(1);
}
const name = username.toLowerCase();
if (!/^[a-z0-9_]{3,20}$/.test(name)) fail('Username: 3-20 letters, numbers or _.');
let phone = null;   // optional: members can add one in their folio
if (phoneIn) {
  let d = phoneIn.replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(d)) fail('Mobile number: a US number, like 415 555 0123.');
  phone = `+1${d}`;
}

const password = await askHidden(`Password for ${name}: `);
if (password.length < 5) fail('Password: 5 characters or more.');
if (password !== await askHidden('Same again: ')) fail("Those didn't match.");

const hash = await hashPassword(password);
const t = Math.floor(Date.now() / 1000);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sql = `INSERT INTO users (username, pass_hash, phone, phone_confirmed, role, created_at)
VALUES (${q(name)}, ${q(hash)}, ${phone ? q(phone) : 'NULL'}, ${phone ? t : 'NULL'}, ${q(flags.has('--admin') ? 'admin' : 'member')}, ${t});`;

// Through a file, so the hash isn't on a command line.
const file = join(tmpdir(), `add-member-${process.pid}.sql`);
writeFileSync(file, sql);
try {
  // One command string (fixed text plus our own temp path), so Windows needs no shell args.
  execSync(`npx wrangler d1 execute sbc-backstage ${flags.has('--local') ? '--local' : '--remote'} --file "${file}" --yes`,
    { stdio: ['ignore', 'ignore', 'inherit'] });
  console.log(`Added ${name}${flags.has('--admin') ? ' (admin)' : ''}${phone ? `, ${phone}` : ''}. Log in at https://softboys.club/join/?login`);
} catch {
  fail('wrangler failed (username or number already taken, or not logged in to the softboys Cloudflare account).');
} finally {
  unlinkSync(file);
}

function fail(msg) { console.error(msg); process.exit(1); }

function askHidden(prompt) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) fail('Run this in a terminal: it asks for the password.');
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let s = '';
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') {
          stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData);
          stdout.write('\n');
          return resolve(s);
        }
        if (c === '\u0003') { stdout.write('\n'); process.exit(130); }   // Ctrl+C
        if (c === '\u007f' || c === '\b') s = s.slice(0, -1);
        else s += c;
      }
    };
    stdin.on('data', onData);
  });
}
