import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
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
  const result = assessCutout({ crop, cutout: lantern(), reference, grounded: true });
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
    const result = assessCutout({ crop, cutout, reference, grounded: true });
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

test('a clear opening with only one corner left needs review on all four rails', () => {
  const frame = image('frame-1', frameCrop.output);
  frame.rgba.fill(0);
  paint(frame, { x: 0, y: 0, width: 1, height: 1 }, gold);
  const advice = assessFrame({ crop: frameCrop, grid, frame, concept });
  assert.deepEqual(advice.pivot, { x: 108, y: 68 });
  assert.deepEqual(advice.findings.map(f => f.region), [
    { x: 60, y: 22, width: 200, height: 8 }, { x: 60, y: 150, width: 200, height: 8 },
    { x: 52, y: 30, width: 8, height: 120 }, { x: 260, y: 30, width: 8, height: 120 },
  ]);
  for (const f of advice.findings) {
    assert.equal(Finding.parse(f).category, 'rail-gap');
    assert.equal(f.action, 'review');
    assert.ok(f.evidence.pixels > 0);
  }
});

test('checks just the lost side of an asymmetric frame and still blocks cell obstructions', () => {
  const region = { x: 87, y: 11, width: 157, height: 156 };
  const opening = { x: 121, y: 32, width: 103, height: 110 };
  const output = { width: region.width, height: region.height };
  const frame = { dimensions: output, rgba: new Uint8Array(output.width * output.height * 4).fill(255) };
  const original = image('plate-1');
  paint(original, region, gold);
  const fit = () => assessFrame({ frame, concept: original, crop: { source, region, output }, grid: { ...grid, opening } });
  paint(frame, { x: 34, y: 21, width: 123, height: 110 }, clear);
  const advice = fit();
  assert.deepEqual(advice.findings.map(f => f.region), [{ x: 224, y: 32, width: 20, height: 110 }]);
  paint(frame, { x: 35, y: 22, width: 1, height: 1 }, gold);
  assert.equal(fit().findings[0]?.category, 'blocked-cell');
});

test('thin rails, short gaps and sparse decoration over a plain field stay usable', () => {
  const frame = image('frame-1', frameCrop.output);
  const fit = (original = concept) => assessFrame({ crop: frameCrop, grid, frame, concept: original });
  paint(frame, { x: 0, y: 0, width: 216, height: 8 }, clear);
  paint(frame, { x: 8, y: 3, width: 184, height: 1 }, gold);
  assert.deepEqual(fit().findings, []);
  const sparse = image('plate-1');
  paint(sparse, { x: 0, y: 0, ...source }, [45, 83, 96, 255]);
  paint(sparse, grid.opening, gold);
  paint(sparse, { x: 52, y: 22, width: 8, height: 8 }, gold);
  frame.rgba.fill(0);
  paint(frame, { x: 0, y: 0, width: 8, height: 8 }, gold);
  assert.deepEqual(fit(sparse).findings, []);
});

test('isolates an offset smooth fill within patterned scenery, including the opening', () => {
  const plate = image('plate-1');
  const frame = { region: frameCrop.region, opening: grid.opening };
  const check = () => assessPlate({ source, concept, plate, frame, occluded: [] })
    .filter(f => f.category === 'smooth-patch');
  assert.deepEqual(check(), []); // gradients, stars and a horizon
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      const shade = (x * 3 + y * 7) % 37;
      plate.rgba.set([45, 80 + shade, 86 + shade, 255], 4 * (y * source.width + x));
    }
  }
  assert.deepEqual(check(), []);
  const patch = { x: 117, y: 43, width: 69, height: 93 };
  for (let x = patch.x; x < patch.x + patch.width; x++) {
    paint(plate, { ...patch, x, width: 1 }, [44 + Math.max(0, 66 - 4 * Math.abs(x - 159)), 87, 82, 255]);
  }
  const matches = check();
  assert.equal(matches.length, 1);
  const match = matches[0]!;
  assert.equal(Finding.parse(match).action, 'review');
  assert.ok(Math.abs(match.region.x - patch.x) <= 5 && Math.abs(match.region.y - patch.y) <= 5);
  assert.ok(Math.abs(match.region.width - patch.width) <= 9 && Math.abs(match.region.height - patch.height) <= 9);
  assert.ok(match.evidence.pixels > 0);
  assert.ok(!assessPlate({ source, concept, plate, occluded: [crop.region] }).some(f => f.category === 'smooth-patch'));
  paint(plate, { x: 0, y: 0, width: source.width, height: 140 }, [44, 87, 82, 255]);
  assert.deepEqual(check(), []); // a smooth sky over textured ground
});

