import { z } from 'zod';
import { contains, CropTransform, Dimensions, Grid, GridPlacement, Id, Point, Region, Transform } from './geometry.ts';

export const SceneIdentity = z.strictObject({ projectId: Id, sceneId: Id });
export type SceneIdentity = z.infer<typeof SceneIdentity>;

const named = { id: Id, name: z.string().trim().min(1) };
const children = z.array(Id).min(1);
const group = z.strictObject({ ...named, kind: z.literal('group'), children });
const reels = z.strictObject({ ...named, kind: z.literal('reels') });

type TreeNode = { id: string; kind: string; children?: string[] };

// Walk from the ordered roots. A second visit means a cycle or a second
// parent. Checking coverage also catches cycles disconnected from every root.
function validTree({ roots, elements }: { roots: string[]; elements: TreeNode[] }): boolean {
  const nodes = new Map(elements.map(node => [node.id, node]));
  if (nodes.size !== elements.length) return false;
  const pending = [...roots];
  const visited = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    const node = nodes.get(id);
    if (!node || visited.has(id)) return false;
    visited.add(id);
    for (const child of node.children ?? []) pending.push(child);
  }
  return visited.size === elements.length
    && ['background', 'frame', 'reels'].every(kind => elements.filter(e => e.kind === kind).length === 1)
    && elements.some(e => e.kind === 'prop');
}

export const ApprovedBreakdown = SceneIdentity.extend({
  approvalId: Id,
  planRevision: z.int().positive(),
  conceptId: Id,
  source: Dimensions,
  grid: GridPlacement,
  roots: children,
  elements: z.array(z.discriminatedUnion('kind', [
    group, reels,
    z.strictObject({ ...named, kind: z.enum(['background', 'frame', 'prop']), region: Region }),
  ])),
}).refine(validTree, 'Expected one ordered tree with background, frame, reels and props')
  .refine(plan => contains(plan.source, plan.grid.opening)
    && plan.elements.every(e => !('region' in e) || contains(plan.source, e.region)),
  'Opening and subjects must fit the approved concept');
export type ApprovedBreakdown = z.infer<typeof ApprovedBreakdown>;

export const VariantRef = z.strictObject({
  id: Id,
  assetId: Id,
  sourceId: Id,
  crop: CropTransform,
  pivot: Point,
  maskId: Id.optional(),
  // Registered to the same output rectangle as the artwork.
  effects: z.strictObject({ shadow: Id, glow: Id }).optional(),
});
export type VariantRef = z.infer<typeof VariantRef>;

export const Lock = z.enum(['layout', 'artwork', 'all']);
const instance = { ...named, lock: Lock.optional() };
const binding = { assetId: Id, variantId: Id, pivots: z.record(Id, Point).optional() };
export const Element = z.discriminatedUnion('kind', [
  group.extend(instance), reels.extend(instance),
  z.strictObject({ ...instance, kind: z.enum(['background', 'frame']), ...binding }),
  z.strictObject({ ...instance, kind: z.literal('prop'), ...binding, children }),
  z.strictObject({ ...instance, kind: z.literal('artwork') }),
  z.strictObject({ ...instance, kind: z.enum(['shadow', 'glow']), tint: z.string().regex(/^#[\da-fA-F]{6}$/) }),
]);
export type Element = z.infer<typeof Element>;

export const Hierarchy = z.strictObject({ roots: children, elements: z.array(Element) })
  .refine(validTree, 'Invalid hierarchy, references or required roles')
  .refine(({ elements }) => {
    const kinds = new Map(elements.map(e => [e.id, e.kind]));
    const spriteKinds = ['artwork', 'glow', 'shadow'];
    const sprites = elements.filter(e => spriteKinds.includes(e.kind));
    const props = elements.filter(e => e.kind === 'prop');
    return sprites.length === props.length * spriteKinds.length && props.every(prop => {
      const actual = prop.children.map(id => kinds.get(id));
      return actual.length === spriteKinds.length && spriteKinds.every(kind => actual.some(k => k === kind));
    });
  }, 'Each prop must own one artwork, glow and shadow sprite');
export type Hierarchy = z.infer<typeof Hierarchy>;

export const Placement = Transform.extend({
  visible: z.boolean(),
  opacity: z.number().min(0).max(1),
});
export type Placement = z.infer<typeof Placement>;

export const Layout = z.strictObject({
  size: Dimensions,
  safeArea: Region,
  placements: z.record(Id, Placement),
}).refine(layout => contains(layout.size, layout.safeArea), 'Safe area exceeds layout');
export type Layout = z.infer<typeof Layout>;

export const UnbuiltScene = SceneIdentity.extend({ state: z.literal('unbuilt') });
export type UnbuiltScene = z.infer<typeof UnbuiltScene>;

export const BuiltScene = SceneIdentity.extend({
  state: z.literal('built'),
  schemaVersion: z.literal(1),
  revisionId: Id,
  hierarchy: Hierarchy,
  layouts: z.strictObject({ landscape: Layout }),
  grid: Grid,
  variants: z.array(VariantRef).refine(variants => {
    const sizes = new Map<string, Dimensions>();
    for (const { sourceId, crop: { source } } of variants) {
      const known = sizes.get(sourceId);
      if (known && (known.width !== source.width || known.height !== source.height)) return false;
      sizes.set(sourceId, source);
    }
    return true;
  }, 'Variants of the same source must agree on its dimensions'),
}).refine(({ grid, layouts }) => contains(layouts.landscape.size, grid.opening), 'Opening exceeds layout')
  .refine(({ hierarchy, layouts }) => {
    const { placements } = layouts.landscape;
    return Object.keys(placements).length === hierarchy.elements.length
      && hierarchy.elements.every(e => Object.hasOwn(placements, e.id));
  }, 'Expected one placement for each element')
  .refine(({ hierarchy, variants }) => {
    const byId = new Map(variants.map(v => [v.id, v]));
    const assets = new Set<string>();
    const props = new Set<string>();
    for (const e of hierarchy.elements) {
      if (!('variantId' in e)) continue;
      if (byId.get(e.variantId)?.assetId !== e.assetId) return false;
      if (Object.keys(e.pivots ?? {}).some(id => byId.get(id)?.assetId !== e.assetId)) return false;
      assets.add(e.assetId);
      if (e.kind === 'prop') props.add(e.assetId);
    }
    return byId.size === variants.length && variants.every(v => assets.has(v.assetId)
      && (!props.has(v.assetId) || v.effects !== undefined));
  }, 'Invalid variant binding or missing effect masks');
export type BuiltScene = z.infer<typeof BuiltScene>;

export const SceneDocument = z.discriminatedUnion('state', [UnbuiltScene, BuiltScene]);
export type SceneDocument = z.infer<typeof SceneDocument>;
