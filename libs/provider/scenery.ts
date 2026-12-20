import type { Dimensions, Region } from '../contracts/index.ts';

// Continue visible texture into a gap from both edges. Mirror entire runs
// so a wide gap cannot pull a removed subject back into the guide.
function extend(image: Uint8Array, lines: number, length: number, stride: number, step: number) {
  for (let line = 0; line < lines; line++) {
    const offset = (x: number) => (line * stride + x * step) * 4;
    const known = (x: number) => image[offset(x) + 3] === 255;
    let start = 0;
    for (let x = 0; x < length;) {
      if (known(x)) { x++; continue; }
      const lo = x;
      while (x < length && !known(x)) x++;
      const hi = x;
      while (x < length && known(x)) x++;
      const before = lo - start, after = x - hi;
      if (before + after === 0) break;
      for (let i = lo; i < hi; i++) {
        const a = before ? offset(lo - 1 - reflect(i - lo, before)) : offset(hi);
        const b = after ? offset(hi + reflect(hi - 1 - i, after)) : a;
        const phase = (i - lo + 1) / (hi - lo + 1);
        const t = before === 0 ? 1 : phase * phase * (3 - 2 * phase);
        const at = offset(i);
        for (let c = 0; c < 3; c++) {
          image[at + c] = Math.round(image[a + c]! * (1 - t) + image[b + c]! * t);
        }
        image[at + 3] = 255;
      }
      start = hi;
    }
  }
}

function reflect(distance: number, length: number) {
  const phase = distance % (2 * length);
  return phase < length ? phase : 2 * length - 1 - phase;
}

export function sceneryGuide(source: Uint8Array, { width, height }: Dimensions, regions: Region[]) {
  const guide = new Uint8Array(source);
  for (const r of regions) {
    for (let y = r.y; y < r.y + r.height; y++) {
      guide.fill(0, (y * width + r.x) * 4, (y * width + r.x + r.width) * 4);
    }
  }
  // Preserve the horizon first. For fully hidden rows, use the completed
  // rows above and below. Only a completely hidden canvas has no donors.
  extend(guide, height, width, width, 1);
  extend(guide, width, height, 1, width);
  if (!guide[3]) {
    guide.fill(128);
    for (let i = 3; i < guide.length; i += 4) guide[i] = 255;
  }
  return guide;
}

// A sampler can echo the removal box as an unnaturally smooth patch.
// Require both a sustained perimeter step and texture loss. Look only at
// the generated image, never at the original frame or props.
export function flatRegions(generated: Uint8Array, size: Dimensions, regions: Region[]) {
  // Leave damaged results intact for the worker's hole checks.
  if (generated.some((v, i) => i % 4 === 3 && v !== 255)) return [];
  const { width, height } = size;
  const difference = (a: number, b: number) => Math.max(
    Math.abs(generated[a]! - generated[b]!), Math.abs(generated[a + 1]! - generated[b + 1]!),
    Math.abs(generated[a + 2]! - generated[b + 2]!));
  return regions.map((_, index) => index).filter(index => {
    const r = regions[index]!;
    if (Math.min(r.width, r.height) < 16) return false;
    let samples = 0, steps = 0, inside = 0, outside = 0;
    function edge(x: number, y: number, dx: number, dy: number) {
      if (x + 5 * dx < 0 || y + 5 * dy < 0 || x + 5 * dx >= width || y + 5 * dy >= height) return;
      const i = (y * width + x) * 4, d = (dy * width + dx) * 4;
      if (difference(i, i + d) >= 32) steps++;
      for (let j = 1; j <= 4; j++) {
        inside += difference(i - j * d, i - (j + 1) * d);
        outside += difference(i + j * d, i + (j + 1) * d);
      }
      samples++;
    }
    for (let y = r.y; y < r.y + r.height; y++) {
      edge(r.x, y, -1, 0);
      edge(r.x + r.width - 1, y, 1, 0);
    }
    for (let x = r.x; x < r.x + r.width; x++) {
      edge(x, r.y, 0, -1);
      edge(x, r.y + r.height - 1, 0, 1);
    }
    if (steps < 0.7 * samples || outside <= 16 * samples || inside >= outside * 0.25) return false;
    // A smooth border around detailed artwork is not a flat patch.
    let detail = 0, pairs = 0;
    for (let y = 1; y < r.height; y += Math.ceil(r.height / 64)) {
      for (let x = 1; x < r.width; x += Math.ceil(r.width / 64)) {
        const i = ((r.y + y) * width + r.x + x) * 4;
        detail += difference(i, i - 4) + difference(i, i - width * 4);
        pairs += 2;
      }
    }
    return detail < 3 * pairs;
  });
}
