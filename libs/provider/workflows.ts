import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { GenerationProvenance, OperationInput, Workflow } from '../contracts/index.ts';

export class ProviderError extends Error {
  readonly kind: 'unavailable' | 'failed' | 'interrupted';

  constructor(kind: ProviderError['kind'], message: string) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
  }
}

const model = 'flux1-dev-fp8.safetensors';
const settings = { steps: 20, guidance: 3.5, cfg: 1, sampler: 'euler', scheduler: 'simple', denoise: 1 };
const latest = { id: 'flux-concept', version: 'v1' };
const side = z.int().min(16).max(2048).multipleOf(16);
const dimensions = z.strictObject({ width: side, height: side })
  .refine(size => size.width * size.height <= 1_572_864);
const text = z.string().max(8192);

export const ConceptProvenance = GenerationProvenance.extend({
  provider: z.literal('comfyui'), dimensions, prompt: text.regex(/\S/),
  instructions: text.optional(), references: z.array(z.never()).length(0),
  settings: z.strictObject({
    steps: z.int().positive(), guidance: z.number(), cfg: z.number(),
    sampler: z.string().min(1), scheduler: z.string().min(1), denoise: z.number().min(0).max(1),
  }),
});
export type ConceptProvenance = z.infer<typeof ConceptProvenance>;

// Only this module defines graph structure. Text is always a literal input.
function fluxV1(record: ConceptProvenance, prefix: string) {
  const { prompt, instructions, seed, dimensions, settings } = record;
  return {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: record.model } },
    '2': { class_type: 'CLIPTextEncode', inputs: {
      clip: ['1', 1], text: instructions ? prompt + '\n' + instructions : prompt,
    } },
    '3': { class_type: 'FluxGuidance', inputs: { conditioning: ['2', 0], guidance: settings.guidance } },
    '4': { class_type: 'CLIPTextEncode', inputs: { clip: ['1', 1], text: '' } },
    '5': { class_type: 'EmptySD3LatentImage', inputs: { ...dimensions, batch_size: 1 } },
    '6': { class_type: 'KSampler', inputs: {
      model: ['1', 0], positive: ['3', 0], negative: ['4', 0], latent_image: ['5', 0],
      seed, steps: settings.steps, cfg: settings.cfg, sampler_name: settings.sampler,
      scheduler: settings.scheduler, denoise: settings.denoise,
    } },
    '7': { class_type: 'VAEDecode', inputs: { samples: ['6', 0], vae: ['1', 2] } },
    '8': { class_type: 'SaveImage', inputs: { images: ['7', 0], filename_prefix: prefix } },
  };
}

const registry = new Map([
  ['flux-concept/v1', {
    graph: fluxV1, model, settings, output: '8',
    nodes: ['CheckpointLoaderSimple', 'CLIPTextEncode', 'FluxGuidance', 'EmptySD3LatentImage',
      'KSampler', 'VAEDecode', 'SaveImage'],
  }],
]);

export function lookup(workflow: Workflow) {
  return registry.get(workflow.id + '/' + workflow.version);
}

export function selectConceptWorkflow(recorded?: Workflow, choice?: 'latest'): Workflow {
  const parsed = Workflow.optional().safeParse(recorded);
  if (!parsed.success || (choice !== undefined && choice !== 'latest')) {
    throw new ProviderError('failed', 'Invalid recorded workflow or upgrade choice');
  }
  if (parsed.data && parsed.data.id !== latest.id) {
    throw new ProviderError('unavailable', 'Unknown concept workflow');
  }
  return !parsed.data || choice === 'latest' ? { ...latest } : parsed.data;
}

export function prepareConcept(raw: unknown, prefix: string) {
  const parsed = OperationInput.safeParse(raw);
  if (!parsed.success || parsed.data.operation.kind !== 'concept') {
    throw new ProviderError('failed', 'Invalid concept request');
  }
  const { requestId, workflow, operation, seed } = parsed.data;
  const entry = lookup(workflow);
  if (!entry) {
    throw new ProviderError('unavailable', 'Recorded workflow unavailable. Choose latest explicitly to upgrade.');
  }
  const record = ConceptProvenance.safeParse({
    requestId, workflow, provider: 'comfyui', model: entry.model, settings: entry.settings,
    seed: seed ?? randomInt(2 ** 32), prompt: operation.prompt, instructions: operation.instructions,
    dimensions: operation.dimensions, references: operation.references,
  });
  if (!record.success) throw new ProviderError('failed', 'Unsupported concept inputs');
  return { provenance: record.data, graph: entry.graph(record.data, prefix), output: entry.output };
}
