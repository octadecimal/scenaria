import assert from 'node:assert/strict';
import fs, { mkdtemp, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import sharp from 'sharp';
import { artworkMigrations, artworkStore, getArtwork } from '../libs/artwork/index.ts';
import { openDatabase } from '../libs/persistence/src/index.ts';
import { syntheticImages } from '../libs/testing/images.ts';
import { scene } from '../libs/testing/scenes.ts';

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'scenerra-art-'));
  const root = join(dir, 'images');
  const path = join(dir, 'test.sqlite');
  let db = openDatabase(path);
  t.after(async () => {
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  db.migrate(artworkMigrations);
  return {
    db, root, store: artworkStore(db, root),
    async relocate() {
      db.close();
      const moved = join(dir, 'moved');
      await rename(root, moved);
      db = openDatabase(path);
      db.migrate(artworkMigrations);
      return { db, store: artworkStore(db, moved) };
    },
  };
}

const variant = scene().variants[0]!;
const record = {
  variant,
  prompt: '  Light the lantern.\n  Keep the sky.  ',
  provider: 'fake', model: 'test model',
  workflow: { id: 'extract', version: 'v1' },
  settings: { seed: 0, sampler: { steps: 8 } },
  references: ['painting'], derivatives: ['thumbnail'],
};

async function png(width: number, height: number, color = 'red') {
  return sharp({ create: { width, height, channels: 4, background: color } }).png().toBuffer();
}

async function files() {
  const images = syntheticImages();
  const result = [];
  for (const id of ['painting', variant.id, variant.maskId!, variant.effects!.shadow, variant.effects!.glow]) {
    const size = id === 'painting' ? variant.crop.source : variant.crop.output;
    const bytes = await sharp(images.get(id)!, { raw: { ...size, channels: 4 } }).png().toBuffer();
    result.push({ id, bytes });
  }
  result.push({ id: 'thumbnail', bytes: await png(5, 10) });
  return result;
}

test('moving the storage root preserves both variants, original bytes and generation records', async t => {
  const first = await fixture(t);
  const original = await files();
  await first.store.publish('demo', record, original);
  assert.deepEqual(first.db.read(tx => getArtwork(tx, 'demo', variant.id)), record);
  const revised = {
    ...record, variant: { ...variant, id: 'left-2' }, references: [variant.id],
    derivatives: [], workflow: { id: 'regenerate', version: 'v2' },
  };
  const replacement = await png(40, 80);
  await first.store.publish('demo', revised, [{ id: 'left-2', bytes: replacement }]);
  const { db, store } = await first.relocate();
  assert.deepEqual(db.read(tx => getArtwork(tx, 'demo', variant.id)), record);
  assert.deepEqual(db.read(tx => getArtwork(tx, 'demo', 'left-2')), revised);
  for (const { id, bytes } of original) {
    const saved = await store.read('demo', id);
    assert.equal(saved.format, 'png');
    assert.deepEqual(saved.bytes, bytes);
  }
  assert.deepEqual((await store.read('demo', 'left-2')).bytes, replacement);
});

test('project scope applies to reads and every link, including generation references', async t => {
  const { store, db } = await fixture(t);
  const all = await files();
  await store.publish('demo', record, all);
  assert.throws(() => db.read(tx => getArtwork(tx, 'other', variant.id)), /Unknown artwork/);
  await assert.rejects(store.read('other', variant.id), /Unknown artwork/);
  for (const missing of all.filter(file => file.id !== variant.id)) {
    await assert.rejects(store.publish('other', record, all.filter(f => f !== missing)), /Unknown artwork/);
  }
  await store.publish('other', {
    ...record, variant: { ...variant, id: 'foreign' },
  }, all.map(file => file.id === variant.id ? { ...file, id: 'foreign' } : file));
  await assert.rejects(store.publish('demo', {
    ...record, variant: { ...variant, id: 'forged' }, references: ['foreign'],
  }, [{ id: 'forged', bytes: await png(40, 80) }]), /Unknown artwork/);
});

test('only validated file keys reach the filesystem', async t => {
  const { store, db } = await fixture(t);
  const all = await files();
  for (const path of ['../outside', '..\\outside', '/root', 'C:\\test']) {
    await assert.rejects(store.publish(path, record, all));
    await assert.rejects(store.publish('demo', { ...record, variant: { ...variant, sourceId: path } }, all));
    await assert.rejects(store.read('demo', path));
  }
  await store.publish('demo', record, all);
  db.write(tx => tx.run("UPDATE artwork_files SET batch = '../outside' WHERE id = ?", variant.id));
  await assert.rejects(store.read('demo', variant.id), /UUID/i);
});

test('rejects damaged streams, unsupported formats, excessive size and incorrect registration', async t => {
  const { store, db } = await fixture(t);
  const all = await files();
  const valid = all.find(file => file.id === variant.id)!.bytes;
  const broken = valid.subarray(0, Math.floor(valid.length * 0.75));
  assert.equal((await sharp(broken).metadata()).width, 40);
  for (const [id, bytes] of [
    [variant.id, broken],
    [variant.id, await sharp(valid).gif().toBuffer()],
    ['thumbnail', await png(8193, 1)],
    ['painting', await png(1, 1)],
    [variant.id, await png(80, 40)],
    [variant.maskId!, await png(2, 2)],
    [variant.effects!.shadow, await png(1, 1)],
  ] as const) {
    await assert.rejects(store.publish('demo', record, all.map(f => f.id === id ? { id, bytes } : f)));
    assert.throws(() => db.read(tx => getArtwork(tx, 'demo', variant.id)), /Unknown artwork/);
  }
});

test('a partial staged write is quarantined and a retry can use the same IDs', async t => {
  const { store, root } = await fixture(t);
  const all = await files();
  const write = fs.writeFile;
  t.mock.method(fs, 'writeFile', (path: string, data: Buffer) => write(path, data.subarray(0, 8)), { times: 1 });
  await assert.rejects(store.publish('demo', record, all), /digest mismatch/i);
  await assert.rejects(store.read('demo', variant.id), /Unknown artwork/);
  const entries = await fs.readdir(root);
  assert.equal(entries.length, 1);
  assert.match(entries[0]!, /^quarantine-/);
  await store.publish('demo', record, all);
  assert.deepEqual((await store.read('demo', 'painting')).bytes, all[0]!.bytes);
});

test('publication precedes the shared commit and rollback quarantines the whole batch', async t => {
  const { store, db, root } = await fixture(t);
  await assert.rejects(store.publish('demo', record, await files(), tx => {
    assert.deepEqual(getArtwork(tx, 'demo', variant.id), record);
    const rows = tx.all('SELECT batch, slot FROM artwork_files');
    assert.equal(rows.length, 6);
    for (const row of rows) {
      assert.ok(existsSync(join(root, String(row.batch), String(row.slot))));
    }
    throw new Error('Stale command');
  }), /Stale command/);
  assert.throws(() => db.read(tx => getArtwork(tx, 'demo', variant.id)), /Unknown artwork/);
  await assert.rejects(store.read('demo', 'painting'), /Unknown artwork/);
  const entries = await fs.readdir(root);
  assert.equal(entries.length, 1);
  assert.match(entries[0]!, /^quarantine-/);
  assert.equal((await fs.readdir(join(root, entries[0]!))).length, 6);
});

test('concurrent publications cannot overwrite the winner or leave mixed files', async t => {
  const { store, db } = await fixture(t);
  const all = await files();
  const replacement = await png(40, 80);
  const versions = [all, all.map(f => f.id === variant.id ? { ...f, bytes: replacement } : f)];
  const attempts = await Promise.allSettled(versions.map((files, i) =>
    store.publish('demo', { ...record, prompt: String(i) }, files)));
  assert.equal(attempts.filter(a => a.status === 'fulfilled').length, 1);
  const winner = attempts.findIndex(a => a.status === 'fulfilled');
  assert.equal(db.read(tx => getArtwork(tx, 'demo', variant.id)).prompt, String(winner));
  assert.deepEqual((await store.read('demo', variant.id)).bytes, versions[winner]![1]!.bytes);
});

test('missing or damaged bytes are reported against their stable ID, never silently replaced', async t => {
  const { store, db, root } = await fixture(t);
  await store.publish('demo', record, await files());
  const row = db.read(tx => tx.get('SELECT batch, slot FROM artwork_files WHERE id = ?', variant.id))!;
  const path = join(root, String(row.batch), String(row.slot));
  await fs.writeFile(path, await png(40, 80));
  await assert.rejects(store.read('demo', variant.id), /digest mismatch.*left-1/);
  await fs.unlink(path);
  await assert.rejects(store.read('demo', variant.id), /Missing artwork.*left-1/);
});

test('offline recovery quarantines interrupted batches and preserves committed history', async t => {
  const { store, root } = await fixture(t);
  await store.publish('demo', record, await files());
  for (const name of ['stage-' + crypto.randomUUID(), crypto.randomUUID(), 'unrelated']) {
    await fs.mkdir(join(root, name));
  }
  assert.equal(await store.quarantineOrphans(), 2);
  assert.equal(await store.quarantineOrphans(), 0);
  assert.ok(existsSync(join(root, 'unrelated')));
  assert.equal((await store.read('demo', 'painting')).width, 320);
});

test('a redirected batch cannot escape the storage root', async t => {
  const { store, db, root } = await fixture(t);
  await store.publish('demo', record, await files());
  const row = db.read(tx => tx.get('SELECT batch FROM artwork_files WHERE id = ?', variant.id))!;
  const folder = join(root, String(row.batch));
  const outside = join(root, '..', 'elsewhere');
  await rename(folder, outside);
  await fs.symlink(outside, folder, 'junction');
  await assert.rejects(store.read('demo', variant.id), /Unsafe artwork/);
});
