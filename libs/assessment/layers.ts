import { contains, CropTransform, Grid, type Point, type Region } from '../contracts/index.ts';
import { Finding, review } from './decision.ts';
import { registered, type Image } from './pixels.ts';

interface PlacementAdvice {
  pivot: Point | null;
  findings: Finding[];
}

function unavailable(region: Region): PlacementAdvice {
  return { pivot: null, findings: [Finding.parse(review('unavailable', region))] };
}

// Collect output pixels, then round outwards once in source coordinates.
function bounds({ region, output }: CropTransform) {
  let left = output.width, top = output.height, right = 0, bottom = 0;
  return {
    pixels: 0,
    add(x: number, y: number) {
      this.pixels++;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    },
    source(pad = 0): Region {
      const x = Math.floor(Math.max(0, left - pad) * region.width / output.width);
      const y = Math.floor(Math.max(0, top - pad) * region.height / output.height);
      return {
        x: region.x + x, y: region.y + y,
        width: Math.ceil(Math.min(output.width, right + pad) * region.width / output.width) - x,
        height: Math.ceil(Math.min(output.height, bottom + pad) * region.height / output.height) - y,
      };
    },
  };
}

// A one-pixel matte fringe in either direction is not a missing or extra part.
function nearby(image: Image, x: number, y: number) {
  const { width, height } = image.dimensions;
  for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
    for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
      if (image.rgba[(row * width + col) * 4 + 3]! >= 128) return true;
    }
  }
  return false;
}

export function assessCutout(input: {
  crop: CropTransform; cutout: Image | null; reference?: Image | null;
}): PlacementAdvice {
  const crop = CropTransform.parse(input.crop);
  const { output, region } = crop;
  const { cutout, reference } = input;
  const result = (finding: Finding, pivot: Point | null = null) => ({
    pivot, findings: [Finding.parse(finding)],
  });
  if (!registered(cutout, output)) return unavailable(region);
  if (!reference || reference.rgba === cutout.rgba) return result(review('uncertain', region));
  if (!registered(reference, output)) return unavailable(region);

  const { width, height } = output;
  const expected = bounds(crop), missing = bounds(crop), extra = bounds(crop);
  const clipped = bounds(crop), ambiguous = bounds(crop);
  let pixels = 0, translucent = 0;
  let base = 0, contacts = 0, sum = 0;
  for (let p = 0; p < width * height; p++) {
    const x = p % width, y = Math.floor(p / width);
    const alpha = cutout.rgba[p * 4 + 3]!;
    const wanted = reference.rgba[p * 4 + 3]! >= 128;
    if (wanted) expected.add(x, y);
    if (alpha < 128) {
      if (alpha > 0) translucent++;
      if (wanted && !nearby(cutout, x, y)) missing.add(x, y);
      continue;
    }
    pixels++;
    const supported = wanted || nearby(reference, x, y);
    const sideOrTop = x === 0 || x === width - 1 || y === 0;
    if (!supported) {
      extra.add(x, y);
      if (sideOrTop || y === height - 1) clipped.add(x, y);
      continue;
    }
    // Matching top or side contact cannot rule out a truncated source.
    // A shared bottom contact can be a legitimate grounded base.
    if (sideOrTop) ambiguous.add(x, y);
    if (y + 1 > base) {
      base = y + 1;
      sum = contacts = 0;
    }
    contacts++;
    sum += x + 0.5;
  }

  if (expected.pixels < 8 || translucent > pixels || pixels === width * height) {
    return result(review('uncertain', region, pixels));
  }
  if (ambiguous.pixels) return result(review('uncertain', ambiguous.source(), ambiguous.pixels));
  const high = { confidence: 'high' } as const;
  if (missing.pixels > expected.pixels * 0.05) {
    return result({ ...high, category: 'missing', action: 'regenerate',
      region: missing.source(), evidence: { pixels: missing.pixels } });
  }
  if (clipped.pixels) {
    return result({ ...high, category: 'clipped', action: 'regenerate',
      region: clipped.source(), evidence: { pixels: clipped.pixels } });
  }
  if (extra.pixels > pixels * 0.05) {
    const defect = extra.source(), suggestedCrop = expected.source(1);
    if (defect.x < suggestedCrop.x + suggestedCrop.width && suggestedCrop.x < defect.x + defect.width
      && defect.y < suggestedCrop.y + suggestedCrop.height && suggestedCrop.y < defect.y + defect.height) {
      return result(review('merged', defect, extra.pixels));
    }
    return result({ ...high, category: 'merged', action: 'tighter-crop', region: defect,
      suggestedCrop, evidence: { pixels: extra.pixels } });
  }
  if (pixels < 8 || !contacts) return result(review('uncertain', region, pixels));
  return result({ ...high, category: 'silhouette', action: 'extract', region, evidence: { pixels } },
    { x: sum / contacts, y: base });
}

// Preserve fractional cell boundaries through scaling. The outer rim may
// contribute alpha to a mixed sample, but adjacent cells share that sample.
function cellSpans(count: number, extent: number, offset: number, sourceSize: number, outputSize: number) {
  const scale = (i: number) => (offset * count + i * extent) * outputSize / (count * sourceSize);
  return Array.from({ length: count }, (_, i) => {
    const start = scale(i), end = scale(i + 1);
    const origin = Math.floor(i * extent / count);
    return {
      origin, size: Math.ceil((i + 1) * extent / count) - origin,
      sampled: Math.ceil(start) < Math.floor(end),
      first: i === 0 ? Math.ceil(start) : Math.floor(start),
      limit: i === count - 1 ? Math.floor(end) : Math.ceil(end),
    };
  });
}

export function assessFrame(input: {
  crop: CropTransform; frame: Image | null; grid: Grid;
}): PlacementAdvice {
  const { source, region, output } = CropTransform.parse(input.crop);
  const { opening, rows, columns } = Grid.parse(input.grid);
  const { frame } = input;
  const dx = opening.x - region.x, dy = opening.y - region.y;
  if (!registered(frame, output) || !contains(source, opening) || dx < 0 || dy < 0
    || dx + opening.width > region.width || dy + opening.height > region.height
    || columns > opening.width || rows > opening.height) return unavailable(region);
  if (!frame.rgba.some((value, i) => i % 4 === 3 && value >= 128)) return unavailable(region);

  const sx = output.width / region.width, sy = output.height / region.height;
  const horizontal = cellSpans(columns, opening.width, dx, region.width, output.width);
  const vertical = cellSpans(rows, opening.height, dy, region.height, output.height);
  if (horizontal.some(span => !span.sampled) || vertical.some(span => !span.sampled)) return unavailable(opening);
  const findings: Finding[] = [];
  for (const row of vertical) {
    for (const col of horizontal) {
      let pixels = 0;
      for (let y = row.first; y < row.limit; y++) {
        for (let x = col.first; x < col.limit; x++) {
          if (frame.rgba[4 * (y * output.width + x) + 3]! > 0) pixels++;
        }
      }
      if (pixels) findings.push(Finding.parse({
        category: 'blocked-cell', action: 'regenerate', confidence: 'high', evidence: { pixels },
        region: { x: opening.x + col.origin, y: opening.y + row.origin, width: col.size, height: row.size },
      }));
    }
  }
  return { pivot: { x: (dx + opening.width / 2) * sx, y: (dy + opening.height / 2) * sy }, findings };
}
