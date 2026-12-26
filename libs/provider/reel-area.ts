// Find the reel area in a picture that had the inside of its frame painted a key
// color. Pure pixel work, so every caller reaches the same mask or refusal.
import type { Dimensions } from '../contracts/index.ts';

/** Offered to the painting in this order. The one the picture uses least is asked for. */
export const keyColors = [
  { name: 'bright green', hue: 120 },
  { name: 'bright magenta', hue: 300 },
  { name: 'bright blue', hue: 221 },
  { name: 'bright yellow', hue: 56 },
] as const;
export type KeyColor = typeof keyColors[number];

/** The limits a painted area is held to. Sizes and distances are shares of the picture. */
export const reelAreaLimits = Object.freeze({
  /** Degrees of hue either side of the key color. */
  hueTolerance: 30,
  /** Least difference between a pixel's strongest and weakest channel, out of 255. */
  minChroma: 64,
  /** Least change of one channel from the picture that was painted, out of 255. */
  minChange: 40,
  /** Leaks and specks up to twice this wide, in pixels, are cut off. */
  trim: 2,
  minArea: 0.12,
  maxArea: 0.7,
  minWidth: 0.35,
  minHeight: 0.3,
  /** How far the area's center may sit from the picture's center. */
  maxOffsetX: 0.12,
  maxOffsetY: 0.18,
  /** Share of its bounding box that the area covers. */
  minBoxFill: 0.65,
  /** A second area this large, beside the largest, means the reel area is split. */
  maxSecondArea: 0.1,
  /** The band just outside the area where its frame shows, in pixels beyond the edge. */
  bandFrom: 3,
  bandTo: 10,
  /** Share of that band that may change. A painting that adds its own frame changes nearly all of it. */
  maxBandChange: 0.8,
  /** Least change across two pixels, in one channel, that counts as an edge of the picture. */
  edgeStep: 20,
  /** How far from the area's edge, in pixels, the picture's own edge may lie. */
  edgeReach: 4,
  /** Share of the area's edge that must follow an edge the picture already had. */
  minOwnEdge: 0.7,
});

const reasons = {
  missing: 'No area inside a frame could be marked.',
  small: 'The area found is too small for the reels.',
  large: 'The area found is not held inside a frame.',
  offCenter: 'The area found is too far from the middle of the picture.',
  split: 'The area found is split into separate parts.',
  broken: 'The area found is too irregular for the reels.',
  repainted: 'Its surroundings were painted over too, so no frame of the concept holds it.',
  unframed: 'The concept has no edge of a frame around the area found.',
};
export type ReelAreaRefusal = keyof typeof reasons;

/** `mask` holds one coverage byte for each pixel: 255 where symbols may show. */
export type ReelArea = { mask: Uint8Array; refusal?: never }
  | { mask?: never; refusal: ReelAreaRefusal; message: string };

function refuse(refusal: ReelAreaRefusal): ReelArea {
  return { refusal, message: 'This concept has no clear reel area inside a frame. ' + reasons[refusal] };
}

function hasHue(rgba: Uint8Array, i: number, hue: number) {
  const r = rgba[i]!, g = rgba[i + 1]!, b = rgba[i + 2]!;
  const max = Math.max(r, g, b), chroma = max - Math.min(r, g, b);
  if (chroma < reelAreaLimits.minChroma) return false;
  const sector = max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const distance = Math.abs((sector * 60 + 360) % 360 - hue);
  return Math.min(distance, 360 - distance) <= reelAreaLimits.hueTolerance;
}

export function chooseKeyColor(picture: Uint8Array): KeyColor {
  let best: KeyColor = keyColors[0], least = Infinity;
  for (const color of keyColors) {
    let used = 0;
    for (let i = 0; i < picture.length; i += 4) if (hasHue(picture, i, color.hue)) used++;
    if (used < least) { best = color; least = used; }
  }
  return best;
}

/** How many set pixels lie in the square of `radius` around each pixel. */
function neighbors(mask: Uint8Array, { width, height }: Dimensions, radius: number) {
  const stride = width + 1;
  const sums = new Int32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += mask[y * width + x]!;
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1]! + row;
    }
  }
  const counts = new Uint16Array(mask.length);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius) * stride, bottom = Math.min(height, y + radius + 1) * stride;
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius), right = Math.min(width, x + radius + 1);
      counts[y * width + x] = sums[bottom + right]! - sums[bottom + left]! - sums[top + right]! + sums[top + left]!;
    }
  }
  return counts;
}

/** Visit every pixel joined side by side to `start` that `take` accepts and claims. */
function flood(start: number, { width, height }: Dimensions, stack: Int32Array, take: (i: number) => boolean) {
  if (!take(start)) return 0;
  stack[0] = start;
  let size = 1, visited = 0;
  while (size) {
    const i = stack[--size]!;
    visited++;
    const x = i % width;
    if (x > 0 && take(i - 1)) stack[size++] = i - 1;
    if (x < width - 1 && take(i + 1)) stack[size++] = i + 1;
    if (i >= width && take(i - width)) stack[size++] = i - width;
    if (i < width * (height - 1) && take(i + width)) stack[size++] = i + width;
  }
  return visited;
}

