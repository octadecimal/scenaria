import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { z } from 'zod';
import type { Candidate } from '../apps/editor/live/inspection.tsx';
import { redesignSample } from '../apps/editor/tours/redesign.ts';
import { createSample, type Sample, type SampleJob } from '../apps/editor/tours/sample.ts';
import { Rejected } from '../apps/editor/scene/revisions.ts';

// The browser test reads candidates through the editor's own schema.
const candidate = z.unknown() as z.ZodType<Candidate>;
const bronze = new Uint8Array(218 * 220 * 4).fill(1);
const input = redesignSample(new Map([['comparison-2-flux-control-result', bronze]]));
const shape = { kind: 'shape', prompt: 'Give the urn a wider base', drawing: { room: { x: 0, y: 0, width: 40, height: 40 },
  ops: [{ tool: 'stretch', box: { x: 4, y: 4, width: 8, height: 8 }, width: 12 }] } } as const;

function open(t: TestContext, { confirm = () => true, ...overrides }: Partial<typeof input> & { confirm?: (question: string) => boolean } = {}) {
  const sample = createSample({ ...input, ...overrides }, { confirm, stepMs: () => 1 });
  const disconnect = sample.controller.connect();
  t.after(() => { disconnect(); sample.close(); });
  return sample;
}
const finished = { requestId: 'earlier', state: 'completed', attempt: 1, pauseRequested: false, progress: 1, warning: null } as const;
// A redesign the tour starts with, as if the artist had already asked for it.
const earlier: SampleJob = { ...finished, id: 'earlier', made: {
  request: { elementId: 'urn', change: { kind: 'prompt', prompt: 'Make it bronze' }, original: input.scene.variants.find(({ id }) => id === 'urn-1')! },
  result: { picture: bronze, pivot: { x: 12, y: 34 } },
} };
const live = (sample: Sample, id = 'urn') => {
  const element = sample.controller.scene.hierarchy.elements.find(item => item.id === id)!;
  return 'variantId' in element ? element.variantId : undefined;
};
let requests = 0;
function ask(sample: Sample, change: object = { kind: 'prompt', prompt: 'Make it bronze' }, elementId = 'urn') {
  return sample.document.send('/refinements', { requestId: 'request-' + ++requests, payload: { kind: 'refine', elementId,
    variantId: live(sample, elementId), revisionId: sample.controller.scene.revisionId, change } });
}
const job = (sample: Sample, id: string) => sample.snapshot().jobs.find(item => item.id === id)!;
const ready = (t: TestContext, sample: Sample) => t.waitFor(() => assert.ok(sample.controller.ready));
async function made(t: TestContext, sample: Sample) {
  const { id } = await ask(sample);
  await t.waitFor(() => assert.equal(job(sample, id).state, 'completed'));
  return () => sample.document.read('/candidates/' + id + '-result', candidate);
}

test('a sample saves edits like a project and leaves its input and other samples alone', async t => {
  const [first, second] = [open(t), open(t)];
  await ready(t, first);
  const before = structuredClone(input.scene);
  first.controller.edit({ target: 'left', edit: { type: 'MoveElement', position: { x: 300, y: 300 } } });
  first.controller.edit({ target: 'left', edit: { type: 'SetLock', lock: 'all' } });
  await ready(t, first);
  assert.equal(first.controller.scene.revisionId, 'sample-2');
  first.controller.step('undo');
  first.controller.step('undo');
  await ready(t, first);
  assert.deepEqual(first.controller.scene.layouts, before.layouts);
  const drawing = { variantId: 'urn-1', prompt: shape.prompt, drawing: structuredClone(shape.drawing) as never };
  assert.equal(first.document.drawings.keep('urn', drawing), true);
  assert.equal(first.document.drawings.saved('urn'), drawing);
  assert.equal(second.document.drawings.saved('urn'), undefined);
  first.document.drawings.keep('urn');
  assert.equal(first.document.drawings.saved('urn'), undefined);
  assert.deepEqual(second.controller.scene, before);
  assert.deepEqual(input.scene, before);
  // Naming a snapshot is refused without taking the scene offline.
  first.controller.name('Before bronze');
  await ready(t, first);
  assert.match(first.controller.snapshotError, /doesn’t keep a history/);
});

test('one job runs at a time, reports its progress and leaves a result of its own', async t => {
  const sample = open(t);
  const seen = new Set<string>();
  let most = 0;
  sample.subscribe(() => {
    const running = sample.snapshot().jobs.filter(item => item.state === 'running');
    most = Math.max(most, running.length);
    for (const item of running) seen.add(item.id + ' ' + item.progress);
  });
  const [first, second] = [await ask(sample), await ask(sample)];
  assert.deepEqual([first.state, second.state], ['running', 'queued']);
  await t.waitFor(() => assert.equal(job(sample, second.id).state, 'completed'));
  assert.equal(most, 1);
  assert.deepEqual([...seen], [first, second].flatMap(({ id }) => [0, 0.2, 0.4, 0.6, 0.8].map(progress => id + ' ' + progress)));
  assert.notDeepEqual(job(sample, first.id).result, job(sample, second.id).result);
  assert.equal(sample.document.artwork().get(first.id + '-result'), bronze);
  // The same request again is the same job, as when a receipt is lost.
  assert.equal((await sample.document.send('/refinements', { requestId: first.requestId, payload: { kind: 'refine', elementId: 'urn',
    variantId: 'urn-1', revisionId: 'v1', change: { kind: 'prompt', prompt: 'Make it bronze' } } })).id, first.id);
});

