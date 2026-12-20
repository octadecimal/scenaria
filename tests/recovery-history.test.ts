import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ZodError } from 'zod';
import { backupPoint, RecoveryError, restorePoint, type PrivateStore } from '../apps/hosted/recovery.ts';
import { recoveryFailure } from '../apps/hosted/r2.ts';
import { confirm, editPlan, publishDirection, startConcept } from '../libs/concepts/index.ts';
import { changeJob, publishResult, reportIssue } from '../libs/jobs/index.ts';
import { appMigrations } from '../libs/migrations/index.ts';
import { openDatabase, type Transaction } from '../libs/persistence/src/index.ts';
import { createProject, insertAccount } from '../libs/projects/index.ts';
import { enqueue } from '../libs/queue/index.ts';
import { history, initialize, restore, RevisionMissing, snapshot } from '../libs/revisions/index.ts';
import { seedArtwork } from './revision-fixture.ts';

async function seed(root: string, path: string) {
  const db = openDatabase(path);
  try {
    db.migrate(appMigrations);
    const ownerId = db.write(tx => insertAccount(tx, 'artist', 'unused'));
    const other = db.write(tx => insertAccount(tx, 'other', 'unused'));
    const foreign = db.write(tx => createProject(tx, other, { name: 'Other', requestId: 'other' }).project);
    const art = await seedArtwork(db, root, foreign.projectId, foreign.sceneId);
    const foreignRevision = db.write(tx => initialize(tx, { ownerId: other, projectId: foreign.projectId },
      art.plan, art.command, 'other')).scene.revisionId;
    const foreignJob = db.write(tx => enqueue(tx, foreign.projectId, 'test', {})).id;
    const { project, job } = db.write(tx => startConcept(tx, ownerId, { requestId: 'start',
      payload: { kind: 'concept', prompt: 'Garden', dimensions: art.plan.source, references: [] } }));
    const { projectId, sceneId } = project;
    const scope = { ownerId, projectId };
    const { plan, command } = await seedArtwork(db, root, projectId, sceneId);
    const conceptId = 'plate-1';
    const draft = { plan: { ...plan, conceptId }, jobId: job.id, references: ['painting'], uncertain: [] };
    db.write(tx => {
      publishDirection(tx, draft);
      const approve = (requestId: string, planRevision: number, enabled: boolean) =>
        confirm(tx, project, { requestId, conceptId, planRevision, source: plan.source }, enabled);
      const first = approve('initial', 1, true);
      changeJob(tx, projectId, first.job!.id, { kind: 'cancel' });
      const copy = editPlan(tx, project, plan.approvalId);
      approve('replacement', copy.plan.planRevision, false);
    });
    return { db, project, scope, command, foreign, other, foreignJob, foreignRevision, conceptId };
  } catch (error) { db.close(); throw error; }
}