/** Share of the area's edge where the picture itself changes, looking straight across it. */
function ownEdge(picture: Uint8Array, filled: Uint8Array, { width, height }: Dimensions) {
  const { edgeStep, edgeReach } = reelAreaLimits;
  let sides = 0, edged = 0;
  // The area never touches the picture's edge, so each of its pixels has four neighbors.
  for (let p = 0; p < filled.length; p++) {
    if (!filled[p]) continue;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      if (filled[p + dy * width + dx]) continue;
      sides++;
      const at = (k: number) => 4 * (Math.min(height - 1, Math.max(0, Math.floor(p / width) + dy * k)) * width
        + Math.min(width - 1, Math.max(0, p % width + dx * k)));
      for (let k = -edgeReach; k <= edgeReach; k++) {
        const a = at(k - 1), b = at(k + 1);
        if (Math.abs(picture[a]! - picture[b]!) >= edgeStep || Math.abs(picture[a + 1]! - picture[b + 1]!) >= edgeStep
          || Math.abs(picture[a + 2]! - picture[b + 2]!) >= edgeStep) {
          edged++;
          break;
        }
      }
    }
  }
  return edged / sides;
}

/**
 * The mask of the key-colored area, or why there is none. `picture` is what was
 * painted and `painted` is the result, both RGBA at `size`.
 */
export function findReelArea(picture: Uint8Array, painted: Uint8Array, size: Dimensions, key: KeyColor): ReelArea {
  const { width, height } = size;
  const area = width * height;
  if (picture.length !== area * 4 || painted.length !== area * 4) throw new Error('Expected two pictures of one size');
  const limits = reelAreaLimits;
  const changed = new Uint8Array(area);
  const marked = new Uint8Array(area);
  for (let p = 0, i = 0; p < area; p++, i += 4) {
    changed[p] = Math.abs(painted[i]! - picture[i]!) >= limits.minChange
      || Math.abs(painted[i + 1]! - picture[i + 1]!) >= limits.minChange
      || Math.abs(painted[i + 2]! - picture[i + 2]!) >= limits.minChange ? 1 : 0;
    marked[p] = changed[p] && hasHue(painted, i, key.hue) ? 1 : 0;
  }

  // Shrink first, so a thin leak across a rail can't join a patch outside to the area.
  const full = (2 * limits.trim + 1) ** 2;
  const core = Uint8Array.from(neighbors(marked, size, limits.trim), count => count === full ? 1 : 0);
  const stack = new Int32Array(area);
  const labels = new Int32Array(area);
  const sizes: number[] = [];
  for (let p = 0; p < area; p++) {
    if (!core[p] || labels[p]) continue;
    const label = sizes.length + 1;
    sizes.push(flood(p, size, stack, i => !!core[i] && !labels[i] && !!(labels[i] = label)));
  }
  if (!sizes.length) return refuse('missing');
  const largest = sizes.reduce((best, count, i) => count > sizes[best]! ? i : best, 0);
  if (sizes.some((count, i) => i !== largest && count >= sizes[largest]! * limits.maxSecondArea)) {
    // Two patches too small to be a reel area are not a reel area split in two.
    return refuse(sizes[largest]! < area * limits.minArea ? 'small' : 'split');
  }
  const chosen = Uint8Array.from(labels, label => label === largest + 1 ? 1 : 0);
  const near = neighbors(chosen, size, limits.trim);
  const region = Uint8Array.from(marked, (value, p) => value && near[p] ? 1 : 0);

  // Fill holes: everything the outside can't reach belongs to the area.
  const outside = new Uint8Array(area);
  const reach = (p: number) => flood(p, size, stack, i => !region[i] && !outside[i] && !!(outside[i] = 1));
  for (let x = 0; x < width; x++) { reach(x); reach(area - width + x); }
  for (let y = 0; y < height; y++) { reach(y * width); reach(y * width + width - 1); }
  const filled = Uint8Array.from(outside, value => value ? 0 : 1);

  let count = 0, sumX = 0, sumY = 0, left = width, top = height, right = -1, bottom = -1;
  for (let p = 0; p < area; p++) {
    if (!filled[p]) continue;
    const x = p % width, y = (p - x) / width;
    count++;
    sumX += x + 0.5;
    sumY += y + 0.5;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const boxWidth = right - left + 1, boxHeight = bottom - top + 1;
  // A frame stands between its opening and the picture's edge.
  if (count > area * limits.maxArea || left === 0 || top === 0 || right === width - 1 || bottom === height - 1) {
    return refuse('large');
  }
  if (count < area * limits.minArea || boxWidth < width * limits.minWidth || boxHeight < height * limits.minHeight) {
    return refuse('small');
  }
  if (Math.abs(sumX / count - width / 2) > width * limits.maxOffsetX
    || Math.abs(sumY / count - height / 2) > height * limits.maxOffsetY) return refuse('offCenter');
  if (count < boxWidth * boxHeight * limits.minBoxFill) return refuse('broken');

  // The frame was in the picture already, so what stands around the area is mostly untouched.
  const close = neighbors(filled, size, limits.bandFrom), far = neighbors(filled, size, limits.bandTo);
  let band = 0, repainted = 0;
  for (let p = 0; p < area; p++) {
    if (close[p] || !far[p]) continue;
    band++;
    repainted += changed[p]!;
  }
  if (repainted > band * limits.maxBandChange) return refuse('repainted');
  // A thin added frame leaves the band alone, but it stands where the picture showed no edge.
  if (ownEdge(picture, filled, size) < limits.minOwnEdge) return refuse('unframed');

  // One pixel of softening on each side of the edge.
  return { mask: Uint8Array.from(neighbors(filled, size, 1), set => Math.round(set * 255 / 9)) };
}
