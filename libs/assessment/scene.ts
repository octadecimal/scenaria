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

// Compare signed channel gradients at the same two pixels. A color cast
// cancels out, while painting across the contour removes the step.
function matchesEdge(original: Uint8Array, plate: Uint8Array, a: number, b: number, contrast: number) {
  const tolerance = Math.max(24, contrast * 0.25);
  for (let c = 0; c < 3; c++) {
    const before = original[a + c]! - original[b + c]!;
    const after = plate[a + c]! - plate[b + c]!;
    if (Math.abs(before - after) > tolerance) return false;
  }
  return true;
}

export function assessPlate(input: Pair & { plate: Image | null; occluded: Region[] }): Finding[] {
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

  for (const region of Region.array().parse(input.occluded)) {
    if (!contains(source, region)) return prioritize([...findings, review('unavailable', area(source))]);
    findings.push(review('occluded', region, region.width * region.height));
    if (!registered(concept, source)) {
      findings.push(review('unavailable', region));
      continue;
    }
    // Look for a new step across the repair perimeter and strong original
    // contours still present inside it. Neither proves what was hidden.
    let seams = 0, boundary = 0, retained = 0, edges = 0;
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
          // A close crop can put the entire silhouette on its perimeter.
          if (before >= edge) {
            edges++;
            if (after >= edge / 2 && matchesEdge(concept.rgba, plate.rgba, a, b, before)) retained++;
          }
        });
      }
    }
    if (seams >= 4 && seams >= boundary * 0.15) findings.push(review('seam', region, seams));
    if (retained >= 4 && retained >= edges * 0.5) {
      const residual = review('residual', region);
      residual.evidence = { pixels: retained, edgePixels: edges };
      findings.push(residual);
    }
  }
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
