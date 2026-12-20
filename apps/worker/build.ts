import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { z } from 'zod';
import { artworkStore, getArtwork } from '../../libs/artwork/index.ts';
import { reservedApproval } from '../../libs/concepts/index.ts';
import { assessCutout, compareComposition, type Image } from '../../libs/assessment/index.ts';
import { frameOpeningFits, FrozenApproval, Id, Region, Workflow, type ApprovedBreakdown, type OperationInput } from '../../libs/contracts/index.ts';
import { appendChat, publishResult, readJob, reportIssue } from '../../libs/jobs/index.ts';
import type { openDatabase, Snapshot, Transaction } from '../../libs/persistence/src/index.ts';
import { ProviderError, selectLayerWorkflow, selectRepairWorkflow } from '../../libs/provider/index.ts';
import { currentClaim, type Advance, type Job } from '../../libs/queue/index.ts';
import { editScene, initialize, openRevision, openScene, RevisionConflict } from '../../libs/revisions/index.ts';
import { LockError, provisionalSymbols } from '../../libs/scene/index.ts';
import {
  assemble, assessLayer, layerSeed, overlaps, readImage, renderBuild, renderLayers, stageLayer, subjects, type Issue, type Subject,
} from './build-art.ts';
import type { JobLayerResolver } from './layer-provider.ts';
import type { Handler } from './runner.ts';

export { renderBuild };
type Database = ReturnType<typeof openDatabase>;
type Guard = (tx: Snapshot, job: Job) => z.infer<typeof FrozenApproval> | undefined;
type Reference = (plan: ApprovedBreakdown, subject: Subject) => Promise<Image | null>;
const stateFields = {
  previews: z.array(Id),
  issues: z.array(z.strictObject({
    elementId: Id, region: Region, text: z.string(),
    origin: z.enum(['layer', 'cutout', 'rail', 'comparison']).default('layer'),
  })),
  repairs: z.array(Id),
};
const State = z.union([
  z.strictObject({ ...stateFields, artDirection: z.string(),
    workflows: z.strictObject({ inpaint: Workflow, regenerate: Workflow }) }),
  z.strictObject({ ...stateFields,
    workflows: z.strictObject({ inpaint: Workflow, extract: Workflow, regenerate: Workflow }) }),
]);
type State = z.infer<typeof State>;

function scope(tx: Snapshot, projectId: string) {
  const row = tx.get('SELECT owner_id FROM projects WHERE id = ?', projectId);
  return { projectId, ownerId: Id.parse(row?.owner_id) };
}

function authorized(tx: Snapshot, job: Job, guard: Guard) {
  const active = job.claim && currentClaim(tx, { ...job, claim: job.claim });
  if (!active || active.state !== 'running') return false;
  const current = guard(tx, active);
  return current && current.approval.projectId === job.projectId && equal(current, job.payload);
}

function validGeometry(plan: ApprovedBreakdown, independent: boolean) {
  const { source, grid: { opening, symbols, rows, columns } } = plan;
  const layers = subjects(plan);
  const stack = [...plan.roots];
  const order: string[] = [];
  const byId = new Map(plan.elements.map(e => [e.id, e]));
  while (stack.length) {
    const node = byId.get(stack.pop()!)!;
    if (node.kind === 'group') stack.push(...node.children);
    else order.push(node.kind);
  }
  return layers.length >= 4 && layers.length <= 65 && order[0] === 'background'
    && equal(layers[0]!.region, { ...source, x: 0, y: 0 })
    && source.width <= 2048 && source.height <= 2048 && source.width * source.height <= 1_572_864
    && source.width % 16 === 0 && source.height % 16 === 0
    && frameOpeningFits(plan, independent ? 1 : 0)
    && opening.width >= columns && opening.height >= rows && symbols.every(id => provisionalSymbols.includes(id));
}

const genericProp = /^(?:(left|right) )?(?:subject|prop)$/i;

