import sharp from 'sharp';
import type { ImageOperations } from '../contracts/index.ts';
import { syntheticImages } from './images.ts';
import { approval } from './scenes.ts';

export * from './images.ts';
export * from './scenes.ts';

// A fixed synthetic response. No workflow execution or external I/O.
export const fakeOperations: ImageOperations = {
  async available(workflow) {
    return workflow.id === 'garden' && workflow.version === 'v1';
  },
  async run(input, signal) {
    signal.throwIfAborted();
    if (!await fakeOperations.available(input.workflow)) throw new Error('Unavailable fixture workflow');
    const result = {
      requestId: input.requestId, workflow: input.workflow, provider: 'fake', model: 'garden',
      dimensions: { ...approval.source }, rgba: syntheticImages().get(approval.conceptId)!,
    };
    const { operation } = input;
    if (operation.kind !== 'concept') return result;
    const { rgba, ...identity } = result;
    const png = await sharp(rgba, { raw: { ...result.dimensions, channels: 4 } }).png().toBuffer();
    const provenance = {
      ...identity, seed: input.seed ?? 0, prompt: operation.prompt, instructions: operation.instructions,
      references: operation.references, settings: { fixture: approval.conceptId },
    };
    return { ...result, png, provenance };
  },
};
