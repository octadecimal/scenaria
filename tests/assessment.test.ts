import test from 'node:test';
import assert from 'node:assert/strict';
import type { Dimensions, Region } from '../libs/contracts/index.ts';
import { approval, scene, syntheticImages } from '../libs/testing/index.ts';
import {
  assessCutout, assessFrame, assessPlate, compareComposition, Finding, prioritize,
} from '../libs/assessment/index.ts';

const { grid, source } = approval;
const images = syntheticImages();
const crop = scene().variants.find(v => v.id === 'left-1')!.crop;
const frameCrop = scene().variants.find(v => v.id === 'frame-1')!.crop;

function image(id: string, dimensions: Dimensions = source) {
  return { dimensions, rgba: images.get(id)!.slice() };
}

function paint(target: ReturnType<typeof image>, region: Region, color: number[]) {
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) {
      target.rgba.set(color, 4 * (y * target.dimensions.width + x));
    }
  }
}

const clear = [0, 0, 0, 0];
const gold = [255, 190, 35, 255];
const reference = image('left-cutout', crop.output);
const lantern = () => image('left-1', crop.output);
const concept = image('painting');
const pair = { source, grid, concept, artistChanges: [] };

test('prefers an intact lantern and anchors its base in output coordinates', () => {
  const result = assessCutout({ crop, cutout: lantern(), reference });
  assert.equal(result.findings[0]?.action, 'extract');
  assert.deepEqual(result.pivot, { x: 20.5, y: 80 });
});

test('keeps a detached speck out of the placement anchor and flags an ambiguous matte', () => {
  const cutout = lantern();
  paint(cutout, { x: 0, y: 76, width: 40, height: 4 }, clear);
  const expected = image('left-cutout', crop.output);
  paint(expected, { x: 0, y: 76, width: 40, height: 4 }, clear);
  paint(cutout, { x: 2, y: 78, width: 1, height: 1 }, gold);
  assert.deepEqual(assessCutout({ crop, cutout, reference: expected }).pivot, { x: 20.5, y: 76 });
  paint(cutout, { x: 0, y: 0, ...crop.output }, [200, 120, 30, 100]);
  assert.equal(assessCutout({ crop, cutout }).findings[0]?.action, 'review');
});

test('distinguishes clipped, incomplete and multiple subjects', () => {
  const clipped = lantern();
  paint(clipped, { x: 0, y: 19, width: 10, height: 6 }, gold);
  const missing = lantern();
  paint(missing, { x: 0, y: 0, width: 40, height: 18 }, clear);
  const merged = lantern();
  paint(merged, { x: 2, y: 52, width: 10, height: 18 }, gold);
  for (const [cutout, category, action, region] of [
    [clipped, 'clipped', 'regenerate', { x: 6, y: 103, width: 1, height: 6 }],
    [missing, 'missing', 'regenerate', { x: 11, y: 85, width: 31, height: 16 }],
    [merged, 'merged', 'review', { x: 8, y: 136, width: 10, height: 18 }],
  ] as const) {
    const result = assessCutout({ crop, cutout, reference });
    assert.equal(result.findings[0]?.category, category);
    assert.equal(result.findings[0]?.action, action);
    assert.deepEqual(result.findings[0]?.region, region);
  }
});

test('checks frame alpha against the registered opening and centers the pivot', () => {
  const frame = image('frame-1', frameCrop.output);
  const fit = assessFrame({ crop: frameCrop, frame, grid });
  assert.deepEqual(fit.findings, []);
  assert.deepEqual(fit.pivot, { x: 108, y: 68 });
  paint(frame, { x: 52, y: 92, width: 1, height: 1 }, gold);
  const blocked = assessFrame({ crop: frameCrop, frame, grid }).findings;
  assert.equal(blocked[0]?.category, 'blocked-cell');
  assert.deepEqual(blocked[0]?.region, { x: 100, y: 110, width: 40, height: 40 });
});

