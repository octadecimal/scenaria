import type { Dimensions, Region } from '../contracts/index.ts';

// A saliency mask can select only a corner, or the contents of the opening.
// Look for the parallel steps of a molded frame in the registered source.
// Measure each side independently. Never infer a missing side from its opposite.
export function recoverMolding(alpha: Uint8Array, source: Uint8Array, size: Dimensions, crop: Region, opening: Region) {
  const { x, y, width, height } = opening;
  const right = x + width, bottom = y + height;
  const contrast = 12;
  function measure(horizontal: boolean, direction: -1 | 1) {
    const length = horizontal ? width : height;
    const start = horizontal ? x : y;
    const near = horizontal ? crop.x : crop.y;
    const far = near + (horizontal ? crop.width : crop.height);
    const limit = horizontal ? size.width : size.height;
    const axis = horizontal ? size.height : size.width;
    const low = horizontal ? y : x, high = horizontal ? bottom : right;
    const origin = direction < 0 ? low : high - 1;
    const depth = direction < 0 ? low - (horizontal ? crop.y : crop.x)
      : (horizontal ? crop.y + crop.height : crop.x + crop.width) - high;
    const step = 4 * direction * (horizontal ? size.width : 1);
    const along = 4 * (horizontal ? 1 : size.width);
    // Tiles and siding also contain parallel lines. Compare the same
    // transition beyond the ends of the crop, where the rail cannot be.
    const pad = Math.ceil(length / 10);
    const before = Math.min(near, pad), after = Math.min(limit - far, pad);
    if (length < 24 || before + after < 6) return 0;
    let first = 0, last = 0, separated = 0, count = 0;
    for (let d = 1; d <= depth; d++) {
      const row = origin + d * direction;
      if (row + direction < 0 || row + direction >= axis) break;
      const offset = 4 * row * (horizontal ? size.width : 1);
      for (let c = 0; c < 3; c++) {
        // Require a consistent direction of contrast over most of the
        // span. Random texture has large differences of both signs.
        const delta = (p: number) => {
          const i = offset + p * along + c;
          return source[i + step]! - source[i]!;
        };
        let light = 0, dark = 0;
        for (let p = start; p < start + length; p++) {
          const change = delta(p);
          if (change >= contrast) light++;
          if (change <= -contrast) dark++;
        }
        const support = Math.max(light, dark) / length;
        if (support < 0.55) continue;
        let spill = 0;
        for (let p = near - before; p < near; p++) if (Math.abs(delta(p)) >= contrast) spill++;
        for (let p = far; p < far + after; p++) if (Math.abs(delta(p)) >= contrast) spill++;
        if (support - spill / (before + after) < 0.45) continue;
        first ||= d;
        if (!count || d - separated >= 3) {
          count++;
          separated = d;
        }
        if (count < 3) break;
        // Detached bars can span the opening without meeting in the
        // corners. Look for the step continuing into corner ornament,
        // which may have a different color from the central span.
        const reach = Math.min(d, 8, start - near, far - start - length);
        const edge = (p: number) => {
          const i = offset + p * along;
          for (let k = i; k < i + 3; k++) if (Math.abs(source[k + step]! - source[k]!) >= contrast) return true;
          return false;
        };
        let joined = 0;
        for (let p = 0; p < reach; p++) {
          if (edge(start - p - 1)) joined++;
          if (edge(start + length + p)) joined++;
        }
        if (reach && joined >= reach / 3) last = d;
        break;
      }
    }
    // A single anti-aliased boundary or a distant panel is insufficient.
    return first <= last / 4 ? last : 0;
  }
  const west = measure(false, -1), east = measure(false, 1);
  const north = measure(true, -1), south = measure(true, 1);
  if (!west || !east || !north || !south) return 0;

  // Restrict this fallback to major losses. A well-segmented frame can
  // have intentional perforations, soft edges and sculpted corners.
  const area = (width + west + east) * (height + north + south) - width * height;
  function visit(restore: boolean) {
    let missing = 0;
    for (let j = y - north; j < bottom + south; j++) {
      for (let i = x - west; i < right + east; i++) {
        if (j >= y && j < bottom && i >= x && i < right) continue;
        const k = (j - crop.y) * crop.width + i - crop.x;
        if (alpha[k]! >= 128) continue;
        if (restore) alpha[k] = 255;
        missing++;
      }
    }
    return missing;
  }
  return visit(false) > area / 2 ? visit(true) : 0;
}
