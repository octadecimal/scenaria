import { isDeepStrictEqual as equal } from 'node:util';
import { z } from 'zod';
import { getArtwork, type Artwork } from '../artwork/index.ts';
import {
  Grid, Id, OperationInput, Point, SubmitRefinement, VariantRef, Workflow,
  RetryElement, type ApplyCandidate, type BuiltScene,
} from '../contracts/index.ts';
import { appendChat, MissingReference, readJob, submitJob } from '../jobs/index.ts';
import type { Snapshot, Transaction } from '../persistence/src/index.ts';
import { withinBrushBudget } from '../provider/masks.ts';
import { lookupLayer, selectLayerWorkflow } from '../provider/workflows.ts';
import { InvalidTransition, type Job } from '../queue/index.ts';
import { editScene, openRevision, openScene, RevisionConflict } from '../revisions/index.ts';

type Scope = { ownerId: string; projectId: string };
type Request = z.infer<typeof SubmitRefinement>;
type Retry = z.infer<typeof RetryElement>;
const Spec = z.strictObject({
  revisionId: Id, elementId: Id, role: z.enum(['prop', 'frame', 'background']),
  parent: VariantRef, prior: VariantRef.optional(), maskInput: VariantRef.optional(), manual: Point.optional(), grid: Grid,
  workflow: Workflow, operation: OperationInput.shape.operation,
});
export type Spec = z.infer<typeof Spec>;

function target(scene: BuiltScene, id: string) {
  const element = scene.hierarchy.elements.find(e => e.id === id);
  if (!element || !('variantId' in element)) throw new MissingReference();
  return element;
}

function registration(scene: BuiltScene, elementId: string) {
  const { variantId, kind, pivots } = target(scene, elementId);
  const parent = scene.variants.find(v => v.id === variantId)!;
  const manual = pivots && Object.hasOwn(pivots, variantId) ? pivots[variantId] : undefined;
  return { elementId, revisionId: scene.revisionId, grid: scene.grid, role: kind, parent, manual };
}

// The source coordinate of a hand-placed pivot survives crop and resolution
// changes. A regenerated source instead starts with its inferred anchor.
function mappedPivot({ parent, manual, role }: ReturnType<typeof registration>, variant: VariantRef) {
  // Built plates are their own sources. Replacement plates use the concept,
  // but both are registered to the same full frame.
  if (!manual || (role !== 'background' && parent.sourceId !== variant.sourceId)) return;
  const { region, output } = parent.crop;
  const { crop } = variant;
  const x = region.x + manual.x * region.width / output.width;
  const y = region.y + manual.y * region.height / output.height;
  return { x: (x - crop.region.x) * crop.output.width / crop.region.width,
    y: (y - crop.region.y) * crop.output.height / crop.region.height };
}

function freeze(tx: Transaction, project: string, job: string, request: Request | Retry, spec: Spec) {
  OperationInput.parse({ requestId: job, workflow: spec.workflow, operation: spec.operation });
  const entry = lookupLayer(spec.workflow);
  if (spec.operation.kind === 'refine' && entry && 'lighting' in entry) {
    const input = spec.maskInput ?? spec.parent;
    z.literal(true).parse(withinBrushBudget(spec.operation, input.crop.region, entry.processing));
  }
  tx.run('INSERT INTO refinements(project, job, request, spec) VALUES (?, ?, ?, ?)',
    project, job, JSON.stringify(request), JSON.stringify(Spec.parse(spec)));
}

export function frozen(tx: Snapshot, project: string, job: string) {
  const row = tx.get('SELECT spec FROM refinements WHERE project=? AND job=?', project, job);
  if (!row) throw new MissingReference();
  return Spec.parse(JSON.parse(String(row.spec)));
}

function workflow(kind: Parameters<typeof selectLayerWorkflow>[0], record: Artwork, choice?: 'latest') {
  const latest = selectLayerWorkflow(kind);
  return selectLayerWorkflow(kind, record.workflow.id === latest.id ? record.workflow : undefined, choice);
}

