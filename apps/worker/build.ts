import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { z } from 'zod';
import { artworkStore, getArtwork } from '../../libs/artwork/index.ts';
import { reservedApproval } from '../../libs/concepts/index.ts';
import { frameOpeningFits, FrozenApproval, Id, Region, type ApprovedBreakdown, type OperationInput } from '../../libs/contracts/index.ts';
import { appendChat, publishResult, readJob, reportIssue } from '../../libs/jobs/index.ts';
import type { openDatabase, Snapshot, Transaction } from '../../libs/persistence/src/index.ts';
import { ProviderError } from '../../libs/provider/index.ts';
import { currentClaim, type Advance, type Job } from '../../libs/queue/index.ts';
import { initialize, openRevision, openScene } from '../../libs/revisions/index.ts';
import { provisionalSymbols } from '../../libs/scene/index.ts';
import {
  assemble, assessLayer, layerSeed, readImage, renderBuild, stageLayer, subjects, type Issue, type Subject,
} from './build-art.ts';
import type { JobLayerResolver } from './layer-provider.ts';
import type { Handler } from './runner.ts';

export { renderBuild };
type Database = ReturnType<typeof openDatabase>;
type Guard = (tx: Snapshot, job: Job) => z.infer<typeof FrozenApproval> | undefined;
const State = z.strictObject({
  artDirection: z.string(),
  workflows: z.strictObject({
    inpaint: z.strictObject({ id: z.literal('flux-scenery'), version: z.literal('v1') }),
    regenerate: z.strictObject({ id: z.literal('flux-artwork'), version: z.literal('v2') }),
  }),
  previews: z.array(Id).max(65),
  issues: z.array(z.strictObject({ elementId: Id, region: Region, text: z.string() })),
});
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

function validGeometry(plan: ApprovedBreakdown) {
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
    && frameOpeningFits(plan, 1)
    && opening.width >= columns && opening.height >= rows && symbols.every(id => provisionalSymbols.includes(id));
}

