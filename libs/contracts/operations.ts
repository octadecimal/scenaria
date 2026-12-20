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
// JSON serializes -0 as 0. Correlate against the same value on the wire.
const seed = z.int().nonnegative().transform(value => value === 0 ? 0 : value);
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
  seed: seed.optional(),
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

const identity = {
  requestId: Id,
  dimensions: Dimensions,
  workflow: Workflow,
  provider: Id,
  model: z.string().min(1),
};

export const GenerationProvenance = z.strictObject({
  ...identity,
  seed,
  prompt,
  instructions: z.string().optional(),
  references: z.array(Id),
  settings: z.record(z.string().min(1), z.json()),
});
export type GenerationProvenance = z.infer<typeof GenerationProvenance>;

// Validate the header at the shared boundary. The provider decodes the full PNG.
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
export const OperationResult = z.strictObject({
  ...identity,
  rgba: z.instanceof(Uint8Array),
  provenance: GenerationProvenance.optional(),
  png: z.instanceof(Uint8Array).optional(),
}).refine(({ rgba, dimensions }) => rgba.length === dimensions.width * dimensions.height * 4,
  'Expected four bytes per pixel')
  .refine(({ png, provenance, requestId, dimensions, workflow, provider, model }) => {
    if (!png || !provenance) return !png && !provenance;
    if (png.byteLength < 33 || !pngSignature.every((byte, i) => png[i] === byte)) return false;
    const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
    return header.getUint32(12) === 0x49484452 // IHDR
      && header.getUint32(16) === dimensions.width && header.getUint32(20) === dimensions.height
      && provenance.requestId === requestId && provenance.provider === provider && provenance.model === model
      && provenance.workflow.id === workflow.id && provenance.workflow.version === workflow.version
      && provenance.dimensions.width === dimensions.width && provenance.dimensions.height === dimensions.height;
  }, 'Operation evidence mismatch');
export type OperationResult = z.infer<typeof OperationResult>;

export type ProbeResult = 'ready' | 'offline' | 'unknown_workflow' | 'missing_dependency';

export interface ImageOperations {
  probe?(workflow: Workflow, signal?: AbortSignal): Promise<ProbeResult>;
  available(workflow: Workflow): Promise<boolean>;
  run(input: OperationInput, signal: AbortSignal): Promise<OperationResult>;
}
