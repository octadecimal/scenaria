import { z } from 'zod';
import { contains, Dimensions, Grid, Region } from '../contracts/index.ts';
import { type Finding, prioritize, review } from './decision.ts';
import { area, colorDelta, components, neighbors, registered, type Image } from './pixels.ts';

interface Pair {
  source: Dimensions;
  concept: Image | null;
}

// Ignore small reconstruction errors. A stronger contrast is required to
// count a visible edge than to flag a change in a flat color.
const noise = 16;
const edge = 40;
const regionLimit = 32;

// Compare signed, premultiplied RGB gradients by direction (within 45°).
// A positive gain or uniform offset leaves their direction unchanged.
function aligned(dot: number, originalPower: number, platePower: number) {
  return dot > 0 && dot >= Math.SQRT1_2 * Math.sqrt(originalPower * platePower);
}

function contours(original: Uint8Array, plate: Uint8Array) {
  let edges = 0, retained = 0, weak = 0, correlation = 0, originalPower = 0, platePower = 0;
  function observe(a: number, b: number, contrast: number) {
    edges++;
    let dot = 0, left = 0, right = 0;
    for (let c = 0; c < 3; c++) {
      const before = original[a + c]! * original[a + 3]! - original[b + c]! * original[b + 3]!;
      const after = plate[a + c]! * plate[a + 3]! - plate[b + c]! * plate[b + 3]!;
      dot += before * after;
      left += before * before;
      right += after * after;
    }
    correlation += dot;
    originalPower += left;
    platePower += right;
    if (contrast < edge / 2) {
      if (aligned(dot, left, right)) weak++;
    } else if (aligned(dot, left, right) || colorDelta(original, a, plate, a) <= noise
      || colorDelta(original, b, plate, b) <= noise) {
      // One endpoint may still be the original subject against new scenery.
      retained++;
    }
  }
  function report(findings: Finding[], region: Region, insideOpening = false) {
    // Count weak steps only if the gradients agree across the entire region.
    const pixels = retained + (aligned(correlation, originalPower, platePower) ? weak : 0);
    if (pixels < 4 || pixels < edges * 0.5) return;
    const residual = review('residual', region);
    residual.evidence = { pixels, edgePixels: edges };
    if (insideOpening) residual.evidence.insideOpening = true;
    findings.push(residual);
  }
  return { observe, report };
}

// Look for a broad rectangular loss of detail, even when the fill is
// offset from its mask or continues into the opening. Work on small tiles
// so gentle illumination gradients and isolated noisy pixels can survive.
function smoothPatches(plate: Image, regions: Region[]) {
  const { dimensions: { width, height }, rgba } = plate;
  const step = Math.max(4, Math.ceil(Math.min(width, height) / 96));
  const cols = Math.floor(width / step), rows = Math.floor(height / step);
  const smooth = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      let detail = 0;
      for (let y = row * step; y < (row + 1) * step; y++) {
        for (let x = col * step; x < (col + 1) * step; x++) {
          const i = 4 * (y * width + x);
          if ((x && colorDelta(rgba, i, rgba, i - 4) >= 12)
            || (y && colorDelta(rgba, i, rgba, i - width * 4) >= 12)) detail++;
        }
      }
      if (detail < step * step * 0.1) smooth[row * cols + col] = 1;
    }
  }
  const findings: Finding[] = [];
  function textured(start: number, stride: number, count: number) {
    let tiles = 0;
    for (let i = 0; i < count; i++) if (smooth[start + i * stride] === 0) tiles++;
    return tiles >= count / 2;
  }
  components(smooth, { width: cols, height: rows }, ({ x, y, width: w, height: h }, tiles) => {
    if (w < 5 || h < 5 || tiles.length < w * h * 0.85 || findings.length >= regionLimit) return;
    // Require detail beyond the immediate edge on all sides. A flat sky,
    // a horizon or a solid contrasting panel alone is insufficient.
    if (x < 2 || y < 2 || x + w + 1 >= cols || y + h + 1 >= rows) return;
    if (!textured((y - 2) * cols + x, 1, w) || !textured((y + h + 1) * cols + x, 1, w)
      || !textured(y * cols + x - 2, cols, h) || !textured(y * cols + x + w + 1, cols, h)) return;
    const patch = { x: x * step, y: y * step, width: w * step, height: h * step };
    const inside = regions.some(r => {
      const overlapX = Math.min(r.x + r.width, patch.x + patch.width) - Math.max(r.x, patch.x);
      const overlapY = Math.min(r.y + r.height, patch.y + patch.height) - Math.max(r.y, patch.y);
      return overlapX > 0 && overlapY > 0 && overlapX * overlapY >= patch.width * patch.height / 2;
    });
    if (inside) findings.push(review('smooth-patch', patch, tiles.length * step * step));
  });
  return findings;
}

