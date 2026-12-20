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
    return {
      requestId: input.requestId, workflow: input.workflow, provider: 'fake', model: 'garden',
      dimensions: { ...approval.source }, rgba: syntheticImages().get(approval.conceptId)!,
    };
  },
};