test('prioritizes a hole and blocked grid over cosmetic or uncertain findings', () => {
  const plate = image('plate-1');
  const hole = { x: 90, y: 20, width: 3, height: 4 };
  paint(plate, hole, clear);
  const frame = image('frame-1', frameCrop.output);
  paint(frame, { x: 20, y: 20, width: 4, height: 4 }, gold);
  const findings = prioritize([
    ...assessPlate({ source, concept, plate, occluded: [crop.region] }),
    ...assessFrame({ crop: frameCrop, frame, grid }).findings,
  ]);
  assert.deepEqual(findings.map(f => f.category), ['hole', 'blocked-cell', 'occluded']);
  assert.deepEqual(findings[0]?.region, hole);
  assert.equal(findings[0]?.action, 'inpaint');
  assert.equal(findings[1]?.action, 'regenerate');
});

test('checks repaired boundaries and copied silhouettes but always defers hidden content', () => {
  const plate = image('plate-1');
  const input = { source, concept, plate, occluded: [crop.region] };
  assert.deepEqual(assessPlate({ ...input, occluded: [] }), []);
  const clean = assessPlate(input);
  assert.deepEqual(clean.map(f => f.category), ['occluded']);
  assert.equal(clean[0]?.action, 'review');
  assert.deepEqual(clean[0]?.options, ['compare', 'retry']);
  assert.ok(assessPlate({ ...input, plate: concept }).some(f => f.category === 'residual'));
  paint(plate, crop.region, gold);
  assert.ok(assessPlate(input).some(f => f.category === 'seam'));
});

test('ignores the grid, known edits and small channel noise, including their boundaries', () => {
  const composition = image('painting');
  const edit = { x: 0, y: 0, width: 30, height: 80 };
  paint(composition, edit, clear);
  paint(composition, grid.opening, gold);
  for (let i = 0; i < composition.rgba.length; i += 4) {
    composition.rgba[i] = Math.min(255, composition.rgba[i]! + 3);
  }
  assert.deepEqual(compareComposition({ ...pair, composition: concept }), []);
  assert.deepEqual(compareComposition({ ...pair, composition, artistChanges: [edit] }), []);
});

test('isolates an extra flame and a separate palette shift in an opaque composition', () => {
  const original = image('painting');
  const composition = image('painting');
  const flame = { x: 23, y: 30, width: 7, height: 10 };
  const shift = { x: 240, y: 162, width: 26, height: 15 };
  for (let row = 0; row < flame.height; row++) {
    const spread = Math.min(3, Math.floor(row / 2));
    const band = { x: flame.x + 3 - spread, y: flame.y + row, width: 1 + 2 * spread, height: 1 };
    const first = { ...band, x: band.x - 12 };
    paint(original, first, gold);
    paint(composition, first, gold);
    paint(composition, band, gold);
  }
  paint(composition, shift, [110, 42, 62, 255]);
  const changes = compareComposition({ ...pair, composition, concept: original });
  assert.equal(changes.length, 2);
  assert.deepEqual(changes[0]?.region, flame);
  assert.ok(changes[0]!.evidence.edgePixels! > 0);
  assert.ok(changes[0]!.evidence.occupancyDelta! > 0);
  assert.deepEqual(changes[1]?.region, shift);
  assert.equal(changes[1]?.evidence.meanColorDelta, 57);
});

test('unavailable, misregistered or sparse evidence requests Compare and Retry only', () => {
  const composition = image('painting');
  paint(composition, { x: 8, y: 8, width: 1, height: 1 }, gold);
  for (const findings of [
    compareComposition({ ...pair, composition: null }),
    compareComposition({ ...pair, composition: lantern() }),
    compareComposition({ ...pair, composition }),
    assessCutout({ crop, cutout: { ...lantern(), rgba: new Uint8Array(8) } }).findings,
    assessPlate({ source, concept, plate: null, occluded: [] }),
    assessFrame({ crop: frameCrop, frame: null, grid }).findings,
  ]) {
    assert.equal(findings[0]?.action, 'review');
    assert.deepEqual(findings[0]?.options, ['compare', 'retry']);
    assert.equal(findings[0]?.confidence, 'low');
  }
});

