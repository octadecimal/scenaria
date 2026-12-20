import { contains, CropTransform, Grid, type Point, type Region } from '../contracts/index.ts';
import { Finding, review } from './decision.ts';
import { colorDelta, components, registered, type Image } from './pixels.ts';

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

// After fringe tolerance, missing and extra pixels cannot be adjacent.
// Inspect connected regions so isolated specks do not enlarge a defect or
// turn a neighbouring subject into a high-confidence clipping diagnosis.
const minimumPart = 8;
function inspectDifferences(crop: CropTransform, mask: Uint8Array, cutout: Image,
  candidatePixels: number, suggestedCrop: Region): Finding | null {
  const { width, height } = crop.output;
  let largest = bounds(crop), clipped = bounds(crop);
  const extra = bounds(crop);
  components(mask, crop.output, (_, part) => {
    if (part.length < minimumPart) return;
    const defect = bounds(crop), edge = bounds(crop);
    const added = cutout.rgba[part[0]! * 4 + 3]! >= 128;
    for (const p of part) {
      const x = p % width, y = Math.floor(p / width);
      defect.add(x, y);
      if (added) {
        extra.add(x, y);
        if (x === 0 || x === width - 1 || y === 0 || y === height - 1) edge.add(x, y);
      }
    }
    if (edge.pixels > clipped.pixels) clipped = edge;
    if (defect.pixels > largest.pixels) largest = defect;
  }, 8);
  if (extra.pixels) {
    const region = extra.source();
    const separate = region.x >= suggestedCrop.x + suggestedCrop.width || suggestedCrop.x >= region.x + region.width
      || region.y >= suggestedCrop.y + suggestedCrop.height || suggestedCrop.y >= region.y + region.height;
    if (separate && extra.pixels > candidatePixels * 0.05) {
      return { confidence: 'high', category: 'merged', action: 'tighter-crop', region,
        suggestedCrop, evidence: { pixels: extra.pixels } };
    }
    if (separate) return review('uncertain', region, extra.pixels);
  }
  if (clipped.pixels >= 4) {
    return { confidence: 'high', category: 'clipped', action: 'regenerate',
      region: clipped.source(), evidence: { pixels: clipped.pixels } };
  }
  if (extra.pixels > candidatePixels * 0.05) return review('merged', extra.source(), extra.pixels);
  return largest.pixels ? review('uncertain', largest.source(), largest.pixels) : null;
}

export function assessCutout(input: {
  crop: CropTransform; cutout: Image | null; reference?: Image | null; grounded?: boolean;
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
  const expected = bounds(crop), missing = bounds(crop);
  const ambiguous = bounds(crop);
  const differences = new Uint8Array(width * height);
  let pixels = 0, translucent = 0, extraPixels = 0;
  let base = 0;
  for (let p = 0; p < width * height; p++) {
    const x = p % width, y = Math.floor(p / width);
    const alpha = cutout.rgba[p * 4 + 3]!;
    const wanted = reference.rgba[p * 4 + 3]! >= 128;
    const unconfirmedEdge = x === 0 || x === width - 1 || y === 0
      || (y === height - 1 && input.grounded !== true);
    if (wanted) {
      expected.add(x, y);
      base = y + 1;
      if (unconfirmedEdge) ambiguous.add(x, y);
    }
    if (alpha < 128) {
      if (alpha > 0) translucent++;
      if (wanted && !nearby(cutout, x, y)) {
        missing.add(x, y);
        differences[p] = 1;
      }
      continue;
    }
    pixels++;
    if (wanted) continue;
    if (!nearby(reference, x, y)) {
      extraPixels++;
      differences[p] = 1;
    } else if (unconfirmedEdge) ambiguous.add(x, y);
  }

  if (expected.pixels < 8 || translucent > pixels || pixels === width * height) {
    return result(review('uncertain', region, pixels));
  }
  if (ambiguous.pixels) return result(review('uncertain', ambiguous.source(), ambiguous.pixels));
  // Only the reference defines placement. A tolerated fringe must neither
  // move the anchor nor conceal a lost foot on the reference contact row.
  let contacts = 0, sum = 0;
  const lost = bounds(crop);
  for (let x = 0; x < width; x++) {
    const p = (base - 1) * width + x;
    if (reference.rgba[p * 4 + 3]! < 128) continue;
    if (differences[p]) lost.add(x, base - 1);
    contacts++;
    sum += x + 0.5;
  }
  if (lost.pixels) return result(review('uncertain', lost.source(), lost.pixels));
  const high = { confidence: 'high' } as const;
  if (missing.pixels >= minimumPart && missing.pixels > expected.pixels * 0.05) {
    return result({ ...high, category: 'missing', action: 'regenerate',
      region: missing.source(), evidence: { pixels: missing.pixels } });
  }
  if (missing.pixels + extraPixels >= minimumPart) {
    const defect = inspectDifferences(crop, differences, cutout, pixels, expected.source(1));
    if (defect) return result(defect);
    if (extraPixels > pixels * 0.05) return result(review('uncertain', region, extraPixels));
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
      // A shared sample belongs to both obstruction checks, but only the
      // preceding cell counts it towards the opening-wide review.
      firstUnique: Math.ceil(start),
      limit: i === count - 1 ? Math.floor(end) : Math.ceil(end),
    };
  });
}

