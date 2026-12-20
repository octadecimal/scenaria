import type { Dimensions, Region } from '../contracts/index.ts';

// Salient-object masks can find only the ornament at one end of a rail.
// Look for continuous material around the approved aperture, never a
// rectangular fill. Keep the sampled matte wherever the evidence is weak.
export function recoverRails(alpha: Uint8Array, source: Uint8Array, size: Dimensions, crop: Region, opening: Region) {
  const { width, height } = crop;
  const left = opening.x - crop.x, right = left + opening.width;
  const top = opening.y - crop.y, bottom = top + opening.height;
  const bin = (x: number, y: number) => {
    const i = ((crop.y + y) * size.width + crop.x + x) * 4;
    return (source[i]! >> 5) * 64 + (source[i + 1]! >> 5) * 8 + (source[i + 2]! >> 5);
  };
  // Compare each coarse color's frequency on the surround and in known
  // scenery. A few matching pixels outside the crop need not veto a rail.
  const background = new Uint32Array(512);
  const surround = new Uint32Array(512);
  const supported = new Uint8Array(512);
  let context = 0;
  const pad = Math.ceil(Math.min(width, height) / 16);
  for (let y = Math.max(-crop.y, -pad); y < Math.min(size.height - crop.y, height + pad); y++) {
    for (let x = Math.max(-crop.x, -pad); x < Math.min(size.width - crop.x, width + pad); x++) {
      if (x < 0 || x >= width || y < 0 || y >= height
        || (x >= left + opening.width / 4 && x < right - opening.width / 4
          && y >= top + opening.height / 4 && y < bottom - opening.height / 4)) {
        const key = bin(x, y);
        background[key] = background[key]! + 1;
        context++;
      } else if (x < left || x >= right || y < top || y >= bottom) {
        const key = bin(x, y);
        surround[key] = surround[key]! + 1;
        if (alpha[y * width + x]! >= 128) supported[key] = 1;
      }
    }
  }
  if (!context) return 0;
  const area = alpha.length - opening.width * opening.height;
  // Allow neighboring shades of the segmented ornament, without growing
  // into a differently colored wall panel that happens to touch it.
  const palette = new Uint8Array(512);
  for (let key = 0; key < palette.length; key++) {
    if (surround[key]! * context <= 4 * background[key]! * area) continue;
    for (let seed = 0; seed < supported.length; seed++) {
      if (!supported[seed]) continue;
      const dr = (key >> 6) - (seed >> 6);
      const dg = ((key >> 3) & 7) - ((seed >> 3) & 7);
      const db = (key & 7) - (seed & 7);
      if (dr * dr + dg * dg + db * db <= 9) {
        palette[key] = 1;
        break;
      }
    }
  }
  const material = new Uint8Array(alpha.length);
  for (let i = 0; i < alpha.length; i++) {
    const x = i % width, y = Math.floor(i / width);
    if (x >= left && x < right && y >= top && y < bottom) continue;
    material[i] = palette[bin(x, y)]!;
  }

  // A component must run along the opening and continue a confident
  // segment. Geometry alone cannot distinguish a panel from a real rail.
  const queue = new Int32Array(alpha.length);
  let restored = 0;
  for (let start = 0; start < alpha.length; start++) {
    if (!material[start]) continue;
    let count = 0, seeds = 0;
    let minX = width, maxX = -1, minY = height, maxY = -1;
    function visit(i: number) {
      if (!material[i]) return;
      material[i] = 0;
      queue[count++] = i;
    }
    visit(start);
    for (let head = 0; head < count; head++) {
      const i = queue[head]!;
      const x = i % width, y = Math.floor(i / width);
      if (alpha[i]! >= 128) seeds++;
      if (x >= left && x < right) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
      }
      if (y >= top && y < bottom) {
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      if (x > 0) visit(i - 1);
      if (x + 1 < width) visit(i + 1);
      if (y > 0) visit(i - width);
      if (y + 1 < height) visit(i + width);
    }
    const across = maxX - minX + 1 >= opening.width * 0.65;
    const down = maxY - minY + 1 >= opening.height * 0.65;
    if (seeds < 3 || !(across || down)) continue;
    for (let j = 0; j < count; j++) {
      const i = queue[j]!;
      if (alpha[i]! < 8) {
        alpha[i] = 255;
        restored++;
      }
    }
  }
  return restored;
}
