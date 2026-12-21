import { openApiDatabase } from '../api/database.ts';
import { creativeWorker } from './creative.ts';
import { runWorker } from './runner.ts';

const { SCENERRA_DATABASE: path, SCENERRA_COMFY_ORIGIN: origin, SCENERRA_ARTWORK_ROOT: root } = process.env;
if (!path || !origin) throw new Error('Set SCENERRA_DATABASE and SCENERRA_COMFY_ORIGIN');

const db = await openApiDatabase(path);
const stop = new AbortController();
const shutdown = () => stop.abort();
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
try {
  const worker = creativeWorker(db, root ?? path + '.artwork');
  await runWorker(db, worker.provider(origin), worker.handler, stop.signal);
} finally {
  process.off('SIGINT', shutdown);
  process.off('SIGTERM', shutdown);
  db.close();
}
