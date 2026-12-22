import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { renderBuild } from '../../apps/worker/build.ts';
import { ComparisonReadiness, ComparisonReceipt, JobSnapshot } from '../../libs/contracts/index.ts';
import type { BuiltScene, Point, VariantRef } from '../../libs/contracts/index.ts';
import { getArtwork } from '../../libs/artwork/index.ts';
import { projectJobs } from '../../libs/queue/index.ts';
import type { candidate } from '../../libs/refinements/index.ts';
import { openScene } from '../../libs/revisions/index.ts';
import type { Edit } from '../../libs/scene/index.ts';
import { composite } from '../../libs/scene/composite.ts';
import { drawScene, transformPoint } from '../../libs/scene/drawing.ts';
import { redesignPreview } from '../redesign-preview.ts';
import {
  baselineSeed, changedShapeSeed, colorPrompt, missedRequestSeed, redesignPrompt, shiftedContactSeed, stripe,
} from '../redesign-provider.ts';
import { scoreDesign } from '../redesign-scoring.ts';

type Stack = Awaited<ReturnType<typeof redesignPreview>>;
type Candidate = ReturnType<typeof candidate>;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const scene = (stack: Stack) => stack.db.read(tx => openScene(tx, stack.scope).scene) as BuiltScene;
const saved = (page: Page) => expect(page.getByText('Saved', { exact: true })).toBeVisible();

async function openProject(page: Page, stack: Stack) {
  await page.goto(stack.origin);
  await page.getByLabel('Username').fill('artist');
  await page.getByLabel('Password').fill('test');
  await button(page, 'Sign in').click();
  await page.getByRole('button', { name: /Redesign baseline/ }).click();
  await button(page, 'Left lantern').click();
}

async function generate(page: Page, number: number, prompt = redesignPrompt,
  afterSubmit?: () => Promise<void>): Promise<Candidate> {
  await page.getByLabel('Refinement prompt').fill(prompt);
  await button(page, 'Generate variant').click();
  await afterSubmit?.();
  const compare = button(page, 'Compare candidate ' + number);
  await expect(compare).toBeVisible({ timeout: 15_000 });
  const response = page.waitForResponse(r => r.url().includes('/candidates/') && r.request().method() === 'GET');
  await compare.click();
  return (await response).json();
}

async function pixels(stack: Stack, id: string) {
  const { bytes } = await stack.store.read(stack.scope.projectId, id);
  return sharp(bytes).ensureAlpha().raw().toBuffer();
}

async function score(stack: Stack, item: Candidate, reference: VariantRef, subject: 'prop' | 'figure' = 'prop') {
  const { variant, settings } = item.artwork;
  expect(variant.crop).toEqual(reference.crop);
  async function mask(ref: VariantRef) {
    const { bytes } = await stack.store.read(stack.scope.projectId, ref.maskId!);
    const image = sharp(bytes);
    const alpha = await image.extractChannel((await image.metadata()).hasAlpha ? 'alpha' : 0).raw().toBuffer();
    return { ...ref.crop.output, alpha };
  }
  const original = await stack.store.read(stack.scope.projectId, String(settings.originalId));
  return scoreDesign(await mask(reference), await mask(variant), Buffer.from(original.bytes), subject);
}

function requestedStripes(rgb: Uint8Array, width: number) {
  return [13, 20, 27].every(x => {
    const pixel = 4 * (35 * width + x);
    return rgb[pixel + 3]! >= 128 && stripe(x).every((value, channel) =>
      Math.abs(rgb[pixel + channel]! - value) <= 5);
  });
}

function propSprites(document: BuiltScene) {
  const { sprites } = drawScene(document);
  return sprites.filter(sprite => ['left-art', 'left-shadow', 'left-glow'].includes(sprite.elementId));
}

function worldContact(document: BuiltScene, point: Point) {
  const art = propSprites(document).find(sprite => sprite.kind === 'artwork')!;
  return transformPoint(art.transform, point);
}

async function assertPose(stack: Stack, document: BuiltScene, item: Candidate, base: Point, anchor: Point, floor: Point) {
  expect(item.artwork.variant.pivot).toEqual(base);
  expect(worldContact(document, item.pivot)).toEqual(anchor);
  expect(worldContact(document, base)).toEqual(floor);
  const { variant } = item.artwork;
  const sprites = propSprites(document);
  for (const kind of ['shadow', 'glow'] as const) {
    const effect = sprites.find(sprite => sprite.kind === kind)!;
    expect(effect.imageId).toEqual(variant.effects![kind]);
    expect(transformPoint(effect.transform, base)).toEqual(floor);
    const rgba = await pixels(stack, effect.imageId);
    const alphaAt = (x: number, y: number) => rgba[4 * (y * variant.crop.output.width + x) + 3]!;
    if (kind === 'shadow') {
      expect(alphaAt(base.x, base.y)).toBeGreaterThan(0);
      expect(alphaAt(base.x, 35)).toBe(0);
    } else {
      expect(alphaAt(base.x - 11, 35)).toBeGreaterThan(0);
      expect(alphaAt(base.x, 35)).toBe(0);
    }
  }
}