function direction(subject: Subject, plan: ApprovedBreakdown, artDirection: string) {
  const { name, kind } = subject;
  const label = name.trim();
  const named = kind === 'background' ? !/^(background|scenery)$/i.test(label)
    : kind === 'frame' ? !/^(reel )?frame$/i.test(label) : !genericProp.test(label);
  const { x, y, width, height } = plan.grid.opening;
  const { region } = subject;
  const left = x - region.x, top = y - region.y;
  const right = region.width - left - width, bottom = region.height - top - height;
  const instruction = kind === 'background'
    ? 'Paint an empty, unobstructed scenic environment edge to edge, with continuous ground and open foreground. '
      + 'Use only the setting, palette, lighting and style from the concept direction. '
      + 'Omit foreground subjects, frames, reels, slot symbols, signage and text.'
    : kind === 'frame'
      ? 'Paint one isolated, straight-on rectangular reel frame with four complete rails and all outer edges in view. '
        + `Its single empty central opening has a ${width}:${height} width-to-height ratio. `
        + `In a ${region.width} by ${region.height} crop, place the opening ${left} pixels from the left and ${top} from the top. `
        + `Fit the rail thicknesses to the approved margins of ${top} top, ${right} right, ${bottom} bottom and ${left} left pixels. `
        + 'Align all four inner rails to the opening edges. '
        + 'Use a plain solid backdrop. Keep the opening clear of reels, symbols and text.'
      : 'Paint one isolated foreground object on a plain solid backdrop, with a clean silhouette. '
        + 'Show the entire object and its base or feet with clear margin on every side. '
        + 'Use the concept palette, materials and style. Omit other objects, scenery, ground shadows and text.';
  const side = /^(left|right) /i.exec(label)?.[1]?.toLowerCase();
  const subjectDirection = named ? `\nApproved ${kind === 'prop' ? 'subject' : kind}: ${label}.`
    : kind === 'prop' && side ? `\nUse the foreground subject described for the ${side} side. If unspecified, choose one suited to the setting.`
      : kind === 'prop' ? '\nChoose one foreground object that suits the setting.' : '';
  return `${instruction}${subjectDirection}\nConcept direction: ${artDirection}`;
}

function studioPropDirection(name: string, artDirection: string, primary: boolean) {
  const label = name.trim();
  const generic = genericProp.exec(label);
  const role = generic?.[1]?.toLowerCase();
  const accent = primary ? 'the signature motif'
    : 'a complementary accessory with a distinct identity and silhouette from the signature motif';
  const subject = !generic ? `Approved subject: ${label}.`
    : role ? `Use the object named for the ${role} role in the concept direction. If unspecified, choose one prominent thematic accent as ${accent}.`
      : `Choose one prominent thematic accent as ${accent}.`;
  return `${subject}\nPaint one prominent, centered standalone object with a clean silhouette. `
    + 'Frame it so its longest side fills 70–80% of the corresponding image dimension. '
    + 'Show the entire object and its base or feet, with breathing room on all sides for glow and shadow. '
    + 'Use a solid neutral studio background. Omit the landscape, horizon, other objects, cast shadows and text. '
    + 'Use the concept palette, materials, lighting and art style. Leave scene placement to assembly.\n'
    + `Concept direction: ${artDirection}`;
}

function request(job: Job, plan: ApprovedBreakdown, state: State) {
  const layers = subjects(plan);
  const subject = state.repairs.length ? layers.find(e => e.id === state.repairs[0])! : layers[state.previews.length]!;
  const source = { sourceId: plan.conceptId, dimensions: plan.source };
  const { region, name, kind } = subject;
  if ('artDirection' in state) {
    const artwork = state.workflows.regenerate;
    const studioProp = kind === 'prop' && artwork.id === 'flux-artwork' && artwork.version === 'v2';
    const prompt = (studioProp
      ? studioPropDirection(name, state.artDirection, subject === layers.find(layer => layer.kind === 'prop'))
      : direction(subject, plan, state.artDirection)).slice(0, 8192).toWellFormed();
    const operation: OperationInput['operation'] = kind === 'background'
      ? { kind: 'inpaint', ...source, regions: layers.slice(1).map(e => e.region), prompt }
      : { kind: 'regenerate', ...source, region, prompt };
    return { subject, input: { operation, workflow: state.workflows[operation.kind], seed: layerSeed(job, subject.id) } };
  }
  const operation: OperationInput['operation'] = kind === 'background'
    ? { kind: 'inpaint', ...source, regions: layers.slice(1).map(e => e.region),
      prompt: ('Empty scenery only, no props, frame, reels or symbols. ' + name).slice(0, 8192) }
    : job.stepRetries || state.repairs.length
      ? { kind: 'regenerate', ...source, region,
        prompt: ('Preserve the complete silhouette and lighting of the reference ' + name).slice(0, 8192) }
      : { kind: 'extract', ...source, region };
  const workflow = selectLayerWorkflow(operation.kind, state.workflows[operation.kind]);
  return { subject, input: { operation, workflow } };
}

