// A disposable preview of the reels in the real editor: two synthetic slot screens and a
// project with no reel mask. Run it after `npm run build`:
//   node --import tsx tests/reels-preview.ts <port> [folder]...
// Each folder adds a project from its own pictures, all the same size: background, foreground,
// mask and optionally panel and frame, as PNG or JPEG. Its scene.json holds { "name", "opening" },
// where opening is the grid's { x, y, width, height }. A mask is gray, or clear where symbols are hidden.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hash } from '@node-rs/argon2';
import sharp from 'sharp';
import { preview } from 'vite';
import { z } from 'zod';
import { createApi } from '../apps/api/http.ts';
import { artworkStore, type Artwork } from '../libs/artwork/index.ts';
import { Region, type ApprovedBreakdown, type BuiltScene, type Dimensions } from '../libs/contracts/index.ts';
import { submitJob, publishResult } from '../libs/jobs/index.ts';
import { openDatabase } from '../libs/persistence/src/index.ts';
import { createProject, insertAccount } from '../libs/projects/index.ts';
import { claimNext, settle } from '../libs/queue/index.ts';
import { initialize } from '../libs/revisions/index.ts';
import { approval, syntheticImages } from '../libs/testing/index.ts';
import { seedArtwork } from './revision-fixture.ts';
import { slotImages, slotMaskId, slotPictures, slotScene, slotSize, type SlotPictures } from './slot-fixture.ts';

const [port = '0', ...folders] = process.argv.slice(2);
const dir = mkdtempSync(join(tmpdir(), 'reels-preview-'));
const db = openDatabase(join(dir, 'demo.sqlite'));
const store = artworkStore(db, join(dir, 'art'));
const origin = 'https://fixture.example';
const app = await createApi({ db, origin, key: randomBytes(32), artworkRoot: join(dir, 'art') });
const digest = await hash('test');
const ownerId = db.write(tx => insertAccount(tx, 'artist', digest));

function project(name: string) {
  return db.write(tx => createProject(tx, ownerId, { requestId: 'demo-' + randomBytes(6).toString('hex'), name }).project);
}
type Seeded = Pick<Awaited<ReturnType<typeof seedArtwork>>, 'plan' | 'command'>;
/** Finish a build for the project, as the worker does, so it opens in the editor. */
function build({ plan, command }: Seeded) {
  const { projectId } = plan;
  db.write(tx => {
    const job = submitJob(tx, projectId, 'build', { kind: 'build', approval: plan, references: [] });
    const now = Date.now();
    settle(tx, claimNext(tx, now)!, { kind: 'advance', progress: 1, checkpoint: null }, {
      canPublish: () => true,
      publish(tx) {
        const { scene } = initialize(tx, { ownerId, projectId }, plan, command, 'Build');
        publishResult(tx, projectId, job.id, { kind: 'build', revisionId: scene.revisionId,
          previews: scene.variants.map(variant => variant.id) });
      },
    }, now);
  });
}

async function addSlot(name: string, pictures: SlotPictures, size: Dimensions, opening?: Region) {
  const { projectId, sceneId } = project(name);
  const document: BuiltScene = { ...slotScene(opening, size), projectId, sceneId };
  const { opening: placement, columns, rows, symbols } = document.grid;
  const grid = { opening: placement, columns, rows, symbols };
  const images = slotImages(pictures);
  const png = (bytes: Uint8Array, channels: 1 | 4 = 4) => {
    const image = sharp(bytes, { raw: { ...size, channels } });
    return (channels === 1 ? image.toColourspace('b-w') : image).png().toBuffer();
  };
  // The background's record brings the concept and the reel mask, saved as one gray channel like other masks.
  const order = [...document.variants].sort((a, b) => Number(b.assetId === 'plate') - Number(a.assetId === 'plate'));
  for (const variant of order) {
    const plate = variant.assetId === 'plate';
    const files = [{ id: variant.id, bytes: await png(images.get(variant.id)!) }];
    for (const id of Object.values(variant.effects ?? {})) files.push({ id, bytes: await png(images.get(id)!) });
    if (variant.maskId) {
      const alpha = images.get(variant.id)!.filter((_, i) => i % 4 === 3);
      files.push({ id: variant.maskId, bytes: await png(alpha, 1) });
    }
    if (plate) {
      files.push({ id: variant.sourceId, bytes: await png(pictures.background) },
        { id: slotMaskId, bytes: await png(pictures.mask, 1) });
    }
    const record: Artwork = { variant, prompt: name, provider: 'fixture', model: 'test', workflow: { id: 'test', version: '1' },
      settings: {}, references: [], derivatives: plate ? [slotMaskId] : [] };
    await store.publish(projectId, record, files);
  }
  const elements = document.hierarchy.elements.flatMap(({ id, name, kind }): ApprovedBreakdown['elements'] => kind === 'reels' ? [{ id, name, kind }]
    : kind === 'background' || kind === 'frame' || kind === 'prop' ? [{ id, name, kind, region: { x: 0, y: 0, ...size } }] : []);
  build({
    plan: { ...approval, projectId, sceneId, source: size, grid, roots: document.hierarchy.roots, elements },
    command: { type: 'InitializeScene', commandId: 'build', approvalId: approval.approvalId,
      planRevision: approval.planRevision, document },
  });
}

