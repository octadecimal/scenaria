import sharp from 'sharp';
import type { JobLayerResolver } from '../apps/worker/layer-provider.ts';
import { JobPayload, OperationResult, type Dimensions, type ImageOperations } from '../libs/contracts/index.ts';
import type { openDatabase } from '../libs/persistence/src/index.ts';
import { prepareLayer } from '../libs/provider/layers.ts';
import { projectJobs, runningClaim } from '../libs/queue/index.ts';

export const themes = [
  { prompt: 'Copper lanterns in a tidal courtyard', plate: [23, 55, 77], prop: [223, 103, 47] },
  { prompt: 'Coral lamps in a violet observatory', plate: [68, 35, 81], prop: [232, 122, 134] },
] as const;
const gold = [242, 191, 75];
const cobalt = [43, 145, 247];

function raster({ width, height }: Dimensions, pixel: (x: number, y: number) => readonly number[]) {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const color = pixel(x / width, y / height);
      rgba[i] = color[0]!;
      rgba[i + 1] = color[1]!;
      rgba[i + 2] = color[2]!;
      rgba[i + 3] = color[3] ?? 255;
    }
  }
  return rgba;
}

function png(rgba: Uint8Array, size: Dimensions) {
  return sharp(rgba, { raw: { ...size, channels: 4 } }).png().toBuffer();
}

export function journeyProvider(db: ReturnType<typeof openDatabase>, resolve: JobLayerResolver) {
  let online = true;
  const calls: { project: string; operation: string; workflow: string }[] = [];
  let holdBuild: Promise<void> | undefined;
  const provider: ImageOperations = {
    async available() { return online; },
    async run(input, signal) {
      const job = db.read(tx => runningClaim(tx, input.requestId));
      if (!job) throw new Error('Expected a running fixture claim');
      const { projectId: project } = job;
      const { operation, requestId, workflow } = input;
      calls.push({ project, operation: operation.kind, workflow: workflow.id + '/' + workflow.version });
      const prompts = db.read(tx => projectJobs(tx, project).map(j => JobPayload.parse(j.payload)));
      const first = prompts.find(p => p.kind === 'concept');
      const theme = themes.find(t => t.prompt === first?.prompt) ?? themes[0];
      if (operation.kind === 'concept') {
        const { dimensions, prompt, instructions, references } = operation;
        const rgba = raster(dimensions, (x, y) => {
          if (y > .51 && y < .86 && ((x > .055 && x < .14) || (x > .86 && x < .945))) return theme.prop;
          if (x > .155 && x < .845 && y > .115 && y < .885 &&
              (x < .214 || x > .786 || y < .202 || y > .798)) return gold;
          return theme.plate;
        });
        const identity = { requestId, workflow, dimensions, provider: 'synthetic', model: 'creative-fixture-v1' };
        return OperationResult.parse({ ...identity, rgba, png: await png(rgba, dimensions),
          provenance: { ...identity, seed: 123, prompt, instructions, references, settings: {} } });
      }

      if (operation.kind === 'inpaint' && holdBuild) {
        // Abort releases a held sample if the test fails before it resumes the worker.
        await new Promise<void>((done, fail) => {
          const abort = () => fail(signal.reason);
          signal.addEventListener('abort', abort, { once: true });
          void holdBuild!.then(() => { signal.removeEventListener('abort', abort); done(); });
          if (signal.aborted) abort();
        });
      }
      const layer = await prepareLayer({ ...input, seed: 123 }, 'fixture', (op, abort) => resolve(job, op, abort), signal);
      const { size } = layer;
      let decoded: Uint8Array;
      if (operation.kind === 'inpaint') {
        decoded = raster(size, () => theme.plate);
      } else if (operation.kind === 'regenerate') {
        decoded = raster(size, (x, y) => (x > .27 && x < .69 && y > .17 && y < .76)
          ? cobalt : [0, 0, 0, 0]);
      } else {
        const upload = await sharp(layer.upload.bytes).ensureAlpha().raw().toBuffer();
        const ink = operation.kind === 'extract' && operation.region.width > operation.dimensions.width / 2
          ? gold : theme.prop;
        decoded = raster(size, (x, y) => {
          const i = (Math.round(y * size.height) * size.width + Math.round(x * size.width)) * 4;
          const coverage = operation.kind === 'refine'
            ? upload[i + 2] ? 0 : Math.max(upload[i]!, upload[i + 1]!)
            : ink.every((value, c) => upload[i + c] === value) ? 255 : 0;
          return [coverage, coverage, coverage];
        });
      }
      const original = await png(decoded, size);
      const { result, provenance, variant } = await layer.finish(decoded);
      const { processing, seed, settings } = provenance;
      return OperationResult.parse({ ...result, provider: 'synthetic', layer: {
        operation, processing, original, variant, seed, settings,
        ...('crop' in provenance ? { opening: provenance.opening, lighting: provenance.lighting,
          lightingClearance: provenance.lightingClearance } : {}),
      } });
    },
  };
  return { provider, calls, setOnline: (value: boolean) => { online = value; },
    holdNextPlate() {
      const held = Promise.withResolvers<void>();
      holdBuild = held.promise;
      return () => { holdBuild = undefined; held.resolve(); };
    },
  };
}
