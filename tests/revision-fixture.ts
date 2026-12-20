import sharp from 'sharp';
import { join } from 'node:path';
import { artworkStore, type Artwork } from '../libs/artwork/index.ts';
import { approval, scene } from '../libs/testing/scenes.ts';
import { syntheticImages } from '../libs/testing/images.ts';
import type { openDatabase } from '../libs/persistence/src/index.ts';

export async function seedArtwork(db: ReturnType<typeof openDatabase>, dir: string,
  projectId: string, sceneId: string, alternateId = 'left-2', images = syntheticImages(),
  describe?: (record: Artwork) => void) {
  const store = artworkStore(db, join(dir, 'art'));
  const document = { ...scene(), projectId, sceneId };
  const plan = { ...approval, projectId, sceneId };
  const alternate = { ...document.variants[0]!, id: alternateId };
  const seen = new Set<string>();
  for (const variant of [...document.variants, alternate]) {
    const { id, sourceId, maskId, effects, crop } = variant;
    const files = [];
    for (const name of [id, sourceId, maskId, effects?.shadow, effects?.glow]) {
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const size = name === sourceId ? crop.source : crop.output;
      const raw = images.get(name === alternate.id && !images.has(name) ? 'left-1' : name)!;
      const bytes = await sharp(raw, { raw: { ...size, channels: 4 } }).png().toBuffer();
      files.push({ id: name, bytes });
    }
    const record: Artwork = {
      variant, prompt: 'garden', provider: 'fixture', model: 'test', workflow: { id: 'test', version: '1' },
      settings: {}, references: [], derivatives: [],
    };
    describe?.(record);
    await store.publish(projectId, record, files);
  }
  const command = { type: 'InitializeScene' as const, commandId: 'build', approvalId: plan.approvalId,
    planRevision: plan.planRevision, document };
  return { plan, command, alternate };
}