export function requestRefinement(tx: Transaction, scope: Scope, request: Request) {
  const { projectId } = scope;
  const { payload, requestId } = request;
  const job = submitJob(tx, projectId, requestId, payload);
  const prior = tx.get('SELECT request FROM refinements WHERE project=? AND job=?', projectId, job.id);
  if (prior) {
    if (!equal(JSON.parse(String(prior.request)), request)) throw new InvalidTransition();
    return job;
  }
  const { scene } = openScene(tx, scope);
  if (scene.state !== 'built') throw new MissingReference();
  freeze(tx, projectId, job.id, request, refinementInputs(tx, scene, request));
  return job;
}

export function refinementInputs(tx: Snapshot, scene: BuiltScene, request: Request): Spec {
  const { payload } = request;
  const { change, elementId } = payload;
  if (scene.revisionId !== payload.revisionId) throw new RevisionConflict(scene);
  const base = registration(scene, elementId);
  const { id, sourceId, maskId, crop } = base.parent;
  if (base.role !== 'prop' || id !== payload.variantId || (change.kind === 'mask'
    && (sourceId !== request.sourceId || !maskId || maskId !== request.maskId))) throw new MissingReference();
  const record = getArtwork(tx, scene.projectId, id);
  const source = { sourceId, dimensions: crop.source };
  const operation = change.kind === 'mask'
    ? { kind: 'refine' as const, ...source, maskId: maskId!, marks: change.marks }
    : { kind: 'regenerate' as const, ...source, region: crop.region, prompt: change.prompt };
  return { ...base, operation, workflow: workflow(operation.kind, record, request.workflow) };
}

// Called in the same transaction as the authenticated issue retry. An old
// report always points at its saved artwork, even if the live scene moved on.
export function freezeRetry(tx: Transaction, scope: Scope, job: string, request: Retry) {
  const { projectId } = scope;
  if (tx.get('SELECT 1 FROM refinements WHERE project=? AND job=?', projectId, job)) return;
  const spec = retryInputs(tx, scope, request);
  if (spec) freeze(tx, projectId, job, request, spec);
}

function reportedArtwork(tx: Snapshot, scope: Scope, request: Retry) {
  const { projectId } = scope;
  const result = readJob(tx, projectId, request.jobId).result;
  if (result?.kind !== 'build' && result?.kind !== 'candidate') return;
  if (result.kind === 'candidate' && result.elementId !== request.elementId) throw new MissingReference();
  const id = result.kind === 'build'
    ? target(openRevision(tx, scope, result.revisionId), request.elementId).variantId : result.variantId;
  return getArtwork(tx, projectId, id);
}

// A pending 1900 retry had no report variant in its spec. Recover it from
// the immutable report without changing the saved operation or workflow.
export function publicationInputs(tx: Snapshot, job: Job) {
  const { projectId } = job;
  const spec = frozen(tx, projectId, job.id);
  const retry = RetryElement.safeParse(job.payload);
  if (retry.success && (!spec.prior || (spec.operation.kind === 'refine' && !spec.maskInput))) {
    const owner = tx.get('SELECT owner_id FROM projects WHERE id=?', projectId);
    const report = reportedArtwork(tx, { projectId, ownerId: String(owner?.owner_id) }, retry.data);
    if (!report) throw new MissingReference();
    spec.maskInput = spec.prior;
    spec.prior = report.variant;
  }
  return spec;
}

