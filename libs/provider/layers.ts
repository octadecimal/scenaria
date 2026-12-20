import { randomInt } from 'node:crypto';
import sharp from 'sharp';
import { OperationInput, OperationResult, Region, contains, type Dimensions } from '../contracts/index.ts';
import { expandCrop, guidance, lighting, lightingClearance, punch, type PriorMask } from './masks.ts';
import { lookupLayer, ProviderError, segmenter, selectLayerWorkflow } from './workflows.ts';
import { recoverRails } from './rails.ts';
import { recoverMolding } from './molding.ts';
import { boundaryGuide, boundaryPlate } from './boundary-plate.ts';
import { lightingGuide } from './lighting-plate.ts';
import { clearInterior } from './plate-opening.ts';
import { designGuide, designPrompt, isDesignProcessing } from './design.ts';
import { registeredGuide, registeredPlate } from './registered-plate.ts';
import { repairFlatRegions, sceneryGuide } from './scenery.ts';
import { recoverSupport } from './support.ts';
import { registerFrame } from './frame-registration.ts';
import { validatePropSilhouette } from './prop-silhouette.ts';

type Layer = Exclude<OperationInput['operation'], { kind: 'concept' }>;
export type LayerResolver = (operation: Layer, signal: AbortSignal) => Promise<{
  source: Uint8Array;
  prior?: PriorMask;
  opening?: Region;
}>;

function reject(message: string): never {
  throw new ProviderError('failed', message);
}

export class InvalidLayerArtwork extends ProviderError {
  constructor() { super('failed', 'Missing or damaged layer artwork'); }
}

// Build a single removal mask. ComfyUI LoadImage treats transparent as selected.
function plateReference(source: Uint8Array, { width, height }: Dimensions, regions: Region[], clear: boolean) {
  const data = new Uint8Array(source);
  for (const r of regions) {
    for (let y = r.y; y < r.y + r.height; y++) {
      for (let x = r.x; x < r.x + r.width; x++) data[(y * width + x) * 4 + 3] = 0;
    }
  }
  // Interpolate across each missing span before full-frame image-to-image.
  // The reference supplies palette and horizon without conditioning on the props.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width;) {
      const start = x;
      while (x < width && !data[(y * width + x) * 4 + 3]) x++;
      if (start === x) { x++; continue; }
      const left = start ? start - 1 : x;
      const right = x === width ? left : x;
      for (let i = start; i < x; i++) {
        const t = left === right ? 0 : (i - left) / (right - left);
        const offset = (y * width + i) * 4;
        for (let c = 0; c < 3; c++) {
          data[offset + c] = left === width ? 128 : Math.round(
            source[(y * width + left) * 4 + c]! * (1 - t) + source[(y * width + right) * 4 + c]! * t);
        }
        if (clear) data[offset + 3] = 255;
      }
    }
  }
  return data;
}

