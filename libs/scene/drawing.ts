import { provisionalSymbols, symbolSize } from './symbols.ts';
import {
  BuiltScene, Grid, type Element, type Placement, type Point, type Dimensions,
  type CropTransform, type Region,
} from '../contracts/index.ts';

export type Matrix = { a: number; b: number; c: number; d: number; tx: number; ty: number };
export type Sprite = {
  elementId: string;
  kind: Exclude<Element['kind'], 'group' | 'prop'>;
  imageId: string;
  size: Dimensions;
  transform: Matrix;
  opacity: number;
  tint: string;
};
type Node = { world: Matrix; opacity: number; visible: boolean };

export function transformPoint(m: Matrix, { x, y }: Point): Point {
  return { x: m.a * x + m.c * y + m.tx, y: m.b * x + m.d * y + m.ty };
}

function translation(tx: number, ty: number): Matrix {
  return { a: 1, b: 0, c: 0, d: 1, tx, ty };
}

export function gridCells(input: Grid) {
  const { opening, columns, rows, symbols } = Grid.parse(input);
  const x = (i: number) => opening.x + i * opening.width / columns;
  const y = (i: number) => opening.y + i * opening.height / rows;
  return symbols.map((symbol, i) => {
    if (!provisionalSymbols.includes(symbol)) throw new RangeError('Unknown provisional symbol ' + symbol);
    const col = i % columns;
    const row = Math.floor(i / columns);
    return { symbol, x: x(col), y: y(row), width: x(col + 1) - x(col), height: y(row + 1) - y(row) };
  });
}

function multiply(p: Matrix, m: Matrix): Matrix {
  return {
    a: p.a * m.a + p.c * m.b, b: p.b * m.a + p.d * m.b,
    c: p.a * m.c + p.c * m.d, d: p.b * m.c + p.d * m.d,
    tx: p.a * m.tx + p.c * m.ty + p.tx, ty: p.b * m.tx + p.d * m.ty + p.ty,
  };
}

function inherit(parent: Node, placement: Placement): Node {
  const { position, rotation, scaleX, scaleY } = placement;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const world = multiply(parent.world, {
    a: cos * scaleX, b: sin * scaleX, c: -sin * scaleY, d: cos * scaleY,
    tx: position.x, ty: position.y,
  });
  return { world, visible: parent.visible && placement.visible, opacity: parent.opacity * placement.opacity };
}

// The concept overlay uses identity. Runtime cells receive the transform from
// rest scene coordinates to their current pose, including the reels' ancestors.
export function gridSprites(grid: Grid, elementId: string, transform = translation(0, 0), opacity = 1): Sprite[] {
  return gridCells(grid).map(cell => ({
    elementId, kind: 'reels', imageId: cell.symbol, size: symbolSize,
    transform: multiply(transform, {
      a: cell.width / symbolSize.width, d: cell.height / symbolSize.height,
      b: 0, c: 0, tx: cell.x, ty: cell.y,
    }),
    opacity, tint: '#ffffff',
  }));
}

// World matrices map anchor-local coordinates. Sprite matrices map actual
// cropped pixels, so renderers never need to reapply a pivot or safe area.
export function drawScene(input: BuiltScene) {
  const { hierarchy, layouts, variants, grid } = BuiltScene.parse(input);
  const { placements, safeArea } = layouts.landscape;
  const elements = new Map(hierarchy.elements.map(e => [e.id, e]));
  const artwork = new Map(variants.map(v => [v.id, v]));
  const nodes = new Map<string, Node>();
  const sprites: Sprite[] = [];
  const root = { world: translation(safeArea.x, safeArea.y), opacity: 1, visible: true };
  type Item = { id: string; parent: Node; prop?: Extract<Element, { kind: 'prop' }> };
  // Popping the frontmost-first lists draws the backmost subtree first.
  const pending: Item[] = hierarchy.roots.map(id => ({ id, parent: root }));
  while (pending.length) {
    const { id, parent, prop } = pending.pop()!;
    const element = elements.get(id)!;
    const node = inherit(parent, placements[id]!);
    nodes.set(id, node);
    const { visible, world, opacity } = node;
    if ('children' in element) {
      for (const child of element.children) {
        pending.push(element.kind === 'prop' ? { id: child, parent: node, prop: element } : { id: child, parent: node });
      }
      continue;
    }
    if (!visible) continue;
    if (element.kind === 'reels') {
      const relative = multiply(world, translation(-safeArea.x, -safeArea.y));
      for (const sprite of gridSprites(grid, id, relative, opacity)) sprites.push(sprite);
      continue;
    }
    const owner = 'variantId' in element ? element : prop!;
    const variant = artwork.get(owner.variantId)!;
    const pivot = owner.pivots && Object.hasOwn(owner.pivots, variant.id) ? owner.pivots[variant.id]! : variant.pivot;
    // Artwork and its masks share output pixels. Convert offsets from the
    // pivot to source-region units before applying any local placement.
    const { region, output } = variant.crop;
    const sx = region.width / output.width;
    const sy = region.height / output.height;
    sprites.push({
      elementId: id, kind: element.kind, size: output, opacity,
      imageId: 'tint' in element ? variant.effects![element.kind] : variant.id,
      transform: multiply(world, { a: sx, b: 0, c: 0, d: sy, tx: -pivot.x * sx, ty: -pivot.y * sy }),
      tint: 'tint' in element ? element.tint : '#ffffff',
    });
  }
  return { nodes, sprites };
}

// Bottom edge of the last qualifying scanline, centered between its extremes.
function contactEdge({ width, height }: Dimensions, rgba: Uint8Array, minAlpha: number) {
  for (let y = height - 1; y >= 0; y--) {
    let left = width;
    let right = -1;
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3]! >= minAlpha) {
        left = Math.min(left, x);
        right = x;
      }
    }
    if (right >= 0) return { x: (left + right + 1) / 2, y: y + 1 };
  }
}

export function propPivot(size: Dimensions, rgba: Uint8Array): Point {
  if (rgba.length !== size.width * size.height * 4) throw new RangeError('Expected an RGBA cutout');
  // Match assessment and shadow placement when there is a solid silhouette.
  // Otherwise measure coverage relative to the strongest translucent pixel.
  let peak = 0;
  for (let i = rgba.length - 1; i >= 0 && peak < 128; i -= 4) peak = Math.max(peak, rgba[i]!);
  const pivot = peak && contactEdge(size, rgba, peak >= 128 ? 128 : Math.ceil(peak / 2));
  if (pivot) return pivot;
  throw new RangeError('No contact edge in a transparent cutout');
}

// The measured opening and the crop region are in the same source space.
export function framePivot({ region, output }: CropTransform, opening: Region): Point {
  return {
    x: (opening.x + opening.width / 2 - region.x) * output.width / region.width,
    y: (opening.y + opening.height / 2 - region.y) * output.height / region.height,
  };
}