test('recovery checks history, event, retry and concept ownership on both paths', async t => {
  const root = await mkdtemp(join(tmpdir(), 'scenerra-history-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'scenerra.sqlite');
  const { db, project, scope, command, foreign, other, foreignJob, foreignRevision, conceptId } = await seed(root, path);
  const { projectId } = project;
  const objects = new Map<string, Buffer>();
  const store: PrivateStore = {
    async put(key, file) { objects.set(key, await readFile(file)); },
    async get(key, file) { await writeFile(file, objects.get(key)!); },
  };
  let build: string;
  let revision: string;
  try {
    // An approval awaiting a handler has no build job. Superseded approvals
    // retain their old plan and job even when the current draft changes.
    await backupPoint(root, store);
    const approved = db.write(tx => confirm(tx, project, {
      requestId: 'replacement', conceptId, planRevision: 2, source: command.document.layouts.landscape.size,
    }, true));
    build = approved.job!.id;
    const plan = approved.frozen.approval;
    revision = db.write(tx => initialize(tx, scope, plan, { ...command, approvalId: plan.approvalId,
      planRevision: plan.planRevision }, 'prompt')).scene.revisionId;
    db.write(tx => {
      snapshot(tx, scope, { commandId: 'named', name: 'Saved', expectedRevision: revision });
      restore(tx, scope, { commandId: 'restore', revisionId: revision, expectedRevision: revision });
      publishResult(tx, projectId, build, { kind: 'buildPreview', previews: ['plate-1'] });
      publishResult(tx, projectId, build, { kind: 'build', revisionId: revision, previews: ['left-1'] });
      const issueId = reportIssue(tx, projectId, build, { elementId: 'left', text: 'Edge' });
      changeJob(tx, projectId, build, { kind: 'cancel' });
      changeJob(tx, projectId, build, { kind: 'retryElement', elementId: 'left', issueId, requestId: 'retry' });
    });
  } finally { db.close(); }
  const id = await backupPoint(root, store);
  const target = join(root, 'restored');
  await mkdir(target);
  await restorePoint(id, target, store);
  const restored = openDatabase(join(target, 'scenerra.sqlite'));
  try {
    assert.deepEqual(restored.read(tx => history(tx, scope)).map(p => p.kind), ['restore', 'named', 'prompt']);
  } finally { restored.close(); }

  const cases: Record<string, (tx: Transaction) => { changes: number | bigint }> = {
    'malformed point': tx => tx.run("UPDATE scene_receipts SET point='{}' WHERE command='named'"),
    'foreign history target': tx => tx.run("UPDATE scene_receipts SET point=json_set(point,'$.revisionId',?) WHERE command='named'", foreignRevision),
    'missing history target': tx => tx.run("UPDATE scene_receipts SET point=json_set(point,'$.revisionId','gone') WHERE command='named'"),
    'foreign restore source': tx => tx.run("UPDATE scene_receipts SET point=json_set(point,'$.restoredFrom',?) WHERE command='restore'", foreignRevision),
    'missing restore source': tx => tx.run("UPDATE scene_receipts SET point=json_set(point,'$.restoredFrom','gone') WHERE command='restore'"),
    'wrong receipt owner': tx => tx.run("UPDATE scene_receipts SET account=? WHERE command='named'", other),
    'foreign retry job': tx => tx.run('UPDATE issue_retries SET job=?', foreignJob),
    'orphan retry': tx => tx.run('UPDATE issue_retries SET job=?', randomUUID()),
    'wrong local retry job': tx => tx.run('UPDATE issue_retries SET job=?', build),
    'foreign chat job': tx => tx.run("UPDATE project_chat SET entry=json_set(entry,'$.jobId',?) WHERE issue IS NOT NULL", foreignJob),
    'missing chat job': tx => tx.run("UPDATE project_chat SET entry=json_set(entry,'$.jobId','gone') WHERE issue IS NOT NULL"),
    'missing chat row': tx => tx.run("DELETE FROM project_chat WHERE entry->>'$.message.kind'='prompt'"),
    'missing event project': tx => tx.run("INSERT INTO event_journal VALUES('gone',1,?)",
      JSON.stringify({ type: 'job', jobId: build, state: 'queued', progress: 0 })),
    'foreign event job': tx => tx.run("UPDATE event_journal SET payload=json_set(payload,'$.jobId',?) WHERE project=? AND payload->>'$.type'='job'", foreignJob, projectId),
    'foreign chat event job': tx => tx.run("UPDATE event_journal SET payload=json_set(payload,'$.jobId',?) WHERE payload->>'$.type'='chat'", foreignJob),
    'foreign event scene': tx => tx.run("UPDATE event_journal SET payload=json_set(payload,'$.sceneId',?) WHERE project=? AND payload->>'$.type'='revision'", foreign.sceneId, projectId),
    'foreign revision event': tx => tx.run("UPDATE event_journal SET payload=json_set(payload,'$.revisionId',?) WHERE project=? AND payload->>'$.type'='revision'", foreignRevision, projectId),
    'foreign result event': tx => tx.run("UPDATE event_journal SET payload=json_set(payload,'$.result.revisionId',?) WHERE payload->>'$.result.kind'='build'", foreignRevision),
    'missing event preview': tx => tx.run("UPDATE event_journal SET payload=json_set(payload,'$.result.previews[0]','gone') WHERE payload->>'$.result.kind'='build'"),
    'missing intermediate preview': tx => tx.run("UPDATE event_journal SET payload=json_set(payload,'$.result.previews[0]','gone') WHERE payload->>'$.result.kind'='buildPreview'"),
    'missing concept event': tx => tx.run("UPDATE event_journal SET payload=json_set(payload,'$.conceptId','gone') WHERE payload->>'$.type'='concept'"),
    'foreign concept request': tx => tx.run('UPDATE concept_requests SET initial_project=?', foreign.projectId),
    'foreign draft job': tx => tx.run("UPDATE concept_drafts SET draft=json_set(draft,'$.jobId',?)", foreignJob),
    'unknown draft job': tx => tx.run("UPDATE concept_drafts SET draft=json_set(draft,'$.jobId','gone')"),
    'foreign draft scene': tx => tx.run("UPDATE concept_drafts SET draft=json_set(draft,'$.plan.sceneId',?)", foreign.sceneId),
    'missing draft reference': tx => tx.run("UPDATE concept_drafts SET draft=json_set(draft,'$.references[0]','gone')"),
    'foreign approval job': tx => tx.run('UPDATE concept_approvals SET job=? WHERE superseded=0', foreignJob),
    'missing approval job link': tx => tx.run('UPDATE concept_approvals SET job=NULL WHERE superseded=0'),
    'mismatched active draft': tx => tx.run("UPDATE concept_drafts SET draft=json_set(draft,'$.plan.planRevision',5)"),
    'foreign frozen project': tx => tx.run("UPDATE concept_approvals SET frozen=json_set(frozen,'$.approval.projectId',?) WHERE superseded=1", foreign.projectId),
    'missing frozen reference': tx => tx.run("UPDATE concept_approvals SET frozen=json_set(frozen,'$.references[0]','gone') WHERE superseded=0"),
    'changed approval payload': tx => tx.run("UPDATE concept_approvals SET frozen=json_set(frozen,'$.approval.planRevision',9) WHERE superseded=0"),
  };
  const dbKey = id + '/scenerra.sqlite';
  const marker = id + '/point.json';
  const original = objects.get(dbKey)!;
  const empty = join(root, 'empty');
  await mkdir(empty);
  for (const [name, damage] of Object.entries(cases)) {
    await t.test(name, async () => {
      await writeFile(path, original);
      const copy = openDatabase(path);
      try { assert.ok(copy.write(damage).changes); } finally { copy.close(); }
      // Recompute the digest to exercise semantic validation on restore.
      const bytes = await readFile(path);
      objects.set(dbKey, bytes);
      const metadata = JSON.parse(objects.get(marker)!.toString());
      metadata.sha256 = createHash('sha256').update(bytes).digest('hex');
      objects.set(marker, Buffer.from(JSON.stringify(metadata)));
      const before = objects.size;
      const invalid = (error: unknown) =>
        error instanceof RecoveryError || error instanceof RevisionMissing || error instanceof ZodError;
      await assert.rejects(backupPoint(root, store), invalid);
      assert.equal(objects.size, before);
      await assert.rejects(restorePoint(id, empty, store), invalid);
      assert.deepEqual(await readdir(empty), []);
    });
  }
  await t.test('migration mismatch has a fixed redacted diagnostic', async () => {
    await writeFile(path, original);
    const copy = openDatabase(path);
    try { copy.write(tx => tx.run("UPDATE schema_migrations SET sql='private input' WHERE id=1400")); }
    finally { copy.close(); }
    await assert.rejects(backupPoint(root, store), error => {
      assert.match(recoveryFailure(error), /migration history/i);
      assert.doesNotMatch(recoveryFailure(error), /private input/);
      return true;
    });
  });
});
