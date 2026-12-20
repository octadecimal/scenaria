import { z } from 'zod';

export const Id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/);
export type Id = z.infer<typeof Id>;

export const Point = z.strictObject({ x: z.number(), y: z.number() });
export type Point = z.infer<typeof Point>;

export const Dimensions = z.strictObject({ width: z.int().positive(), height: z.int().positive() });
export type Dimensions = z.infer<typeof Dimensions>;

export const Region = Dimensions.extend({ x: z.int().nonnegative(), y: z.int().nonnegative() });
export type Region = z.infer<typeof Region>;

export function contains(size: Dimensions, region: Region): boolean {
  return region.x + region.width <= size.width && region.y + region.height <= size.height;
}

// Source pixels -> output pixels: subtract the region origin, then scale
// by output size / region size on each axis.
export const CropTransform = z.strictObject({
  source: Dimensions,
  region: Region,
  output: Dimensions,
}).refine(crop => contains(crop.source, crop.region), 'Crop exceeds source dimensions');
export type CropTransform = z.infer<typeof CropTransform>;

export const Grid = z.strictObject({
  opening: Region,
  columns: z.int().positive(),
  rows: z.int().positive(),
  symbols: z.array(Id), // row major
}).refine(grid => grid.symbols.length === grid.columns * grid.rows, 'Expected one symbol per cell');
export type Grid = z.infer<typeof Grid>;

export const Transform = z.strictObject({
  position: Point,
  scaleX: z.number().positive(),
  scaleY: z.number().positive(),
  rotation: z.number(), // radians
});
export type Transform = z.infer<typeof Transform>;
