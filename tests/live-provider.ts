import sharp from 'sharp';
import type { JobLayerResolver } from '../apps/worker/layer-provider.ts';
import { OperationResult, type ImageOperations } from '../libs/contracts/index.ts';
import type { openDatabase } from '../libs/persistence/src/index.ts';
import { prepareLayer } from '../libs/provider/layers.ts';
import { runningClaim } from '../libs/queue/index.ts';

// Only the sampled raster is synthetic. Use the layer adapter for source
// registration, edge correction, lighting, crop and publication evidence.
export function liveProvider(db: ReturnType<typeof openDatabase>, resolve: JobLayerResolver): ImageOperations {
  return {
    async available() { return true; },
    async run(input, signal) {
      const job = db.read(tx => runningClaim(tx, input.requestId))!;
      const layer = await prepareLayer(input, 'fixture', (op, abort) => resolve(job, op, abort), signal);
      const { width, height } = layer.size;
      const decoded = Buffer.alloc(width * height * 4);
      const frame = 'region' in input.operation && input.operation.region.width === 216;
      const color = input.operation.kind !== 'regenerate' ? [255, 255, 255, 255]
        : frame ? [246, 184, 68, 255] : [40, 175, 255, 255];
      for (let y = 0; y < height; y++) {
        const half = width * (frame ? 0.5 : y < height * 0.6 ? 0.32 : y < height * 0.85 ? 0.08 : 0.24);
        for (let x = Math.ceil(width / 2 - half); x < width / 2 + half; x++) {
          decoded.set(color, (y * width + x) * 4);
        }
      }
      const original = await sharp(decoded, { raw: { width, height, channels: 4 } }).png().toBuffer();
      const { result, provenance, variant } = await layer.finish(decoded);
      const { operation, processing, seed, settings } = provenance;
      return OperationResult.parse({ ...result, layer: { operation, processing, original, variant, seed, settings,
        ...('crop' in provenance ? { opening: provenance.opening, lighting: provenance.lighting,
          lightingClearance: provenance.lightingClearance } : {}) } });
    },
  };
}
