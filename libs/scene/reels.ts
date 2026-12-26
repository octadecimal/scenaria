import type { Dimensions, Grid } from '../contracts/index.ts';
import { composite } from './composite.ts';
import { gridSprites, type Sprite } from './drawing.ts';
import { symbolSize } from './symbols.ts';

export type ReelEdge = { reel: number; side: 'above' | 'below' };

/**
 * Whether only the reel mask cuts the symbols, measured on the pixels the worker
 * would draw. `mask` holds one coverage value for each pixel of the picture. Pass
 * `sprites` to check another drawing of the same reels.
 */
export function checkReels({ grid, size, mask, offset = 0, sprites }: {
  grid: Grid; size: Dimensions; mask: Uint8Array; offset?: number; sprites?: readonly Sprite[];
}) {
  const { width, height } = size;
  if (mask.length !== width * height) throw new RangeError('Expected one mask value for each pixel');
  const { opening, columns, rows } = grid;
  const maskId = grid.maskId ?? 'reel-mask';
  const picture = new Uint8Array(mask.length * 4);
  for (const [i, value] of mask.entries()) picture.fill(value, i * 4, i * 4 + 3);
  // Draw each symbol as a solid tile. The gaps in its own artwork aren't gaps in the reel.
  const tile = ':tile';
  const solid = new Uint8Array(symbolSize.width * symbolSize.height * 4).fill(255);
  const tiles = (sprites ?? gridSprites({ ...grid, maskId }, size, 'reels', offset))
    .map((sprite): Sprite => ({ ...sprite, kind: 'frame', imageId: tile, opacity: 1 }));
  const drawn = composite(size, tiles, new Map([[tile, solid], [maskId, picture]]));

  let uncovered = 0;
  let outside = 0;
  const cell = opening.height / rows;
  const bottom = opening.y + opening.height;
  // How far each reel's mask reaches past its cells, and whether a symbol shows there.
  const edges = Array.from({ length: columns }, (_, reel) => (['above', 'below'] as const)
    .map(side => ({ reel, side, reach: 0, shown: false }))).flat();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const wanted = mask[i]!;
      const shown = drawn[i * 4 + 3]!;
      // One level apart is rounding at a soft edge.
      if (shown > wanted + 1 || (shown && !wanted)) outside++;
      const reel = Math.floor((x + 0.5 - opening.x) * columns / opening.width);
      if (reel < 0 || reel >= columns) continue;
      if (shown < wanted - 1) uncovered++;
      if (wanted < 128 || (y >= opening.y && y < bottom)) continue;
      const above = y < opening.y;
      const edge = edges[reel * 2 + (above ? 0 : 1)]!;
      edge.reach = Math.max(edge.reach, above ? opening.y - y : y + 1 - bottom);
      if (shown >= 128) edge.shown = true;
    }
  }
  const pick = (test: (edge: typeof edges[number]) => boolean): ReelEdge[] =>
    edges.filter(test).map(({ reel, side }) => ({ reel, side }));
  // Where the mask reaches past the cells but no symbol shows.
  const missing = pick(edge => edge.reach > 0 && !edge.shown);
  // Where it reaches so far that an extra whole symbol would show.
  const beyond = pick(edge => edge.reach >= cell);
  return { uncovered, outside, missing, beyond,
    passes: !uncovered && !outside && !missing.length, fits: !beyond.length };
}
