import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import sharp from 'sharp';
import { artworkStore, DamagedFile, getArtwork, UnknownFile, type Artwork } from '../../libs/artwork/index.ts';
import { assessPlate } from '../../libs/assessment/index.ts';
import type { CropTransform, Dimensions, OperationResult, Region, VariantRef } from '../../libs/contracts/index.ts';
import { publishResult, reportIssue } from '../../libs/jobs/index.ts';
import type { openDatabase, Transaction } from '../../libs/persistence/src/index.ts';
import { expandCrop } from '../../libs/provider/masks.ts';
import { InvalidLayerArtwork } from '../../libs/provider/layers.ts';
import { ProviderError } from '../../libs/provider/workflows.ts';
import { type Advance, type Job } from '../../libs/queue/index.ts';
import { brushFits, frozen, publicationInputs, type Spec } from '../../libs/refinements/index.ts';
import { framePivot, propPivot } from '../../libs/scene/index.ts';
import { inspectFrame, plateWarnings, readImage } from './build-art.ts';
import type { Handler } from './runner.ts';
import type { JobLayerResolver } from './layer-provider.ts';

type Database = ReturnType<typeof openDatabase>;
type Store = ReturnType<typeof artworkStore>;

async function readSource(store: Store, project: string, spec: Spec) {
  const op = spec.operation;
  if (op.kind === 'concept') throw new ProviderError('failed', 'Expected a layer');
  const { width, height, bytes } = await store.read(project, op.sourceId);
  if (width !== op.dimensions.width || height !== op.dimensions.height) throw new DamagedFile('Wrong source size');
  return sharp(bytes).toColourspace('srgb').ensureAlpha().raw().toBuffer();
}

async function readPrior(store: Store, project: string, spec: Spec) {
  const { sourceId, maskId, crop } = spec.maskInput ?? spec.prior ?? spec.parent;
  const { operation } = spec;
  if (operation.kind !== 'refine' || operation.maskId !== maskId || operation.sourceId !== sourceId) {
    throw new DamagedFile('Wrong prior mask');
  }
  const { bytes, width, height } = await store.read(project, maskId);
  const { region, output, source } = crop;
  let image = sharp(bytes);
  if (width === source.width && height === source.height && (width !== output.width || height !== output.height)) {
    image = image.extract({ left: region.x, top: region.y, width: region.width, height: region.height });
  } else if (width === output.width && height === output.height) {
    image = image.resize(region.width, region.height, { fit: 'fill' });
  } else throw new DamagedFile('Wrong mask size');
  const { hasAlpha } = await image.metadata();
  const alpha = await image.extractChannel(hasAlpha ? 'alpha' : 0).raw().toBuffer();
  return { sourceId, maskId, region, alpha };
}

export function refinementResolver(db: Database, artworkRoot: string): JobLayerResolver {
  const store = artworkStore(db, artworkRoot);
  return async (job, operation, signal) => {
    const spec = db.read(tx => frozen(tx, job.projectId, job.id));
    if (!equal(operation, spec.operation)) throw new ProviderError('failed', 'Wrong layer inputs');
    try {
      const source = await readSource(store, job.projectId, spec);
      signal.throwIfAborted();
      return { source, ...(spec.role === 'frame' && { opening: spec.grid.opening }),
        ...(operation.kind === 'refine' && { prior: await readPrior(store, job.projectId, spec) }) };
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof DamagedFile || error instanceof UnknownFile) {
        throw new InvalidLayerArtwork();
      }
      throw error;
    }
  };
}

type Publication = ReturnType<typeof publicationInputs>;

function pivotFor(spec: Publication, crop: CropTransform, result: OperationResult) {
  if (spec.role === 'frame') return framePivot(crop, spec.grid.opening);
  if (spec.role === 'background') return spec.legacyPlatePivot ?? spec.parent.pivot;
  return propPivot(result.dimensions, result.rgba);
}

function png(pixels: Uint8Array, size: Dimensions, channels: 1 | 4 = 4) {
  return sharp(pixels, { raw: { ...size, channels } }).png().toBuffer();
}

