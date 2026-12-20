import { z } from 'zod';
import { Dimensions, Id, Point, Region } from './geometry.ts';
import { ApprovedBreakdown, VariantRef } from './scene.ts';
import { EventEnvelope, JobState } from './operations.ts';

const text = z.string().max(8192).regex(/\S/);
const requestId = Id.max(128);
const attempt = z.int().positive();
const sequence = z.int().positive();
const references = z.array(Id.max(128)).max(32);
const target = { revisionId: Id, elementId: Id, variantId: Id };

export const ConceptRequest = z.strictObject({
  kind: z.literal('concept'), prompt: text, references,
  dimensions: Dimensions.refine(({ width, height }) =>
    width <= 8192 && height <= 8192 && width * height <= 16_777_216),
});
export const SubmitJob = z.strictObject({ requestId, payload: ConceptRequest });
export const ConfirmPlan = z.strictObject({
  requestId, conceptId: Id, planRevision: z.int().positive(), source: Dimensions,
});
export const FrozenApproval = z.strictObject({
  kind: z.literal('build'), approval: ApprovedBreakdown, references,
});
export type FrozenApproval = z.infer<typeof FrozenApproval>;
export const Refinement = z.strictObject({
  kind: z.literal('refine'), ...target,
  change: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('prompt'), prompt: text }),
    z.strictObject({ kind: z.literal('mask'), marks: z.array(z.strictObject({
      mode: z.enum(['keep', 'remove']), radius: z.number().positive(), points: z.array(Point).min(1),
    })).min(1) }),
  ]),
});
export const SelectCandidate = z.strictObject({ requestId, ...target, candidateId: Id });
export const ApplyCandidate = SelectCandidate.extend({ confirmation: z.string().optional() });
export const SubmitRefinement = z.strictObject({
  requestId, payload: Refinement, workflow: z.literal('latest').optional(),
  upgradeOf: Id.optional(),
  sourceId: Id.optional(), maskId: Id.optional(),
}).refine(({ payload, sourceId, maskId }) => payload.change.kind === 'mask'
  ? !!sourceId && !!maskId && payload.change.marks.reduce((n, m) => n + m.points.length, 0) <= 16384
  : !sourceId && !maskId);
export const RetryElement = z.strictObject({
  kind: z.literal('retryElement'), jobId: Id, elementId: Id, issueId: Id,
  upgradeOf: Id.optional(),
  strategy: z.enum(['extract', 'regenerate', 'reconstruct', 'inpaint']).optional(),
  workflow: z.literal('latest').optional(),
});
export const JobPayload = z.discriminatedUnion('kind', [
  ConceptRequest, FrozenApproval, Refinement, RetryElement,
]);
export type JobPayload = z.infer<typeof JobPayload>;
export const JobControl = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['pause', 'resume', 'cancel']) }),
  z.strictObject({ kind: z.literal('dismiss'), attempt }),
  z.strictObject({ kind: z.literal('retry'), attempt, acknowledged: z.literal(true) }),
  RetryElement.omit({ jobId: true }).extend({ requestId }),
]);
export type JobControl = z.infer<typeof JobControl>;

// Public result references are intentionally independent of private worker checkpoints.
export const JobResult = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('concept'), conceptId: Id, thumbnailId: Id.optional() }),
  z.strictObject({ kind: z.literal('buildPreview'), previews: z.array(Id).min(1) }),
  z.strictObject({
    kind: z.literal('build'), revisionId: Id, previews: z.array(Id),
    alternatives: z.array(z.strictObject({ elementId: Id, variant: VariantRef })).optional(),
  }).refine(({ previews, alternatives = [] }) =>
    new Set(alternatives.map(a => a.variant.id)).size === alternatives.length
    && new Set(alternatives.map(a => a.elementId)).size === alternatives.length
    && alternatives.every(({ variant }) => variant.effects && previews.includes(variant.id)),
  'Expected a distinct lit preview for each unapplied prop correction'),
  z.strictObject({ kind: z.literal('candidate'), elementId: Id, variantId: Id }),
]);
export type JobResult = z.infer<typeof JobResult>;
export const JobView = z.strictObject({
  id: Id, requestId: Id, state: JobState, progress: z.number().min(0).max(1),
  pauseRequested: z.boolean(), attempt, warning: z.string().nullable(), result: JobResult.nullable(),
});
export type JobView = z.infer<typeof JobView>;

export const ChatMessage = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('prompt'), prompt: text, elementId: Id.optional() }),
  z.strictObject({ kind: z.literal('action'), action: z.union([
    JobControl, z.strictObject({ kind: z.literal('build'), approvalId: Id }),
    z.strictObject({ kind: z.literal('refine'), ...target }),
    SelectCandidate.extend({ kind: z.literal('select') }),
  ]) }),
  z.strictObject({ kind: z.literal('issue'), issueId: Id, elementId: Id, region: Region.optional(), text }),
  z.strictObject({ kind: z.enum(['director', 'summary']), text }),
]);
export type ChatMessage = z.infer<typeof ChatMessage>;
export const ChatEntry = z.strictObject({
  sequence, jobId: Id, requestId: Id, attempt, message: ChatMessage,
});
export const ChatPage = z.strictObject({
  entries: z.array(ChatEntry), before: sequence.nullable(),
});
export const JobSnapshot = z.strictObject({
  projectId: Id, jobs: z.array(JobView), chat: ChatPage, cursor: z.int().nonnegative(),
});
export type JobSnapshot = z.infer<typeof JobSnapshot>;
export const ProjectEvent = EventEnvelope.extend({
  event: z.discriminatedUnion('type', [
    ...EventEnvelope.shape.event.options,
    z.strictObject({ type: z.literal('concept'), conceptId: Id, planRevision: z.int().positive() }),
    z.strictObject({ type: z.literal('chat'), jobId: Id, requestId: Id, attempt, message: ChatMessage }),
    z.strictObject({ type: z.literal('result'), jobId: Id, result: JobResult }),
  ]),
});
export type ProjectEvent = z.infer<typeof ProjectEvent>;
