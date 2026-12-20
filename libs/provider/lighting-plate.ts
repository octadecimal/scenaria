import type { Dimensions, Region } from '../contracts/index.ts';
import { boundaryGuide } from './boundary-plate.ts';

// Require repeated, separated changes across a removal. A single corner,
// isolated detail or sloping shoreline is poor evidence for straight lines.
function hasParallelEdges(source: Uint8Array, mask: Uint8Array,
  length: number, across: number, step: number, stride: number) {
  const light = (p: number) => source[p * 4]! + 2 * source[p * 4 + 1]! + source[p * 4 + 2]!;
  let first = -1;
  for (let line = 1; line < length; line++) {
    let count = 0, rise = 0, fall = 0, crosses = false;
    for (let j = 0; j < across; j++) {
      const p = line * step + j * stride;
      if (mask[p] && mask[p - step]) crosses = true;
      if (mask[p] || mask[p - step]) continue;
      const d = light(p) - light(p - step);
      if (d >= 4 * 16) rise++;
      if (d <= -4 * 16) fall++;
      count++;
    }
    if (!crosses || count < Math.max(8, across / 10) || Math.max(rise, fall) < count / 2) continue;
    if (first < 0) first = line;
    if (line - first >= 4) return true;
  }
  return false;
}

// Keep v4's seam-only treatment when a narrow retained strip could
// otherwise set the illumination throughout a much larger removal.
function hasSliver(mask: Uint8Array, length: number, across: number, step: number, stride: number) {
  for (let line = 0; line < length; line++) {
    let span = 0;
    for (let j = 0; j < across; j++) {
      if (!mask[line * step + j * stride]) span++;
      else {
        if (span && span < 8) return true;
        span = 0;
      }
    }
    if (span && span < 8) return true;
  }
  return false;
}

// Estimate a shared change between adjacent rows (or columns) from
// retained pairs. A narrow ornament should not become a full-width line.
// Trim the outliers and discount opposing votes. No subtraction crosses
// a removal, even where its width changes abruptly.
function profile(source: Uint8Array, mask: Uint8Array, channel: number,
  length: number, across: number, step: number, stride: number) {
  const result = new Float32Array(length);
  const histogram = new Int32Array(511);
  for (let line = 1; line < length; line++) {
    histogram.fill(0);
    let count = 0, agreement = 0;
    for (let j = 0; j < across; j++) {
      const p = line * step + j * stride;
      if (mask[p] || mask[p - step]) continue;
      const d = source[4 * p + channel]! - source[4 * (p - step) + channel]!;
      histogram[d + 255]!++;
      agreement += Math.sign(d);
      count++;
    }
    result[line] = result[line - 1]!;
    if (count < 8) continue;
    const trim = Math.floor(count / 5);
    let sum = 0, seen = 0;
    for (let k = 0; k < histogram.length; k++) {
      const next = seen + histogram[k]!;
      sum += (k - 255) * Math.max(0, Math.min(next, count - trim) - Math.max(seen, trim));
      seen = next;
    }
    result[line]! += sum / (count - 2 * trim) * Math.min(1, Math.abs(agreement) * 2 / count);
  }
  return result;
}

// Extend the remaining illumination as a harmonic field with fixed
// exterior values. Start coarse so opposite edges influence even a large
// opening, then resolve the actual mask and its corners at full size.
function extend(field: Float32Array, mask: Uint8Array, width: number, height: number, levels: number) {
  // Keep at least twenty samples along each axis at the coarsest scale
  // so the solve does not flatten small scenes into a single light patch.
  if (levels && width >= 40 && height >= 40) {
    const w = Math.ceil(width / 2), h = Math.ceil(height / 2);
    const low = new Float32Array(w * h), holes = new Uint8Array(w * h);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const j = (y >> 1) * w + (x >> 1);
        low[j]! += field[i]!;
        if (mask[i]) holes[j]!++;
      }
    }
    for (let i = 0; i < low.length; i++) {
      const n = Math.min(width - 2 * (i % w), 2) * Math.min(height - 2 * Math.floor(i / w), 2);
      low[i]! /= n;
      holes[i] = Number(holes[i] === n);
    }
    extend(low, holes, w, h, levels - 1);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (mask[i]) field[i] = low[(y >> 1) * w + (x >> 1)]!;
      }
    }
  }
  for (let pass = 0; pass < 8; pass++) {
    for (let k = 0; k < field.length; k++) {
      const i = pass % 2 ? field.length - 1 - k : k;
      if (!mask[i]) continue;
      const x = i % width, v = field[i]!;
      field[i] = ((x ? field[i - 1]! : v) + (x < width - 1 ? field[i + 1]! : v)
        + (field[i - width] ?? v) + (field[i + width] ?? v)) / 4;
    }
  }
}

export function lightingGuide(source: Uint8Array, size: Dimensions, regions: Region[]) {
  const input = boundaryGuide(source, size, regions);
  const { depth, guide } = input;
  const { width, height } = size;
  const horizontal = [height, width, width, 1] as const;
  const vertical = [width, height, 1, width] as const;
  if (hasSliver(depth, ...horizontal) || hasSliver(depth, ...vertical)) return input;
  if (!hasParallelEdges(source, depth, ...horizontal) && !hasParallelEdges(source, depth, ...vertical)) return input;
  const field = new Float32Array(depth.length);
  for (let c = 0; c < 3; c++) {
    const rows = profile(source, depth, c, ...horizontal);
    const columns = profile(source, depth, c, ...vertical);
    const base = (i: number) => rows[Math.floor(i / width)]! + columns[i % width]!;
    for (let i = 0; i < field.length; i++) field[i] = guide[4 * i + c]! - base(i);
    extend(field, depth, width, height, 4);
    for (let i = 0; i < field.length; i++) {
      if (!depth[i]) continue;
      guide[4 * i + c] = Math.max(0, Math.min(255, Math.round(field[i]! + base(i))));
    }
  }
  return input;
}