async function stage(store: Store, project: string, spec: Publication, record: Artwork, result: OperationResult) {
  const { operation, parent, role } = spec;
  const { dimensions, rgba, layer, provider, model, workflow } = result;
  if (!layer || operation.kind === 'concept' || !equal(layer.operation, operation)
    || !equal(workflow, spec.workflow)) return;
  const { variant: cut, original, ...evidence } = layer;
  const warnings: { region: Region; text: string }[] = [];
  if (role === 'frame') {
    if (!cut || !spec.frameConceptId || !equal(layer.opening, spec.grid.opening)) return;
    const concept = await readImage(store, project, spec.frameConceptId);
    if (!equal(concept.dimensions, cut.crop.source)) return;
    const advice = inspectFrame({ crop: cut.crop, frame: result, grid: spec.grid, concept });
    if (!advice) return;
    for (const { region, text } of advice.warnings) warnings.push({ region, text });
  }
  if (role === 'prop' && (!cut?.effects || !layer.lighting || !cut.alpha.some(Boolean))) return;
  if (role === 'background') {
    if (operation.kind !== 'inpaint') return;
    // Older retry records can contain prop-only removal rectangles.
    // Texture and transparency checks need no frame ordering or concept.
    const findings = assessPlate({ source: operation.dimensions, plate: result, concept: null, occluded: operation.regions });
    if (findings.some(f => f.category === 'hole')) return;
    warnings.push(...plateWarnings(layer, findings));
  }
  const crop = cut?.crop ?? { source: dimensions, region: { x: 0, y: 0, ...dimensions }, output: dimensions };
  if (cut && (!cut.alpha.every((value, i) => value === rgba[i * 4 + 3])
    || !cut.unmasked.every((value, i) => i % 4 === 3 ? value === 255 : value === rgba[i]))) return;
  if (operation.kind === 'refine'
    && !equal(crop.region, expandCrop(operation, await readPrior(store, project, spec)))) return;

  const id = randomUUID();
  const originalId = randomUUID();
  const files: { id: string; bytes: Uint8Array }[] = [
    { id, bytes: await png(rgba, dimensions) }, { id: originalId, bytes: original },
  ];
  const variant: VariantRef = { id, assetId: parent.assetId, crop, sourceId: operation.sourceId,
    pivot: pivotFor(spec, crop, result) };
  if (cut) {
    variant.maskId = randomUUID();
    files.push({ id: variant.maskId, bytes: await png(cut.alpha, dimensions, 1) });
    if (cut.effects) {
      variant.effects = { shadow: randomUUID(), glow: randomUUID() };
      for (const kind of ['shadow', 'glow'] as const) {
        files.push({ id: variant.effects[kind], bytes: await png(cut.effects[kind], dimensions) });
      }
    }
    if (operation.kind === 'regenerate') {
      // Future Keep strokes must reveal the generated RGB, including pixels
      // currently hidden by the matte, in the same full-source coordinates.
      const full = await readSource(store, project, spec);
      const { region, source } = crop;
      const patch = await sharp(cut.unmasked, { raw: { ...dimensions, channels: 4 } })
        .resize(region.width, region.height, { fit: 'fill' }).raw().toBuffer();
      for (let y = 0; y < region.height; y++) {
        const offset = 4 * region.width * y;
        full.set(patch.subarray(offset, offset + 4 * region.width), 4 * ((region.y + y) * source.width + region.x));
      }
      variant.sourceId = randomUUID();
      files.push({ id: variant.sourceId, bytes: await png(full, source) });
    }
  }
  const input = spec.prior ?? parent;
  // A 1900 API still reads inputVariantId to replay the original brush
  // strokes. Keep the corrected artwork that raised the issue separate.
  const settings = JSON.parse(JSON.stringify({ ...evidence, originalId,
    inputVariantId: (spec.maskInput ?? input).id, reportedVariantId: spec.maskInput && input.id }));
  const insert = await store.stagePublication(project, {
    variant, workflow, provider, model, settings, prompt: 'prompt' in operation ? operation.prompt : record.prompt,
    references: [...new Set([input.id, operation.sourceId, ...input.maskId ? [input.maskId] : [],
      ...operation.kind === 'refine' ? [operation.maskId] : []])],
    derivatives: [originalId],
  }, files);
  return { insert, variant, originalId, warnings, tight: layer.lightingClearance === 'tight' };
}

export function refinementHandler(db: Database, artworkRoot: string): Handler {
  const store = artworkStore(db, artworkRoot);
  const prepared = new WeakMap<Advance, { claim: Job['claim']; insert(tx: Transaction): void }>();
  return {
    input(job) {
      const spec = db.read(tx => frozen(tx, job.projectId, job.id));
      // The old API could accept a valid stroke count with excessive area.
      if (!brushFits(spec)) return { async local() { return { kind: 'blocked', reason: 'invalid_artwork' }; } };
      return { operation: spec.operation, workflow: spec.workflow };
    },
    async prepare(job, result) {
      const { projectId } = job;
      const spec = db.read(tx => publicationInputs(tx, job));
      const record = db.read(tx => getArtwork(tx, projectId, (spec.prior ?? spec.parent).id));
      let staged;
      try {
        staged = await stage(store, projectId, spec, record, result);
      } catch (error) {
        if (error instanceof DamagedFile || error instanceof UnknownFile) {
          return { kind: 'blocked', reason: 'invalid_artwork' };
        }
        throw error;
      }
      if (!staged) return { kind: 'blocked', reason: 'rejected_output' };
      const step: Advance = { kind: 'advance', progress: 1, checkpoint: { candidate: staged.variant.id } };
      prepared.set(step, { claim: job.claim, insert(tx) {
        const { elementId } = spec;
        staged.insert(tx);
        tx.run('UPDATE refinements SET candidate=?, original=? WHERE project=? AND job=?',
          staged.variant.id, staged.originalId, projectId, job.id);
        publishResult(tx, projectId, job.id, { kind: 'candidate', elementId, variantId: staged.variant.id });
        for (const warning of staged.warnings) reportIssue(tx, projectId, job.id, { elementId, ...warning });
        if (staged.tight) reportIssue(tx, projectId, job.id, {
          elementId, text: 'Tight crop. Inspect the shadow and glow at the edges.',
        });
      } });
      return step;
    },
    canPublish(_tx, job, step) { return !!job.claim && prepared.get(step)?.claim === job.claim; },
    publish(tx, _job, step) { prepared.get(step)!.insert(tx); },
  };
}
