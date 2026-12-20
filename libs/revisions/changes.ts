import { isDeepStrictEqual as equal } from 'node:util';
import type { BuiltScene } from '../contracts/index.ts';
import { SceneConflict, type Edit, type EditCommand } from '../scene/index.ts';

export type Change = Pick<EditCommand, 'target' | 'edit' | 'expected'>;

// Only commands with disjoint effects may cross an intervening edit.
// Check each intervening command, even when later edits cancelled it out.
export function independent(scene: BuiltScene, a: Change, b: Change) {
  const structural = (edit: Edit) => edit.type === 'SetLock' || edit.type === 'ReorderElement';
  if (structural(a.edit) || structural(b.edit)) return false;
  if (a.target === b.target) {
    if (a.edit.type === 'ResizeElement' && b.edit.type === 'ResizeElement') {
      return !(a.edit.scaleX !== undefined && b.edit.scaleX !== undefined)
        && !(a.edit.scaleY !== undefined && b.edit.scaleY !== undefined);
    }
    if (a.edit.type === 'AdjustEffect' && b.edit.type === 'AdjustEffect') {
      return !(a.edit.tint !== undefined && b.edit.tint !== undefined)
        && !(a.edit.opacity !== undefined && b.edit.opacity !== undefined);
    }
    const binding = (edit: Edit) => edit.type === 'SelectVariant' || edit.type === 'SetPivot';
    return a.edit.type !== b.edit.type && !(binding(a.edit) && binding(b.edit));
  }
  const parents = new Map<string, string>();
  for (const e of scene.hierarchy.elements) {
    if ('children' in e) for (const child of e.children) parents.set(child, e.id);
  }
  function ancestor(id: string, child: string) {
    for (let p = parents.get(child); p; p = parents.get(p)) if (p === id) return true;
    return false;
  }
  return !ancestor(a.target, b.target) && !ancestor(b.target, a.target);
}

function incompatible(): never {
  throw new SceneConflict('This revision has a different scene structure');
}

// Produce the same plan for comparison and restore. No document replacement:
// applyEdit checks each current lock before the repository publishes anything.
export function changesBetween(current: BuiltScene, target: BuiltScene): Change[] {
  const changes: Change[] = [];
  const locks: Change[] = [];
  const before = current.layouts.landscape;
  const after = target.layouts.landscape;
  const elements = new Map(current.hierarchy.elements.map(e => [e.id, e]));
  if (!equal(current.grid, target.grid) || !equal(before.size, after.size)
    || !equal(before.safeArea, after.safeArea) || elements.size !== target.hierarchy.elements.length
    || target.variants.some(v => !current.variants.some(candidate => equal(candidate, v)))) incompatible();

  function order(from: string[], to: string[]) {
    if (!equal(from.toSorted(), to.toSorted())) incompatible();
    const moved = from.find((id, i) => id !== to[i]);
    if (moved) changes.push({ target: moved, edit: { type: 'ReorderElement', siblings: to } });
  }
  order(current.hierarchy.roots, target.hierarchy.roots);
  for (const next of target.hierarchy.elements) {
    const id = next.id;
    const old = elements.get(id);
    if (!old || old.kind !== next.kind || old.name !== next.name) incompatible();
    const add = (edit: Edit) => changes.push({ target: id, edit });
    if ('children' in old && 'children' in next) order(old.children, next.children);
    const a = before.placements[id]!;
    const b = after.placements[id]!;
    if (a.rotation !== b.rotation) incompatible();
    if (!equal(a.position, b.position)) add({ type: 'MoveElement', position: b.position });
    if (a.scaleX !== b.scaleX || a.scaleY !== b.scaleY) {
      add({ type: 'ResizeElement', scaleX: b.scaleX, scaleY: b.scaleY });
    }
    if (a.visible !== b.visible) add({ type: 'SetVisibility', visible: b.visible });
    if ('tint' in old && 'tint' in next) {
      if (old.tint !== next.tint) add({ type: 'AdjustEffect', tint: next.tint });
      if (a.opacity !== b.opacity) add({ type: 'AdjustEffect', opacity: b.opacity });
    } else if (a.opacity !== b.opacity) incompatible();
    if ('variantId' in old && 'variantId' in next) {
      if (old.assetId !== next.assetId) incompatible();
      // Guard inactive registrations so restoring a pivot never selects art.
      for (const variantId of new Set([...Object.keys(old.pivots ?? {}), ...Object.keys(next.pivots ?? {})])) {
        const previous = old.pivots && Object.hasOwn(old.pivots, variantId) ? old.pivots[variantId]! : null;
        const pivot = next.pivots && Object.hasOwn(next.pivots, variantId) ? next.pivots[variantId]! : null;
        if (!equal(previous, pivot)) {
          changes.push({ target: id, edit: { type: 'SetPivot', variantId, pivot },
            expected: { type: 'SetPivot', variantId, pivot: previous } });
        }
      }
      if (old.variantId !== next.variantId) add({ type: 'SelectVariant', variantId: next.variantId });
    }
    // Never unlock an element in order to apply a previously blocked edit.
    if (old.lock !== next.lock) locks.push({ target: id, edit: { type: 'SetLock', lock: next.lock ?? null } });
  }
  return [...changes, ...locks];
}
