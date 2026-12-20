import type { Dimensions } from '../contracts/index.ts';

// Recover a broad, visibly bounded support beneath the generated cutout.
// Prior coverage supplies overlap evidence only. The new edge comes from RGB.
export function recoverSupport(alpha: Uint8Array, rgb: Uint8Array, prior: Uint8Array, { width, height }: Dimensions) {
  const bottom = alpha.findLastIndex(value => value >= 128);
  const contact = Math.floor(bottom / width);
  if (contact < 0 || contact === height - 1) return 0;
  const start = contact * width;
  const contactCoverage = Uint8Array.from(alpha.subarray(start, start + width));
  // The last row can contain just part of a slightly uneven contact edge.
  const band = Math.max(1, Math.round(height * 0.02));
  for (let y = Math.max(0, contact - band); y < contact; y++) {
    for (let x = 0; x < width; x++) contactCoverage[x] = Math.max(contactCoverage[x]!, alpha[y * width + x]!);
  }
  let left = contactCoverage.findIndex(value => value >= 128);
  let right = contactCoverage.findLastIndex(value => value >= 128) + 1;
  const contactWidth = right - left;
  if (contactWidth < Math.max(8, width * 0.12)
    || contactCoverage.subarray(left, right).some(value => value < 128)) return 0;

  const runs = [];
  const margin = Math.max(2, Math.round(width / 160));
  const edge = Math.max(1, Math.round(width / 384));
  function light(row: number, x: number) {
    const offset = 4 * (row + x);
    return (54 * rgb[offset]! + 183 * rgb[offset + 1]! + 19 * rgb[offset + 2]!) / 256;
  }
  for (let y = contact + 1; y < height; y++) {
    const row = y * width;
    const leftBackdrop = light(row, 0);
    const rightBackdrop = light(row, width - 1);
    if (Math.abs(leftBackdrop - rightBackdrop) > 24
      || Math.abs(leftBackdrop - light(row, margin - 1)) > 12
      || Math.abs(rightBackdrop - light(row, width - margin)) > 12) return 0;

    // Scan for one solid brighter span on the plain backdrop. Dark or
    // weak changes can be cast shadows and remain available for Keep.
    let runLeft = -1;
    let runRight = -1;
    let priorOverlap = 0;
    for (let x = 0; x < width; x++) {
      const backdrop = leftBackdrop + (rightBackdrop - leftBackdrop) * x / (width - 1);
      if (light(row, x) - backdrop < 24) continue;
      if (runLeft < 0) runLeft = x;
      else if (x !== runRight) return 0;
      runRight = x + 1;
      if (prior[row + x]! >= 128) priorOverlap++;
    }
    if (runLeft < 0) break;
    const span = runRight - runLeft;
    const overlap = Math.min(right, runRight) - Math.max(left, runLeft);
    if (runLeft < margin + edge || runRight > width - margin - edge
      || span < contactWidth * 0.45 || span > contactWidth * 1.5
      || overlap < Math.min(right - left, span) * 0.7 || priorOverlap < span * 0.4
      || light(row, runLeft + edge - 1) - light(row, runLeft - edge) < 22
      || light(row, runRight - edge) - light(row, runRight + edge - 1) < 22) return 0;

    runs.push({ row, left: runLeft, right: runRight });
    left = runLeft;
    right = runRight;
  }
  // A one- or two-row transition can be a floor seam or a matte fringe.
  if (runs.length < Math.max(3, contactWidth * 0.06)) return 0;
  const first = runs[0]!;
  const attached = alpha.subarray(start + first.left, start + first.right)
    .reduce((count, value) => count + Number(value >= 128), 0);
  if (attached < (first.right - first.left) * 0.2) return 0;
  let restored = 0;
  for (const { row, left, right } of runs) {
    for (let i = row + left; i < row + right; i++) {
      if (alpha[i] === 255) continue;
      alpha[i] = 255;
      restored++;
    }
  }
  return restored;
}
