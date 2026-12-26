import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import sharp from 'sharp';
import { renderBuild } from '../apps/worker/build.ts';
import { validateInventory } from '../apps/hosted/recovery.ts';
import { artworkStore } from '../libs/artwork/index.ts';
import { appMigrations } from '../libs/migrations/index.ts';
import { openDatabase } from '../libs/persistence/src/index.ts';
import { createProject, insertAccount, projectMigrations } from '../libs/projects/index.ts';
import { frozen, requestRefinement } from '../libs/refinements/index.ts';
import { editScene, initialize, openScene, RevisionMissing } from '../libs/revisions/index.ts';
import { composite, drawScene } from '../libs/scene/index.ts';
import { syntheticImages } from '../libs/testing/index.ts';
import { readBack } from './slot-fixture.ts';
import { seedArtwork } from './revision-fixture.ts';

const size = { width: 320, height: 180 };
/** An arch over the opening, with a two-step soft edge. */
const arch = Uint8Array.from({ length: size.width * size.height }, (_, i) => {
  const x = i % size.width - 160;
  const y = Math.floor(i / size.width);
  const edge = y - (10 + x * x / 400);
  return Math.abs(x) > 104 || y >= 156 || edge < 0 ? 0 : edge < 1 ? 128 : 255;
});

async function fixture(t: TestContext, maskSize = size) {
  const dir = mkdtempSync(join(tmpdir(), 'reel-mask-'));
  const db = openDatabase(join(dir, 'test.sqlite'));
  db.migrate(projectMigrations);
  const ownerId = db.write(tx => insertAccount(tx, 'artist', 'unused'));
  const { projectId, sceneId } = db.write(tx => createProject(tx, ownerId, { requestId: 'create', name: 'Garden' }).project);
  db.migrate(appMigrations);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { plan, command, alternate } = await seedArtwork(db, dir, projectId, sceneId);
  const store = artworkStore(db, join(dir, 'art'));
  // A mask is saved as one gray channel, beside the artwork that brought it.
  const bytes = await sharp(arch, { raw: { ...size, channels: 1 } }).resize(maskSize).toColourspace('b-w').png().toBuffer();
  const id = 'left-with-mask';
  await store.publish(projectId, { variant: { ...alternate, id }, prompt: 'garden', provider: 'fixture', model: 'test',
    workflow: { id: 'test', version: '1' }, settings: {}, references: [], derivatives: ['reel-mask'] },
  [{ id, bytes: await sharp(syntheticImages().get('left-1')!, { raw: { width: 40, height: 80, channels: 4 } }).png().toBuffer() },
    { id: 'reel-mask', bytes }]);
  const scope = { ownerId, projectId };
  const start = (maskId: string) => {
    command.document.grid = { ...command.document.grid, maskId };
    return db.write(tx => initialize(tx, scope, plan, command, 'prompt')).scene;
  };
  return { db, scope, store, start };
}

test('a saved reel mask cuts the reels the worker draws, and survives edits and recovery checks', async t => {
  const { db, scope, store, start } = await fixture(t);
  const first = start('reel-mask');
  const images = new Map([...syntheticImages(), ['reel-mask', readBack(arch)]]);
  for (const offset of [0, 0.5]) {
    const { rgba } = await renderBuild(store, first, offset);
    assert.ok(Buffer.from(rgba).equals(composite(size, drawScene(first, offset).sprites, images)));
  }
  const { scene } = db.write(tx => editScene(tx, scope, { commandId: 'move', expectedRevision: first.revisionId,
    target: 'left', edit: { type: 'MoveElement', position: { x: 30, y: 164 } } }));
  assert.deepEqual(scene.grid, first.grid);
  assert.deepEqual(db.read(tx => openScene(tx, scope)).scene, scene);
  validateInventory(db);
});

test('a prop in a scene with a reel mask can still be refined', async t => {
  const { db, scope, start } = await fixture(t);
  const { revisionId } = start('reel-mask');
  const { id } = db.write(tx => requestRefinement(tx, scope, { requestId: 'blue', payload: { kind: 'refine',
    elementId: 'left', variantId: 'left-1', revisionId, change: { kind: 'prompt', prompt: 'Weathered blue metal' } } }));
  assert.equal(db.read(tx => frozen(tx, scope.projectId, id)).grid.maskId, 'reel-mask');
});

test('a scene cannot name a missing reel mask or one of another size', async t => {
  const missing = await fixture(t);
  assert.throws(() => missing.start('absent'), RevisionMissing);
  const small = await fixture(t, { width: 160, height: 90 });
  assert.throws(() => small.start('reel-mask'), RevisionMissing);
});
