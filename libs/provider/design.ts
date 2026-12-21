import { isDeepStrictEqual as equal } from 'node:util';
import { Id, Region, type Workflow } from '../contracts/index.ts';
import type { PriorMask } from './masks.ts';
import { lookupLayer, ProviderError, segmenter } from './workflows.ts';
import { z } from 'zod';

export const designReferenceSaturation = 1;

export function designPrompt(prompt: string) {
  return prompt + '\nShow one complete isolated object on a plain neutral background. ' +
    'Make the requested details distinct and clearly visible. Keep the reference viewing angle, tilt, ' +
    'relative size and full base at the same ground contact unless the request changes them.';
}

export function isDesignProcessing(processing: string | undefined) {
  return processing === 'design-v2' || processing === 'design-control-v1' || processing === 'design-kontext-v1';
}

export function renderSize({ width, height }: { width: number; height: number }, longSide: number) {
  const scale = longSide / Math.max(width, height);
  const side = (pixels: number) => 16 * Math.max(1, Math.round(pixels * scale / 16));
  return { width: side(width), height: side(height) };
}

function designEvidence(evidence: unknown, processing: string, model: string, prompt: string, maskId: string) {
  const common = z.object({
    processing: z.literal(processing),
    settings: z.object({ referenceMaskId: z.literal(maskId), positivePrompt: z.literal(designPrompt(prompt)),
      referenceSaturation: z.literal(designReferenceSaturation), backdrop: z.union([z.literal(64), z.literal(192)]),
      restoredSupportPixels: z.int().nonnegative() }),
  }).safeParse(evidence);
  if (!common.success) return;
  const design = z.object({
    seed: z.int().nonnegative(),
    model: z.literal(model).optional(), segmenter: z.literal(segmenter),
    operation: z.object({ kind: z.literal('regenerate'), region: Region, prompt: z.literal(prompt) }),
    render: z.unknown(), settings: z.unknown(),
  }).safeParse(evidence);
  if (design.success && equal(design.data.render, renderSize(design.data.operation.region, 768))) {
    return { settings: design.data.settings, common: common.data.settings };
  }
}

export function matchesDesign(evidence: unknown, workflow: Workflow, prompt: string, maskId: string) {
  const entry = lookupLayer(workflow);
  if (!entry || !isDesignProcessing(entry.processing)) return false;
  const result = designEvidence(evidence, entry.processing, entry.model, prompt, maskId);
  return !!result && equal(result.settings, { ...entry.settings, ...result.common });
}

// An explicit upgrade can reuse the saved reference after the graph retires.
// Check the archived evidence without assuming the latest sampler settings
// also applied to the retired graph. Never use this for publication.
export function matchesRetiredTrial(evidence: unknown, family: string, processing: string, model: string,
  prompt: string, maskId: string) {
  const result = designEvidence(evidence, processing, model, prompt, maskId);
  if (!result) return false;
  const sampling = z.object({
    steps: z.int().positive(), guidance: z.number(), cfg: z.number(), denoise: z.number().min(0).max(1),
    sampler: z.string().min(1), scheduler: z.string().min(1), checkpoint: z.string().min(1),
  });
  if (family === 'flux-control' && processing === 'design-control-v1') {
    return sampling.extend({ checkpoint: z.literal(model), controlNet: z.string().min(1),
      lowThreshold: z.number(), highThreshold: z.number(), strength: z.number(),
      startPercent: z.number(), endPercent: z.number() }).safeParse(result.settings).success;
  }
  return family === 'flux-kontext' && processing === 'design-kontext-v1'
    && sampling.extend({ unet: z.literal(model), weightDtype: z.string().min(1) }).safeParse(result.settings).success;
}

// Composite at the registered coordinates before filtering. Even one resize
// of the raw crop can leak scenery into the model's view of the silhouette.
export function designGuide(original: Uint8Array, sourceId: string, region: Region, prior?: PriorMask) {
  if (!prior || prior.sourceId !== sourceId || !Id.safeParse(prior.maskId).success || !equal(prior.region, region)
    || !(prior.alpha instanceof Uint8Array) || prior.alpha.length !== region.width * region.height) {
    throw new ProviderError('failed', 'Expected a registered design mask');
  }
  const { alpha } = prior;
  let weight = 0, light = 0;
  for (let i = 0; i < alpha.length; i++) {
    const offset = 4 * i;
    weight += alpha[i]!;
    light += alpha[i]! * (0.2126 * original[offset]! + 0.7152 * original[offset + 1]! + 0.0722 * original[offset + 2]!);
  }
  if (!weight) throw new ProviderError('failed', 'Empty design mask');
  const backdrop = light / weight < 128 ? 192 : 64;
  const pixels = new Uint8Array(original);
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i]! / 255;
    for (let c = 0; c < 3; c++) {
      const offset = i * 4 + c;
      pixels[offset] = Math.round(original[offset]! * a + backdrop * (1 - a));
    }
  }
  return { pixels, backdrop, referenceMaskId: prior.maskId };
}
