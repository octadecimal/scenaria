import { Region, type Dimensions } from '../contracts/index.ts';

// A grid opening is a placement approval, not proof that the painting
// behind the reels is empty. Keep well inside the rim, then look for
// vertical contours (including curved symbol sides) and horizontal rails.
// A single horizon is not a rail. Never inspect pixels covered by props.
export function clearInterior(source: Uint8Array, size: Dimensions, regions: Region[], opening: Region) {
  const [frame, ...props] = regions;
  if (!frame || !Region.safeParse(opening).success || opening.x < frame.x || opening.y < frame.y
    || opening.x + opening.width > frame.x + frame.width
    || opening.y + opening.height > frame.y + frame.height) return;
  const inset = Math.max(8, Math.ceil(Math.min(opening.width, opening.height) / 7));
  const x = opening.x + inset, y = opening.y + inset;
  const width = opening.width - 2 * inset, height = opening.height - 2 * inset;
  if (width < 16 || height < 16) return;
  const covered = new Uint8Array(size.width * size.height);
  for (const p of props) {
    for (let row = p.y; row < p.y + p.height; row++) {
      const start = row * size.width + p.x;
      covered.fill(1, start, start + p.width);
    }
  }
  function contrast(a: number, b: number) {
    for (let c = 0; c < 3; c++) {
      if (Math.abs(source[a * 4 + c]! - source[b * 4 + c]!) >= 48) return true;
    }
    return false;
  }
  let previous = new Uint8Array(width), current = new Uint8Array(width);
  let available = 0, lastStep = -1, lastSharp = -1;
  for (let row = y; row < y + height; row++) {
    let across = 0, tested = 0, sharp = 0;
    current.fill(0);
    for (let col = 0; col < width; col++) {
      const i = row * size.width + x + col;
      if (covered[i]) continue;
      available++;
      if ((col && !covered[i - 1] && contrast(i, i - 1))
        || (col >= 4 && !covered[i - 4] && contrast(i, i - 4))) {
        current[col] = 1 + Math.max(previous[col - 1]!, previous[col]!, previous[col + 1] ?? 0);
        if (current[col]! >= 6) return;
      }
      if (row >= y + 4 && !covered[i - 4 * size.width]) {
        tested++;
        if (contrast(i, i - 4 * size.width)) across++;
      }
      if (row > y && !covered[i - size.width] && contrast(i, i - size.width)) sharp++;
    }
    // A narrow rail can merge into one band in the four-pixel check.
    if (sharp >= width / 2) {
      if (lastSharp >= 0 && row - lastSharp > 1) return;
      lastSharp = row;
    }
    if (tested >= 8 && across >= tested / 2) {
      if (lastStep >= 0 && row - lastStep > 1) return;
      lastStep = row;
    }
    [previous, current] = [current, previous];
  }
  if (available >= width * height / 2) return { x, y, width, height };
}

// Split only the working mask. Saved operations and inspection indices
// still refer to the frame and original prop rectangles in their order.
export function aroundInterior([frame, ...props]: Region[], keep: Region) {
  const { x, y, width, height } = frame!;
  const right = keep.x + keep.width, bottom = keep.y + keep.height;
  return [
    { x, y, width, height: keep.y - y },
    { x, y: bottom, width, height: y + height - bottom },
    { x, y: keep.y, width: keep.x - x, height: keep.height },
    { x: right, y: keep.y, width: x + width - right, height: keep.height },
    ...props,
  ];
}
