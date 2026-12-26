import assert from 'node:assert/strict';
import test from 'node:test';
import { turnReels, type Turn } from '../apps/editor/scene/spin.ts';

test('reels turn until they are stopped, then slow down and rest on the saved scene', () => {
  const length = 9;
  for (const frames of [1, 7, 48, 49, 50, 200]) {
    let turn: Turn = { offset: 0 };
    for (let i = 0; i < frames; i++) {
      turn = turnReels(turn, 1 / 60, true, length);
      assert.ok(turn.offset > 0 && turn.offset < length);
    }
    let last = Infinity;
    let steps = 0;
    while (turn.offset) {
      const next = turnReels(turn, 1 / 60, false, length);
      if (next.offset) {
        const moved = next.offset - turn.offset;
        assert.ok(moved > 0 && moved <= last + 1e-9, 'never speeds up or turns back');
        last = moved;
      }
      turn = next;
      assert.ok(++steps < 150, 'stops within two and a half seconds');
    }
    assert.deepEqual(turn, { offset: 0 });
  }
});

test('a stopping reel can spin again, and a reel at rest stays there', () => {
  assert.deepEqual(turnReels({ offset: 0 }, 1 / 60, false, 9), { offset: 0 });
  const stopping = turnReels({ offset: 8 }, 1 / 60, false, 9);
  assert.equal(stopping.stop?.at, 18);
  const again = turnReels(stopping, 1 / 60, true, 9);
  assert.equal(again.stop, undefined);
  assert.ok(again.offset > 8 && again.offset < 9);
});
