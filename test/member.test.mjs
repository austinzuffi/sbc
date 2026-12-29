import test from 'node:test';
import assert from 'node:assert/strict';
import { loginAddress, logout } from '../src/member.js';

test('the name plate: the door opens at login or join, and comes back to the front page', () => {
  assert.equal(loginAddress('login', 'softboys.club'), '/join/?login&next=https%3A%2F%2Fsoftboys.club%2F');
  assert.equal(loginAddress('join', 'www.softboys.club'), '/join/?join&next=https%3A%2F%2Fsoftboys.club%2F');
  assert.equal(loginAddress('login', 'localhost'), '/join/?login');
  assert.equal(loginAddress('login', 'notsoftboys.club'), '/join/?login');
});

test("logging out says so when it didn't work", async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{"error":"broke"}', { status: 500 }));
  await assert.rejects(logout(), /broke/);
});
