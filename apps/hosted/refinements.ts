import { isDeepStrictEqual as equal } from 'node:util';
import { getArtwork, hasFile } from '../../libs/artwork/index.ts';
import { JobPayload, OperationInput, RetryElement, SubmitRefinement } from '../../libs/contracts/index.ts';
import { readJob } from '../../libs/jobs/index.ts';
import type { Snapshot } from '../../libs/persistence/src/index.ts';
import { lookupLayer } from '../../libs/provider/workflows.ts';
import { isDesignProcessing, matchesDesign } from '../../libs/provider/design.ts';
import { colorWorkflow } from '../../libs/refinements/color.ts';
import { getJob, type Job } from '../../libs/queue/index.ts';
import { bindDesign, frozen, refinementInputs, retryInputs, validateUpgrade } from '../../libs/refinements/index.ts';
import { openRevision } from '../../libs/revisions/index.ts';
import { RecoveryError } from './links.ts';

function invalid(): never {
  throw new RecoveryError('Incomplete or inconsistent refinement');
}

// Before 1901, plain jobs enqueued before specs existed and jobs whose
// specs were lost can have identical payloads and chat. Require independent
// evidence in that case. Only layer retries produce refinement specs.
function requiresSpec(tx: Snapshot, job: Job, payload: JobPayload) {
  const { projectId } = job;
  if (payload.kind === 'retryElement' && payload.upgradeOf) return true;
  if (payload.kind === 'retryElement' && (payload.strategy || payload.workflow)) {
    const source = readJob(tx, projectId, payload.jobId).result;
    if (source?.kind === 'build' || source?.kind === 'candidate') return true;
  }
  const result = readJob(tx, projectId, job.id).result;
  return result?.kind === 'candidate' && equal(job.checkpoint, { candidate: result.variantId })
    && !!tx.get(`SELECT 1 FROM artwork_variants WHERE project=? AND id=?
      AND record ->> '$.settings.originalId' IS NOT NULL AND record ->> '$.settings.inputVariantId' IS NOT NULL`,
    projectId, result.variantId);
}