export function buildResolver(db: Database, root: string, guard: Guard): JobLayerResolver {
  const store = artworkStore(db, root);
  return async (job, operation, signal) => {
    const { approval } = FrozenApproval.parse(job.payload);
    const { subject, input } = request(job, approval, State.parse(job.checkpoint));
    if (!equal(operation, input.operation) || !db.read(tx => authorized(tx, job, guard))) {
      throw new ProviderError('failed', 'Stale or mismatched build input');
    }
    const image = await readImage(store, job.projectId, approval.conceptId);
    signal.throwIfAborted();
    if (!equal(image.dimensions, approval.source)) throw new ProviderError('failed', 'Wrong source dimensions');
    return { source: image.rgba, ...(subject.kind !== 'prop' && { opening: approval.grid.opening }) };
  };
}

function report(tx: Transaction, job: Job, issues: Issue[], summary: string) {
  for (const { elementId, region, text } of issues) reportIssue(tx, job.projectId, job.id, { elementId, region, text });
  appendChat(tx, job.projectId, job.id, { kind: 'summary', text: summary });
}

type Store = ReturnType<typeof artworkStore>;
// The initial build registers each cutout one-to-one with the source.
// A box inside a crop can still show scenery or a different prop. Only
// attribute it to one cutout when its artwork covers the entire box or
// independent rail evidence explains why frame pixels are missing.
function covers(crop: Region, rgba: Uint8Array, box: Region, missingRails: boolean) {
  const x = box.x - crop.x, y = box.y - crop.y;
  if (x < 0 || y < 0 || x + box.width > crop.width || y + box.height > crop.height) return false;
  if (missingRails) return true;
  for (let row = y; row < y + box.height; row++) {
    for (let col = x; col < x + box.width; col++) {
      if (rgba[(row * crop.width + col) * 4 + 3] !== 255) return false;
    }
  }
  return true;
}

async function review(store: Store, state: State, plan: ApprovedBreakdown,
  scene: ReturnType<typeof openRevision>, reference: Reference) {
  const concept = await readImage(store, plan.projectId, plan.conceptId);
  const { composition, images } = await renderLayers(store, scene);
  // Compare the immutable first revision. No later artist pixels enter either raster.
  const changes = compareComposition({ concept, composition, source: plan.source, grid: plan.grid, artistChanges: [] });
  const [plate, frame, ...props] = subjects(plan);
  const cutouts = [...props, frame!].map(subject => {
    const variant = scene.variants.find(v => v.assetId === subject.id)!;
    return { subject, crop: variant.crop, rgba: images.get(variant.id)! };
  });
  for (const { region, category } of changes) {
    const missingRails = state.issues.some(i => i.origin === 'rail' && i.elementId === frame!.id && overlaps(i.region, region));
    const owners = cutouts.filter(c => covers(c.crop.region, c.rgba, region,
      missingRails && c.subject.kind === 'frame' && !props.some(p => overlaps(p.region, region))));
    const layer = owners.length === 1 && !equal(region, plate!.region) ? owners[0]!.subject : plate!;
    state.issues.push({ elementId: layer.id, region, origin: 'comparison', text: category === 'unavailable'
      ? 'Comparison unavailable. Inspect this area.' : 'Visible difference in the first pass. Compare this area with the concept.' });
  }
  for (const { subject: prop, crop, rgba } of cutouts) {
    if (prop.kind !== 'prop') continue;
    if (!changes.some(c => c.category === 'difference' && overlaps(c.region, prop.region))) continue;
    const cutout = { dimensions: crop.output, rgba };
    const advice = assessCutout({ cutout, crop, reference: await reference(plan, prop) });
    for (const finding of advice.findings) {
      if (finding.category === 'silhouette') continue;
      state.issues.push({ elementId: prop.id, region: finding.region, origin: 'cutout',
        text: 'Check the cutout (' + finding.category + '). Compare, Refine or Retry.' });
      if (finding.action === 'regenerate') state.repairs.push(prop.id);
    }
  }
}

