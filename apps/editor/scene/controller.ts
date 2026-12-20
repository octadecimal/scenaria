import type { BuiltScene } from '../../../libs/contracts/index.ts';
import { applyEdit, LockError, SceneConflict } from '../../../libs/scene/index.ts';
import { Rejected, type Change, type Review, type Revisions, type Write } from './revisions.ts';

export type Session = {
  ownerId: string;
  current: () => string | undefined;
  api: Revisions;
  subscribe: (invalidate: () => void) => () => void;
};

type Pending = { change: Change; id: string; override: boolean };
type Confirm = (question: string) => boolean;

function prepare(base: BuiltScene, item: Pending, confirm: Confirm) {
  const command = { ...item.change, commandId: item.id, expectedRevision: base.revisionId };
  const actor = 'artist';
  const revisionId = 'local-' + item.id;
  try {
    return { ...applyEdit(base, command, { actor, revisionId }), body: { command } };
  } catch (error) {
    if (!(error instanceof LockError) || !error.confirmation) throw error;
    if (!item.override && !confirm('Override protection for this adjustment only? The lock will stay on.')) return;
    item.override = true;
    const confirmation = error.confirmation;
    return { ...applyEdit(base, command, { actor, revisionId, confirmation }), body: { command, confirmation } };
  }
}

type Stack = 'undo' | 'redo';
type Save = { request: Write; prediction?: BuiltScene };

// One writer per open scene. Freeze the exact request through ambiguous failures.
// Only the first edit has a real expectedRevision until the server acknowledges it.
export class SceneController {
  scene: BuiltScene;
  private base: BuiltScene;
  private session: Session;
  private confirm: Confirm;
  private queue: Pending[] = [];
  private stacks: Record<Stack, Change[]> = { undo: [], redo: [] };
  private active: Save | undefined;
  private running = false;
  private refresh = false;
  private reading = false;
  private listeners = new Set<() => void>();
  private version = 0;
  private mounted = false;
  offline = false;
  error = '';
  conflict: BuiltScene | undefined;

  constructor(scene: BuiltScene, session: Session, confirm: Confirm) {
    this.base = this.scene = scene;
    this.session = session;
    this.confirm = confirm;
  }

  get owner() { return this.session.current() === this.session.ownerId; }
  get dirty() { return !!this.active || this.queue.length > 0; }
  get editable() { return this.owner && !this.conflict && (!this.active || this.active.request.path === '/commands'); }
  get ready() { return this.editable && !this.dirty && !this.offline && !this.refresh && !this.reading; }
  get pending() { return this.queue.map(item => item.change); }
  get canUndo() { return !!this.stacks.undo.length && this.editable; }
  get canRedo() { return !!this.stacks.redo.length && this.editable; }
  snapshot = () => this.version;
  subscribe = (listen: () => void) => {
    this.listeners.add(listen);
    return () => { this.listeners.delete(listen); };
  };
  private emit() {
    this.version++;
    this.listeners.forEach(fn => fn());
  }

  connect() {
    this.mounted = true;
    const unsubscribe = this.session.subscribe(this.retry);
    this.retry(); // Close the gap between opening and subscribing.
    return () => { this.mounted = false; unsubscribe(); };
  }

  disconnect = () => {
    this.offline = true;
    this.refresh = true;
    this.emit();
  };
  retry = () => {
    this.offline = false;
    this.refresh = true;
    this.emit();
    void this.drain();
  };

  edit(change: Change, direction?: Stack) {
    if (!this.editable) return;
    try {
      const item = { change, id: crypto.randomUUID(), override: false };
      const result = prepare(this.scene, item, this.confirm);
      if (!result) return;
      if (direction) this.stacks[direction].pop();
      else this.stacks.redo = [];
      this.stacks[direction === 'undo' ? 'redo' : 'undo'].push(result.inverse);
      this.scene = result.scene;
      this.queue.push(item);
      this.error = '';
      this.emit();
      void this.drain();
    } catch (error) {
      this.error = error instanceof SceneConflict ? error.message : 'Check the values for this adjustment.';
      this.emit();
    }
  }

