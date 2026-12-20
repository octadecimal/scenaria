import { contains, CropTransform, Grid, type Point, type Region } from '../contracts/index.ts';
import { Finding, review } from './decision.ts';
import { components, registered, type Image } from './pixels.ts';

interface PlacementAdvice {
  pivot: Point | null;
  findings: Finding[];
}

function unavailable(region: Region): PlacementAdvice {
  return { pivot: null, findings: [Finding.parse(review('unavailable', region))] };
}

// An optional independent reference mask distinguishes a lost part from
// intentional empty space, and a grounded base from a truncated subject.
export function assessCutout(input: {
  crop: CropTransform; cutout: Image | null; reference?: Image;
}): PlacementAdvice {
  const { output, region } = CropTransform.parse(input.crop);
  const { cutout, reference } = input;
  if (!registered(cutout, output) || (reference !== undefined && !registered(reference, output))) {
    return unavailable(region);
  }
  const { width, height } = output;
  const mask = new Uint8Array(width * height);
  let pixels = 0, expected = 0, missing = 0, extra = 0, clipped = 0;
  let translucent = 0;
  for (let p = 0; p < mask.length; p++) {
    const alpha = cutout.rgba[p * 4 + 3]!;
    if (alpha > 0 && alpha < 128) translucent++;
    const wanted = reference && reference.rgba[p * 4 + 3]! >= 128;
    if (wanted) expected++;
    if (alpha < 128) {
      if (wanted) missing++;
      continue;
    }
    mask[p] = 1;
    pixels++;
    const x = p % width, y = Math.floor(p / width);
    if (reference && !wanted) extra++;
    if (!wanted && (x === 0 || x === width - 1 || y === 0 || y === height - 1)) clipped++;
  }
  const result = (finding: Finding, pivot: Point | null = null) => ({
    pivot, findings: [Finding.parse(finding)],
  });
  if (reference && expected < 8) return result(review('uncertain', region, expected));
  if (translucent > pixels) return result(review('uncertain', region, translucent));
  const high = { region, confidence: 'high' } as const;
  if (pixels === 0 || missing > expected * 0.05) {
    return result({ ...high, category: 'missing', action: 'regenerate', evidence: { pixels: missing } });
  }
  if (pixels < 8 || pixels === mask.length) return result(review('uncertain', region, pixels));
  if (clipped) return result({ ...high, category: 'clipped', action: 'regenerate', evidence: { pixels: clipped } });
  let subjects = 0;
  let pivot: Point | null = null;
  components(mask, output, (box, part) => {
    if (part.length < Math.max(4, pixels * 0.05)) return;
    subjects++;
    const base = box.y + box.height;
    let sum = 0, contacts = 0;
    for (const p of part) {
      if (Math.floor(p / width) !== base - 1) continue;
      sum += p % width + 0.5;
      contacts++;
    }
    pivot = { x: sum / contacts, y: base };
  });
  if (subjects > 1 || extra > pixels * 0.05) {
    return result({ ...high, category: 'merged', action: 'tighter-crop', evidence: { pixels: extra || pixels } });
  }
  if (!subjects) return result(review('uncertain', region, pixels));
  return result({ ...high, category: 'silhouette', action: 'extract', evidence: { pixels } }, pivot);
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

  // Partition in source pixels, then include every output pixel touching each cell.
  const sx = output.width / region.width, sy = output.height / region.height;
  const xAt = (col: number) => Math.floor(col * opening.width / columns);
  const yAt = (row: number) => Math.floor(row * opening.height / rows);
  const findings: Finding[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      let pixels = 0;
      for (let y = Math.floor((dy + yAt(row)) * sy); y < Math.ceil((dy + yAt(row + 1)) * sy); y++) {
        for (let x = Math.floor((dx + xAt(col)) * sx); x < Math.ceil((dx + xAt(col + 1)) * sx); x++) {
          if (frame.rgba[4 * (y * output.width + x) + 3]! > 0) pixels++;
        }
      }
      if (pixels) findings.push(Finding.parse({
        category: 'blocked-cell', action: 'regenerate', confidence: 'high', evidence: { pixels },
        region: { x: opening.x + xAt(col), y: opening.y + yAt(row),
          width: xAt(col + 1) - xAt(col), height: yAt(row + 1) - yAt(row) },
      }));
    }
  }
  return { pivot: { x: (dx + opening.width / 2) * sx, y: (dy + opening.height / 2) * sy }, findings };
}
