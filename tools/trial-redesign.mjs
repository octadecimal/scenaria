import { randomBytes } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { parseArgs } from 'node:util';
import { hash } from '@node-rs/argon2';
import { preview } from 'vite';
import { createApi } from '../dist/node/apps/api/http.js';
import { migrateApiDatabase, openApiDatabase } from '../apps/api/database.ts';
import { creativeWorker } from '../apps/worker/creative.ts';
import { runWorker } from '../apps/worker/runner.ts';
import { credentials, insertAccount } from '../libs/projects/index.ts';
import { seedRedesignScene } from './trial-scene.ts';

const { values } = parseArgs({ options: {
  'api-trial': { type: 'boolean', default: false },
  'worker-trial': { type: 'boolean', default: false },
  comfy: { type: 'string' },
  port: { type: 'string', default: '4494' },
  workspace: { type: 'string', default: join(process.env.LOCALAPPDATA ?? homedir(), 'Scenerra-RedesignTrial') },
} });

const host = '127.0.0.1';
const port = Number(values.port);
if (!/^[0-9]+$/.test(values.port) || port < 1024 || port > 65535) throw new Error('Supply a local --port from 1024 to 65535.');
if (!values.comfy || !/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(values.comfy) || !new URL(values.comfy).port) {
  throw new Error('Supply --comfy http://127.0.0.1:PORT for a dedicated private ComfyUI instance.');
}
if (Number(new URL(values.comfy).port) === port) throw new Error('Use different editor and ComfyUI ports.');
if (!isAbsolute(values.workspace)) throw new Error('Supply an absolute --workspace path.');

const origin = 'http://' + host + ':' + port;
const marker = 'redesign-trial.key';
try {
  await mkdir(values.workspace);
  await writeFile(join(values.workspace, marker), randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
const workspace = await realpath(values.workspace);
const rawKey = await readFile(join(workspace, marker), 'utf8').catch(() => '');
if (!/^[a-f0-9]{64}$/.test(rawKey)) throw new Error('Use a new workspace directory or an existing workspace created by this launcher.');

const artworkRoot = join(workspace, 'art');
const db = await openApiDatabase(join(workspace, 'trial.sqlite'));
const stop = new AbortController();
const shutdown = () => stop.abort();
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
// Support graceful, instance-specific shutdown from an interactive terminal or a parent process.
const quit = chunk => { if (chunk.toString().trim() === 'q') shutdown(); };
process.stdin.on('data', quit);
let api;
let ui;
try {
  await migrateApiDatabase(db);
  const digest = await hash('test');
  const ownerId = db.write(tx => {
    return credentials(tx, 'artist')?.id ?? insertAccount(tx, 'artist', digest);
  });
  await seedRedesignScene(db, workspace, ownerId);
  api = await createApi({ db, origin, key: Buffer.from(rawKey, 'hex'), artworkRoot,
    localComparison: values['api-trial'] });
  await api.listen(0, host);
  ui = await preview({
    configFile: false, build: { outDir: 'dist/harness' },
    preview: { host, port, strictPort: true, cors: false,
      proxy: { '^/(projects|session|concepts)(/|$)': { target: await api.getUrl() } } },
  });
  const worker = creativeWorker(db, artworkRoot, { localComparison: values['worker-trial'] });
  console.log('Redesign trial: ' + origin);
  console.log('Workspace: ' + workspace);
  console.log('Comparison opt-in: API ' + values['api-trial'] + ', worker ' + values['worker-trial']);
  console.log('Sign in as artist, then open Redesign baseline. Stop with Ctrl+C or q followed by Enter.');
  await runWorker(db, worker.provider(values.comfy), worker.handler, stop.signal);
} finally {
  process.stdin.off('data', quit);
  process.stdin.pause();
  process.off('SIGINT', shutdown);
  process.off('SIGTERM', shutdown);
  const closed = await Promise.allSettled([ui?.close(), api?.close()]);
  db.close();
  for (const result of closed) if (result.status === 'rejected') {
    console.error(result.reason);
    process.exitCode = 1;
  }
}