async function footprint(stack: Stack, document: BuiltScene) {
  const sprites = propSprites(document);
  const images = await Promise.all(sprites.map(async s => [s.imageId, await pixels(stack, s.imageId)] as const));
  return composite(document.layouts.landscape.size, sprites, new Map(images));
}

async function canvasPixels(page: Page, expected: Uint8Array) {
  const style = await page.addStyleTag({ content: `
    .scene-box { visibility:hidden }
    .scene-board canvas { position:fixed !important; left:0; top:0;
      z-index:1000; width:auto !important; height:auto !important }
  ` });
  try {
    let rgba = Buffer.alloc(0);
    await expect.poll(async () => {
      const screenshot = await page.locator('.scene-board canvas').screenshot({ scale: 'css' });
      rgba = Buffer.from(await sharp(screenshot).ensureAlpha().raw().toBuffer());
      if (rgba.length !== expected.length) return Infinity;
      return rgba.reduce((error, value, i) => Math.max(error, Math.abs(value - expected[i]!)), 0);
    }).toBeLessThanOrEqual(3);
    return rgba;
  } finally {
    await style.evaluate(node => node.parentNode?.removeChild(node));
  }
}

function assertIsolation(a: Uint8Array, b: Uint8Array, oldFootprint: Uint8Array, newFootprint: Uint8Array) {
  let changed = 0, outside = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (!a.subarray(i, i + 4).some((value, c) => value !== b[i + c])) continue;
    changed++;
    if (!oldFootprint[i + 3] && !newFootprint[i + 3]) outside++;
  }
  expect(changed).toBeGreaterThan(0);
  expect(outside).toBe(0);
}

for (const [family, graph] of [['flux-variant', 'VAEEncode'], ['flux-control', 'ControlNetApplyAdvanced'],
  ['flux-kontext', 'ReferenceLatent']] as const) {
  test(family + ' sends the planned design even for a direct color prompt', async ({ page }) => {
    const stack = await redesignPreview(0, [baselineSeed], family);
    try {
      await openProject(page, stack);
      const before = scene(stack);
      const prior = before.variants.find(v => v.id === 'left-1')!;
      stack.fake.rejectedDesigns = 1;
      const item = await generate(page, 1, colorPrompt);
      expect(item.artwork.workflow.id).toBe(family);
      expect(item.artwork.settings.seed).toBeUndefined();
      const stored = stack.db.read(tx => getArtwork(tx, stack.scope.projectId, item.artwork.variant.id));
      expect(stored.settings).toMatchObject({ seed: baselineSeed, designVariantId: prior.id,
        operation: { prompt: colorPrompt, region: prior.crop.region, sourceId: prior.sourceId },
        settings: { referenceMaskId: prior.maskId } });
      expect(stack.fake.seeds).toEqual([baselineSeed, baselineSeed]);
      expect(stack.fake.methods).toEqual([graph, graph]);
      expect(scene(stack)).toEqual(before);
    } finally {
      await page.close();
      await stack.close();
    }
  });
}

