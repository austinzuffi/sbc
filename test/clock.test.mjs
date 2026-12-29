import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { timeOf } from '../src/Components/TV/clock.js';

test('the TV clock is 24-hour, with two digits each', () => {
  assert.equal(timeOf(new Date(2026, 0, 1, 0, 5)), '00:05');
  assert.equal(timeOf(new Date(2026, 0, 1, 9, 30)), '09:30');
  assert.equal(timeOf(new Date(2026, 0, 1, 21, 7)), '21:07');
});

test("it's the viewer's own time zone", () => {
  const at = (TZ) => execFileSync(process.execPath, ['--import', './test/hooks.mjs', '--input-type=module', '-e',
    "import { timeOf } from './src/Components/TV/clock.js'; console.log(timeOf(new Date('2026-07-01T20:15:00Z')));"], { env: { ...process.env, TZ }, encoding: 'utf8' }).trim();
  assert.equal(at('America/Los_Angeles'), '13:15');
  assert.equal(at('Asia/Manila'), '04:15');
  assert.equal(at('Asia/Kolkata'), '01:45');
});
