import test from 'node:test';
import assert from 'node:assert/strict';
import { drawFilm, drawFrame, FRAMES, FRAME_H, FRAME_W, STILL, STORY } from '../src/Components/Cassette/tangle.js';

// the tape's own lines (the cassette is drawn round 0,0 and moved into place)
const tapeOf = (i) => [...drawFrame(i).matchAll(/class="tt-tape" d="([^"]+)"/g)].map((m) => m[1]);

test('the cartoon loops: the tape is in at both ends, all of it out in the still one', () => {
  assert.equal(tapeOf(0).length, 0);
  assert.equal(tapeOf(FRAMES - 1).length, 0);
  assert.equal(STORY[STILL].tape.out, 1);
  assert.ok(tapeOf(STILL).length > 10);
});

test('the tape stays inside its frame, and every number is a number', () => {
  for (let i = 0; i < FRAMES; i++) {
    assert.doesNotMatch(drawFrame(i), /NaN|undefined|Infinity/);
    for (const d of tapeOf(i)) {
      const v = d.match(/-?\d+(\.\d+)?/g).map(Number);
      v.forEach((c, k) => assert.ok(c >= 0 && c <= (k % 2 ? FRAME_H : FRAME_W), `frame ${i}: ${c}`));
    }
  }
});

test('the same hand every time, but a different line in every frame', () => {
  assert.equal(drawFrame(3), drawFrame(3));
  assert.notEqual(drawFrame(STILL), drawFrame(STILL + 2));
  assert.equal(drawFilm().match(/<g transform="translate\(\d+\)">/g).length, FRAMES);
});