test('v4 retries the same seed and publishes a scored redesign for Compare, Apply and reopen', async ({ page }) => {
  const planned = [baselineSeed, missedRequestSeed, changedShapeSeed, shiftedContactSeed];
  const stack = await redesignPreview(0, planned);
  try {
    await openProject(page, stack);
    const before = scene(stack);
    const oldImage = await renderBuild(stack.store, before);
    const oldCanvas = await canvasPixels(page, oldImage.rgba);
    const prior = before.variants.find(v => v.id === 'left-1')!;
    stack.fake.rejectedDesigns = 1;
    stack.fake.offline = true;
    const item = await generate(page, 1, redesignPrompt, async () => {
      await expect.poll(() => stack.db.read(tx => projectJobs(tx, stack.scope.projectId))
        .some(job => job.state === 'waiting')).toBe(true);
      const [reserved] = stack.manifest.values();
      expect(reserved?.inputs.length).toBeGreaterThan(0);
      expect(reserved?.inputs.every(input => input.seed === baselineSeed)).toBe(true);
      expect(reserved?.runs).toEqual([]);
      stack.fake.offline = false;
    });
    expect(item.artwork.workflow).toEqual({ id: 'flux-variant', version: 'v4' });
    expect(item.artwork.settings.seed).toBe(baselineSeed);
    expect(item.artwork.settings.operation).toMatchObject({ prompt: redesignPrompt, region: prior.crop.region });
    expect(item.artwork.settings.settings).toMatchObject({ referenceMaskId: prior.maskId });
    const run = stack.manifest.get(item.jobId);
    expect(run?.inputs.length).toBeGreaterThan(2);
    expect(run?.inputs.every(input => input.seed === baselineSeed)).toBe(true);
    expect(run?.runs.map(input => input.seed)).toEqual([baselineSeed, baselineSeed]);
    expect(stack.fake.seeds).toEqual([baselineSeed, baselineSeed]);
    const result = await score(stack, item, prior);
    expect(result.preRecovery.bottomDelta).toBe(-3);
    expect(result.finished.geometryPass).toBeTruthy();
    expect(result.finished.bottomDelta).toBe(0);
    expect(result.priorMask.rawIoU).toBe(1);
    const evidence = item.artwork.settings.settings as { restoredSupportPixels: number };
    expect(evidence.restoredSupportPixels).toBeGreaterThan(0);
    expect(result.finished.rawIoU).toBeGreaterThan(result.preRecovery.rawIoU);
    expect(requestedStripes(result.unmasked, prior.crop.output.width)).toBeTruthy();
    expect(requestedStripes(await pixels(stack, item.artwork.variant.id), prior.crop.output.width)).toBeTruthy();
    const variant = page.getByLabel('Artwork variant');
    expect(scene(stack)).toEqual(before);
    await button(page, 'Isolated').click();
    await expect(button(page, 'Isolated')).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'In scene').click();
    await expect(page.getByRole('separator', { name: 'Compare scenes' })).toBeVisible();
    await button(page, 'Apply candidate').click();
    await expect(variant).toHaveValue(item.artwork.variant.id);
    await saved(page);
    const after = scene(stack);
    expect(after.layouts).toEqual(before.layouts);
    const anchor = before.layouts.landscape.placements.left!.position;
    await assertPose(stack, after, item, { x: 20, y: 73 }, anchor, anchor);
    const [newImage, oldFootprint, newFootprint] = await Promise.all([
      renderBuild(stack.store, after), footprint(stack, before), footprint(stack, after),
    ]);
    assertIsolation(oldImage.rgba, newImage.rgba, oldFootprint, newFootprint);
    assertIsolation(oldCanvas, await canvasPixels(page, newImage.rgba), oldFootprint, newFootprint);
    await variant.selectOption(prior.id);
    await saved(page);
    expect((await renderBuild(stack.store, scene(stack))).rgba).toEqual(oldImage.rgba);

    const missed = await generate(page, 2);
    expect(missed.artwork.settings.seed).toBe(missedRequestSeed);
    const missedScore = await score(stack, missed, prior);
    expect(missedScore.finished.geometryPass).toBe(true);
    expect(requestedStripes(missedScore.unmasked, prior.crop.output.width)).toBe(false);
    await button(page, 'Done reviewing').click();
    const changed = await generate(page, 3);
    expect(changed.artwork.settings.seed).toBe(changedShapeSeed);
    const changedScore = await score(stack, changed, prior);
    expect(changedScore.finished.shapePass).toBe(false);
    expect(changedScore.finished.contactPass).toBe(true);
    const changedFigureScore = await score(stack, changed, prior, 'figure');
    expect(changedFigureScore.finished.normalizedIoU).toBeLessThan(.855);
    expect(requestedStripes(changedScore.unmasked, prior.crop.output.width)).toBe(true);
    await button(page, 'Done reviewing').click();

    const shifted = await generate(page, 4);
    expect(shifted.artwork.settings.seed).toBe(shiftedContactSeed);
    const shiftedScore = await score(stack, shifted, prior);
    expect(shiftedScore.finished.shapePass).toBe(true);
    expect(shiftedScore.finished.bottomDelta).toBe(3);
    expect(shiftedScore.finished.contactPass).toBe(false);
    expect(shiftedScore.finished.geometryPass).toBe(false);
    expect(requestedStripes(shiftedScore.unmasked, prior.crop.output.width)).toBe(true);
    await button(page, 'Apply candidate').click();
    await expect(variant).toHaveValue(shifted.artwork.variant.id);
    await saved(page);
    const shiftedScene = scene(stack);
    expect(shiftedScene.layouts).toEqual(before.layouts);
    expect(shifted.pivot).toEqual({ x: 20, y: 76 });
    await assertPose(stack, shiftedScene, shifted, { x: 20, y: 76 }, anchor, anchor);
    const art = propSprites(shiftedScene).find(sprite => sprite.kind === 'artwork')!;
    const { size } = shiftedScene.layouts.landscape;
    const renderedArt = composite(size, [art], new Map([[art.imageId, await pixels(stack, art.imageId)]]));
    const last = renderedArt.findLastIndex((alpha, i) => i % 4 === 3 && alpha >= 128);
    expect(Math.floor(last / (4 * size.width)) + 1).toBe(anchor.y);
    const shiftedImage = await renderBuild(stack.store, shiftedScene);
    assertIsolation(oldCanvas, await canvasPixels(page, shiftedImage.rgba), oldFootprint, await footprint(stack, shiftedScene));
    await variant.selectOption(prior.id);
    await saved(page);

    stack.fake.offline = true;
    const traffic = stack.fake.requests;
    const color = await generate(page, 5, 'Make this cobalt blue');
    expect(color.artwork).toMatchObject({ provider: 'local', workflow: { id: 'guided-color', version: 'v1' } });
    expect(color.artwork.variant.maskId).toBe(prior.maskId);
    expect(color.artwork.variant.effects).toEqual(prior.effects);
    const originalPixels = await pixels(stack, prior.id);
    const colorPixels = await pixels(stack, color.artwork.variant.id);
    expect(colorPixels.filter((_, i) => i % 4 === 3)).toEqual(originalPixels.filter((_, i) => i % 4 === 3));
    const sample = 4 * (35 * prior.crop.output.width + 20);
    expect([...originalPixels.subarray(sample, sample + 4)]).toEqual([116, 62, 40, 255]);
    expect([...colorPixels.subarray(sample, sample + 4)]).toEqual([0, 71, 171, 255]);
    expect(stack.fake.requests).toBe(traffic);
    expect([...stack.manifest.values()].map(entry => entry.seed)).toEqual(planned);
    expect(stack.fake.seeds).toEqual([baselineSeed, ...planned]);
    await button(page, 'Done reviewing').click();
    await variant.selectOption(item.artwork.variant.id);
    await saved(page);
    await page.reload();
    await button(page, 'Left lantern').click();
    await expect(variant).toHaveValue(item.artwork.variant.id);
    expect((await renderBuild(stack.store, scene(stack))).rgba).toEqual(newImage.rgba);
  } finally {
    await page.close();
    await stack.close();
  }
});

