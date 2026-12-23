// A copy of the live member database, kept on this computer:  npm run backup
// Goes to backups/, which git ignores: it holds members' numbers and password hashes, so it must
// never be committed (this repo is public). The last 10 are kept.
// Put one back:  npx wrangler d1 execute sbc-backstage --remote --file backups/<file>.sql
// (into an emptied database), or use Cloudflare's own Time Travel for the last 30 days.

import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { fixFile } from './restorable.mjs';

mkdirSync('backups', { recursive: true });
const file = `backups/sbc-backstage-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.sql`;
execSync(`npx wrangler d1 export sbc-backstage --remote --output ${file}`, { stdio: 'inherit' });
if (!statSync(file).size) throw new Error('The backup came out empty.');
const members = fixFile(file);   // in an order D1 takes back, and tried out here
const ours = readdirSync('backups').filter((f) => /^sbc-backstage-[\d-]+\.sql$/.test(f)).sort();
for (const old of ours.slice(0, -10)) unlinkSync(`backups/${old}`);
console.log(`Saved ${file} (${statSync(file).size} bytes, ${members} members)`);
