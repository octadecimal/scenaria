import assert from 'node:assert/strict';
import test from 'node:test';
import { followProject, JobHttpError } from '../libs/job-client/index.ts';

test('ignore duplicates, refetch on gaps and discard a closed subscription', async () => {
  const cursors: number[] = [];
  const seen: number[] = [];
  const sources: EventSource[] = [];
  const ready = Promise.withResolvers<void>();
  const controller = new AbortController();
  followProject('demo', {
    snapshot: state => cursors.push(state.cursor),
    event: item => seen.push(item.sequence),
    denied: () => assert.fail('unexpected access loss'),
  }, controller.signal, {
    async read() {
      return { projectId: 'demo', cursor: cursors.length ? 8 : 4, jobs: [], chat: { entries: [], before: null } };
    },
    open(url) {
      const source = Object.assign(new EventTarget(), { close() {} }) as EventSource;
      sources.push(source);
      assert.equal(url, '/projects/demo/events?after=' + cursors.at(-1));
      if (sources.length === 1) queueMicrotask(() => {
        emit(source, 5);
        emit(source, 5);
        emit(source, 7);
      });
      else ready.resolve();
      return source;
    },
  });
  function emit(source: EventSource, sequence: number) {
    source.onmessage?.(new MessageEvent('message', { data: JSON.stringify({
      projectId: 'demo', sequence, event: { type: 'revision', sceneId: 'scene', revisionId: 'new' },
    }) }));
  }
  await ready.promise;
  emit(sources[0]!, 9);
  emit(sources[1]!, 9);
  controller.abort();
  emit(sources[1]!, 10);
  assert.deepEqual(cursors, [4, 8]);
  assert.deepEqual(seen, [5, 9]);
});

for (const status of [401, 404]) {
  test('report access loss on ' + status + ' without opening a stream', async () => {
    const denied = Promise.withResolvers<void>();
    const controller = new AbortController();
    followProject('demo', {
      snapshot: () => assert.fail('unexpected snapshot'),
      event: () => assert.fail('unexpected event'),
      denied: () => denied.resolve(),
    }, controller.signal, {
      async read() { throw new JobHttpError(status); },
      open() { return assert.fail('unexpected stream'); },
    });
    await denied.promise;
    controller.abort();
  });
}