test('correction offsets and deliberate pivots resolve to the expected rendered contact', async ({ page }) => {
  const stack = await redesignPreview(0, [missedRequestSeed, missedRequestSeed]);
  try {
    await openProject(page, stack);
    const origin = stack.origin + '/projects/' + stack.scope.projectId;
    const session = await page.request.get(stack.origin + '/session');
    const headers = { origin: stack.origin, 'x-csrf-token': (await session.json()).csrfToken as string };
    const get = async (path: string) => {
      const result = await page.request.get(origin + path);
      expect(result.ok()).toBe(true);
      return result.json();
    };
    const post = async (path: string, data: object) => {
      const result = await page.request.post(origin + path, { headers, data });
      expect(result.status()).toBe(201);
      return result.json();
    };
    const selection = (variantId: string) => ({ revisionId: scene(stack).revisionId, elementId: 'left', variantId });
    const command = (edit: Edit) => post('/scene/commands', { command: {
      commandId: randomUUID(), expectedRevision: scene(stack).revisionId, target: 'left', edit,
    } });
    const apply = (item: Candidate) => post('/candidates/apply', {
      ...selection(item.current), requestId: randomUUID(), candidateId: item.artwork.variant.id,
    });
    async function submit(variantId: string, change: object, files = {}): Promise<Candidate> {
      const job = await post('/refinements', { ...files, requestId: randomUUID(),
        payload: { kind: 'refine', ...selection(variantId), change },
      });
      await expect.poll(async () => (await get('/jobs/' + job.id)).state).toBe('completed');
      const { result } = await get('/jobs/' + job.id);
      return get('/candidates/' + result.variantId);
    }

    await command({ type: 'MoveElement', position: { x: 45, y: 130 } });
    await command({ type: 'ResizeElement', scaleX: 1.25, scaleY: 1.5 });
    const original = scene(stack);
    const anchor = { x: 45, y: 130 };
    const correction = await submit('left-1', { kind: 'mask', marks: [157.5, 158.5].map(y => ({
      mode: 'keep', radius: .51, points: [{ x: 16.5, y }, { x: 35.5, y }],
    })) }, { sourceId: 'painting', maskId: 'left-cutout' });
    expect(correction.artwork.variant.pivot).toEqual({ x: 20, y: 75 });
    expect(correction.pivot).toEqual({ x: 20, y: 73 });
    await apply(correction);
    const floor = { x: 45, y: 133 };
    expect(worldContact(scene(stack), { x: 20, y: 75 })).toEqual(floor);
    const correctionId = correction.artwork.variant.id;
    const change = { kind: 'prompt', prompt: redesignPrompt };
    const automatic = await submit(correctionId, change);
    expect(automatic.pivot).toEqual({ x: 20, y: 73 });
    await apply(automatic);
    const autoScene = scene(stack);
    await assertPose(stack, autoScene, automatic, { x: 20, y: 75 }, anchor, floor);
    expect(autoScene.layouts).toEqual(original.layouts);

    const id = automatic.artwork.variant.id;
    const deliberate = { x: 16, y: 71 };
    await command({ type: 'SetPivot', variantId: id, pivot: deliberate });
    const adjusted = await get('/candidates/' + id) as Candidate;
    expect(adjusted.pivot).toEqual(deliberate);
    const overridden = scene(stack);
    expect(overridden.layouts).toEqual(autoScene.layouts);
    // Position fields alone would pass even though the visible contact moved.
    expect(worldContact(overridden, { x: 20, y: 75 })).not.toEqual(floor);
    await assertPose(stack, overridden, adjusted, { x: 20, y: 75 }, anchor, { x: 50, y: 136 });
    await command({ type: 'SelectVariant', variantId: correctionId });
    expect((await get('/candidates/' + id)).pivot).toEqual(deliberate);
    await apply(await get('/candidates/' + id));
    await assertPose(stack, scene(stack), adjusted, { x: 20, y: 75 }, anchor, { x: 50, y: 136 });

    await command({ type: 'SelectVariant', variantId: 'left-1' });
    const originalPivot = { x: 14, y: 68 };
    await command({ type: 'SetPivot', variantId: 'left-1', pivot: originalPivot });
    const fresh = await submit('left-1', change);
    expect(fresh.pivot).toEqual({ x: 20, y: 75 });
    await apply(fresh);
    await assertPose(stack, scene(stack), fresh, { x: 20, y: 75 }, anchor, anchor);
    await command({ type: 'SelectVariant', variantId: 'left-1' });
    expect(worldContact(scene(stack), originalPivot)).toEqual(anchor);
    expect(scene(stack).layouts).toEqual(original.layouts);
  } finally {
    await page.close();
    await stack.close();
  }
});