test('pausing, cancelling and closing stop a job, and the next one starts', async t => {
  const held = Promise.withResolvers<undefined>();
  let asked = 0;
  const sample = open(t, { result: () => { asked++; return held.promise; } });
  const [first, second] = [await ask(sample), await ask(sample)];
  await t.waitFor(() => assert.equal(asked, 1));
  await sample.client.control(first.id, { kind: 'pause' });
  assert.deepEqual([job(sample, first.id).state, job(sample, second.id).state], ['paused', 'running']);
  await sample.client.control(first.id, { kind: 'cancel' });
  await assert.rejects(sample.client.control(first.id, { kind: 'resume' }), { status: 409 });
  await t.waitFor(() => assert.equal(asked, 2));
  sample.close();
  held.resolve(undefined);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([job(sample, first.id).state, job(sample, second.id).state], ['cancelled', 'running']);
});

test('a request the tour has no result for ends honestly, and a stale one is refused', async t => {
  const sample = open(t);
  await ready(t, sample);
  for (const [change, elementId] of [[shape, 'urn'], [undefined, 'left']] as const) {
    const { id } = await ask(sample, change, elementId);
    await t.waitFor(() => assert.equal(job(sample, id).state, 'failed'));
    const { message } = sample.snapshot().chat.entries.at(-1)!;
    assert.match(message.kind === 'summary' ? message.text : '', /no result ready for that request on (Stone urn|Left lantern)/);
  }
  const { revisionId } = sample.controller.scene;
  sample.controller.edit({ target: 'left', edit: { type: 'SetVisibility', visible: false } });
  await ready(t, sample);
  await assert.rejects(sample.document.send('/refinements', { requestId: 'stale', payload: { kind: 'refine', elementId: 'urn',
    variantId: 'urn-1', revisionId, change: { kind: 'prompt', prompt: 'Make it bronze' } } }), { status: 409 });
  await assert.rejects(sample.document.read('/candidates/unknown', candidate), Rejected);
});

test('applying a result asks about a lock, keeps the artist’s pivot and refuses an outdated comparison', async t => {
  let answer = false;
  const questions: string[] = [];
  const sample = open(t, { confirm: question => { questions.push(question); return answer; } });
  await ready(t, sample);
  const compare = await made(t, sample);
  const outdated = await compare();
  sample.controller.edit({ target: 'urn', edit: { type: 'SetPivot', variantId: 'urn-1', pivot: { x: 10, y: 20 } } });
  sample.controller.edit({ target: 'urn', edit: { type: 'SetLock', lock: 'artwork' } });
  await ready(t, sample);
  await assert.rejects(sample.document.apply(outdated)(), Rejected);
  const item = await compare();
  assert.deepEqual([item.current, item.superseded, item.pivot], ['urn-1', false, { x: 10, y: 20 }]);
  await assert.rejects(sample.document.apply(item)(), Rejected);
  await assert.rejects(sample.document.apply(item, false)(), Rejected);
  assert.equal(questions.length, 1);
  answer = true;
  sample.controller.applyCandidate(item.currentRevision, sample.document.apply(item));
  await ready(t, sample);
  assert.equal(live(sample), item.artwork.variant.id);
  const urn = sample.controller.scene.hierarchy.elements.find(element => element.id === 'urn')!;
  assert.deepEqual('pivots' in urn && urn.pivots?.[item.artwork.variant.id], { x: 10, y: 20 });
  assert.equal(urn.kind === 'prop' && urn.lock, 'artwork');
  assert.equal((await compare()).current, item.artwork.variant.id);
  sample.controller.step('undo');
  await ready(t, sample);
  assert.equal(live(sample), 'urn-1');
  // Applying it again reuses the artwork the scene already has.
  const again = await compare();
  sample.controller.applyCandidate(again.currentRevision, sample.document.apply(again));
  await ready(t, sample);
  assert.equal(live(sample), item.artwork.variant.id);
  assert.equal(sample.controller.scene.variants.filter(variant => variant.id === live(sample)).length, 1);
});

test('a result the tour starts with opens and applies like one made in the sample', async t => {
  const sample = open(t, { jobs: [...input.jobs, earlier] });
  await ready(t, sample);
  const { result } = job(sample, 'earlier');
  assert.deepEqual(result, { kind: 'candidate', elementId: 'urn', variantId: 'earlier-result' });
  const compare = () => sample.document.read('/candidates/earlier-result', candidate);
  const item = await compare();
  assert.deepEqual([item.jobId, item.variantId, item.current, item.superseded, item.pivot],
    ['earlier', 'urn-1', 'urn-1', false, { x: 12, y: 34 }]);
  assert.equal(item.artwork.settings?.operation?.prompt, 'Make it bronze');
  await sample.document.variant(item.artwork.variant);
  assert.equal(sample.document.artwork().get('earlier-result'), bronze);
  sample.controller.applyCandidate(item.currentRevision, sample.document.apply(item));
  await ready(t, sample);
  assert.equal(live(sample), 'earlier-result');
  assert.equal((await compare()).current, 'earlier-result');
  sample.controller.step('undo');
  await ready(t, sample);
  assert.equal(live(sample), 'urn-1');
  // The next request still runs, and leaves a result of its own.
  const next = await (await made(t, sample))();
  assert.notEqual(next.artwork.variant.id, 'earlier-result');
});

// Checked by the type checker: each line below must be an error.
test('a tour can start only with finished jobs, and a finished result must bring its artwork', () => {
  const jobs: SampleJob[] = [
    // @ts-expect-error A queued job has no request to work on.
    { ...finished, id: 'queued', state: 'queued', result: null },
    // @ts-expect-error A paused job could be resumed, with no request to work on.
    { ...finished, id: 'paused', state: 'paused', result: null },
    // @ts-expect-error A candidate without its artwork could not be opened.
    { ...finished, id: 'bare', result: { kind: 'candidate', elementId: 'urn', variantId: 'bare-result' } },
  ];
  assert.equal(jobs.length, 3);
});