test('rejects unsafe decision payloads and invalid action combinations', () => {
  const decision = assessCutout({ crop, cutout: lantern(), reference }).findings[0]!;
  assert.ok(Finding.safeParse(decision).success);
  for (const patch of [{ action: 'execute' }, { action: 'inpaint' }, { confidence: 'low' },
    { region: { ...crop.region, x: -1 } }, { evidence: { pixels: -1 } }, { url: 'untrusted' }]) {
    assert.equal(Finding.safeParse({ ...decision, ...patch }).success, false);
  }
});

test('maps a scaled, off-center opening and refuses an absent frame', () => {
  const output = { width: 120, height: 80 };
  const scaled = { source, region: { x: 36, y: 10, width: 240, height: 160 }, output };
  const frame = { dimensions: output, rgba: new Uint8Array(output.width * output.height * 4) };
  const empty = assessFrame({ crop: scaled, frame, grid });
  assert.equal(empty.findings[0]?.action, 'review');
  paint(frame, { x: 0, y: 0, width: 120, height: 5 }, gold);
  paint(frame, { x: 92, y: 30, width: 1, height: 1 }, gold);
  const result = assessFrame({ crop: scaled, frame, grid });
  assert.deepEqual(result.pivot, { x: 62, y: 40 });
  assert.deepEqual(result.findings.map(f => f.region), [{ x: 220, y: 70, width: 40, height: 40 }]);
});

test('does not overwhelm review with scattered noise or hide an unsupported comparison', () => {
  const composition = image('painting');
  for (let x = 0; x < 300; x += 2) paint(composition, { x, y: 5, width: 1, height: 1 }, gold);
  paint(composition, { x: 10, y: 10, width: 20, height: 20 }, gold);
  const noisy = compareComposition({ ...pair, composition });
  assert.ok(noisy.length > 0 && noisy.length <= 32);
  assert.ok(noisy.every(f => f.action === 'review'));
  assert.ok(noisy.some(f => f.region.x === 10 && f.evidence.pixels === 400));
  const invalid = compareComposition({ ...pair, composition, artistChanges: [{ x: 1, y: 0, ...source }] });
  assert.equal(invalid[0]?.category, 'unavailable');
});

test('fragmented plate damage blocks assembly without recommending a whole-image repaint', () => {
  const plate = image('plate-1');
  for (let x = 0; x < 100; x += 2) paint(plate, { x, y: 0, width: 1, height: 1 }, clear);
  const issues = assessPlate({ source, concept, plate, occluded: [] });
  assert.equal(issues.length, 1);
  assert.equal(issues[0]?.category, 'hole');
  assert.equal(issues[0]?.action, 'review');
  assert.equal(issues[0]?.evidence.pixels, 50);
});

// Integrate the opaque 8px rim over each output pixel's source footprint.
function resizedFrame(width: number, height: number) {
  const rgba = new Uint8Array(width * height * 4);
  function coverage(i: number, size: number, original: number) {
    const start = Math.max(i * original, 8 * size);
    const end = Math.min((i + 1) * original, (original - 8) * size);
    return Math.max(0, end - start) / original;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const open = coverage(x, width, 216) * coverage(y, height, 136);
      rgba[(y * width + x) * 4 + 3] = Math.round(255 * (1 - open));
    }
  }
  return { dimensions: { width, height }, rgba };
}

for (const [width, height] of [[100, 63], [256, 161], [512, 322], [1024, 645]] as const) {
  test(`ignores fractional rim coverage but detects the first interior pixel at ${width}x${height}`, () => {
    const frame = resizedFrame(width, height);
    const input = { frame, grid, crop: { ...frameCrop, output: frame.dimensions } };
    assert.deepEqual(assessFrame(input).findings, []);
    paint(frame, { x: Math.ceil(8 * width / 216), y: Math.ceil(8 * height / 136), width: 1, height: 1 }, gold);
    assert.deepEqual(assessFrame(input).findings.map(f => f.region), [{ x: 60, y: 30, width: 40, height: 40 }]);
  });
}

