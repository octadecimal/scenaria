import assert from 'node:assert/strict';
import test from 'node:test';
import { colorTarget, recolor } from '../libs/refinements/color.ts';

test('only single whole-prop color requests use the color workflow', () => {
  const parse = (prompt: string) => colorTarget(prompt, 'Left lantern');
  for (const prompt of ['Recolor it cobalt blue', 'Make the whole lantern cobalt blue.',
    ' Please change the color of this prop to cobalt blue! ', 'Paint the left lantern #0047AB',
    'Turn this cobalt blue, keep the shape and texture', 'Recolour the selected object cobalt blue']) {
    assert.equal(parse(prompt), '#0047ab', prompt);
  }
  for (const prompt of ['Blue glass', 'red', 'Make a red lantern', 'Make the tube red',
    'Make the right lantern red', 'Color only the left lantern handle red', 'Make it red and gold',
    'Make the entire tube red', 'Make the lantern red with a gold collar', 'Repaint the base blue',
    'Make this red or blue', 'Make it gold and keep the pedestal black', 'Paint it blue glass',
    'Recolor it red except for the base', 'Keep the pedestal gold, make it blue', 'Do not make it red',
    'Recolor it cobalt blue and add a finial', 'Paint it #ab', 'Make it transparent', 'Paint it constructor']) {
    assert.equal(parse(prompt), undefined, prompt);
  }
});

test('black and white targets keep a visible ramp on both sides of the midtone', () => {
  for (const hex of ['#000000', '#ffffff']) {
    const ramp = Uint8Array.from([0, 50, 128, 180, 255].flatMap(y => [y, y, y, 255]));
    recolor(ramp, hex);
    for (let i = 4; i < ramp.length; i += 4) assert.ok(ramp[i]! > ramp[i - 4]!);
  }
});

test('the color ramp retains highlights, shadow detail, coverage and hidden RGB', () => {
  const pixels = Uint8Array.from([0, 30, 78, 128, 192, 245, 255].flatMap(value =>
    [value, value, value, value === 78 ? 64 : 255]).concat([70, 100, 170, 0]));
  const before = pixels.slice();
  recolor(pixels, '#0047ab');
  assert.deepEqual(pixels.filter((_, i) => i % 4 === 3), before.filter((_, i) => i % 4 === 3));
  assert.deepEqual(pixels.slice(0, 4), before.slice(0, 4));
  assert.deepEqual(pixels.slice(-8), before.slice(-8));
  let previous = -1;
  for (let i = 0; i < 28; i += 4) {
    const sum = pixels[i]! + pixels[i + 1]! + pixels[i + 2]!;
    assert.ok(sum > previous);
    previous = sum;
    if (i > 0 && i < 24) assert.ok(pixels[i + 2]! > pixels[i + 1]! && pixels[i + 1]! > pixels[i]!);
  }
});
