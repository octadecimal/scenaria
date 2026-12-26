import type { ImageOperations } from '../../libs/contracts/index.ts';
import { DamagedFile, UnknownFile } from '../../libs/artwork/index.ts';
import type { openDatabase } from '../../libs/persistence/src/index.ts';
import { createComfyProvider, ProviderError } from '../../libs/provider/index.ts';
import type { LayerResolver } from '../../libs/provider/layers.ts';
import { runningClaim, type Job } from '../../libs/queue/index.ts';

export type JobLayerResolver = (job: Job, ...args: Parameters<LayerResolver>) => ReturnType<LayerResolver>;

// Bind the resolver to one dispatch. The domain resolver still authorizes
// the requested inputs against this job and project before reading pixels.
export function layerProvider(db: ReturnType<typeof openDatabase>, endpoint: string,
  resolve: JobLayerResolver, localRedesign: boolean | 'control' = false,
  localConceptLayers = false): ImageOperations {
  const { available, probe } = createComfyProvider(endpoint, { localRedesign, localConceptLayers });
  return {
    available, probe,
    async run(input, signal) {
      if (input.operation.kind === 'concept') throw new ProviderError('failed', 'Expected a layer request');
      const { requestId } = input;
      const active = () => {
        const job = db.read(tx => runningClaim(tx, requestId));
        if (!job) throw new ProviderError('failed', 'Inactive layer request');
        return job;
      };
      const provider = createComfyProvider(endpoint, {
        localRedesign, localConceptLayers,
        async resolve(operation, abort) {
          let result;
          try {
            result = await resolve(active(), operation, abort);
          } catch (error) {
            if (error instanceof UnknownFile || error instanceof DamagedFile) {
              throw new ProviderError('failed', 'Missing or damaged layer input');
            }
            throw error;
          }
          abort.throwIfAborted();
          active();
          return result;
        },
      });
      return provider.run(input, signal);
    },
  };
}