test('preserves straddling interior cell pixels and defers undersampled openings', () => {
  const frame = resizedFrame(100, 63);
  paint(frame, { x: 22, y: 10, width: 1, height: 1 }, gold);
  const result = assessFrame({ frame, grid, crop: { ...frameCrop, output: frame.dimensions } });
  assert.deepEqual(result.findings.map(f => f.region.x), [60, 100]);
  const tiny = resizedFrame(6, 4);
  paint(tiny, { x: 0, y: 0, width: 1, height: 1 }, gold);
  const small = assessFrame({ frame: tiny, grid, crop: { ...frameCrop, output: tiny.dimensions } });
  assert.equal(small.findings[0]?.action, 'review');
});

test('clips off-canvas artist footprints, ignores disjoint ones and retains visible defects', () => {
  const composition = image('painting');
  paint(composition, { x: 0, y: 0, width: 10, height: 10 }, gold);
  const visible = { x: 10, y: 0, width: 4, height: 10 };
  paint(composition, visible, gold);
  const artistChanges = [
    { x: -5, y: -17, width: 15, height: 27 }, { x: 320, y: 0, width: 42, height: 30 },
    { x: 300, y: 160, width: 200, height: 200 },
  ];
  assert.deepEqual(compareComposition({ ...pair, composition, artistChanges }).map(f => f.region), [visible]);
});

test('requires enough comparable pixels after all exclusions', () => {
  for (const width of [320, 319]) {
    const artistChanges = [{ x: 0, y: 0, width, height: 180 }];
    const changes = compareComposition({ ...pair, composition: concept, artistChanges });
    assert.equal(changes[0]?.category, 'unavailable');
    assert.deepEqual(changes[0]?.options, ['compare', 'retry']);
  }
});

test('groups checkerboard palette differences locally, keeping artist exclusions as barriers', () => {
  const composition = image('painting');
  const shift = { x: 240, y: 162, width: 26, height: 15 };
  for (let y = 162; y < 177; y++) {
    for (let x = 240; x < 266; x++) {
      if ((x + y) % 2 === 0) paint(composition, { x, y, width: 1, height: 1 }, gold);
    }
  }
  const changes = compareComposition({ ...pair, composition });
  assert.deepEqual(changes.map(f => f.region), [shift]);
  assert.equal(changes[0]?.evidence.pixels, 195);
  const artistChanges = [{ x: 252, y: 162, width: 1, height: 15 }];
  const split = compareComposition({ ...pair, composition, artistChanges });
  assert.deepEqual(split.map(f => f.region), [
    { ...shift, width: 12 }, { ...shift, x: 253, width: 13 },
  ]);
});

test('defers edge contact, erased glass and featureless extractions without independent evidence', () => {
  const erased = lantern();
  paint(erased, { x: 7, y: 23, width: 27, height: 22 }, clear);
  const solid = lantern();
  paint(solid, { x: 0, y: 0, ...crop.output }, clear);
  paint(solid, { x: 5, y: 5, width: 24, height: 60 }, gold);
  for (const cutout of [lantern(), erased, solid]) {
    const result = assessCutout({ crop, cutout });
    assert.equal(result.findings[0]?.action, 'review');
    assert.deepEqual(result.findings[0]?.options, ['compare', 'retry']);
    assert.equal(result.pivot, null);
  }
});

test('expected disconnected parts use the grounded component for placement', () => {
  const cutout = lantern(), expected = image('left-cutout', crop.output);
  for (const target of [cutout, expected]) paint(target, { x: 0, y: 49, width: 40, height: 4 }, clear);
  const result = assessCutout({ crop, cutout, reference: expected });
  assert.equal(result.findings[0]?.action, 'extract');
  assert.deepEqual(result.pivot, { x: 20.5, y: 80 });
});

