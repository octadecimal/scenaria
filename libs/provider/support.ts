import type { Dimensions } from '../contracts/index.ts';

type Span = { left: number; right: number };
type Row = Span & { y: number };
type Generated = Dimensions & { rgba: Uint8Array; alpha: Uint8Array };

function luminance(pixels: Uint8Array, i: number) {
  return (54 * pixels[i]! + 183 * pixels[i + 1]! + 19 * pixels[i + 2]!) / 256;
}

function overlap(a: Span, b: Span): Span {
  return { left: Math.max(a.left, b.left), right: Math.min(a.right, b.right) };
}

// Prior coverage supplies overlap evidence. All restored pixels need a
// generated contour or a visible connection between generated surfaces.
export function recoverSupport(alpha: Uint8Array, rgb: Uint8Array, prior: Uint8Array, { width, height }: Dimensions,
  generated: Generated) {
  const contact = Math.floor(alpha.findLastIndex(value => value >= 128) / width);
  if (contact < 0 || contact === height - 1) return 0;
  const band = Math.max(2, Math.min(12, Math.round(height * 0.02) + 1));
  const transition = Math.max(2, Math.min(6, Math.round(height / 96) + 1));
  const contactTop = Math.max(0, contact - band);
  const anchors = new Int32Array(width).fill(-1);
  for (let y = contactTop; y <= contact; y++) for (let x = 0; x < width; x++) {
    if (alpha[y * width + x]! >= 245) anchors[x] = y;
  }
  const body = { left: anchors.findIndex(y => y >= 0), right: anchors.findLastIndex(y => y >= 0) + 1 };
  const contactWidth = body.right - body.left;
  if (contactWidth < Math.max(8, width * 0.12)
    || anchors.subarray(body.left, body.right).some(y => y < 0)) return 0;

  const margin = Math.max(2, Math.round(width / 160));
  const edge = Math.max(2, Math.round(width / 384));
  function light(y: number, x: number) {
    return luminance(rgb, 4 * (y * width + x));
  }
  function contrast(y: number, x: number) {
    const left = light(y, 0), right = light(y, width - 1);
    return light(y, x) - (left + (right - left) * x / (width - 1));
  }
  function brightSpan(y: number, includeBody = false): Row | undefined {
    const leftBackdrop = light(y, 0), rightBackdrop = light(y, width - 1);
    if (Math.abs(leftBackdrop - rightBackdrop) > 24
      || Math.abs(leftBackdrop - light(y, margin - 1)) > 12
      || Math.abs(rightBackdrop - light(y, width - margin)) > 12) return;
    let left = -1;
    let right = -1;
    let priorOverlap = 0;
    for (let x = 0; x < width; x++) {
      const backdrop = leftBackdrop + (rightBackdrop - leftBackdrop) * x / (width - 1);
      if (light(y, x) - backdrop < 24 && !(includeBody && alpha[y * width + x]! >= 128)) continue;
      if (left < 0) left = x;
      else if (x !== right) return;
      right = x + 1;
      if (prior[y * width + x]! >= 128) priorOverlap++;
    }
    const span = right - left;
    if (left < margin + edge || right > width - margin - edge || span < 2 * edge + 1
      || priorOverlap < span * 0.4 || light(y, left + edge - 1) - light(y, left - edge) < 22
      || light(y, right - edge) - light(y, right + edge - 1) < 22) return;
    return { y, left, right };
  }
  const native = generated.rgba;
  const stride = 4 * generated.width;
  const farEdge = stride - 4;
  const scaleX = generated.width / width;
  const scaleY = generated.height / height;
  const blendDepth = Math.max(2, Math.min(6, Math.ceil(scaleY)));
  const backdropNoise = new Map<number, number>();

  function distanceFromBackdrop(y: number, x: number) {
    const row = y * stride;
    const weight = x / (generated.width - 1);
    let distance = 0;
    for (let c = 0; c < 3; c++) {
      const left = native[row + c]!, right = native[row + farEdge + c]!;
      distance = Math.max(distance, Math.abs(native[row + 4 * x + c]! - (left + (right - left) * weight)));
    }
    return distance;
  }
  function noiseAt(y: number) {
    let noise = backdropNoise.get(y);
    if (noise === undefined) {
      noise = Math.max(1, distanceFromBackdrop(y, 1), distanceFromBackdrop(y, generated.width - 2));
      backdropNoise.set(y, noise);
    }
    return noise;
  }
  function isAntialiasRamp(start: number, end: number, x: number) {
    const row = start * stride;
    const left = luminance(native, row), right = luminance(native, row + farEdge);
    const backdrop = left + (right - left) * x / (generated.width - 1);
    const top = (start - 1) * stride + 4 * x, bottom = end * stride + 4 * x;
    const above = luminance(native, top), below = luminance(native, bottom);
    if (Math.min(above, below) > backdrop - 12 || Math.max(above, below) < backdrop + 12) return false;
    let previousWeight = 0;
    for (let y = start; y < end; y++) {
      const i = y * stride + 4 * x;
      const weight = (luminance(native, i) - above) / (below - above);
      if (weight < previousWeight || weight > 1) return false;
      for (let c = 0; c < 3; c++) {
        const a = native[top + c]!, b = native[bottom + c]!;
        if (Math.abs(native[i + c]! - (a + (b - a) * weight)) > 3) return false;
      }
      previousWeight = weight;
    }
    return true;
  }
  function rowEvidence(span: Span) {
    const left = Math.floor(span.left * scaleX);
    const right = Math.ceil(span.right * scaleX);
    const cache = new Map<number, boolean>();
    return (y: number) => {
      let supported = cache.get(y);
      if (supported === undefined) {
        let material = 0;
        for (let x = left; x < right; x++) if (distanceFromBackdrop(y, x) >= 12) material++;
        supported = material >= (right - left) * 0.75;
        cache.set(y, supported);
      }
      return supported;
    };
  }
  function nativeJoin(x: number, from: number, to: number, bodyContact: boolean, hasRowEvidence: (y: number) => boolean) {
    const start = Math.floor((from + 0.5) * scaleY);
    const end = Math.floor((to + 0.5) * scaleY);
    for (let y = start + 1; y < end;) {
      const coverage = generated.alpha[y * generated.width + x]!;
      if (bodyContact && coverage >= 96) { y++; continue; }
      if (bodyContact && coverage >= 24 && distanceFromBackdrop(y + 1, x) >= 12) {
        // A single fading matte sample can terminate an otherwise solid
        // body. A run of low matte cannot establish material over backdrop.
        bodyContact = false;
        y++;
        continue;
      }
      bodyContact = false;
      if (distanceFromBackdrop(y, x) >= 12) { y++; continue; }
      const weakStart = y;
      let hasTexture = true;
      while (y < end && distanceFromBackdrop(y, x) < 12) {
        if (distanceFromBackdrop(y, x) <= noiseAt(y) || y - weakStart >= blendDepth) return false;
        hasTexture &&= hasRowEvidence(y);
        y++;
      }
      if (!hasTexture && !isAntialiasRamp(weakStart, y, x)) return false;
    }
    return true;
  }
  function footprint(x: number, from: number, to: number, bodyContact: boolean, hasRowEvidence: (y: number) => boolean) {
    // Weight the source columns that actually contribute to this pixel.
    // The center sample alone can land outside an antialiased side.
    const left = x * scaleX, right = (x + 1) * scaleX;
    let supported = 0;
    for (let column = Math.floor(left); column < Math.min(generated.width, Math.ceil(right)); column++) {
      if (nativeJoin(column, from, to, bodyContact, hasRowEvidence)) {
        supported += Math.min(right, column + 1) - Math.max(left, column);
      }
    }
    return supported / (right - left);
  }

  const runs: Row[] = [];
  const connections: number[] = [];
  let previous = { y: contact, ...body };
  let narrowing = 0;
  const minDepth = Math.max(3, Math.ceil(contactWidth * 0.06));
  for (let y = contact + 1; y < height && y - previous.y <= transition + 1; y++) {
    const next = brightSpan(y);
    if (!next) continue;
    const span = next.right - next.left;
    const previousWidth = previous.right - previous.left;
    const shared = overlap(previous, next);
    const sharedWidth = shared.right - shared.left;
    // A narrow rounded end must contract from both sides in small steps.
    const leftInset = next.left - previous.left;
    const rightInset = previous.right - next.right;
    const centered = y === previous.y + 1 && leftInset >= 0 && rightInset >= 0
      && Math.abs(leftInset - rightInset) <= Math.max(2, contactWidth * 0.03);
    const taper = runs.length >= minDepth && centered
      && Math.max(leftInset, rightInset) <= Math.max(2, contactWidth * (narrowing >= 2 ? 0.2 : 0.07));
    // Opaque body anchors can be inset by the antialiased side edges.
    if (span > contactWidth * 1.5 + 2 * edge || (span < contactWidth * 0.45 && !taper)
      || sharedWidth < Math.min(previousWidth, span) * 0.7) break;
    const first = runs.length === 0;
    if (y > previous.y + 1 && sharedWidth < Math.max(previousWidth, span) * 0.7) break;

    // Require spatial continuity across most of the shared span, then fill
    // only the footprints that show a connection. This preserves narrow
    // local gaps and rejects a slab separated across the span.
    const joined: number[] = [];
    const hasRowEvidence = rowEvidence(shared);
    let supported = 0;
    for (let x = shared.left; x < shared.right; x++) {
      const from = first ? anchors[x]! : previous.y;
      const strength = footprint(x, from, y, first, hasRowEvidence);
      supported += strength;
      if (strength >= 0.5) for (let row = from + 1; row < y; row++) joined.push(row * width + x);
    }
    if (supported < sharedWidth * 0.85) break;
    for (const i of joined) connections.push(i);
    runs.push(next);
    narrowing = centered && leftInset + rightInset > 0 ? narrowing + 1 : 0;
    previous = next;
  }

  // A short bright transition can be a floor seam or matte fringe.
  if (runs.length < minDepth) return 0;
  let restored = 0;
  function cover(i: number) {
    if (alpha[i] === 255) return;
    alpha[i] = 255;
    restored++;
  }
  for (const i of connections) cover(i);
  for (const { y, left, right } of runs) for (let x = left; x < right; x++) cover(y * width + x);

  // A top step can show beside the body above the lowest contact. Require
  // distinct side edges and a continuous generated shoulder into the step.
  const first = runs[0]!;
  const hasRowEvidence = rowEvidence(first);
  for (let y = first.y - 1; y >= contactTop; y--) {
    const shoulder = brightSpan(y, true);
    if (!shoulder || shoulder.left < first.left || shoulder.right > first.right) break;
    for (let x = shoulder.left; x < shoulder.right; x++) {
      if ((x < body.left || x >= body.right) && contrast(y, x) >= 24
        && footprint(x, y, first.y, false, hasRowEvidence) >= 0.5) {
        cover(y * width + x);
      }
    }
  }
  return restored;
}
