import type { Dimensions, Region } from '../contracts/index.ts';
import { boundaryGuide } from './boundary-plate.ts';

type Axis = {
  length: number; across: number; step: number; stride: number;
};

// A distant repeated edge is only a reason to inspect an unsupported
// continuation. Never use it as a source of color for a different gap.
function distantEdges(source: Uint8Array, mask: Uint8Array, axis: Axis) {
  const { length, across, step, stride } = axis;
  const light = (p: number) => source[p * 4]! + 2 * source[p * 4 + 1]! + source[p * 4 + 2]!;
  const edges = new Uint8Array(length);
  for (let line = 1; line < length; line++) {
    let count = 0, rise = 0, fall = 0;
    for (let j = 0; j < across; j++) {
      const p = line * step + j * stride;
      if (mask[p] || mask[p - step]) continue;
      const d = light(p) - light(p - step);
      if (d >= 4 * 16) rise++;
      if (d <= -4 * 16) fall++;
      count++;
    }
    if (count >= Math.max(8, across / 10) && Math.max(rise, fall) >= count / 2) edges[line] = 1;
  }
  return edges;
}

// Measure a row or column change only where both pixels are retained
// and contiguous with this gap. Stop at the next removal or canvas edge.
function donor(source: Uint8Array, mask: Uint8Array, start: number, step: number, stride: number, limit: number) {
  const values: number[][] = [[], [], []];
  let count = 0;
  for (; count < Math.min(20, limit); count++) {
    const p = start + count * stride;
    if (mask[p] || mask[p - step]) break;
    for (let c = 0; c < 3; c++) values[c]!.push(source[4 * p + c]! - source[4 * (p - step) + c]!);
  }
  if (count < 8) return;
  const rgb = values.map(channel => {
    channel.sort((a, b) => a - b);
    const trim = Math.floor(count / 5);
    let sum = 0;
    for (let i = trim; i < count - trim; i++) sum += channel[i]!;
    return sum / (count - 2 * trim);
  });
  return { rgb, light: (rgb[0]! + 2 * rgb[1]! + rgb[2]!) / 4 };
}

function profile(source: Uint8Array, mask: Uint8Array, axis: Axis, distant: Uint8Array,
  from: number, to: number, lo: number, hi: number) {
  const { length, across, step, stride } = axis;
  const begin = Math.max(0, from - 1), end = Math.min(length, to + 1);
  const rgb = Array.from({ length: 3 }, () => new Float32Array(end - begin));
  let first = -1, last = -1, matches = 0, conflicts = 0, blocked = false;
  const remote = distant.subarray(from + 1, to).reduce((count, n) => count + n, 0);
  for (let line = begin + 1; line < end; line++) {
    const i = line - begin;
    // At a canvas edge require two independent strips from the only
    // available side. Never skip over a short donor to find another.
    const read = (at: number, direction: number, count: number) =>
      donor(source, mask, line * step + at * stride, step, direction * stride, count);
    let left, right;
    if (!lo) {
      left = read(hi, 1, Math.min(8, across - hi));
      right = read(hi + 8, 1, across - hi - 8);
    } else if (hi === across) {
      left = read(lo - 1, -1, Math.min(8, lo));
      right = read(lo - 9, -1, lo - 8);
    } else {
      left = read(lo - 1, -1, lo);
      right = read(hi, 1, across - hi);
    }
    if (!left || !right) {
      blocked = true;
      continue;
    }
    const strong = Math.max(Math.abs(left.light), Math.abs(right.light)) >= 16;
    const disagree = left.rgb.some((v, c) => {
      const other = right.rgb[c]!;
      return Math.max(Math.abs(v), Math.abs(other)) >= 16 && (v * other <= 0 || Math.min(Math.abs(v), Math.abs(other)) < 8);
    });
    if (line > from && line < to) {
      if (disagree) conflicts++;
      else if (strong) {
        matches++;
        if (first < 0) first = line;
        last = line;
      }
    }
    for (let c = 0; c < 3; c++) {
      const v = rgb[c]!;
      v[i] = v[i - 1]! + (disagree ? 0 : (left.rgb[c]! + right.rgb[c]!) / 2);
    }
  }
  // Require separated steps with at least two matches per conflict.
  // Noisy or mismatched ends should not drive an entire rectangle.
  const supported = last - first >= 4 && matches >= 2 * conflicts;
  return { begin, length: end - begin, rgb, supported, blocked,
    weak: conflicts > 0 || (!supported && remote >= 2) };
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
  const { depth, guide, weak } = input;
  const { width, height } = size;
  const horizontal = { length: height, across: width, step: width, stride: 1 };
  const vertical = { length: width, across: height, step: 1, stride: width };
  const distantRows = distantEdges(source, depth, horizontal);
  const distantColumns = distantEdges(source, depth, vertical);
  const seen = new Set<string>();
  for (const { x, y, width: w, height: h } of regions) {
    const key = [x, y, w, h].join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const rows = profile(source, depth, horizontal, distantRows, y, y + h, x, x + w);
    const columns = profile(source, depth, vertical, distantColumns, x, x + w, y, y + h);
    // A touching/overlapping removal or sliver blocks the immediate donor.
    // Leave this rectangle on v4 without disabling unrelated gaps.
    const supported = rows.supported || columns.supported;
    const blocked = rows.blocked || columns.blocked;
    if (rows.weak || columns.weak || (blocked && supported)) weak[y * width + x] = 1;
    if (blocked || !supported) continue;
    const pitch = columns.length;
    const field = new Float32Array(pitch * rows.length);
    const mask = new Uint8Array(field.length);
    const origin = rows.begin * width + columns.begin;
    for (let j = y; j < y + h; j++) {
      const start = (j - rows.begin) * pitch + x - columns.begin;
      mask.fill(1, start, start + w);
    }
    const projections = [];
    if (rows.supported) projections.push(input.rows);
    if (columns.supported) projections.push(input.columns);
    for (let c = 0; c < 3; c++) {
      let low = Infinity, high = -Infinity;
      const base = (i: number) => rows.rgb[c]![Math.floor(i / pitch)]! + columns.rgb[c]![i % pitch]!;
      for (let i = 0; i < field.length; i++) {
        const p = origin + Math.floor(i / pitch) * width + i % pitch;
        field[i] = guide[4 * p + c]! - base(i);
        if (!mask[i]) {
          low = Math.min(low, field[i]!);
          high = Math.max(high, field[i]!);
        }
      }
      // A blurred v4 guide can leave a tint even after the solve.
      // Bound the residual light by the actual perimeter.
      for (let i = 0; i < field.length; i++) field[i] = Math.max(low, Math.min(high, field[i]!));
      extend(field, mask, pitch, rows.length, 4);
      for (let i = 0; i < field.length; i++) {
        if (!mask[i]) continue;
        const p = origin + Math.floor(i / pitch) * width + i % pitch;
        const value = Math.max(0, Math.min(255, Math.round(field[i]! + base(i))));
        guide[4 * p + c] = value;
        // Use the same evidence when the sampler returns supported slats.
        for (const projection of projections) {
          projection[4 * p + c] = value;
          projection[4 * p + 3] = 255;
        }
      }
    }
  }
  return input;
}
