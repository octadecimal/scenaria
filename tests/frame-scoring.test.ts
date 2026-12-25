import assert from 'node:assert/strict';
import test from 'node:test';
import type { FrameCutout } from './frame-scoring.ts';
import { scoreFrame, severeFaults } from './frame-scoring.ts';

const crop = { x: 0, y: 0, width: 300, height: 220 };
const opening = { x: 50, y: 40, width: 200, height: 140 };
// Rails run from 10 px inside each crop edge to 4 px outside the opening.
const rails = { left: 10, top: 10, right: 290, bottom: 210 };
const inside = { left: 46, top: 36, right: 254, bottom: 184 };

const contains = (box: typeof rails, x: number, y: number) =>
  x >= box.left && x < box.right && y >= box.top && y < box.bottom;

/** Marks and a cutout that follows them exactly, then an optional change to the cutout. */
function score(change?: (alpha: Uint8Array, fill: (box: typeof rails, value: number) => void) => void, hole = inside) {
  const labels = new Uint8Array(crop.width * crop.height), alpha = new Uint8Array(labels.length);
  for (let i = 0; i < labels.length; i++) {
    const x = i % crop.width, y = Math.floor(i / crop.width);
    labels[i] = contains(hole, x, y) ? 255 : contains(rails, x, y) ? 128 : 0;
    alpha[i] = labels[i] === 128 ? 255 : 0;
  }
  change?.(alpha, (box, value) => {
    for (let y = box.top; y < box.bottom; y++) alpha.fill(value, y * crop.width + box.left, y * crop.width + box.right);
  });
  for (let y = opening.y; y < opening.y + opening.height; y++) {
    alpha.fill(0, y * crop.width + opening.x, y * crop.width + opening.x + opening.width);
  }
  const cutout: FrameCutout = {
    alpha, crop, opening,
    columns: Float64Array.from({ length: crop.width }, (_, i) => i),
    rows: Float64Array.from({ length: crop.height }, (_, i) => i),
  };
  const marks = { width: crop.width, height: crop.height, labels };
  return {
    faults: scoreFrame(marks, cutout).map(({ kind, side }) => side ? `${kind} ${side}` : kind),
    severe: severeFaults(marks, cutout),
  };
}

test('a cutout that follows the marks has no faults', () => {
  assert.deepEqual(score(), { faults: [], severe: { missingRail: false, backdropBand: false } });
});

test('a rail outside its allowed gap is misplaced', () => {
  // The gap for this opening is 7 px, so 11 px is over the limit by more than 3 px.
  assert.deepEqual(score(undefined, { ...inside, top: 29 }).faults, ['placement top']);
  assert.deepEqual(score(undefined, { ...inside, top: 30 }).faults, []);
  assert.deepEqual(score(undefined, { ...inside, top: 44 }).faults, ['placement top']);
});

test('backdrop between the opening and a rail starts the artwork early', () => {
  const wide = { left: 41, top: 31, right: 259, bottom: 189 };
  const strip = { left: 100, top: 31, right: 109, bottom: 40 };
  assert.deepEqual(score((_, fill) => fill(strip, 255), wide).faults, ['starts-early top']);
  assert.deepEqual(score((_, fill) => fill({ ...strip, right: 104 }, 255), wide).faults, []);
  // Several short pieces along more than 2% of the side also count.
  assert.deepEqual(score((_, fill) => {
    for (let i = 0; i < 3; i++) fill({ ...strip, left: 80 + i * 20, right: 82 + i * 20 }, 255);
  }, wide).faults, ['starts-early top']);
});

test('a bitten inner edge starts the artwork late', () => {
  assert.deepEqual(score((_, fill) => fill({ left: 100, top: 30, right: 112, bottom: 36 }, 0)).faults,
    ['starts-late top', 'missing top']);
  assert.deepEqual(score((_, fill) => fill({ left: 100, top: 32, right: 112, bottom: 36 }, 0)).faults, []);
});

test('a missing or streaky rail is found on its side', () => {
  const gone = score((_, fill) => fill({ left: 60, top: 184, right: 240, bottom: 210 }, 0));
  assert.ok(gone.faults.includes('missing bottom'));
  assert.deepEqual(gone.severe, { missingRail: true, backdropBand: false });
  // A faint streak through an otherwise solid rail.
  const streaky = score((_, fill) => fill({ left: 60, top: 20, right: 240, bottom: 24 }, 150));
  assert.deepEqual(streaky, { faults: ['missing top'], severe: { missingRail: false, backdropBand: false } });
});

test('shadow outside a rail and a cut outer edge are found', () => {
  const shadow = score((_, fill) => fill({ left: 60, top: 210, right: 240, bottom: 219 }, 200));
  assert.deepEqual(shadow, { faults: ['extends-outside'], severe: { missingRail: false, backdropBand: true } });
  assert.deepEqual(score((_, fill) => fill({ left: 60, top: 210, right: 240, bottom: 213 }, 200)).faults, []);
  assert.deepEqual(score((_, fill) => fill({ left: 60, top: 206, right: 75, bottom: 210 }, 0)).faults, ['ends-short']);
});

test('marks from another painting are refused', () => {
  const cutout = { alpha: new Uint8Array(4), crop, opening, columns: new Float64Array(2), rows: new Float64Array(2) };
  assert.throws(() => scoreFrame({ width: 2, height: 2, labels: new Uint8Array(4) }, cutout), RangeError);
});
