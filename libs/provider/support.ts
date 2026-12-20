import type { Dimensions } from '../contracts/index.ts';

type Span = { left: number; right: number };
type Row = Span & { y: number };
type Generated = Dimensions & { rgba: Uint8Array; alpha: Uint8Array };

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
    const i = 4 * (y * width + x);
    return (54 * rgb[i]! + 183 * rgb[i + 1]! + 19 * rgb[i + 2]!) / 256;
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
  function joins(x: number, from: number, to: number, bodyContact = false) {
    // Use the provider raster before resampling. Mixing either side of a
    // contact can hide it against the backdrop, or hide a true empty gap.
    const column = Math.floor((x + 0.5) * generated.width / width);
    const start = Math.floor((from + 0.5) * generated.height / height);
    const end = Math.floor((to + 0.5) * generated.height / height);
    const weight = column / (generated.width - 1);
    // The contour test already established the endpoint. Its center can
    // fall outside an antialiased diagonal even when that pixel is bright.
    for (let y = start + 1; y < end; y++) {
      const i = y * generated.width + column;
      bodyContact &&= generated.alpha[i]! >= 64;
      if (bodyContact) continue;
      const row = 4 * y * generated.width;
      let distance = 0;
      for (let c = 0; c < 3; c++) {
        const left = generated.rgba[row + c]!, right = generated.rgba[row + 4 * (generated.width - 1) + c]!;
        distance = Math.max(distance, Math.abs(generated.rgba[4 * i + c]! - (left + (right - left) * weight)));
      }
      if (distance < 12) return false;
    }
    return true;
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

    // Verify every intervening pixel in the shared span. A true background
    // row ends recovery even when the old mask covers the disconnected slab.
    const joined: number[] = [];
    let connected = true;
    for (let x = shared.left; x < shared.right && connected; x++) {
      const from = first ? anchors[x]! : previous.y;
      connected = joins(x, from, y, first);
      for (let row = from + 1; row < y; row++) joined.push(row * width + x);
    }
    if (!connected) break;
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
  for (let y = first.y - 1; y >= contactTop; y--) {
    const shoulder = brightSpan(y, true);
    if (!shoulder || shoulder.left < first.left || shoulder.right > first.right) break;
    for (let x = shoulder.left; x < shoulder.right; x++) {
      if ((x < body.left || x >= body.right) && contrast(y, x) >= 24 && joins(x, y, first.y)) cover(y * width + x);
    }
  }
  return restored;
}