async function readFolder(folder: string) {
  const { name, opening } = z.object({ name: z.string().min(1), opening: Region })
    .parse(JSON.parse(readFileSync(join(folder, 'scene.json'), 'utf8')));
  const names = readdirSync(folder);
  const find = (part: string) => names.find(file => new RegExp(`^${part}\\.(png|jpe?g)$`, 'i').test(file));
  async function load(part: string) {
    const file = find(part);
    if (!file) throw new Error(`${folder} has no ${part} picture`);
    const { data, info } = await sharp(join(folder, file)).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { rgba: new Uint8Array(data), size: { width: info.width, height: info.height } };
  }
  const { rgba: background, size } = await load('background');
  async function layer(part: string) {
    const picture = await load(part);
    if (picture.size.width !== size.width || picture.size.height !== size.height) throw new Error(part + ' has another size');
    return picture.rgba;
  }
  const clear = () => new Uint8Array(background.length);
  const picture = await layer('mask');
  const seeThrough = picture.some((value, i) => i % 4 === 3 && value < 255);
  return { name, opening, size, pictures: {
    // The panel sits behind the symbols, so it joins the background here.
    background: find('panel') ? new Uint8Array(await sharp(background, { raw: { ...size, channels: 4 } })
      .composite([{ input: Buffer.from(await layer('panel')), raw: { ...size, channels: 4 } }]).raw().toBuffer()) : background,
    frame: find('frame') ? await layer('frame') : clear(),
    foreground: find('foreground') ? await layer('foreground') : clear(),
    mask: picture.filter((_, i) => i % 4 === (seeThrough ? 3 : 0)),
  } };
}

const plain = project('Lantern garden · no reel mask');
build(await seedArtwork(db, dir, plain.projectId, plain.sceneId, 'left-2', syntheticImages()));
await addSlot('Moonlit quay · ornate frame', await slotPictures('ornate'), slotSize);
await addSlot('Moonlit quay · curved frame', await slotPictures('curved'), slotSize);
for (const folder of folders) {
  const { name, opening, size, pictures } = await readFolder(folder);
  await addSlot(name, pictures, size, opening);
}

await app.listen(0, '127.0.0.1');
// Loopback HTTP can't hold the API's secure cookies, so rename them on the way through.
const prefix = 'reels' + randomBytes(6).toString('hex');
const server = await preview({
  configFile: false, build: { outDir: 'dist/harness' },
  preview: { host: '127.0.0.1', port: Number(port), strictPort: true, cors: false,
    proxy: { '^/(projects|session|concepts)(/|$)': {
      target: await app.getUrl(),
      configure(proxy) {
        proxy.on('proxyReq', (out, req) => {
          out.setHeader('origin', origin);
          const cookies = (req.headers.cookie ?? '').split('; ').filter(cookie => cookie.startsWith(prefix));
          out.setHeader('cookie', cookies.map(cookie => cookie.replace(prefix, '__Host-scenaria')).join('; '));
        });
        proxy.on('proxyRes', incoming => {
          const cookies = incoming.headers['set-cookie'];
          if (cookies) incoming.headers['set-cookie'] = cookies.map(cookie => cookie.replace('__Host-scenaria', prefix));
        });
      },
    } } },
});
const url = server.resolvedUrls!.local[0]!;
const stopFile = join(dir, 'stop');
console.log({ url, stopFile, pid: process.pid, account: 'artist', password: 'test' });
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  clearInterval(timer);
  await app.close();
  await server.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
const timer = setInterval(() => { if (existsSync(stopFile)) void close(); }, 500);
process.once('SIGINT', close);
process.once('SIGTERM', close);
if (process.send) {
  process.once('disconnect', close);
  process.send(url);
}