function matchesReference(candidate: Image, expected: Image | null, concept: Image, region: Region) {
  if (!expected || !equal(expected.dimensions, candidate.dimensions)) return false;
  for (let p = 0; p < candidate.rgba.length; p += 4) {
    if (candidate.rgba[p + 3] !== expected.rgba[p + 3]) return false;
    if (!candidate.rgba[p + 3]) continue;
    const x = region.x + (p / 4) % region.width, y = region.y + Math.floor(p / 4 / region.width);
    const i = (y * concept.dimensions.width + x) * 4;
    for (let c = 0; c < 3; c++) if (Math.abs(concept.rgba[i + c]! - candidate.rgba[p + c]!) > 16) return false;
  }
  return true;
}

// Only the JSON checkpoint survives settlement. Keep staged files bound to
// the decision across a busy writer retry, even if a router recreates handlers.
const publication = Symbol('build publication');
type BuildStep = Advance & { [publication]?: (tx: Transaction, job: Job) => void };

function advance(state: State, progress: number, write?: (tx: Transaction, job: Job) => void): BuildStep {
  return { kind: 'advance', progress, checkpoint: state, ...(write && { [publication]: write }) };
}

export function buildHandler(db: Database, root: string, guard: Guard,
  reference: Reference = async () => null): Handler {
  const store = artworkStore(db, root);
  function finish(tx: Transaction, job: Job, state: State) {
    const names = FrozenApproval.parse(job.payload).approval.elements
      .filter(e => state.issues.some(issue => issue.elementId === e.id)).map(e => e.name).join(', ');
    const next = 'artDirection' in state ? ' Compare the assembly with the approved concept.' : '';
    report(tx, job, state.issues, ('Scene ready for editing. Inspect the new background.' + next
      + (names ? ` Inspect flagged areas on ${names} before refining or retrying.` : '')).slice(0, 8192));
  }
  return {
    input(job) {
      const { approval } = FrozenApproval.parse(job.payload);
      if (job.progress === 0) return { local: async () => {
        const initial = job.checkpoint !== null ? State.parse(job.checkpoint) : {
          workflows: { inpaint: selectLayerWorkflow('reconstruct'), extract: selectLayerWorkflow('extract'),
          regenerate: selectRepairWorkflow() }, previews: [], issues: [], repairs: [] };
        if (!validGeometry(approval, 'artDirection' in initial)) return { kind: 'blocked' };
        return advance(initial, 0.01);
      } };
      const state = State.parse(job.checkpoint);
      if (state.previews.length < subjects(approval).length || state.repairs.length) {
        return request(job, approval, state).input;
      }
      return { local: async () => {
        const scene = db.read(tx => {
          const result = readJob(tx, job.projectId, job.id).result;
          if (!authorized(tx, job, guard) || result?.kind !== 'build') return;
          return openRevision(tx, scope(tx, job.projectId), result.revisionId);
        });
        if (!scene) return { kind: 'blocked' };
        // Differences from the concept are expected for independent artwork.
        // Keep the concept and first revision available for manual comparison.
        if (!('artDirection' in state)) await review(store, state, approval, scene, reference);
        return state.repairs.length ? advance(state, 0.9) : advance(state, 1, (tx, active) => finish(tx, active, state));
      } };
    },
    async prepare(job, result) {
      const { approval } = FrozenApproval.parse(job.payload);
      const state = State.parse(job.checkpoint);
      const { input, subject } = request(job, approval, state);
      if (!db.read(tx => authorized(tx, job, guard))) return { kind: 'blocked' };
      if (!equal(result.layer?.operation, input.operation) || !equal(result.workflow, input.workflow)) {
        return { kind: 'reject' };
      }
      const independent = 'artDirection' in state;
      const concept = independent ? undefined : await readImage(store, job.projectId, approval.conceptId);
      const assessment = assessLayer(approval, subject, result, concept);
      if (!assessment) return { kind: 'reject' };
      // Lighting clearance belongs to this prop variant, just like its mask.
      const origin = subject.kind === 'prop' ? 'cutout' : 'layer';
      for (const issue of assessment.issues) state.issues.push({ origin, ...issue });
      const index = subjects(approval).findIndex(e => e.id === subject.id);
      const parent = state.repairs.length ? db.read(tx => getArtwork(tx, job.projectId, state.previews[index]!).variant) : undefined;
      const { insert, variant } = await stageLayer(store, approval, subject, result, concept,
        parent?.pivot ?? assessment.pivot, parent);
      state.previews.push(variant.id);
      if (parent && concept) {
        state.repairs.shift();
        const matches = !assessment.issues.length && matchesReference(result, await reference(approval, subject),
          concept, subject.region);
        return advance(state, state.repairs.length ? 0.9 : 1, (tx, active) => {
          insert(tx);
          const saved = readJob(tx, active.projectId, active.id).result;
          if (saved?.kind !== 'build') throw new Error('No initial build');
          let applied = false;
          if (matches) {
            try {
              editScene(tx, scope(tx, job.projectId), { commandId: randomUUID(), expectedRevision: saved.revisionId,
                target: subject.id, edit: { type: 'SelectVariant', variantId: variant.id, variant },
                expected: { type: 'SelectVariant', variantId: parent.id } }, { actor: 'director', promptId: job.id });
              applied = true;
              // The replacement passed both mask and lighting checks. Keep
              // first-pass comparisons and untagged legacy findings.
              state.issues = state.issues.filter(issue => issue.origin !== 'cutout' || issue.elementId !== subject.id);
            } catch (error) {
              if (!(error instanceof RevisionConflict || error instanceof LockError)) throw error;
            }
          }
          if (!applied) {
            saved.alternatives = [...(saved.alternatives ?? []), { elementId: subject.id, variant }];
          }
          publishResult(tx, job.projectId, job.id, { ...saved, previews: state.previews });
          appendChat(tx, job.projectId, job.id, { kind: 'director', text: (subject.name + (applied
            ? ' updated. Compare the correction with the original.' : ' alternative saved. Your selection is unchanged.')).slice(0, 8192) });
          if (!state.repairs.length) finish(tx, active, state);
        });
      }
      const count = subjects(approval).length;
      return advance(state, 0.8 * state.previews.length / count, (tx, active) => {
        insert(tx);
        const { projectId, id } = active;
        const previews = state.previews;
        if (previews.length < count) {
          publishResult(tx, projectId, id, { kind: 'buildPreview', previews });
          return;
        }
        const variants = previews.map(file => getArtwork(tx, projectId, file).variant);
        const { scene } = initialize(tx, scope(tx, projectId), approval, {
          type: 'InitializeScene', commandId: randomUUID(), planRevision: approval.planRevision,
          approvalId: approval.approvalId, document: assemble(approval, variants),
        }, id);
        publishResult(tx, projectId, id, { kind: 'build', revisionId: scene.revisionId, previews });
      });
    },
    canPublish(tx, job) {
      if (!authorized(tx, job, guard)) return false;
      const built = readJob(tx, job.projectId, job.id).result?.kind === 'build';
      return built || openScene(tx, scope(tx, job.projectId)).scene.state === 'unbuilt';
    },
    publish(tx, job, step: BuildStep) {
      step[publication]?.(tx, job);
    },
    exhausted(job) {
      if (!job.checkpoint) return;
      const state = State.parse(job.checkpoint);
      if (!state.repairs.length) return;
      const { approval } = FrozenApproval.parse(job.payload);
      const { subject } = request(job, approval, state);
      state.repairs.shift();
      state.issues.push({ elementId: subject.id, region: subject.region, origin: 'layer',
        text: 'Automatic correction exhausted its retry limit. Compare or Retry this prop.' });
      return state.repairs.length ? advance(state, job.progress) : advance(state, 1, (tx, active) => finish(tx, active, state));
    },
    stopped(tx, job, now) {
      if (job.state !== 'running') {
        if (!reservedApproval(tx, job, now)) return;
        const built = readJob(tx, job.projectId, job.id).result?.kind === 'build';
        const issues = built ? State.parse(job.checkpoint).issues : [];
        report(tx, job, issues, 'The saved workflow or a required dependency is unavailable. '
          + (built ? 'Review stopped. Keep editing and compare flagged regions.' : 'Build stopped. Completed previews are saved.'));
        return;
      }
      if (!authorized(tx, job, guard)) return;
      const result = readJob(tx, job.projectId, job.id).result;
      if (result?.kind === 'build') {
        report(tx, job, State.parse(job.checkpoint).issues, 'Review incomplete. Keep editing and compare flagged regions.');
      } else {
        report(tx, job, [], 'Build stopped. Inspect the region and opening, then confirm a corrected plan. Completed previews are saved.');
        return 'blocked';
      }
    },
  };
}
