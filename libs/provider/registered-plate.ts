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
      const count = (bottom - top) * (right - left) * (support?.fraction[i] ?? 1);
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

// Distance to retained artwork, capped at the seam radius. Neither the
// canvas edge nor an overlapping rectangle creates an internal seam.
function distances({ width, height }: Dimensions, regions: Region[]) {
  const distance = new Uint8Array(width * height);
  for (const r of regions) {
    for (let y = r.y; y < r.y + r.height; y++) distance.fill(9, y * width + r.x, y * width + r.x + r.width);
  }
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
  return { guide, distance };
}

export function registeredPlate(input: ReturnType<typeof registeredGuide>, generated: Uint8Array,
  size: Dimensions, regions: Region[]) {
  const { guide, distance } = input;
  const repairedRegions: number[] = [];
  if (!distance.includes(0)) return { pixels: generated, repairedRegions };
  // Surrounding glass and the panel edge can hide a gray rim in a window
  // straddling the seam. Compare only samples inside the removal union.
  const support = { distance, fraction: average(size, i => distance[i] ? 1 : 0) };
  const pixels = new Uint8Array(guide);
  const reference = texture(guide, size, support).weak, detail = texture(generated, size, support);
  const change = average(size, i => {
    const j = i * 4;
    return Math.max(Math.abs(guide[j]! - generated[j]!), Math.abs(guide[j + 1]! - generated[j + 1]!),
      Math.abs(guide[j + 2]! - generated[j + 2]!));
  }, support);
  const chroma = average(size, i => {
    const r = generated[i * 4]!, g = generated[i * 4 + 1]!, b = generated[i * 4 + 2]!;
    return Math.max(r, g, b) - Math.min(r, g, b);
  }, support);
  const repaired = new Uint8Array(distance.length);
  for (let i = 0; i < distance.length; i++) {
    if (!distance[i]) continue;
    // Only substitute detail the visible scene actually supplies. A smooth
    // sky alone is insufficient evidence. Preserve holes for assessment.
    const strength = reference[i]!;
    const flat = strength > 2 ? clamp((strength - 2) / 2) * clamp(2 - 6 * detail.weak[i]! / strength) : 0;
    const streak = clamp((detail.strong[i]! - 8) / 5) * clamp((3 - detail.weak[i]!) / 2);
    const gray = clamp((change[i]! - 24) / 24) * clamp((18 - chroma[i]!) / 8) * clamp((5 - detail.strong[i]!) / 3);
    const repair = Math.max(gray, flat, streak);
    if (repair > 0.5) repaired[i] = 1;
    const t = (distance[i]! - 1) / 8;
    const weight = (1 - repair) * t * t * (3 - 2 * t);
    for (let j = 4 * i; j < 4 * i + 3; j++) pixels[j] = blend(guide[j]!, generated[j]!, weight);
    pixels[i * 4 + 3] = generated[i * 4 + 3]!;
  }
  for (const [index, r] of regions.entries()) {
    let count = 0;
    for (let y = r.y; y < r.y + r.height; y++) {
      for (let x = r.x; x < r.x + r.width; x++) count += repaired[y * size.width + x]!;
    }
    if (count) repairedRegions.push(index);
  }
  return { pixels, repairedRegions };
}