test('matching cropped top and side edges still need inspection', () => {
  for (const offset of [12 * 40, 5]) {
    const cutout = lantern(), expected = image('left-cutout', crop.output);
    for (const target of [cutout, expected]) {
      target.rgba.copyWithin(0, offset * 4);
      target.rgba.fill(0, -offset * 4);
    }
    const [finding] = assessCutout({ crop, cutout, reference: expected }).findings;
    assert.equal(finding?.action, 'review');
    assert.equal(finding.confidence, 'low');
  }
});

test('tolerates a one-pixel matte fringe in either direction but detects loss of the glass', () => {
  const output = { width: 48, height: 88 };
  const padded = { ...crop, output };
  const expected = { dimensions: output, rgba: new Uint8Array(48 * 88 * 4) };
  for (let y = 0; y < 80; y++) {
    expected.rgba.set(reference.rgba.subarray(y * 160, (y + 1) * 160), ((y + 4) * 48 + 4) * 4);
  }
  for (const grow of [true, false]) {
    const cutout = structuredClone(expected);
    for (let y = 1; y < 87; y++) {
      for (let x = 1; x < 47; x++) {
        const i = (y * 48 + x) * 4 + 3;
        const local = [-49, -48, -47, -1, 0, 1, 47, 48, 49].map(d => expected.rgba[i + d * 4]!);
        cutout.rgba[i] = grow ? Math.max(...local) : Math.min(...local);
      }
    }
    assert.equal(assessCutout({ crop: padded, cutout, reference: expected }).findings[0]?.action, 'extract');
    paint(cutout, { x: 11, y: 27, width: 27, height: 22 }, clear);
    assert.equal(assessCutout({ crop: padded, cutout, reference: expected }).findings[0]?.category, 'missing');
  }
});

test('a separable extra subject yields a padded crop distinct from its localized defect', () => {
  const scaled = { source, region: { x: 60, y: 10, width: 80, height: 160 }, output: crop.output };
  const expected = image('left-cutout', crop.output);
  paint(expected, { x: 0, y: 0, ...crop.output }, clear);
  paint(expected, { x: 4, y: 12, width: 16, height: 35 }, gold);
  const cutout = structuredClone(expected);
  paint(cutout, { x: 26, y: 20, width: 10, height: 20 }, gold);
  const [finding] = assessCutout({ crop: scaled, cutout, reference: expected }).findings;
  assert.equal(finding?.action, 'tighter-crop');
  assert.deepEqual(finding.region, { x: 112, y: 50, width: 20, height: 40 });
  assert.deepEqual(finding.suggestedCrop, { x: 66, y: 32, width: 36, height: 74 });
  assert.equal(Finding.safeParse({ ...finding, suggestedCrop: undefined }).success, false);
});

test('an absent mask or the candidate itself cannot certify a cutout', () => {
  const cutout = lantern();
  for (const mask of [cutout, null]) {
    const [finding] = assessCutout({ crop, cutout, reference: mask }).findings;
    assert.equal(finding?.action, 'review');
  }
});

test('unmarked but entirely transparent image pairs have no comparable scene', () => {
  const empty = { dimensions: source, rgba: new Uint8Array(concept.rgba.length) };
  assert.equal(compareComposition({ ...pair, concept: empty, composition: empty })[0]?.category, 'unavailable');
});

test('uses fractional source cell boundaries when the opening is not evenly divisible', () => {
  const frame = image('frame-1', frameCrop.output);
  const uneven = { ...grid, opening: { ...grid.opening, width: 199 } };
  // The first boundary is at 99.8 in source pixels, inside pixel 99.
  paint(frame, { x: 47, y: 28, width: 1, height: 1 }, gold);
  const result = assessFrame({ crop: frameCrop, frame, grid: uneven });
  assert.deepEqual(result.findings.map(f => f.region), [
    { x: 60, y: 30, width: 40, height: 40 },
    { x: 99, y: 30, width: 41, height: 40 },
  ]);
});