export function assessPlate(input: Pair & {
  plate: Image | null; occluded: Region[]; frame?: { region: Region; opening: Region };
}): Finding[] {
  const source = Dimensions.parse(input.source);
  const { plate, concept } = input;
  if (!registered(plate, source)) return prioritize([review('unavailable', area(source))]);
  const holes = new Uint8Array(source.width * source.height);
  for (let p = 0; p < holes.length; p++) {
    if (plate.rgba[4 * p + 3]! < 255) holes[p] = 1;
  }
  const findings: Finding[] = [];
  let holeCount = 0;
  components(holes, source, (region, pixels) => {
    holeCount += pixels.length;
    if (findings.length > regionLimit) return;
    findings.push({ category: 'hole', region, evidence: { pixels: pixels.length },
      confidence: 'high', action: 'inpaint' });
  });
  if (findings.length > regionLimit) {
    findings.splice(0, findings.length, review('hole', area(source), holeCount));
  }

  const regions = Region.array().parse(input.occluded);
  const frame = input.frame && Region.parse(input.frame.region);
  const opening = input.frame && Region.parse(input.frame.opening);
  if (frame && opening) {
    if (opening.x < frame.x || opening.y < frame.y || opening.x + opening.width > frame.x + frame.width
      || opening.y + opening.height > frame.y + frame.height) return prioritize([...findings, review('unavailable', area(source))]);
    regions.unshift(frame);
  }
  for (const region of regions) {
    if (!contains(source, region)) return prioritize([...findings, review('unavailable', area(source))]);
    const gap = region === frame ? opening : undefined;
    const inside = (x: number, y: number) => gap && x >= gap.x && y >= gap.y
      && x < gap.x + gap.width && y < gap.y + gap.height;
    findings.push(review('occluded', region, region.width * region.height - (gap ? gap.width * gap.height : 0)));
    if (!registered(concept, source)) {
      findings.push(review('unavailable', region));
      continue;
    }
    // Look for a new step across the repair perimeter and strong original
    // contours still present inside it. Neither proves what was hidden.
    const matches = contours(concept.rgba, plate.rgba);
    const interior = gap && contours(concept.rgba, plate.rgba);
    let seams = 0, boundary = 0;
    const right = region.x + region.width, bottom = region.y + region.height;
    for (let y = region.y; y < bottom; y++) {
      for (let x = region.x; x < right; x++) {
        const p = y * source.width + x;
        neighbors(p, source, q => {
          const nx = q % source.width, ny = Math.floor(q / source.width);
          const outside = nx < region.x || nx >= right || ny < region.y || ny >= bottom;
          if (!outside && q < p) return;
          const a = p * 4, b = q * 4;
          const before = colorDelta(concept.rgba, a, concept.rgba, b);
          const after = colorDelta(plate.rgba, a, plate.rgba, b);
          if (outside) {
            boundary++;
            if (after - before >= edge) seams++;
          }
          // Pairs crossing the inner rim still belong to the rails. Only
          // pairs wholly inside the opening contribute to its warning.
          if (before >= edge) {
            const target = interior && inside(x, y) && inside(nx, ny) ? interior : matches;
            target.observe(a, b, after);
          }
        });
      }
    }
    if (seams >= 4 && seams >= boundary * 0.15) findings.push(review('seam', region, seams));
    matches.report(findings, region);
    if (gap && interior) interior.report(findings, gap, true);
  }
  if (!holeCount && regions.length) findings.push(...smoothPatches(plate, regions));
  return prioritize(findings);
}

