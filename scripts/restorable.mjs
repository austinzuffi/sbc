// D1 writes a backup table by table, in the order they were made. The users table was made over
// again (migrations/0002), so it comes after the logins that point at it, and D1 won't take the
// file back. This puts it first. For a backup from before this was fixed (Dec 2026):
//   node scripts/restorable.mjs backups/<file>.sql

import { readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const USERS = /^CREATE TABLE (?:IF NOT EXISTS )?["`]?users["`]? ?\([\s\S]*?\);\n(?=[A-Z]|$)/m;

export function restorable(sql) {
  const table = USERS.exec(sql);
  if (!table) throw new Error('No users table in this backup.');
  const rest = sql.slice(0, table.index) + sql.slice(table.index + table[0].length);
  const pragma = /^PRAGMA [^\n]*\n/.exec(rest)?.[0] ?? '';
  return pragma + table[0] + rest.slice(pragma.length);
}

// Loads it into a throwaway database in memory, the way D1 would; returns the number of members.
export function checkRestores(sql) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`BEGIN;\n${sql}\nCOMMIT;`);
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  db.close();
  return n;
}

export function fixFile(file) {
  const sql = restorable(readFileSync(file, 'utf8'));
  writeFileSync(file, sql);
  return checkRestores(sql);
}

// A fresh export (backup.mjs): put in an order D1 takes back, tried out here, and only then are
// all but the last 10 thrown out.
export function keep(file) {
  if (!statSync(file).size) throw new Error('The backup came out empty.');
  const members = fixFile(file);
  const dir = dirname(file);
  const ours = readdirSync(dir).filter((f) => /^sbc-backstage-[\d-]+\.sql$/.test(f)).sort();
  for (const old of ours.slice(0, -10)) unlinkSync(join(dir, old));
  return `Saved ${file} (${statSync(file).size} bytes, ${members} members)`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const file of process.argv.slice(2)) console.log(`${file}: loads, ${fixFile(file)} members`);
}
