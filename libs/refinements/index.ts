import { isDeepStrictEqual as equal } from 'node:util';
import { z } from 'zod';
import { getArtwork, type Artwork } from '../artwork/index.ts';
import {
  Grid, Id, OperationInput, Point, SelectCandidate, SubmitRefinement, VariantRef, Workflow,
  type BuiltScene, type RetryElement,
} from '../contracts/index.ts';
import { appendChat, MissingReference, readJob, submitJob } from '../jobs/index.ts';
import type { Snapshot, Transaction } from '../persistence/src/index.ts';
import { selectLayerWorkflow } from '../provider/workflows.ts';
import { InvalidTransition } from '../queue/index.ts';
import { compareRevision, editScene, openScene, RevisionConflict } from '../revisions/index.ts';

type Scope = { ownerId: string; projectId: string };
type Request = z.infer<typeof SubmitRefinement>;
type Retry = z.infer<typeof RetryElement>;
const Spec = z.strictObject({
  revisionId: Id, elementId: Id, role: z.enum(['prop', 'frame', 'background']),
  parent: VariantRef, manual: Point.optional(), grid: Grid,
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

function freeze(tx: Transaction, project: string, job: string, request: Request | Retry, spec: Spec) {
  OperationInput.parse({ requestId: job, workflow: spec.workflow, operation: spec.operation });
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
  const { change, elementId } = payload;
  const { scene } = openScene(tx, scope);
  if (scene.state !== 'built') throw new MissingReference();
  if (scene.revisionId !== payload.revisionId) throw new RevisionConflict(scene);
  const base = registration(scene, elementId);
  const { id, sourceId, maskId, crop } = base.parent;
  if (base.role !== 'prop' || id !== payload.variantId || (change.kind === 'mask'
    && (sourceId !== request.sourceId || !maskId || maskId !== request.maskId))) throw new MissingReference();
  const record = getArtwork(tx, projectId, id);
  const source = { sourceId, dimensions: crop.source };
  const operation = change.kind === 'mask'
    ? { kind: 'refine' as const, ...source, maskId: maskId!, marks: change.marks }
    : { kind: 'regenerate' as const, ...source, region: crop.region, prompt: change.prompt };
  freeze(tx, projectId, job.id, request, { ...base, operation,
    workflow: workflow(operation.kind, record, request.workflow) });
  return job;
}

// Called in the same transaction as the authenticated issue retry. An old
// report always points at its saved artwork, even if the live scene moved on.
export function freezeRetry(tx: Transaction, scope: Scope, job: string, request: Retry) {
  const { projectId } = scope;
  if (tx.get('SELECT 1 FROM refinements WHERE project=? AND job=?', projectId, job)) return;
  const result = readJob(tx, projectId, request.jobId).result;
  if (result?.kind !== 'build' && result?.kind !== 'candidate') return;
  const base = result.kind === 'build'
    ? registration(compareRevision(tx, scope, result.revisionId).target, request.elementId)
    : frozen(tx, projectId, request.jobId);
  if (base.elementId !== request.elementId) throw new MissingReference();
  const record = getArtwork(tx, projectId, base.parent.id);
  const saved = result.kind === 'candidate' ? frozen(tx, projectId, request.jobId).operation
    : OperationInput.shape.operation.parse(record.settings.operation);
  const { strategy, workflow: choice } = request;
  if (saved.kind === 'concept') throw new MissingReference();
  let operation = saved;
  let selected = selectLayerWorkflow(saved.kind,
    result.kind === 'candidate' ? getArtwork(tx, projectId, result.variantId).workflow : record.workflow, choice);
  if (base.role === 'background') {
    if (saved.kind !== 'inpaint' || (strategy && strategy !== 'inpaint' && strategy !== 'reconstruct')) {
      throw new InvalidTransition();
    }
    if (strategy && selectLayerWorkflow(strategy).id !== selected.id) selected = selectLayerWorkflow(strategy);
  } else if (strategy && saved.kind !== strategy) {
    if (strategy !== 'extract' && !(strategy === 'regenerate' && base.role === 'prop')) {
      throw new InvalidTransition();
    }
    const { sourceId, crop } = base.parent;
    const source = { sourceId, dimensions: crop.source, region: crop.region };
    operation = strategy === 'extract' ? { kind: strategy, ...source }
      : { kind: strategy, ...source, prompt: record.prompt || 'Redesign this prop using the reference' };
    selected = workflow(strategy, record, choice);
  }
  freeze(tx, projectId, job, request, { ...base, workflow: selected, operation });
}

export function candidate(tx: Snapshot, scope: Scope, id: string) {
  const { projectId } = scope;
  const row = tx.get('SELECT job FROM refinements WHERE project=? AND candidate=?', projectId, id);
  if (!row) throw new MissingReference();
  const jobId = String(row.job);
  const { elementId, revisionId, parent } = frozen(tx, projectId, jobId);
  const { scene } = openScene(tx, scope);
  if (scene.state !== 'built') throw new MissingReference();
  const current = target(scene, elementId).variantId;
  return { jobId, elementId, revisionId, variantId: parent.id, current, superseded: current !== parent.id && current !== id,
    artwork: getArtwork(tx, projectId, id) };
}

export function applyCandidate(tx: Transaction, scope: Scope, input: z.infer<typeof SelectCandidate>) {
  const { requestId, elementId, candidateId, revisionId, variantId } = input;
  const item = candidate(tx, scope, candidateId);
  if (item.elementId !== elementId || item.variantId !== variantId || item.revisionId !== revisionId) {
    throw new MissingReference();
  }
  const repeated = tx.get(`SELECT 1 FROM scene_receipts r JOIN scenes s ON r.scene=s.id
    WHERE s.project_id=? AND r.command=?`, scope.projectId, requestId);
  const result = editScene(tx, scope, {
    commandId: requestId, expectedRevision: revisionId, target: elementId,
    expected: { type: 'SelectVariant', variantId },
    edit: { type: 'SelectVariant', variantId: candidateId, variant: item.artwork.variant },
  }, { actor: 'director', promptId: item.jobId });
  if (!repeated) appendChat(tx, scope.projectId, item.jobId, {
    kind: 'action', action: { kind: 'select', ...input },
  });
  return result;
}
