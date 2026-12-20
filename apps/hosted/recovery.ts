import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { z } from 'zod';
import { artworkStore, getArtwork, hasFile } from '../../libs/artwork/index.ts';
import { JobPayload, JobResult } from '../../libs/contracts/jobs.ts';
import { appMigrations } from '../../libs/migrations/index.ts';
import { openDatabase } from '../../libs/persistence/src/index.ts';
import { controlJob, getJob, settle } from '../../libs/queue/index.ts';
import { openRevision } from '../../libs/revisions/index.ts';

export interface PrivateStore {
  put(key: string, source: string): Promise<void>;
  get(key: string, destination: string): Promise<void>;
}

const database = 'scenerra.sqlite';
const Point = z.strictObject({
  version: z.literal(1), id: z.uuidv4(), captured: z.iso.datetime(),
  sha256: z.hash('sha256'), files: z.int().nonnegative(),
});
const File = z.object({
  project: z.string(), id: z.string(), batch: z.uuidv4(), slot: z.int().nonnegative(),
});

async function digest(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

// The database is the manifest, including inactive files, sources, masks and effects.
// Validate paths before creating anything from downloaded data.
function inventory(db: ReturnType<typeof openDatabase>) {
  db.migrate(appMigrations);
  return db.read(tx => {
    if (tx.get('PRAGMA integrity_check')?.integrity_check !== 'ok' || tx.get('PRAGMA foreign_key_check')) {
      throw new Error('Invalid database');
    }
    for (const row of tx.all(`SELECT p.id AS project, p.owner_id AS owner, r.id
      FROM scene_revisions r JOIN scenes s ON s.id=r.scene JOIN projects p ON p.id=s.project_id`)) {
      const scope = { ownerId: String(row.owner), projectId: String(row.project) };
      const scene = openRevision(tx, scope, String(row.id));
      if (scene.revisionId !== row.id) throw new Error('Revision mismatch');
    }
    const files = File.array().parse(tx.all('SELECT project,id,batch,slot FROM artwork_files'));
    for (const row of tx.all('SELECT project,id FROM artwork_variants')) {
      const project = String(row.project);
      const { variant, references, derivatives } = getArtwork(tx, project, String(row.id));
      const links = [variant.sourceId, variant.maskId, variant.effects?.shadow, variant.effects?.glow,
        ...references, ...derivatives];
      if (variant.id !== row.id || links.some(id => id && !hasFile(tx, project, id))) {
        throw new Error('Incomplete artwork record');
      }
    }
    for (const row of tx.all('SELECT project,id FROM worker_jobs')) {
      const project = String(row.project);
      const job = getJob(tx, project, String(row.id))!;
      // The queue also accepts opaque payloads for local steps.
      const payload = JobPayload.safeParse(job.payload).data;
      const links = payload?.kind === 'concept' ? payload.references
        : payload?.kind === 'build' ? [payload.approval.conceptId, ...payload.references]
        : payload?.kind === 'refine' ? [payload.variantId] : [];
      if (links.some(id => !hasFile(tx, project, id))) throw new Error('Missing job input');
    }
    for (const row of tx.all('SELECT project,result FROM job_results')) {
      const result = JobResult.parse(JSON.parse(String(row.result)));
      const links = result.kind === 'concept' ? [result.conceptId, result.thumbnailId]
        : result.kind === 'build' ? result.previews : [result.variantId];
      if (links.some(id => id && !hasFile(tx, String(row.project), id))) throw new Error('Missing job output');
    }
    return files;
  });
}

function disableJobs(db: ReturnType<typeof openDatabase>) {
  db.write(tx => {
    for (const row of tx.all("SELECT project,id FROM worker_jobs WHERE state IN ('queued','waiting','running')")) {
      const job = getJob(tx, String(row.project), String(row.id))!;
      if (job.state === 'running') {
        // A dispatch may already have reached the provider. Never automatically retry it.
        if (!job.claim || !settle(tx, { ...job, claim: job.claim }, { kind: 'interrupted' }, {
          canPublish: () => false, publish: () => undefined,
        }, Date.now())) throw new Error('Invalid active job');
      } else controlJob(tx, job.projectId, job.id, { kind: 'pause' });
    }
  });
}

async function recover(point: z.infer<typeof Point>, stage: string, store: PrivateStore) {
  const path = join(stage, database);
  await store.get(point.id + '/' + database, path);
  if (await digest(path) !== point.sha256) throw new Error('Database digest mismatch');
  const db = openDatabase(path);
  try {
    const files = inventory(db);
    if (files.length !== point.files) throw new Error('Incomplete inventory');
    const root = join(stage, 'art');
    await mkdir(root);
    const art = artworkStore(db, root);
    for (const { project, id, batch, slot } of files) {
      await mkdir(join(root, batch), { recursive: true });
      await store.get(`${point.id}/art/${batch}/${slot}`, join(root, batch, String(slot)));
      const file = await art.read(project, id);
      const { info } = await sharp(file.bytes, { limitInputPixels: 16_777_216, failOn: 'warning' })
        .raw().toBuffer({ resolveWithObject: true });
      if (info.width !== file.width || info.height !== file.height) throw new Error('Invalid artwork size');
    }
    disableJobs(db);
  } finally { db.close(); }
}

export async function backupPoint(root: string, store: PrivateStore) {
  const work = await mkdtemp(join(tmpdir(), 'scenerra-point-'));
  try {
    const path = join(work, database);
    const live = new DatabaseSync(join(root, database), { readOnly: true });
    try {
      if (!live.prepare('SELECT 1 FROM schema_migrations').get()) throw new Error('Uninitialized database');
      await backup(live, path);
    } finally { live.close(); }
    const id = randomUUID();
    const captured = new Date().toISOString();
    const db = openDatabase(path);
    let files;
    try { files = inventory(db); } finally { db.close(); }
    const point = { version: 1, id, captured, sha256: await digest(path), files: files.length } as const;
    await store.put(id + '/' + database, path);
    const source = join(work, 'upload');
    const snapshot = openDatabase(path);
    try {
      const art = artworkStore(snapshot, join(root, 'art'));
      for (const { project, id: fileId, batch, slot } of files) {
        await writeFile(source, (await art.read(project, fileId)).bytes);
        await store.put(`${id}/art/${batch}/${slot}`, source);
      }
    } finally { snapshot.close(); }
    // Publish the record last, only after a full read-back from private storage.
    await recover(point, await mkdtemp(join(work, 'check-')), store);
    const marker = join(work, 'point.json');
    await writeFile(marker, JSON.stringify(point));
    await store.put(id + '/point.json', marker);
    return id;
  } finally { await rm(work, { recursive: true, force: true }); }
}

export async function restorePoint(id: string, target: string, store: PrivateStore) {
  z.uuidv4().parse(id);
  if (!(await lstat(target)).isDirectory() || (await readdir(target)).length) {
    throw new Error('Restore requires an empty private directory');
  }
  const stage = await mkdtemp(join(target, '.restore-'));
  try {
    const marker = join(stage, 'point.json');
    await store.get(id + '/point.json', marker);
    const point = Point.parse(JSON.parse(await readFile(marker, 'utf8')));
    if (point.id !== id) throw new Error('Wrong recovery point');
    await recover(point, stage, store);
    await writeFile(join(target, 'jobs.disabled'), id, { flag: 'wx' });
    await rename(join(stage, 'art'), join(target, 'art'));
    await rename(join(stage, database), join(target, database));
  } finally { await rm(stage, { recursive: true, force: true }); }
}