// At native resolution project each side across its thickness. Even a
// single thin stroke can span a rail. Count missing positions only where
// the concept differs from the outer edge, never sampling inside the grid.
function railGaps(concept: Image, frame: Image, crop: Region, opening: Region) {
  const findings: Finding[] = [];
  const { width, height } = concept.dimensions;
  function side(band: Region, horizontal: boolean, outer: number) {
    const length = horizontal ? band.width : band.height;
    const depth = horizontal ? band.height : band.width;
    if (!depth) return;
    const baseline = Math.max(0, Math.min(outer, (horizontal ? height : width) - 1));
    let missing = 0;
    for (let i = 0; i < length; i++) {
      const along = (horizontal ? band.x : band.y) + i;
      const reference = horizontal ? baseline * width + along : along * width + baseline;
      let visible = false, contrast = false;
      for (let j = 0; j < depth; j++) {
        const x = horizontal ? along : band.x + j;
        const y = horizontal ? band.y + j : along;
        if (frame.rgba[4 * ((y - crop.y) * crop.width + x - crop.x) + 3]! >= 128) {
          visible = true;
          break;
        }
        contrast ||= colorDelta(concept.rgba, 4 * reference, concept.rgba, 4 * (y * width + x)) >= 40;
      }
      if (contrast && !visible) missing++;
    }
    if (missing >= Math.max(8, length / 2)) findings.push(review('rail-gap', band, missing));
  }
  const { x, y, width: w, height: h } = opening;
  const right = crop.x + crop.width, bottom = crop.y + crop.height;
  side({ x, y: crop.y, width: w, height: y - crop.y }, true, crop.y - 1);
  side({ x, y: y + h, width: w, height: bottom - y - h }, true, bottom);
  side({ x: crop.x, y, width: x - crop.x, height: h }, false, crop.x - 1);
  side({ x: x + w, y, width: right - x - w, height: h }, false, right);
  return findings;
}

export function assessFrame(input: {
  crop: CropTransform; frame: Image | null; grid: Grid; concept?: Image;
}): PlacementAdvice {
  const { source, region, output } = CropTransform.parse(input.crop);
  const { opening, rows, columns } = Grid.parse(input.grid);
  const { frame, concept } = input;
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
  // Lanczos3 can spread partial alpha up to three samples from the rim.
  // Its footprint expands in output pixels when enlarging, and in source
  // pixels when shrinking. Opaque intrusions still count right up to the rim.
  const bandX = sx === 1 ? 0 : 3 * Math.max(1, sx);
  const bandY = sy === 1 ? 0 : 3 * Math.max(1, sy);
  let uncertain = 0;
  for (const row of vertical) {
    for (const col of horizontal) {
      let pixels = 0;
      for (let y = row.first; y < row.limit; y++) {
        for (let x = col.first; x < col.limit; x++) {
          const alpha = frame.rgba[4 * (y * output.width + x) + 3]!;
          if (!alpha) continue;
          const rimX = Math.min(x + 0.5 - dx * sx, (dx + opening.width) * sx - x - 0.5);
          const rimY = Math.min(y + 0.5 - dy * sy, (dy + opening.height) * sy - y - 0.5);
          if (alpha < 255 && (rimX < bandX || rimY < bandY)) {
            if (x >= col.firstUnique && y >= row.firstUnique) uncertain++;
          } else pixels++;
        }
      }
      if (pixels) findings.push(Finding.parse({
        category: 'blocked-cell', action: 'regenerate', confidence: 'high', evidence: { pixels },
        region: { x: opening.x + col.origin, y: opening.y + row.origin, width: col.size, height: row.size },
      }));
    }
  }
  if (uncertain) findings.push(Finding.parse(review('uncertain', opening, uncertain)));
  if (!findings.length && sx === 1 && sy === 1 && concept && registered(concept, source)) {
    findings.push(...railGaps(concept, frame, region, opening));
  }
  return { pivot: { x: (dx + opening.width / 2) * sx, y: (dy + opening.height / 2) * sy }, findings };
}