test('paired API survives a lost response and reconnect without submitting again', async ({ page }) => {
  const stack = await redesignPreview(0, undefined, 'comparison');
  try {
    await openProject(page, stack);
    const path = stack.origin + '/projects/' + stack.scope.projectId;
    const csrf = (await (await page.request.get(stack.origin + '/session')).json()).csrfToken;
    const ready = ComparisonReadiness.parse(await (await page.request.get(path + '/comparisons')).json());
    const action = { ...ready.eligible.find(e => e.elementId === 'left'), actionId: randomUUID(),
      intent: 'appearance', prompt: colorPrompt };
    const submit = () => page.request.post(path + '/comparisons', {
      data: action, headers: { origin: stack.origin, 'x-csrf-token': csrf },
    });
    const jobs = async () => JobSnapshot.parse(await (await page.request.get(path + '/jobs')).json());
    // Discard the first response. Reopen from the same authenticated snapshot.
    expect((await submit()).status()).toBe(201);
    await page.reload();
    const receipt = ComparisonReceipt.parse(await (await submit()).json());
    expect(receipt.request).toEqual(action);
    await expect.poll(async () => (await jobs()).jobs.filter(job => job.comparisonId === action.actionId)
      .map(job => job.state)).toEqual(['completed', 'completed']);
    const restored = await jobs();
    expect(restored.comparisons).toEqual([receipt]);
    expect(restored.jobs.filter(job => job.comparisonId).map(job => job.id)).toEqual(receipt.members.map(m => m.jobId));
    expect(stack.fake.seeds).toHaveLength(2);
    expect(stack.fake.seeds[0]).toEqual(stack.fake.seeds[1]);
    expect(stack.fake.methods).toEqual(['ControlNetApplyAdvanced', 'ReferenceLatent']);
    expect(scene(stack).revisionId).toEqual(action.revisionId);
  } finally {
    await page.close();
    await stack.close();
  }
});