  step(direction: Stack) {
    const change = this.stacks[direction].at(-1);
    if (change) this.edit(change, direction);
  }

  name(name: string) {
    if (!this.ready || !name.trim()) return;
    this.active = { request: { path: '/history', body: {
      commandId: crypto.randomUUID(), expectedRevision: this.base.revisionId, name: name.trim(),
    } } };
    this.emit();
    void this.drain();
  }

  restore(review: Review) {
    if (!this.ready || review.current.revisionId !== this.base.revisionId) return;
    if (!this.confirm('Restore the whole scene and clear session undo and redo? Current locks stay in place.')) return;
    this.active = { request: { path: '/restore', body: {
      commandId: crypto.randomUUID(), expectedRevision: review.current.revisionId, revisionId: review.target.revisionId,
    } } };
    this.emit();
    void this.drain();
  }

  resolve(selected: Set<number>) {
    if (!this.owner || !this.conflict) return;
    const pending: Pending[] = [];
    const undo: Change[] = [];
    let next = this.conflict;
    try {
      for (const [index, original] of this.queue.entries()) {
        if (!selected.has(index)) continue;
        const item = { change: original.change, id: crypto.randomUUID(), override: false };
        const result = prepare(next, item, this.confirm);
        if (!result) return;
        next = result.scene;
        pending.push(item);
        undo.push(result.inverse);
      }
    } catch {
      this.error = 'A selected edit no longer applies. Deselect it or include its earlier changes.';
      this.emit();
      return;
    }
    const dropped = this.queue.length - pending.length;
    if (dropped && !this.confirm('Discard ' + dropped + ' pending edit(s)? This cannot be undone.')) return;
    this.base = this.conflict;
    this.conflict = undefined;
    this.stacks = { undo, redo: [] };
    this.scene = next;
    this.queue = pending;
    this.error = '';
    this.retry();
  }

  private nextSave(): Save {
    const result = prepare(this.base, this.queue[0]!, () => false);
    if (!result) throw new Rejected('Protection changed. Review the saved scene.');
    return { request: { path: '/commands', body: result.body }, prediction: result.scene };
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.mounted && this.owner && !this.offline && !this.conflict) {
        if (!this.dirty) {
          if (!this.refresh) break;
          // Keep generation and history writes paused until the notified
          // revision is in view, even if another invalidation arrives.
          this.refresh = false;
          this.reading = true;
          const previous = this.base;
          const current = await this.session.api.open().finally(() => { this.reading = false; });
          if (!this.owner || !this.mounted) break;
          if (!this.dirty && previous === this.base) this.base = this.scene = current;
          this.emit();
          continue;
        }
        const save = this.active ??= this.nextSave();
        const saved = await this.session.api.save(save.request);
        if (!this.owner || !this.mounted) break;
        this.active = undefined;
        this.error = '';
        if (save.request.path === '/commands') this.queue.shift();
        if (save.request.path === '/restore') this.stacks = { undo: [], redo: [] };
        if (saved) {
          this.base = saved;
          if (!this.queue.length) this.scene = saved;
          // A server rebase can overlap the *next* buffered edit. Never silently
          // move that edit or its lock override onto an unreviewed document.
          else if (JSON.stringify({ ...saved, revisionId: save.prediction?.revisionId }) !== JSON.stringify(save.prediction)) {
            this.conflict = saved;
          }
        }
        this.emit();
      }
    } catch (error) {
      if (error instanceof Rejected) {
        this.error = error.message;
        if (this.queue.length && error.saved) this.conflict = error.saved;
        else if (!this.queue.length) {
          this.active = undefined;
          if (error.saved) this.scene = this.base = error.saved;
        } else this.offline = true;
        if (this.conflict) this.active = undefined;
      } else this.disconnect();
      this.emit();
    } finally {
      this.running = false;
    }
  }
}
