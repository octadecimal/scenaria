import { z } from 'zod';
import { contains, Dimensions, Id, Point, Region } from './geometry.ts';

export const JobState = z.enum([
  'queued', 'waiting', 'running', 'paused', 'interrupted', 'blocked', 'failed', 'cancelled', 'completed',
]);
export type JobState = z.infer<typeof JobState>;

export const EventEnvelope = z.strictObject({
  projectId: Id,
  sequence: z.int().positive(),
  event: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('job'), jobId: Id, state: JobState, progress: z.number().min(0).max(1) }),
    z.strictObject({ type: z.literal('revision'), sceneId: Id, revisionId: Id }),
  ]),
});
export type EventEnvelope = z.infer<typeof EventEnvelope>;

const prompt = z.string().regex(/\S/);
const source = { sourceId: Id, dimensions: Dimensions };
const mark = z.strictObject({
  mode: z.enum(['keep', 'remove']),
  radius: z.number().positive(),
  points: z.array(Point).min(1),
});

export const Workflow = z.strictObject({ id: Id, version: Id });
export type Workflow = z.infer<typeof Workflow>;

export const OperationInput = z.strictObject({
  requestId: Id,
  workflow: Workflow,
  seed: z.int().nonnegative().optional(),
  operation: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('concept'), prompt, dimensions: Dimensions,
      instructions: z.string().optional(), references: z.array(Id),
    }),
    z.strictObject({ kind: z.literal('extract'), ...source, region: Region }),
    z.strictObject({ kind: z.literal('inpaint'), ...source, regions: z.array(Region).min(1), prompt }),
    z.strictObject({ kind: z.literal('refine'), ...source, maskId: Id, marks: z.array(mark).min(1) }),
    z.strictObject({ kind: z.literal('regenerate'), ...source, region: Region, prompt }),
  ]),
}).refine(({ operation }) => {
  const { dimensions } = operation;
  switch (operation.kind) {
    case 'concept': return true;
    case 'extract':
    case 'regenerate': return contains(dimensions, operation.region);
    case 'inpaint': return operation.regions.every(region => contains(dimensions, region));
    case 'refine': return operation.marks.every(stroke => stroke.points.every(({ x, y }) =>
      x >= 0 && x < dimensions.width && y >= 0 && y < dimensions.height));
  }
}, 'Operation lies outside the source');
export type OperationInput = z.infer<typeof OperationInput>;

export const OperationResult = z.strictObject({
  requestId: Id,
  dimensions: Dimensions,
  rgba: z.instanceof(Uint8Array),
  workflow: Workflow,
  provider: Id,
  model: z.string().min(1),
}).refine(({ rgba, dimensions }) => rgba.length === dimensions.width * dimensions.height * 4,
  'Expected four bytes per pixel');
export type OperationResult = z.infer<typeof OperationResult>;

export interface ImageOperations {
  available(workflow: Workflow): Promise<boolean>;
  run(input: OperationInput, signal: AbortSignal): Promise<OperationResult>;
}
