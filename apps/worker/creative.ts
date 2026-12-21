import { currentApproval } from '../../libs/concepts/index.ts';
import { JobPayload, type ImageOperations } from '../../libs/contracts/index.ts';
import type { openDatabase } from '../../libs/persistence/src/index.ts';
import { createComfyProvider } from '../../libs/provider/index.ts';
import type { Job } from '../../libs/queue/index.ts';
import { buildHandler, buildResolver } from './build.ts';
import { conceptHandler } from './concepts.ts';
import { layerProvider, type JobLayerResolver } from './layer-provider.ts';
import { refinementHandler, refinementResolver } from './refinements.ts';
import type { Handler } from './runner.ts';

type Database = ReturnType<typeof openDatabase>;

export function creativeWorker(db: Database, root: string, { localRedesign = false } = {}) {
  const concept = conceptHandler(db, root);
  const build = buildHandler(db, root, currentApproval);
  const refine = refinementHandler(db, root, localRedesign);
  const resolveBuild = buildResolver(db, root, currentApproval);
  const resolveRefinement = refinementResolver(db, root);

  function handlerFor(job: Job) {
    switch (JobPayload.parse(job.payload).kind) {
      case 'concept': return concept;
      case 'build': return build;
      case 'refine':
      case 'retryElement': return refine;
    }
  }

  const handler: Handler = {
    input: job => handlerFor(job).input(job),
    prepare: (job, result) => handlerFor(job).prepare(job, result),
    canPublish: (tx, job, step) => handlerFor(job).canPublish(tx, job, step),
    publish: (tx, job, step) => handlerFor(job).publish(tx, job, step),
    stopped: (tx, job, now, reason) => handlerFor(job).stopped?.(tx, job, now, reason),
    exhausted: job => handlerFor(job).exhausted?.(job),
  };
  const resolve: JobLayerResolver = (job, operation, signal) =>
    (JobPayload.parse(job.payload).kind === 'build' ? resolveBuild : resolveRefinement)(job, operation, signal);

  return {
    handler, resolve,
    provider(endpoint: string): ImageOperations & Pick<ReturnType<typeof createComfyProvider>, 'probe'> {
      const concept = createComfyProvider(endpoint, { localRedesign });
      const layers = layerProvider(db, endpoint, resolve, localRedesign);
      return {
        available: concept.available,
        probe: concept.probe,
        run: (input, signal) => (input.operation.kind === 'concept' ? concept : layers).run(input, signal),
      };
    },
  };
}