export function retryInputs(tx: Snapshot, scope: Scope, request: Retry, revision?: BuiltScene): Spec | undefined {
  const { projectId } = scope;
  const record = reportedArtwork(tx, scope, request);
  if (!record) return;
  const scene = revision ?? openScene(tx, scope).scene;
  if (scene.state !== 'built') throw new MissingReference();
  const base = registration(scene, request.elementId);
  if (record.variant.assetId !== base.parent.assetId) throw new MissingReference();
  const saved = OperationInput.shape.operation.parse(record.settings.operation);
  const { strategy, workflow: choice } = request;
  if (saved.kind === 'concept') throw new MissingReference();
  let operation = saved;
  let selected = selectLayerWorkflow(saved.kind, record.workflow, choice);
  if (base.role === 'background') {
    if (saved.kind !== 'inpaint' || (strategy && strategy !== 'inpaint' && strategy !== 'reconstruct')) {
      throw new InvalidTransition();
    }
    if (strategy && selectLayerWorkflow(strategy).id !== selected.id) selected = selectLayerWorkflow(strategy);
  } else if (strategy && saved.kind !== strategy) {
    if (strategy !== 'extract' && !(strategy === 'regenerate' && base.role === 'prop')) {
      throw new InvalidTransition();
    }
    const { sourceId, crop } = record.variant;
    const source = { sourceId, dimensions: crop.source, region: crop.region };
    operation = strategy === 'extract' ? { kind: strategy, ...source }
      : { kind: strategy, ...source, prompt: record.prompt || 'Redesign this prop using the reference' };
    selected = workflow(strategy, record, choice);
  }
  // A repeat of a correction must paint over its input mask, not its output.
  const maskInput = operation.kind === 'refine'
    ? getArtwork(tx, projectId, Id.parse(record.settings.maskVariantId ?? record.settings.inputVariantId)).variant
    : undefined;
  return { ...base, prior: record.variant, maskInput, workflow: selected, operation };
}

export function candidate(tx: Snapshot, scope: Scope, id: string) {
  const { projectId } = scope;
  const row = tx.get('SELECT job FROM refinements WHERE project=? AND candidate=?', projectId, id);
  if (!row) throw new MissingReference();
  const jobId = String(row.job);
  const { elementId, revisionId, parent } = frozen(tx, projectId, jobId);
  const { scene } = openScene(tx, scope);
  if (scene.state !== 'built') throw new MissingReference();
  const live = registration(scene, elementId);
  const current = live.parent.id;
  const artwork = getArtwork(tx, projectId, id);
  const registered = scene.variants.find(v => v.id === id);
  const pivots = target(scene, elementId).pivots;
  const pivot = registered
    ? (pivots && Object.hasOwn(pivots, id) ? pivots[id]! : registered.pivot)
    : mappedPivot(live, artwork.variant) ?? artwork.variant.pivot;
  return { jobId, elementId, revisionId, variantId: parent.id, current, currentRevision: scene.revisionId,
    superseded: current !== parent.id && current !== id, pivot, artwork };
}

export function applyCandidate(tx: Transaction, scope: Scope, input: z.infer<typeof ApplyCandidate>) {
  const { confirmation, ...selection } = input;
  const { requestId, elementId, candidateId, revisionId, variantId } = selection;
  const item = candidate(tx, scope, candidateId);
  if (item.elementId !== elementId) throw new MissingReference();
  const repeated = tx.get(`SELECT 1 FROM scene_receipts r JOIN scenes s ON r.scene=s.id
    WHERE s.project_id=? AND r.command=?`, scope.projectId, requestId);
  if (!repeated && (item.currentRevision !== revisionId || item.current !== variantId || item.variantId !== variantId)) {
    throw new RevisionConflict(openRevision(tx, scope, item.currentRevision));
  }
  // Rebuild the same command on receipt replay, even after a later undo.
  const reviewed = openRevision(tx, scope, revisionId);
  const variant = item.artwork.variant;
  const registrationEdit = reviewed.variants.some(v => v.id === candidateId) ? {}
    : { variant, initialPivot: mappedPivot(registration(reviewed, elementId), variant) };
  const result = editScene(tx, scope, {
    commandId: requestId, expectedRevision: revisionId, target: elementId,
    expected: { type: 'SelectVariant', variantId },
    edit: { type: 'SelectVariant', variantId: candidateId, ...registrationEdit },
  }, { actor: 'artist', confirmation });
  if (!repeated) appendChat(tx, scope.projectId, item.jobId, {
    kind: 'action', action: { kind: 'select', ...selection },
  });
  return result;
}
