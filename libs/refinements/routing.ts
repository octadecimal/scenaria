import { colorTarget, colorWorkflow } from './color.ts';

export const materialWorkflow = { id: 'flux-control', version: 'v1' } as const;
export const defaultWorkflow = { id: 'flux-variant', version: 'v4' } as const;

export type DefaultRouteReason = 'pattern' | 'structural' | 'figure' | 'unclassified';

export type RefinementRoute =
  | { kind: 'color'; hex: string; method: 'Offline color'; workflow: typeof colorWorkflow }
  | { kind: 'material'; method: 'Structure Control'; workflow: typeof materialWorkflow }
  | { kind: 'default'; method: 'Standard variant'; workflow: typeof defaultWorkflow; reason: DefaultRouteReason };

const figurePrompt = /\b(?:gown|dress|robe|cloak|tunic|cape|coat|jacket|shirt|blouse|skirt|pants|trousers|garment|outfit|costume|clothing|cloth|sleeves?|collar|bodice|hair|face|eyes|skin|hands?|pose|posture|figure|character|sorceress|person|woman|man|knight|wizard|girl|boy)\b/;
const figureName = /\b(?:figure|character|sorceress|person|woman|man|knight|wizard|hero|heroine)\b/;
const structuralPrompt = /\b(?:add|adding|attach|remove|removing|delete|replace|replacing|swap|flip|mirror|rotate|reorient|tilt|taller|shorter|wider|narrower|bigger|smaller|larger|resize|reshape|ornate|finial|handle|wings?|horns?|spires?|spikes?|flames?|fire|smoke|flowers?|vines?|moss|ivy|grow|sprout)\b/;
const patternPrompt = /\b(?:stripe[ds]?|striping|band(?:ed|s)?|checker(?:ed|board)?|plaid|tartan|polka\s*dots?|dotted|spotted|chevron|herringbone|paisley|damask|floral|pattern(?:ed|s)?|motif|zig-?zag|swirls?|spirals?|alternating)\b/;
const materialPrompt = /\b(?:bronze|brass|copper|iron|steel|silver|gold(?:en)?|pewter|chrome|tin|titanium|alumin(?:i)?um|metallic|metal|patina(?:ted)?|verdigris|oxidiz(?:ed|ing)|oxidis(?:ed|ing)|rust(?:ed|y)?|tarnished|gilded|forged|stone|marble|granite|sandstone|limestone|slate|obsidian|jade|alabaster|basalt|quartz|terracotta|clay|ceramic|porcelain|ivory|bone|concrete|brick|stucco|plaster|veined|travertine|onyx|soapstone|wood(?:en)?|oak|walnut|mahogany|driftwood|bamboo|bark|leather|suede|parchment|woven|wicker|rattan|glass|crystal|enamel(?:ed)?|lacquer(?:ed)?|polished|brushed|weathered|aged|burnished|hammered)\b/;

function normalize(text: string) {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Classify a prop refinement prompt according to D41:
 * 1. Exact whole-prop color -> offline guided-color/v1.
 * 2. Figure/garment, structural, and rigid surface pattern requests -> flux-variant/v4.
 * 3. Material surface changes -> local Structure Control (flux-control/v1).
 * 4. Unclassified requests -> flux-variant/v4.
 */
export function classifyRefinement(prompt: string, elementName: string): RefinementRoute {
  const hex = colorTarget(prompt, elementName);
  if (hex) return { kind: 'color', hex, method: 'Offline color', workflow: colorWorkflow };
  const text = normalize(prompt);
  const label = normalize(elementName);
  if (figurePrompt.test(text) || figureName.test(label)) {
    return { kind: 'default', method: 'Standard variant', workflow: defaultWorkflow, reason: 'figure' };
  }
  if (structuralPrompt.test(text)) {
    return { kind: 'default', method: 'Standard variant', workflow: defaultWorkflow, reason: 'structural' };
  }
  if (patternPrompt.test(text)) {
    return { kind: 'default', method: 'Standard variant', workflow: defaultWorkflow, reason: 'pattern' };
  }
  if (materialPrompt.test(text)) {
    return { kind: 'material', method: 'Structure Control', workflow: materialWorkflow };
  }
  return { kind: 'default', method: 'Standard variant', workflow: defaultWorkflow, reason: 'unclassified' };
}

export type RouteTarget = {
  maskId?: string | undefined;
  effects?: unknown;
  crop: {
    region: { width: number; height: number };
    output: { width: number; height: number };
  };
};

/**
 * Resolve the actual workflow that will run for a prop refinement given
 * the selected variant's registration and whether local material routing is active.
 */
export function planRefinementRoute(
  prompt: string,
  elementName: string,
  target: RouteTarget,
  localMaterialRouting: boolean,
): RefinementRoute {
  const route = classifyRefinement(prompt, elementName);
  if (route.kind === 'color') {
    const canColor = !!target.maskId && !!target.effects
      && target.crop.region.width === target.crop.output.width
      && target.crop.region.height === target.crop.output.height;
    return canColor ? route : { kind: 'default', method: 'Standard variant', workflow: defaultWorkflow, reason: 'unclassified' };
  }
  if (route.kind === 'material') {
    const canControl = localMaterialRouting && !!target.maskId && !!target.effects;
    return canControl ? route : { kind: 'default', method: 'Standard variant', workflow: defaultWorkflow, reason: 'unclassified' };
  }
  return route;
}

export function workflowMethodLabel(workflowId: string): string {
  switch (workflowId) {
    case 'flux-control': return 'Structure Control';
    case 'flux-kontext': return 'Kontext';
    case 'guided-color': return 'Offline color';
    default: return 'Standard variant';
  }
}
