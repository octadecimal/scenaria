import { isDeepStrictEqual as equal } from 'node:util';
import { Id, type Region, type Workflow } from '../contracts/index.ts';
import type { PriorMask } from './masks.ts';
import { lookupLayer, ProviderError } from './workflows.ts';
import { z } from 'zod';

export function designPrompt(prompt: string) {
  return prompt + '\nShow one complete isolated object on a plain neutral background. ' +
    'Make the requested details distinct and clearly visible. Keep the reference viewing angle, tilt, ' +
    'relative size and full base at the same ground contact unless the request changes them.';
}

export function isDesignProcessing(processing: string | undefined) {
  return processing === 'design-v1' || processing === 'design-v2';
}

export function matchesDesign(evidence: unknown, workflow: Workflow, prompt: string, maskId: string) {
  const processing = lookupLayer(workflow)?.processing;
  if (!isDesignProcessing(processing)) return false;
  return z.object({
    processing: z.literal(processing),
    settings: z.object({ referenceMaskId: z.literal(maskId), positivePrompt: z.literal(designPrompt(prompt)),
      referenceSaturation: z.literal(0.25), backdrop: z.union([z.literal(64), z.literal(192)]),
      ...(processing === 'design-v2' ? { restoredSupportPixels: z.int().nonnegative() } : {}) }),
  }).safeParse(evidence).success;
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