export function validateRefinements(tx: Snapshot) {
  for (const row of tx.all(`SELECT w.project,w.id,w.refinement_version AS version,p.owner_id,
      r.project AS owner,r.request,r.candidate,r.original FROM worker_jobs w
    JOIN projects p ON p.id=w.project LEFT JOIN refinements r ON r.job=w.id
    WHERE w.refinement_version<>0 OR r.job IS NOT NULL OR w.job ->> '$.payload.kind' IN ('refine','retryElement')`)) {
    try {
      const projectId = String(row.project);
      const job = getJob(tx, projectId, String(row.id))!;
      const payload = JobPayload.parse(job.payload);
      if (row.owner === null) {
        if (row.version !== 0 || requiresSpec(tx, job, payload)) invalid();
        continue;
      }
      if (row.owner !== projectId || !row.version) invalid();
      const spec = frozen(tx, projectId, job.id);
      const scope = { ownerId: String(row.owner_id), projectId };
      const scene = openRevision(tx, scope, spec.revisionId);
      const raw = JSON.parse(String(row.request));
      const request = payload.kind === 'refine' ? SubmitRefinement.parse(raw) : RetryElement.parse(raw);
      validateUpgrade(tx, projectId, job.id, request, spec);
      if ('payload' in request ? request.requestId !== job.requestId || !equal(request.payload, payload)
        : !equal(request, payload)) invalid();
      const expected = 'payload' in request ? refinementInputs(tx, scene, request, spec.workflow)
        : retryInputs(tx, scope, request, scene);
      if (!expected || spec.workflow.id !== expected.workflow.id) invalid();
      // The default version may have advanced since submission. A saved
      // workflow of the same kind stays pinned unless explicitly upgraded.
      const source = getArtwork(tx, projectId, (expected.prior ?? expected.parent).id);
      // Direct designs can either inherit the previous graph (old writer)
      // or start a registered design. Unupgraded retries still inherit.
      const freshDesign = 'payload' in request && expected.operation.kind === 'regenerate'
        && isDesignProcessing(lookupLayer(spec.workflow)?.processing);
      const inherited = !freshDesign && !request.workflow && source.workflow.id === spec.workflow.id;
      if (inherited ? !equal(source.workflow, spec.workflow)
        : spec.color ? !equal(spec.workflow, colorWorkflow) : !lookupLayer(spec.workflow)) invalid();
      const inputId = (expected.prior ?? expected.parent).id;
      const maskInputId = expected.maskInput?.id;
      expected.workflow = spec.workflow;
      if (row.version === 1900) {
        // Original retry records used prior only for the input mask.
        expected.prior = expected.maskInput;
        delete expected.maskInput;
      }
      if (!equal(spec, JSON.parse(JSON.stringify(bindDesign(tx, projectId, expected))))) invalid();
      const { operation, workflow, parent, elementId } = spec;
      OperationInput.parse({ requestId: job.id, operation, workflow });
      if (operation.kind === 'concept' || !hasFile(tx, projectId, operation.sourceId)
        || (spec.color && !hasFile(tx, projectId, spec.color.toneSourceId))
        || (spec.designInput && (!spec.designInput.maskId || !hasFile(tx, projectId, spec.designInput.maskId)))
        || (operation.kind === 'refine' && !hasFile(tx, projectId, operation.maskId))) invalid();
      const result = readJob(tx, projectId, job.id).result;
      if (job.state !== 'completed') {
        if (result || row.candidate !== null || row.original !== null) invalid();
        continue;
      }
      if (result?.kind !== 'candidate' || result.variantId !== row.candidate || result.elementId !== elementId
        || !row.original || !equal(job.checkpoint, { candidate: result.variantId })) invalid();
      const art = getArtwork(tx, projectId, result.variantId);
      if (spec.designInput) {
        const { id, maskId } = spec.designInput;
        if (!maskId || operation.kind !== 'regenerate' || art.prompt !== operation.prompt
          || art.settings.designVariantId !== id || !matchesDesign(art.settings, spec.workflow, operation.prompt, maskId)
          || !art.references.includes(id) || !art.references.includes(maskId)) invalid();
      }
      if (spec.color) {
        const original = getArtwork(tx, projectId, spec.color.variantId);
        const input = original.variant;
        if (operation.kind !== 'regenerate' || input.sourceId !== operation.sourceId
          || art.provider !== 'local' || art.model !== 'none' || art.prompt !== operation.prompt
          || !equal(art.settings.color, spec.color) || art.settings.seed !== undefined
          || art.settings.lighting !== (original.settings.lighting ?? 'retained')
          || !art.references.includes(inputId) || !art.references.includes(spec.color.toneSourceId)
          || !art.references.includes(input.id) || !art.references.includes(input.sourceId)
          || !input.maskId || !input.effects || !art.references.includes(input.maskId)
          || art.variant.sourceId === input.sourceId
          || !equal(art.variant, { ...input, id: result.variantId, sourceId: art.variant.sourceId })) invalid();
      }
      // A 1900 job can finish on either worker. Validate each complete
      // lineage format, including the previous split of report and mask.
      const { inputVariantId, maskVariantId, reportedVariantId } = art.settings;
      const legacy = row.version === 1900 && inputVariantId === (spec.prior ?? parent).id
        && maskVariantId === undefined && reportedVariantId === undefined;
      const previous = inputVariantId === inputId && maskVariantId === maskInputId && reportedVariantId === undefined;
      const correction = maskInputId !== undefined && inputVariantId === maskInputId
        && reportedVariantId === inputId && maskVariantId === undefined;
      if (!legacy && !previous && !correction) invalid();
      if (art.variant.assetId !== parent.assetId || art.settings.originalId !== row.original
        || !art.derivatives.includes(String(row.original)) || !equal(art.workflow, workflow)
        || !equal(art.settings.operation, operation)) invalid();
    } catch {
      // No stored inputs, paths or provider details in operator diagnostics.
      invalid();
    }
  }
}