test('a second scale distinguishes a boxed repair from a rounded pool of light', () => {
  const size = { width: 704, height: 512 };
  const plate = { dimensions: size, rgba: new Uint8Array(size.width * size.height * 4) };
  const region = { x: 180, y: 80, width: 358, height: 347 };
  const check = () => assessPlate({ source: size, plate, concept: null, occluded: [region] })
    .filter(f => f.category === 'smooth-patch');
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) {
      const level = Math.hypot(x - 350, y - 245) <= 110 ? 66 : 25 + (3 * x + 19 * y) % 52;
      plate.rgba.set([level, 37, 29, 255], 4 * (y * size.width + x));
    }
  }
  assert.deepEqual(check(), []);
  paint(plate, { x: 225, y: 115, width: 264, height: 252 }, [66, 37, 29, 255]);
  assert.equal(check().length, 1);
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

test('opening contours are independent of both frame rims', () => {
  const frame = { region: frameCrop.region, opening: grid.opening };
  const original = image('plate-1');
  const base = [30, 60, 90, 255];
  paint(original, { x: 0, y: 0, ...source }, base);
  paint(original, frame.region, gold);
  paint(original, frame.opening, base);
  const residuals = () => assessPlate({ source, concept: original, plate: original, occluded: [], frame })
    .filter(f => f.category === 'residual');
  const perimeter = (box: Region) => 2 * (box.width + box.height);
  const rails = perimeter(frame.region) + perimeter(frame.opening);
  assert.deepEqual(residuals().map(f => [f.region, f.evidence.pixels]), [[frame.region, rails]]);
  const detail = { x: 90, y: 50, width: 22, height: 18 };
  paint(original, detail, gold);
  const findings = residuals();
  assert.deepEqual(findings.map(f => [f.region, f.evidence.pixels]),
    [[frame.region, rails], [frame.opening, perimeter(detail)]]);
  assert.equal(findings[0]?.evidence.insideOpening, undefined);
  assert.equal(findings[1]?.evidence.insideOpening, true);
  assert.equal(findings[1]?.action, 'review');
});

test('a tight crop still checks the subject boundary and ignores reversed contrast', () => {
  const region = { x: 10, y: 20, width: 8, height: 12 };
  const original = image('plate-1'), shifted = image('plate-1');
  paint(original, { x: 0, y: 0, ...source }, [10, 20, 30, 255]);
  paint(original, region, [95, 105, 115, 255]);
  paint(shifted, { x: 0, y: 0, ...source }, [70, 80, 90, 255]);
  paint(shifted, region, [155, 165, 175, 255]);
  const check = () => assessPlate({ source, concept: original, plate: shifted, occluded: [region] })
    .find(f => f.category === 'residual');
  assert.deepEqual(check()?.evidence, { pixels: 40, edgePixels: 40 });
  paint(shifted, { x: 0, y: 0, ...source }, [155, 165, 175, 255]);
  paint(shifted, region, [70, 80, 90, 255]);
  assert.equal(check(), undefined);
});

