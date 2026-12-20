import type { Dimensions, Region } from '../contracts/index.ts';
import { sceneryGuide } from './scenery.ts';

// Local means from summed rows and columns. A sliding window avoids tile
// boundaries in both the guide and the final blend.
type Support = { distance: Uint8Array; fraction: Float32Array };
function average({ width, height }: Dimensions, sample: (i: number) => number, support?: Support) {
  const pitch = width + 1;
  const integral = new Uint32Array(pitch * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!support || support.distance[i]) row += sample(i);
      const p = y * pitch + x + 1;
      integral[p + pitch] = integral[p]! + row;
    }
  }
  const result = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - 16), bottom = Math.min(height, y + 17);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - 16), right = Math.min(width, x + 17);
      const sum = integral[bottom * pitch + right]! - integral[bottom * pitch + left]!
        - integral[top * pitch + right]! + integral[top * pitch + left]!;
      const i = y * width + x;
      const count = Math.round((bottom - top) * (right - left) * (support?.fraction[i] ?? 1));
      result[i] = count ? sum / count : 0;
    }
  }
  return result;
}

// A row repeated across a wall has high contrast in only one direction.
// Clip large steps so one strong edge cannot stand in for texture.
function texture(pixels: Uint8Array, size: Dimensions, support?: Support) {
  function difference(i: number, j: number) {
    if (support && !support.distance[j / 4]) return 0;
    return Math.min(40, Math.max(Math.abs(pixels[i]! - pixels[j]!),
      Math.abs(pixels[i + 1]! - pixels[j + 1]!), Math.abs(pixels[i + 2]! - pixels[j + 2]!)));
  }
  const across = average(size, i => i % size.width ? difference(i * 4, (i - 1) * 4) : 0, support);
  const down = average(size, i => i >= size.width ? difference(i * 4, (i - size.width) * 4) : 0, support);
  for (let i = 0; i < across.length; i++) {
    const a = across[i]!, b = down[i]!;
    across[i] = Math.min(a, b);
    down[i] = Math.max(a, b);
  }
  return { weak: across, strong: down };
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const blend = (a: number, b: number, t: number) => Math.round(a + t * (b - a));

// Look for repeated peaks and troughs, so a single horizon or a smooth
// gradient doesn't count as banding. The sign records the changing axis.
function bands(pixels: Uint8Array, size: Dimensions, support: Support, wide = false) {
  const { width, height } = size;
  function peak(i: number, step: number) {
    if (!support.distance[i - step] || !support.distance[i + step]) return 0;
    let strength = 0;
    for (let j = 4 * i; j < 4 * i + 3; j++) {
      const a = pixels[j]! - pixels[j - 4 * step]!, b = pixels[j]! - pixels[j + 4 * step]!;
      if (a * b > 0) strength = Math.max(strength, Math.min(Math.abs(a), Math.abs(b)));
    }
    return Math.min(40, strength);
  }
  function contrast(i: number, margin: number, step: number) {
    if (wide) return margin >= 24 ? peak(i, 24 * step) : 0;
    return Math.max(margin >= 2 ? peak(i, 2 * step) : 0, margin >= 6 ? peak(i, 6 * step) : 0,
      margin >= 12 ? peak(i, 12 * step) : 0);
  }
  return average(size, i => {
    const x = i % width, y = Math.floor(i / width);
    // Offset signed differences for the unsigned integral image.
    return 40 + contrast(i, Math.min(x, width - x - 1), 1)
      - contrast(i, Math.min(y, height - y - 1), width);
  }, support).map(n => n - 40);
}

// Check each v4 projection separately. Averaging competing directions
// first could hide a row of real mullions behind a horizontal course.
export function directionalSupport(rows: Uint8Array, columns: Uint8Array, sample: Uint8Array,
  size: Dimensions, distance: Uint8Array) {
  const support = { distance, fraction: average(size, i => distance[i] ? 1 : 0) };
  const weak = texture(sample, size, support).weak;
  const axis = new Int8Array(distance.length), rejected = new Uint8Array(distance.length);
  for (const wide of [false, true]) {
    const observed = bands(sample, size, support, wide);
    let across: Float32Array | undefined, down: Float32Array | undefined;
    for (let i = 0; i < distance.length; i++) {
      const contrast = observed[i]!;
      if (!distance[i] || weak[i]! >= 1.5 || Math.abs(contrast) < (wide ? 16 : 8)) continue;
      const vertical = contrast > 0;
      const reference = vertical ? (across ??= bands(columns, size, support, wide))
        : (down ??= bands(rows, size, support, wide));
      const evidence = (vertical ? columns : rows)[i * 4 + 3];
      if (evidence && Math.sign(contrast) * reference[i]! >= Math.abs(contrast) * 0.7) axis[i] = Math.sign(contrast);
      else rejected[i] = 1;
    }
  }
  return { axis, rejected };
}

// Compare local mean colors instead of scoring a shifted texture as a
// color change. A loss of chroma can also leave a visibly tinted panel.
function colorChange(guide: Uint8Array, sample: Uint8Array, size: Dimensions, support: Support) {
  const difference = new Float32Array(support.distance.length);
  for (const channel of [0, 1, 2]) {
    const delta = average(size, i => 255 + guide[4 * i + channel]! - sample[4 * i + channel]!, support);
    for (let i = 0; i < delta.length; i++) difference[i] = Math.max(difference[i]!, Math.abs(delta[i]! - 255));
  }
  function chroma(data: Uint8Array, i: number) {
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
    return Math.max(r, g, b) - Math.min(r, g, b);
  }
  const loss = average(size, i => 255 + chroma(guide, i * 4) - chroma(sample, i * 4), support);
  return difference.map((d, i) => Math.max(d, loss[i]! - 255));
}

// Distance to retained artwork, capped at the seam radius. Neither the
// canvas edge nor an overlapping rectangle creates an internal seam.
export function distances({ width, height }: Dimensions, regions: Region[], cap = 9) {
  const distance = new Uint8Array(width * height);
  for (const r of regions) {
    for (let y = r.y; y < r.y + r.height; y++) distance.fill(cap, y * width + r.x, y * width + r.x + r.width);
  }
  return propagate(distance, width);
}

export function propagate(distance: Uint8Array, width: number) {
  for (let i = 0; i < distance.length; i++) {
    if (i % width) distance[i] = Math.min(distance[i]!, distance[i - 1]! + 1);
    if (i >= width) distance[i] = Math.min(distance[i]!, distance[i - width]! + 1);
  }
  for (let i = distance.length - 1; i >= 0; i--) {
    if (i % width < width - 1) distance[i] = Math.min(distance[i]!, distance[i + 1]! + 1);
    if (i + width < distance.length) distance[i] = Math.min(distance[i]!, distance[i + width]! + 1);
  }
  return distance;
}

export function registeredGuide(source: Uint8Array, size: Dimensions, regions: Region[]) {
  const distance = distances(size, regions);
  const guide = sceneryGuide(source, size, regions);
  const vertical = sceneryGuide(source, size, regions, true);
  const rowDetail = texture(guide, size).weak, columnDetail = texture(vertical, size).weak;
  for (let i = 0; i < distance.length; i++) {
    if (!distance[i]) continue;
    // Retain the horizon unless extending the side strips loses detail.
    const weight = clamp((columnDetail[i]! - rowDetail[i]!) / 3) * clamp((3 - rowDetail[i]!) / 2);
    for (let j = 4 * i; j < 4 * i + 3; j++) guide[j] = blend(guide[j]!, vertical[j]!, weight);
    guide[4 * i + 3] = 0; // LoadImage selects transparent pixels for sampling.
  }
  return { guide, vertical, distance };
}

export function registeredPlate(input: ReturnType<typeof registeredGuide>, generated: Uint8Array,
  size: Dimensions, regions: Region[]) {
  const { guide, vertical, distance } = input;
  const repairedRegions: number[] = [];
  const uncertainRegions: number[] = [];
  if (!distance.includes(0)) return { pixels: generated, repairedRegions, uncertainRegions: regions.map((_, i) => i) };
  // Surrounding glass and the panel edge can hide a gray rim in a window
  // straddling the seam. Compare only samples inside the removal union.
  const support = { distance, fraction: average(size, i => distance[i] ? 1 : 0) };
  const pixels = new Uint8Array(guide);
  const reference = texture(guide, size, support), detail = texture(generated, size, support);
  const verticalDetail = texture(vertical, size, support).weak;
  const change = colorChange(guide, generated, size, support);
  let verticalChange: Float32Array | undefined;
  const sampleBands = bands(generated, size, support);
  const guideBands = bands(guide, size, support), alternateBands = bands(vertical, size, support);
  // A broad stripe can be a real architectural feature. Compare the
  // wider peaks with both extensions for inspection only, never repair.
  const wide = bands(generated, size, support, true);
  let wideGuide: Float32Array | undefined, wideVertical: Float32Array | undefined;
  function unsupportedBand(i: number) {
    const magnitude = Math.abs(wide[i]!);
    if (magnitude < 16 || detail.weak[i]! >= 1.5) return false;
    const axis = Math.sign(wide[i]!);
    wideGuide ??= bands(guide, size, support, true);
    if (reference.weak[i]! < 1.5 && axis * wideGuide[i]! >= magnitude * 0.7) return false;
    wideVertical ??= bands(vertical, size, support, true);
    return verticalDetail[i]! >= 1.5 || axis * wideVertical[i]! < magnitude * 0.7;
  }
  const findings = new Uint8Array(distance.length);
  for (let i = 0; i < distance.length; i++) {
    if (!distance[i]) continue;
    // Only substitute detail the visible scene actually supplies. A smooth
    // sky alone is insufficient evidence. Preserve holes for assessment.
    const strength = reference.weak[i]!;
    const flat = strength > 2 ? clamp((strength - 2) / 2) * clamp(2 - 6 * detail.weak[i]! / strength) : 0;
    const panel = clamp((change[i]! - 24) / 24) * clamp(3 - detail.strong[i]!);
    const axis = Math.sign(sampleBands[i]!);
    const magnitude = Math.abs(sampleBands[i]!);
    const streak = clamp((magnitude - 8) / 5) * clamp(1.5 - detail.weak[i]!);
    // A two-dimensional grid can share the band's direction without
    // justifying a striped result. Require comparable one-axis contrast.
    // A broad pattern can register weakly on both shorter probes.
    const threshold = magnitude * 0.7;
    const supported = streak > 0 && strength < 1.5 && axis * guideBands[i]! >= threshold;
    const alternate = !supported && streak > 0 && verticalDetail[i]! < 1.5 && axis * alternateBands[i]! >= threshold;
    const suspect = supported || alternate ? 0 : Math.max(panel, flat, streak);
    const unreliable = strength < 1.5 && Math.abs(guideBands[i]!) >= 12;
    const repair = unreliable ? 0 : suspect;
    // A supported direction says nothing about the color of the fill.
    if (alternate) verticalChange ??= colorChange(vertical, generated, size, support);
    const drift = alternate ? verticalChange![i]! : change[i]!;
    if (!repair && (suspect > 0 || drift >= 48 || unsupportedBand(i))) findings[i] = 2;
    const t = (distance[i]! - 1) / 8;
    const seam = t * t * (3 - 2 * t);
    const donor = alternate ? vertical : guide;
    for (let j = 4 * i; j < 4 * i + 3; j++) {
      pixels[j] = blend(donor[j]!, generated[j]!, (1 - repair) * seam);
      if (repair && pixels[j] !== blend(donor[j]!, generated[j]!, seam)) findings[i] = 1;
    }
    pixels[i * 4 + 3] = generated[i * 4 + 3]!;
  }
  for (const [index, r] of regions.entries()) {
    let flags = 0;
    for (let y = r.y; y < r.y + r.height; y++) {
      for (let x = r.x; x < r.x + r.width; x++) flags |= findings[y * size.width + x]!;
    }
    if (flags & 1) repairedRegions.push(index);
    if (flags & 2) uncertainRegions.push(index);
  }
  return { pixels, repairedRegions, uncertainRegions };
}