export async function prepareLayer(raw: unknown, prefix: string, resolve: LayerResolver | undefined, signal: AbortSignal) {
  const parsed = OperationInput.safeParse(raw);
  if (!parsed.success || parsed.data.operation.kind === 'concept') reject('Invalid layer request');
  const { workflow, operation, requestId } = parsed.data;
  selectLayerWorkflow(operation.kind, workflow);
  const entry = lookupLayer(workflow);
  if (!entry) throw new ProviderError('unavailable', 'Recorded layer workflow unavailable');
  if (typeof resolve !== 'function') reject('Missing layer source resolver');
  const size = operation.dimensions;
  const { width, height } = size;
  if (width > 2048 || height > 2048 || width * height > 1_572_864
    || ('prompt' in operation && operation.prompt.length > 8192)
    || (operation.kind === 'inpaint' && (width % 16 || height % 16 || operation.regions.length > 64))
    || (operation.kind === 'refine' && operation.marks.reduce((n, m) => n + m.points.length, 0) > 16384)) {
    reject('Unsupported layer inputs');
  }
  let resolved: Awaited<ReturnType<LayerResolver>>;
  try {
    resolved = await resolve(structuredClone(operation), signal);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof InvalidLayerArtwork) throw error;
    if (error instanceof ProviderError && error.kind === 'failed') reject('Invalid layer source');
    throw new ProviderError('unavailable', 'Layer source unavailable');
  }
  const { source, opening, prior } = resolved;
  if (!(source instanceof Uint8Array) || source.length !== width * height * 4
    || source.some((v, i) => i % 4 === 3 && v !== 255)) reject('Expected an opaque source');
  signal.throwIfAborted();
  const seed = parsed.data.seed ?? randomInt(2 ** 32);
  const { model, settings, processing } = entry;
  const base = { requestId, workflow, provider: 'comfyui', model };
  const image = prefix + '.png';
  if (operation.kind === 'inpaint' && processing === 'scenery-v1') {
    const graph = entry.graph({ seed, dimensions: size, model, settings, prompt: operation.prompt }, prefix);
    return {
      workflow, graph, output: '8', size, upload: undefined,
      async finish(rgba: Uint8Array) {
        if (rgba.some((v, i) => i % 4 === 3 && v !== 255)) reject('Expected opaque scenery');
        return {
          result: OperationResult.parse({ ...base, dimensions: size, rgba }),
          provenance: { ...base, operation, seed, settings, processing },
          variant: undefined,
        };
      },
    };
  }
  if (operation.kind !== 'inpaint') {
    if (!('lighting' in entry)) reject('Expected cutout processing');
    const region = operation.kind === 'refine' ? expandCrop(operation, prior) : operation.region;
    const output = { width: region.width, height: region.height };
    if (opening && (!Region.safeParse(opening).success || opening.x < region.x || opening.y < region.y
      || !contains(output, { ...opening, x: opening.x - region.x, y: opening.y - region.y }))) {
      reject('Opening must fit inside the crop');
    }
    const crop = { source: size, region, output };
    const sampling = operation.kind === 'regenerate';
    const independent = processing === 'artwork-v1' || processing === 'artwork-v2';
    const design = isDesignProcessing(processing);
    if (design && (!sampling || opening)) reject('Expected a prop redesign');
    const original = independent ? undefined : await sharp(source, { raw: { ...size, channels: 4 } })
      .extract({ ...output, left: region.x, top: region.y }).raw().toBuffer();
    const guide = design ? designGuide(original!, operation.sourceId, region, prior) : undefined;
    const scale = (design || independent ? 768 : 512) / Math.max(output.width, output.height);
    const render = sampling ? {
      width: 16 * Math.max(1, Math.round(output.width * scale / 16)),
      height: 16 * Math.max(1, Math.round(output.height * scale / 16)),
    } : output;
    // Retain luminance and a quarter of the reference chroma for fitted variants.
    const referenceSaturation = processing === 'cutout-v4' || design ? 0.25 : undefined;
    let upload: { image: string; bytes: Buffer } | undefined;
    if (original) {
      const reference = sharp(guide?.pixels ?? original, { raw: { ...output, channels: 4 } });
      if (referenceSaturation !== undefined) reference.modulate({ saturation: referenceSaturation });
      const bytes = operation.kind === 'refine'
        ? await sharp(guidance(operation, prior!, region, entry.processing), { raw: { ...output, channels: 3 } }).png().toBuffer()
        : await reference.resize({ ...render, fit: 'fill' }).png().toBuffer();
      upload = { image, bytes };
    }
    const prompt = sampling ? operation.prompt : '';
    const positivePrompt = design ? designPrompt(prompt) : prompt;
    const graph = entry.graph({ seed, dimensions: render, model, settings, prompt: positivePrompt }, prefix);
    const provenance = {
      ...base, operation, crop, opening, processing, lighting: opening ? undefined : entry.lighting,
      ...(sampling ? { seed, settings: {
        ...settings, ...(referenceSaturation !== undefined ? { referenceSaturation } : {}),
        ...(guide && { positivePrompt, referenceMaskId: guide.referenceMaskId, backdrop: guide.backdrop }),
      }, render, segmenter } : {}),
    };
    return {
      workflow, graph, output: '8', size: render, upload,
      async finish(decoded: Uint8Array) {
        // Resize straight RGB and coverage independently. Premultiplication
        // would erase hidden source pixels needed by a later Keep stroke.
        const coverage = decoded.filter((_, i) => i % 4 === (sampling ? 3 : 0));
        const fitted = processing === 'artwork-v2';
        if (fitted && !opening) validatePropSilhouette(coverage, render);
        const registeredFrame = independent && opening
          ? registerFrame(decoded, coverage, render, region, opening, fitted)
          : undefined;
        if (sampling) {
          for (let i = 3; i < decoded.length; i += 4) decoded[i] = 255;
        }
        const unmasked = registeredFrame?.unmasked ?? (sampling
          ? await sharp(decoded, { raw: { ...render, channels: 4 } })
            .resize({ ...output, fit: 'fill' }).raw().toBuffer()
          : original!);
        const alpha = registeredFrame?.alpha ?? (sampling
          ? await sharp(coverage, { raw: { ...render, channels: 1 } })
            .resize({ ...output, fit: 'fill' }).greyscale().raw().toBuffer()
          : coverage);
        let restoredRailPixels: number | undefined;
        if (opening && (processing === 'cutout-v3' || processing === 'cutout-v5' || processing === 'cutout-v6')) {
          restoredRailPixels = recoverRails(alpha, source, size, region, opening, processing !== 'cutout-v3');
          if (processing === 'cutout-v6') restoredRailPixels += recoverMolding(alpha, source, size, region, opening);
        }
        const restoredSupportPixels = processing === 'design-v2'
          ? recoverSupport(alpha, unmasked, prior!.alpha, output, { ...render, rgba: decoded, alpha: coverage })
          : undefined;
        if (opening) punch(alpha, region, opening);
        const rgba = new Uint8Array(unmasked);
        for (let i = 0; i < alpha.length; i++) rgba[i * 4 + 3] = alpha[i]!;
        const effects = opening ? undefined : await lighting(alpha, output);
        return {
          result: OperationResult.parse({ ...base, dimensions: output, rgba }),
          provenance: { ...provenance, lightingClearance: opening ? undefined : lightingClearance(alpha, output),
            ...(restoredRailPixels !== undefined ? { settings: { restoredRailPixels } } : {}),
            ...(restoredSupportPixels !== undefined ? { settings: { ...provenance.settings, restoredSupportPixels } } : {}) },
          variant: { crop, unmasked, alpha, effects },
        };
      },
    };
  }
  const approved = processing === 'plate-v8' ? opening : undefined;
  const interior = approved && clearInterior(source, size, operation.regions, approved);
  const boundary = processing === 'plate-v8' || processing === 'plate-v7'
    ? lightingGuide(source, size, operation.regions, processing === 'plate-v8', interior)
    : processing === 'plate-v6' ? boundaryGuide(source, size, operation.regions) : undefined;
  if (boundary && approved && !interior) {
    const frame = operation.regions[0]!;
    boundary.weak[frame.y * width + frame.x] = 1;
  }
  const legacyMask = workflow.id === 'flux-plate' && processing !== 'plate-v5' && !boundary;
  const registered = processing === 'plate-v5' ? registeredGuide(source, size, operation.regions) : undefined;
  const data = boundary?.guide ?? registered?.guide ?? (processing === 'plate-v4' ? sceneryGuide(source, size, operation.regions)
    : plateReference(source, size, operation.regions, !legacyMask));
  const bytes = await sharp(data, { raw: { ...size, channels: 4 } }).png().toBuffer();
  // Blend generated pixels towards the cleared guide at the seam, never
  // towards the removed subject. Do not touch the outside of the union.
  const legacyFeather = Math.min(width, height) < 128 ? 0 : Math.min(4,
    ...operation.regions.map(r => Math.floor(Math.min(r.width, r.height) / 2)));
  function guideWeight(i: number) {
    if (data[i + 3]) return 1;
    const x = (i / 4) % width, y = Math.floor(i / 4 / width);
    // Only seven neighbors per direction can affect a four-pixel ramp.
    // Measure contiguous spans in the union, including overlapping rectangles.
    if (processing === 'plate-v3') {
      function distance(step: number, limit: number) {
        for (let d = 1; d <= Math.min(7, limit); d++) {
          if (data[i + 3 + d * step]) return d;
        }
        return Math.min(8, limit + 1);
      }
      const left = distance(-4, x), right = distance(4, width - x - 1);
      const up = distance(-4 * width, y), down = distance(4 * width, height - y - 1);
      const span = Math.min(left + right - 1, up + down - 1);
      return weight(Math.min(4, Math.floor(span / 2)));
    }
    return weight(legacyFeather);

    function weight(feather: number) {
      for (let d = 1; d < feather; d++) {
        if ((x >= d && data[i + 3 - d * 4]) || (x + d < width && data[i + 3 + d * 4])
          || (y >= d && data[i + 3 - d * width * 4]) || (y + d < height && data[i + 3 + d * width * 4])) {
          return 1 - d / feather;
        }
      }
      return 0;
    }
  }
  const graph = entry.graph({ seed, dimensions: size, model, settings, prompt: operation.prompt }, prefix);
  return {
    workflow, graph, output: '8', size, upload: { image, bytes },
    async finish(rgba: Uint8Array) {
      if (legacyMask) {
        for (let i = 0; i < data.length; i += 4) {
          const mix = guideWeight(i);
          for (let c = i; c < i + 3; c++) rgba[c] = Math.round(data[c]! * mix + rgba[c]! * (1 - mix));
          rgba[i + 3] = 255;
        }
      }
      const plate = boundary ? boundaryPlate(boundary, rgba, size, operation.regions)
        : registered ? registeredPlate(registered, rgba, size, operation.regions)
        : processing === 'plate-v4' ? repairFlatRegions(rgba, size, operation.regions)
          : { pixels: rgba };
      const { pixels, ...inspection } = plate;
      return {
        result: OperationResult.parse({ ...base, dimensions: size, rgba: pixels }),
        provenance: { ...base, operation, seed, settings: { ...settings, ...inspection,
          ...(approved && { approvedOpening: approved, preservedInterior: interior ?? null }) }, processing },
        variant: undefined,
      };
    },
  };
}