test('a consistent gain and offset preserve contour direction even below the original edge threshold', () => {
  const region = { x: 10, y: 20, width: 8, height: 12 };
  const original = image('plate-1'), shifted = image('plate-1');
  paint(original, { x: 0, y: 0, ...source }, [30, 20, 10, 255]);
  paint(original, region, [80, 60, 40, 255]);
  shifted.rgba.set(original.rgba.map((v, i) => i % 4 === 3 ? v : Math.round(v * 0.3 + 69)));
  const findings = assessPlate({ source, concept: original, plate: shifted, occluded: [region] });
  assert.deepEqual(findings.find(f => f.category === 'residual')?.evidence, { pixels: 40, edgePixels: 40 });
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
  const decision = assessCutout({ crop, cutout: lantern(), reference, grounded: true }).findings[0]!;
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
  const result = assessCutout({ crop, cutout, reference: expected, grounded: true });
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

function paddedLantern() {
  const { width, height } = crop.output;
  const output = { width: width + 8, height: height + 8 };
  const expected = { dimensions: output, rgba: new Uint8Array(output.width * output.height * 4) };
  for (let y = 0; y < height; y++) {
    const row = reference.rgba.subarray(y * width * 4, (y + 1) * width * 4);
    expected.rgba.set(row, ((y + 4) * output.width + 4) * 4);
  }
  const region = { x: crop.region.x - 4, y: crop.region.y - 4, ...output };
  return { crop: { ...crop, region, output }, reference: expected, cutout: structuredClone(expected) };
}

test('tolerates a one-pixel matte fringe in either direction but detects loss of the glass', () => {
  const { crop: padded, reference: expected } = paddedLantern();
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

for (const [width, height] of [[100, 63], [432, 272], [512, 322], [1024, 645]] as const) {
  test(`Lanczos rim alpha at ${width}x${height} cannot trigger frame regeneration`, async () => {
    const rgba = await sharp(images.get('frame-1')!, { raw: { ...frameCrop.output, channels: 4 } })
      .resize(width, height, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
    const output = { width, height };
    const input = { frame: { dimensions: output, rgba }, grid, crop: { ...frameCrop, output } };
    const clean = assessFrame(input);
    assert.ok(clean.findings.every(f => f.action === 'review'));
    // An obstruction well inside the opening still blocks assembly.
    rgba[(Math.floor(height / 2) * width + Math.floor(width / 2)) * 4 + 3] = 128;
    const [issue] = assessFrame(input).findings;
    assert.equal(issue?.category, 'blocked-cell');
    assert.deepEqual(issue.region, { x: 140, y: 70, width: 40, height: 40 });
  });
}

function expectInspection(input: Parameters<typeof assessCutout>[0]) {
  const result = assessCutout(input);
  assert.equal(result.pivot, null);
  const [issue] = result.findings;
  assert.equal(issue?.action, 'review');
  assert.deepEqual(issue.options, ['compare', 'retry']);
  return issue;
}

test('one fringe pixel cannot move the pivot off the reference base', () => {
  const input = paddedLantern();
  paint(input.cutout, { x: 35, y: 84, width: 1, height: 1 }, gold);
  assert.deepEqual(assessCutout(input).pivot, { x: 24.5, y: 84 });
});

test('a lost contact row requires inspection even below the overall area threshold', () => {
  const input = paddedLantern();
  paint(input.cutout, { x: 0, y: 80, width: 48, height: 4 }, clear);
  expectInspection(input);
});

test('both feet must support the reference pivot', () => {
  const input = paddedLantern();
  paint(input.reference, { x: 0, y: 0, ...input.crop.output }, clear);
  paint(input.reference, { x: 6, y: 10, width: 34, height: 60 }, gold);
  for (const x of [10, 33]) paint(input.reference, { x, y: 70, width: 3, height: 10 }, gold);
  input.cutout = structuredClone(input.reference);
  assert.deepEqual(assessCutout(input).pivot, { x: 23, y: 80 });
  for (const x of [33, 10]) {
    paint(input.cutout, { x, y: 70, width: 3, height: 10 }, clear);
    expectInspection(input);
  }
});

test('a missing or subthreshold first row cannot hide reference edge contact', () => {
  for (const alpha of [0, 127]) {
    const input = paddedLantern();
    const stride = input.crop.output.width * 4;
    for (const target of [input.cutout, input.reference]) {
      target.rgba.copyWithin(0, 16 * stride);
      target.rgba.fill(0, -16 * stride);
    }
    paint(input.cutout, { x: 0, y: 0, width: input.crop.output.width, height: 1 }, [0, 0, 0, alpha]);
    expectInspection(input);
  }
});

test('matching bottom contact needs independent confirmation of grounding', () => {
  const input = paddedLantern();
  const offset = 16 * input.crop.output.width * 4;
  for (const target of [input.cutout, input.reference]) {
    target.rgba.copyWithin(offset, 0);
    target.rgba.fill(0, 0, offset);
  }
  expectInspection(input);
  expectInspection({ crop, cutout: lantern(), reference });
});

for (const target of ['reference', 'cutout'] as const) {
  test(`localizes a small detached flame present only in the ${target}`, () => {
    const input = paddedLantern();
    const flame = { x: 6, y: 60, width: 5, height: 8 };
    paint(input[target], flame, gold);
    paint(input[target], { x: 42, y: 67, width: 1, height: 1 }, gold);
    const issue = expectInspection(input);
    assert.deepEqual(issue.region, { ...flame, x: 8, y: 140 });
    assert.equal(issue.evidence.pixels, 40);
  });
}

test('a single unsupported corner speck is not clipping', () => {
  const input = paddedLantern();
  paint(input.cutout, { x: 0, y: 0, width: 1, height: 1 }, gold);
  const result = assessCutout(input);
  assert.equal(result.findings[0]?.action, 'extract');
  assert.deepEqual(result.pivot, { x: 24.5, y: 84 });
});

test('a separable neighbour on the crop edge can be excluded without regeneration', () => {
  const input = paddedLantern();
  paint(input.cutout, { x: 44, y: 30, width: 4, height: 40 }, gold);
  const [issue] = assessCutout(input).findings;
  assert.equal(issue?.action, 'tighter-crop');
  assert.ok(issue.suggestedCrop.x + issue.suggestedCrop.width <= issue.region.x);
});

test('a small detached neighbour at the margin requires review, not a new prop', () => {
  const input = paddedLantern();
  paint(input.cutout, { x: 44, y: 30, width: 4, height: 10 }, gold);
  const issue = expectInspection(input);
  assert.equal(issue.evidence.pixels, 40);
});

test('ambiguous rim evidence counts an interpolated pixel shared by two cells once', () => {
  const frame = resizedFrame(100, 63);
  paint(frame, { x: 22, y: 4, width: 1, height: 1 }, [240, 200, 120, 10]);
  const [issue] = assessFrame({ frame, grid, crop: { ...frameCrop, output: frame.dimensions } }).findings;
  assert.equal(issue?.action, 'review');
  assert.equal(issue.evidence.pixels, 1);
});