const genericProp = /^(?:(left|right)\s+)?(?:subject|prop)$/i;
const noteBreak = /(?<=[.!?])\s+|[;\r\n]+/;
const detailBreak = /\s+(?:with|featuring)\s+/i;
const placementCommand = /^(?:arrange|cent(?:er|re)|place|position|put)\b/i;
const sidePosition = /\b(?:on|at|to)\s+(?:the\s+)?(?:(?:upper|lower)\s+)?(left|right)\b(?:\s+side\b)?/gi;
const sideLead = /(?:^|,\s*|\s+and\s+)(?:and\s+)?(?:(left|right)\s*:\s*|(?:on|at|to)\s+(?:the\s+)?(?:(?:upper|lower)\s+)?(left|right)\b(?:\s+side\b)?\s*,\s*)/gi;
const placement = /\b(?:centered|centred|flanks?|flanked|(?:on|at|to) (?:the )?(?:either side|each side)|in the cent(?:er|re))\b/i;
const sceneRoles = /\b(?:reels?|slot symbols?|foreground (?:objects?|props?|subjects?))\b|\b(?:left|right|frame|props?)\s*:/i;
const size = /\b\d+\s*(?:[×x:]|by)\s*\d+\b/gi;
const frameGeometry = /\b(?:opening|aperture|grid|rails?)\b/i;
const frameNoun = /(?<![\p{L}\p{N}-])(?:(?:reel|picture)\s+)?frame(?:\s+rails)?(?![\p{L}\p{N}-])/iu;
const frameAdjectives = /^(?:[\p{L}\p{N}'’-]+\s+){0,5}$/u;
const frameRelation = /\b(?:beside|near|next|in|on|at|to|of|for|above|beneath|under|around|between|and|or)\b/i;
const frameStyle = /\b(?:arched|ornate|decorative|rectangular|carved|engraved|gilded|lacquered|wooden|metal)\b/i;
const frameMaterial = /\b(?:acrylic|alabaster|brass|bronze|ceramic|chrome|copper|enamel|glass|gold|iron|ivory|jade|lacquer|marble|oak|pearl|porcelain|silver|steel|stone|wood)[.!?]?$/i;
const frameOrnament = /^(?:[\p{L}\p{N}'’-]+\s+){0,4}(?:beading|carvings?|filigree|gears?|inlays?|moldings?|ornaments?|portholes?|reliefs?|scrollwork|studs?|trim)\b/iu;

function compositionDetail(text: string) {
  return placementCommand.test(text) || text.search(sidePosition) >= 0 || placement.test(text) || sceneRoles.test(text)
    || (frameGeometry.test(text) && text.search(size) >= 0);
}

function finishDetail(text: string) {
  const detail = text.replace(/^(?:and\s+)?(?:with\s+)?/i, '');
  const head = detail.split(/\s+(?:of|from|with|featuring)\s+/i, 1)[0]!;
  return !compositionDetail(detail) && (frameMaterial.test(head) || frameOrnament.test(head));
}

function framePhrase(clause: string) {
  const noun = frameNoun.exec(clause);
  if (!noun) return;
  const before = clause.slice(0, noun.index);
  const after = clause.slice(noun.index + noun[0].length);
  const boundary = [...before.matchAll(/\s+(?:with|featuring|behind)\s+/gi)].at(-1);
  const start = boundary ? boundary.index + boundary[0].length : 0;
  const adjectives = before.slice(start);
  // A noun phrase may follow the setting. Reject descriptive verbs, compounds
  // and references where a different object is positioned beside the frame.
  if (!frameAdjectives.test(adjectives) || frameRelation.test(adjectives) || /^\s+(?:an?|the)\b/i.test(after)) return;
  const identified = noun[0].toLowerCase() !== 'frame' || /^\s*:/.test(after) || /^(?:an?|the)\s+/i.test(adjectives)
    || frameStyle.test(adjectives) || frameMaterial.test(adjectives.trimEnd());
  if (!identified) return;
  const joins = [...after.matchAll(/\s+and\s+/gi)];
  const companion = joins.find((match, i) => !finishDetail(after.slice(match.index + match[0].length, joins[i + 1]?.index)));
  const end = companion ? noun.index + noun[0].length + companion.index : clause.length;
  return { setting: clause.slice(0, boundary?.index ?? 0), finish: clause.slice(start, end) };
}

function layerNotes(raw: string) {
  const trimmed = raw.trim();
  if (placementCommand.test(trimmed)) return { setting: '', finish: '' };
  // A leading side marker owns the object description, including its commas.
  const lead = trimmed.search(sideLead);
  const note = lead < 0 ? trimmed : trimmed.slice(0, lead);
  const setting: string[] = [];
  const finish: string[] = [];
  let afterFrame = false;
  for (const clause of note.split(/,\s*/)) {
    const phrase = framePhrase(clause);
    if (phrase) {
      if (phrase.setting) setting.push(phrase.setting);
      finish.push(phrase.finish);
      afterFrame = true;
    } else if (afterFrame && finishDetail(clause)) {
      finish.push(clause);
    } else {
      setting.push(clause);
      afterFrame = false;
    }
  }
  return { setting: setting.join(', '), finish: finish.join(', ') };
}

function contextNote(note: string) {
  const { setting } = layerNotes(note);
  return setting.split(/,\s*/).map(part => {
    const details = part.split(detailBreak);
    const lead = details[0]!;
    const theme = lead.replace(/\b\d+-reels?\s+/gi, '')
      .replace(/\s+reels?\s+(?=(?:in|at|under|amid)\b)/gi, ' style ');
    if (theme !== lead) details[0] = theme.replace(/\s+slot\b/i, '');
    const conflict = details.findIndex(compositionDetail);
    const appearance = conflict < 0 && theme === lead ? part : details.slice(0, conflict < 0 ? details.length : conflict).join(' with ');
    return appearance.replace(size, '').replace(/\s+slot(?=[.!?]?$)/i, '').replace(/\s{2,}/g, ' ').trim();
  }).filter(Boolean).join(', ');
}

function borrowsContext(label: string) {
  return label.split(/\s+/).length <= 4 && !/[,;\r\n]|[.!?]\s+/.test(label);
}

// Only short labels borrow context. Keep descriptive directions self-contained
// and discard concept clauses that specify objects by role, layout or geometry.
function conceptContext(label: string, direction: string, reference: string) {
  if (!borrowsContext(label)) return '';
  const context = direction.split(noteBreak).map(contextNote).filter(Boolean).join(' ');
  return context ? `\n${reference} (use only details compatible with this layer): ${context}` : '';
}

function frameContext(direction: string) {
  const finishes = direction.split(noteBreak).map(layerNotes)
    .map(({ finish }) => finish.replace(size, '').replace(/\s{2,}/g, ' ').trim()).filter(Boolean).join(' ');
  return finishes ? `\nFrame material and ornament reference: ${finishes}` : '';
}

function conceptSubject(direction: string, side: string) {
  const lighting = /\b(?:light|sunlight|moonlight|lighting|illumination|shadows?|glow|highlights?|lit)\b/i;
  const isSubject = (subject: string) => subject && !lighting.test(subject.split(detailBreak)[0]!) && !compositionDetail(subject);
  for (const raw of direction.split(noteBreak)) {
    const note = raw.trim();
    const leads = [...note.matchAll(sideLead)];
    for (const [index, match] of leads.entries()) {
      if ((match[1] ?? match[2])?.toLowerCase() !== side) continue;
      const subject = note.slice(match.index + match[0].length, leads[index + 1]?.index)
        .replace(/[.!?]$/, '').trim();
      if (isSubject(subject)) return subject;
    }
    let start = 0;
    for (const match of note.slice(0, leads[0]?.index).matchAll(sidePosition)) {
      const before = note.slice(start, match.index).trim();
      start = match.index + match[0].length;
      if (match[1]?.toLowerCase() !== side) continue;
      const localPhrase = before.replace(/,\s*$/, '').split(/,\s*/).at(-1)!;
      const subject = localPhrase.split(detailBreak).at(-1)!
        .replace(/^[,\s]*(?:and\s+)?(?:(?:add|place|position|put)\s+)?/i, '')
        .replace(/\s+(?:stands?|standing|sits?|sitting|rests?|resting|is|lies)\s*$/i, '')
        .trim();
      if (isSubject(subject)) return subject;
    }
  }
  return undefined;
}

function sceneryOrFrameDirection(subject: Subject, plan: ApprovedBreakdown, artDirection: string) {
  const { name, kind } = subject;
  const label = name.trim();
  const named = kind === 'background' ? !/^(background|scenery)$/i.test(label) : !/^(reel )?frame$/i.test(label);
  const { x, y, width, height } = plan.grid.opening;
  const { region } = subject;
  const left = x - region.x, top = y - region.y;
  const right = region.width - left - width, bottom = region.height - top - height;
  const instruction = kind === 'background'
    ? 'Paint an empty, unobstructed scenic environment edge to edge, with continuous ground and open foreground. '
      + 'Omit foreground subjects, frames, reels, slot symbols, signage and text.'
    : 'Paint one isolated, straight-on rectangular reel frame with four complete rails and all outer edges in view. '
      + `Its single empty central opening has a ${width}:${height} width-to-height ratio. `
      + `In a ${region.width} by ${region.height} crop, place the opening ${left} pixels from the left and ${top} from the top. `
      + `Fit the rail thicknesses to the approved margins of ${top} top, ${right} right, ${bottom} bottom and ${left} left pixels. `
      + 'Align all four inner rails to the opening edges. '
      + 'Use a plain solid neutral backdrop, also visible through the opening. '
      + 'Omit scenery, props, reels, symbols and text.';
  const subjectDirection = named ? `\nApproved ${kind}: ${label}.` : '';
  const reference = kind === 'background'
    ? conceptContext(label, artDirection, 'Setting, palette, lighting and style reference')
    : named ? '' : frameContext(artDirection);
  return instruction + subjectDirection + reference;
}

function studioPropDirection(name: string, artDirection: string, primary: boolean) {
  const label = name.trim();
  const generic = genericProp.exec(label);
  const side = generic?.[1]?.toLowerCase();
  const identity = side && conceptSubject(artDirection, side);
  const accent = primary ? 'the signature motif'
    : 'a complementary accessory with a distinct identity and silhouette from the signature motif';
  const subject = identity ? `Use this object as the isolated subject: ${identity}.`
    : generic ? `Choose one prominent thematic accent as ${accent}.` : `Approved subject: ${label}.`;
  return `${subject}\nPaint one prominent, centered standalone object with a clean silhouette. `
    + 'Frame it so its longest side fills 70–80% of the corresponding image dimension. '
    + 'Show the entire object and its base or feet, with breathing room on all sides for glow and shadow. '
    + 'Use a solid neutral studio background. Omit the landscape, horizon, other objects, cast shadows and text. '
    + 'Leave scene placement to assembly.'
    + conceptContext(label, artDirection, 'Theme, palette, materials, lighting and art style reference for the isolated object');
}

function request(job: Job, plan: ApprovedBreakdown, state: State) {
  const layers = subjects(plan);
  const subject = layers[state.previews.length]!;
  const source = { sourceId: plan.conceptId, dimensions: plan.source };
  const { region, name, kind } = subject;
  const prompt = (kind === 'prop'
    ? studioPropDirection(name, state.artDirection, subject === layers.find(layer => layer.kind === 'prop'))
    : sceneryOrFrameDirection(subject, plan, state.artDirection)).slice(0, 8192).toWellFormed();
  const operation: OperationInput['operation'] = kind === 'background'
    ? { kind: 'inpaint', ...source, regions: layers.slice(1).map(e => e.region), prompt }
    : { kind: 'regenerate', ...source, region, prompt };
  return { subject, input: { operation, workflow: state.workflows[operation.kind], seed: layerSeed(job, subject.id) } };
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

// Only the JSON checkpoint survives settlement. Keep staged files bound to
// the decision across a busy writer retry, even if a router recreates handlers.
const publication = Symbol('build publication');
type BuildStep = Advance & { [publication]?: (tx: Transaction, job: Job) => void };

function advance(state: State, progress: number, write?: (tx: Transaction, job: Job) => void): BuildStep {
  return { kind: 'advance', progress, checkpoint: state, ...(write && { [publication]: write }) };
}

export function buildHandler(db: Database, root: string, guard: Guard): Handler {
  const store = artworkStore(db, root);
  function finish(tx: Transaction, job: Job, state: State) {
    const names = FrozenApproval.parse(job.payload).approval.elements
      .filter(e => state.issues.some(issue => issue.elementId === e.id)).map(e => e.name).join(', ');
    report(tx, job, state.issues, ('Scene ready for editing. Inspect the new background.'
      + ' Compare the assembly with the approved concept.'
      + (names ? ` Inspect flagged areas on ${names} before refining or retrying.` : '')).slice(0, 8192));
  }
  return {
    input(job) {
      const { approval } = FrozenApproval.parse(job.payload);
      const checkpoint = State.safeParse(job.checkpoint);
      if (!checkpoint.success) return { local: async () => ({ kind: 'blocked' }) };
      const state = checkpoint.data;
      const count = subjects(approval).length;
      if (job.progress === 0) return { local: async () => {
        if (!validGeometry(approval) || state.previews.length) return { kind: 'blocked' };
        return advance(state, 0.01);
      } };
      if (state.previews.length > count) return { local: async () => ({ kind: 'blocked' }) };
      if (state.previews.length < count) {
        return request(job, approval, state).input;
      }
      return { local: async () => {
        const scene = db.read(tx => {
          const result = readJob(tx, job.projectId, job.id).result;
          if (!authorized(tx, job, guard) || result?.kind !== 'build') return;
          return openRevision(tx, scope(tx, job.projectId), result.revisionId);
        });
        if (!scene) return { kind: 'blocked' };
        return advance(state, 1, (tx, active) => finish(tx, active, state));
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
      const assessment = assessLayer(approval, subject, result);
      if (!assessment) return { kind: 'reject' };
      state.issues.push(...assessment.issues);
      const { insert, variant } = await stageLayer(store, approval, subject, result, assessment.pivot);
      state.previews.push(variant.id);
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
    stopped(tx, job, now) {
      if (job.state !== 'running') {
        if (!reservedApproval(tx, job, now)) return;
        const built = readJob(tx, job.projectId, job.id).result?.kind === 'build';
        const issues = built ? State.safeParse(job.checkpoint).data?.issues ?? [] : [];
        report(tx, job, issues, 'The saved workflow or a required dependency is unavailable. '
          + (built ? 'Review stopped. Keep editing and compare flagged regions.' : 'Build stopped. Completed previews are saved.'));
        return;
      }
      if (!authorized(tx, job, guard)) return;
      const result = readJob(tx, job.projectId, job.id).result;
      if (result?.kind === 'build') {
        report(tx, job, State.safeParse(job.checkpoint).data?.issues ?? [], 'Review incomplete. Keep editing and compare flagged regions.');
      } else {
        report(tx, job, [], 'Build stopped. Inspect the region and opening, then confirm a corrected plan. Completed previews are saved.');
        return 'blocked';
      }
    },
  };
}
