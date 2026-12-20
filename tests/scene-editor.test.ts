import assert from 'node:assert/strict';
import test from 'node:test';
import { SceneController, type Session } from '../apps/editor/scene/controller.ts';
import { revisions, type Write } from '../apps/editor/scene/revisions.ts';
import { applyEdit } from '../libs/scene/index.ts';
import { scene } from '../libs/testing/scenes.ts';

const move = { target: 'left', edit: { type: 'MoveElement', position: { x: 78, y: 164 } } } as const;
const hide = { target: 'right', edit: { type: 'SetVisibility', visible: false } } as const;

function setup(save: Session['api']['save']) {
  const initial = scene(true);
  let account = 'owner';
  const api = revisions(async () => Response.json({ scene: initial }));
  const controller = new SceneController(initial, {
    api: { ...api, save }, ownerId: account, current: () => account, subscribe: () => () => {},
  }, () => true);
  const close = controller.connect();
  return { controller, close, switchOwner: () => { account = 'other'; controller.retry(); } };
}

test('an in-flight receipt cannot start the next write under a new account', async t => {
  const receipt = Promise.withResolvers<ReturnType<typeof scene>>();
  const writes: Write[] = [];
  const { controller, switchOwner, close } = setup(request => {
    writes.push(request);
    return receipt.promise;
  });
  t.after(close);
  controller.edit(move);
  controller.edit(hide);
  await t.waitFor(() => assert.equal(writes.length, 1));
  switchOwner();
  receipt.resolve(scene(true));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1);
  assert.equal(controller.pending.length, 2);
  assert.equal(controller.editable, false);
});

test('a server rebase does not implicitly authorize a buffered edit against the newer scene', async t => {
  const writes: Write[] = [];
  const { controller, close } = setup(async request => {
    writes.push(request);
    if (request.path !== '/commands') throw new Error('Expected edit');
    const base = scene(true);
    base.layouts.landscape.placements.right!.visible = false;
    return applyEdit(base, request.body.command, { actor: 'artist', revisionId: 'new' }).scene;
  });
  t.after(close);
  controller.edit(move);
  controller.edit(hide);
  await t.waitFor(() => assert.ok(controller.conflict));
  assert.equal(writes.length, 1);
  assert.deepEqual(controller.pending, [hide]);
  assert.equal(controller.conflict?.revisionId, 'new');
  assert.equal(controller.canUndo, false);
});

test('one-time lock approval remains bound to the acknowledged predecessor while offline', async t => {
  let saved = scene(true);
  let count = 0;
  const { controller, close } = setup(async request => {
    if (request.path !== '/commands') throw new Error('Expected edit');
    const { command, confirmation } = request.body;
    saved = applyEdit(saved, command, { actor: 'artist', confirmation, revisionId: 'saved-' + ++count }).scene;
    return saved;
  });
  t.after(close);
  controller.disconnect();
  controller.edit({ target: 'pair', edit: { type: 'SetLock', lock: 'all' } });
  controller.edit(move);
  controller.retry();
  await t.waitFor(() => assert.equal(controller.dirty, false));
  assert.equal(count, 2);
  assert.equal(saved.layouts.landscape.placements.left!.position.x, 78);
  assert.equal(saved.hierarchy.elements.find(e => e.id === 'pair')?.lock, 'all');
});