// Use the unchanged one-pixel ring as the local background. Unlike alpha
// alone this also measures occupancy in flattened RGB compositions.
function surroundings(pixels: Int32Array, mask: Uint8Array, source: Dimensions, rgba: Uint8Array) {
  let r = 0, g = 0, b = 0, alpha = 0, samples = 0;
  function sample(q: number) {
    if (mask[q] !== 0) return;
    const j = q * 4;
    r += rgba[j]!;
    g += rgba[j + 1]!;
    b += rgba[j + 2]!;
    alpha += rgba[j + 3]!;
    samples++;
  }
  for (const p of pixels) neighbors(p, source, sample);
  return samples ? Uint8Array.of(r / samples, g / samples, b / samples, alpha / samples) : null;
}

const footprint = Region.extend({ x: z.int(), y: z.int() });

export function compareComposition(input: Pair & {
  composition: Image | null; grid: Grid; artistChanges: Region[];
}): Finding[] {
  const source = Dimensions.parse(input.source);
  const { concept, composition } = input;
  const opening = Grid.parse(input.grid).opening;
  if (!registered(concept, source) || !registered(composition, source)
    || !contains(source, opening)) {
    return prioritize([review('unavailable', area(source))]);
  }
  const { width, height } = source;
  const mask = new Uint8Array(width * height);
  for (const region of [opening, ...footprint.array().parse(input.artistChanges)]) {
    const left = Math.max(0, region.x), right = Math.min(width, region.x + region.width);
    if (left >= right) continue;
    const bottom = Math.min(height, region.y + region.height);
    for (let y = Math.max(0, region.y); y < bottom; y++) {
      mask.fill(2, y * width + left, y * width + right);
    }
  }

  // Global pass. Excluded pixels remain barriers during both flood and detail.
  const a = concept.rgba, b = composition.rgba;
  let comparable = 0;
  for (let p = 0; p < mask.length; p++) {
    if (mask[p] === 2) continue;
    const i = p * 4;
    if (a[i + 3] || b[i + 3]) comparable++;
    if (colorDelta(a, i, b, i) > noise || Math.abs(a[i + 3]! - b[i + 3]!) > noise) mask[p] = 1;
  }
  if (comparable < Math.max(4, mask.length * 0.01)) {
    return prioritize([review('unavailable', area(source), comparable)]);
  }
  const findings: Finding[] = [];
  // Keep the largest differences even when scattered noise appears first.
  let overflow = 0, smallest = 0;
  components(mask, source, (region, pixels) => {
    if (findings.length >= regionLimit - 1) {
      const previous = findings[smallest]!.evidence.pixels;
      if (pixels.length <= previous) {
        overflow += pixels.length;
        return;
      }
      overflow += previous;
      findings.splice(smallest, 1);
    }
    const finding = review(pixels.length < 4 ? 'uncertain' : 'difference', region, pixels.length);
    const background = surroundings(pixels, mask, source, a);
    function occupied(image: Uint8Array, i: number) {
      return image[i + 3]! >= 128 && (!background || background[3]! < 128
        || colorDelta(image, i, background, 0) >= edge);
    }
    let total = 0, edges = 0, occupancy = 0;
    for (const p of pixels) {
      const i = p * 4;
      total += colorDelta(a, i, b, i);
      let oldEdge = false, newEdge = false;
      neighbors(p, source, q => {
        if (mask[q] === 2) return;
        const j = q * 4;
        oldEdge ||= colorDelta(a, i, a, j) >= edge || Math.abs(a[i + 3]! - a[j + 3]!) >= edge;
        newEdge ||= colorDelta(b, i, b, j) >= edge || Math.abs(b[i + 3]! - b[j + 3]!) >= edge;
      });
      if (oldEdge !== newEdge) edges++;
      occupancy += Number(occupied(b, i)) - Number(occupied(a, i));
    }
    finding.evidence = { pixels: pixels.length, edgePixels: edges,
      occupancyDelta: occupancy / pixels.length, meanColorDelta: total / pixels.length };
    findings.push(finding);
    smallest = findings.reduce((min, f, i) =>
      f.evidence.pixels < findings[min]!.evidence.pixels ? i : min, 0);
  }, 8);
  if (overflow) findings.push(review('uncertain', area(source), overflow));
  return prioritize(findings);
}
