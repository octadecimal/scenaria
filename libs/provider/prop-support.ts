import type { Dimensions } from '../contracts/index.ts';

type Side = { x: number; top: number; bottom: number; count: number };
type Column = { x: number; top: number; bottom: number };
type Candidate = { columns: Column[]; left: number; right: number; area: number };

// A support missing from the matte needs independent RGB evidence: two sustained
// sides, visible top and bottom edges, and contact with the existing silhouette.
export function propSupport(alpha: Uint8Array, rgba: Uint8Array, { width, height }: Dimensions) {
  if (Math.min(width, height) < 48) return;
  const first = alpha.findIndex(value => value >= 128);
  if (first < 0) return;
  const top = Math.floor(first / width);
  const bottom = Math.floor(alpha.findLastIndex(value => value >= 128) / width);
  const start = Math.max(3, Math.floor((top + bottom) / 2));
  const shortSide = Math.min(width, height);
  const scanGap = Math.max(2, Math.round(shortSide / 32));
  const minSide = Math.max(7, Math.round(shortSide / 22));

  function edge(x: number, y: number, step: number) {
    const i = 4 * (y * width + x);
    let strongest = 0;
    for (let c = 0; c < 3; c++) {
      const p = i + c;
      const before = rgba[p - step]! + rgba[p - 2 * step]! + rgba[p - 3 * step]!;
      const after = rgba[p]! + rgba[p + step]! + rgba[p + 2 * step]!;
      strongest = Math.max(strongest, Math.abs(after - before) / 3);
    }
    return strongest;
  }

  const sides: Side[] = [];
  for (let x = 4; x < width - 4; x++) {
    let from = -1, last = -1, count = 0;
    const record = () => {
      if (count >= minSide && count >= (last + 1 - from) * 0.65) {
        sides.push({ x, top: from, bottom: last + 1, count });
      }
    };
    for (let y = start; y < height - 3; y++) {
      if (y - last > scanGap && count) {
        record();
        count = 0;
      }
      const i = y * width + x;
      if ((alpha[i - 3]! >= 128 && alpha[i + 2]! >= 128) || edge(x, y, 4) < 30) continue;
      if (!count) from = y;
      last = y;
      count++;
    }
    record();
  }

  // Keep one track for each thick side edge. Bound the combinations we check
  // when a textured image happens to have many vertical edges.
  const distinct: Side[] = [];
  sides.sort((a, b) => b.count - a.count);
  for (const side of sides) {
    if (distinct.some(other => Math.abs(other.x - side.x) <= 4
      && Math.min(other.bottom, side.bottom) > Math.max(other.top, side.top))) continue;
    distinct.push(side);
    if (distinct.length === 18) break;
  }
  distinct.sort((a, b) => a.x - b.x);

  function horizontalEdge(x: number, center: number, radius: number) {
    let best = -1, strength = 24;
    for (let y = Math.max(3, center - radius); y <= Math.min(height - 3, center + radius); y++) {
      const measured = edge(x, y, 4 * width);
      if (measured > strength || (measured === strength && Math.abs(y - center) < Math.abs(best - center))) {
        strength = measured;
        best = y;
      }
    }
    return best;
  }

  function trace(left: Side, right: Side): Candidate | undefined {
    const span = right.x - left.x;
    const shared = Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top);
    const tolerance = Math.max(4, Math.round(Math.min(span, height) / 9));
    if (span < Math.max(12, width * 0.10) || span > width * 0.9
      || shared < Math.max(minSide, span * 0.06)
      || Math.abs(left.top - right.top) > tolerance || Math.abs(left.bottom - right.bottom) > tolerance) return;
    const topRadius = Math.max(4, Math.min(8, Math.floor(tolerance / 2)));
    const bottomRadius = Math.max(5, Math.min(12, tolerance));
    const edges: Column[] = [];
    for (let x = left.x; x < right.x; x++) {
      const t = (x - left.x) / span;
      const upper = horizontalEdge(x, Math.round(left.top + (right.top - left.top) * t), topRadius);
      const lower = horizontalEdge(x, Math.round(left.bottom + (right.bottom - left.bottom) * t), bottomRadius);
      if (upper >= 0 && lower - upper >= minSide) edges.push({ x, top: upper, bottom: lower });
    }
    const columns = edges.filter((column, i) => {
      const adjacent = (other: Column | undefined) => other && Math.abs(other.x - column.x) === 1
        && Math.abs(other.bottom - column.bottom) <= 3;
      return adjacent(edges[i - 1]) || adjacent(edges[i + 1]);
    });
    if (columns.length < span * 0.86) return;

    let attached = 0, area = 0, missing = 0;
    for (const column of columns) {
      const x = column.x;
      const t = (x - left.x) / span;
      const shoulder = Math.round(left.top + (right.top - left.top) * t);
      if (alpha[(column.top - 1) * width + x]! >= 128 || alpha[column.top * width + x]! >= 128) {
        let joined = true;
        for (let y = column.top; y < Math.max(column.top, shoulder) + 2; y++) {
          const row = y * width;
          if (alpha[row + x]! >= 128) continue;
          const a = 4 * (row + left.x - 4), b = 4 * (row + right.x + 3), p = 4 * (row + x);
          let contrast = 0;
          for (let c = 0; c < 3; c++) {
            contrast = Math.max(contrast, Math.abs(rgba[p + c]! - (rgba[a + c]! * (1 - t) + rgba[b + c]! * t)));
          }
          if (contrast < 12) { joined = false; break; }
        }
        if (joined) attached++;
      }
      for (let y = column.top; y < column.bottom; y++) {
        area++;
        if (alpha[y * width + x]! < 128) missing++;
      }
    }
    if (attached < Math.max(6, span * 0.16) || missing < area * 0.8) return;
    return { columns, left: left.x, right: right.x, area };
  }

  const candidates: Candidate[] = [];
  for (const [i, left] of distinct.entries()) {
    for (let j = i + 1; j < distinct.length; j++) {
      const match = trace(left, distinct[j]!);
      if (match) candidates.push(match);
    }
  }
  candidates.sort((a, b) => b.area - a.area);
  const best = candidates[0];
  if (!best || candidates.some(other => other.area >= best.area * 0.6
    && Math.min(best.right, other.right) - Math.max(best.left, other.left) < (other.right - other.left) * 0.8)) return;
  return best.columns;
}

export function restorePropSupport(alpha: Uint8Array, rgba: Uint8Array, size: Dimensions) {
  const support = propSupport(alpha, rgba, size);
  if (!support) return 0;
  let restored = 0;
  for (const { x, top, bottom } of support) for (let y = top; y < bottom; y++) {
    const i = y * size.width + x;
    if (alpha[i]! >= 128) continue;
    alpha[i] = 255;
    restored++;
  }
  return restored;
}
