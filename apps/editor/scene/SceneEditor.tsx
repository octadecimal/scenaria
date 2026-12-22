import { BrandMark } from '../BrandMark.tsx';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button, FieldError } from '../../../libs/ui/index.tsx';
import { Workspace } from '../Workspace.tsx';
import '../workspace.css';
import { Canvas, type Artwork, type Inspection } from './Canvas.tsx';
import { SceneController, type Session } from './controller.ts';
import { Conflict, History } from './History.tsx';
import { Inspector } from './Inspector.tsx';
import type { Review } from './revisions.ts';
import './scene.css';

export function SceneEditor({ controller, session, artwork, title, chat, controls, production }: {
  production?: {
    selected: string; select: (id: string) => void; flag: (id: string) => ReactNode;
    inspection: Inspection | undefined; pending: boolean; inspector: ReactNode; toolbar: ReactNode;
  };
  controller: SceneController; session: Session; artwork: Artwork; title: string;
  chat: (selected: string, canGenerate: boolean) => ReactNode; controls?: ReactNode;
}) {
  useSyncExternalStore(controller.subscribe, controller.snapshot);
  const [local, setLocal] = useState('');
  const selected = production?.selected ?? local;
  const select = production?.select ?? setLocal;
  const [solo, isolate] = useState(false);
  const [history, show] = useState(false);
  const [review, compare] = useState<Review>();
  const { scene, conflict, error, dirty, offline, owner } = controller;
  const elements = scene.hierarchy.elements;
  const element = elements.find(e => e.id === selected);
  const current = review?.current.revisionId === scene.revisionId ? review : undefined;
  const inspection = !current && !conflict ? production?.inspection : undefined;
  const editable = controller.editable && !current && !inspection;
  useEffect(() => {
    if ((production?.pending || production?.inspection) && !conflict) {
      show(false);
      compare(undefined);
    }
  }, [production?.pending, production?.inspection, conflict]);
  const status = conflict ? 'Conflict' : offline ? (dirty ? 'Offline · unsaved' : 'Offline') : dirty ? 'Saving…' : 'Saved';

  useEffect(() => {
    const disconnect = controller.connect();
    const warn = (event: BeforeUnloadEvent) => {
      if (controller.owner && controller.dirty) { event.preventDefault(); event.returnValue = true; }
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('offline', controller.disconnect);
    window.addEventListener('online', controller.retry);
    if (!navigator.onLine) controller.disconnect();
    const timer = setInterval(() => {
      if (controller.offline && navigator.onLine && controller.owner) controller.retry();
    }, 5000);
    return () => {
      clearInterval(timer);
      disconnect();
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('offline', controller.disconnect);
      window.removeEventListener('online', controller.retry);
    };
  }, [controller]);
  useEffect(() => {
    if (!current) compare(undefined);
  }, [current]);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (!editable || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.key === 'Escape') {
        const parent = elements.find(e => 'children' in e && e.children.includes(selected));
        select(parent?.id ?? '');
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        controller.step(event.shiftKey ? 'redo' : 'undo');
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [controller, selected, elements, editable, select]);

  function layers(ids: string[]): ReactNode {
    return <ul className="layer-list">{ids.map(id => {
      const node = elements.find(e => e.id === id)!;
      return <li key={id}><div className="scene-layer">
        <Button tone="quiet" aria-label={node.name} aria-pressed={id === selected}
          onClick={() => { select(id); show(false); compare(undefined); }}>
          <span className={'layer-mark ' + node.kind} />{node.name}
          {!scene.layouts.landscape.placements[id]!.visible && <small>Hidden</small>}
        </Button>
        {production?.flag(id)}
        <Button tone="quiet" disabled={!editable} aria-label={'Lock ' + node.name} aria-pressed={!!node.lock}
          onClick={() => controller.edit({ target: id, edit: { type: 'SetLock', lock: node.lock ? null : 'all' } })}>
          {node.lock ?? 'Lock'}
        </Button>
      </div>{'children' in node && layers(node.children)}</li>;
    })}</ul>;
  }

  return <main className="ember scenaria scene-editor">
    <header className="app-bar">
      <a className="brand" href="/" aria-label="Scenaria Home"><BrandMark />Scenaria</a>
      {owner && <span className="app-location">{title}</span>}
      {owner && (error || controller.snapshotError) && <div className="scene-notices">
        {error && <FieldError id="save-error">{error}</FieldError>}
        {controller.snapshotError && <FieldError id="snapshot-error">{controller.snapshotError}</FieldError>}
      </div>}
      <span className="app-status" role="status">{owner ? status : 'Account changed · paused'}</span>
      {owner && offline && <Button onClick={controller.retry}>Retry</Button>}
      {controls}
    </header>
    {!owner ? <p className="panel-copy">Return to the original account to resume this scene.</p> : <>
      <Workspace
        toolbar={<>
          <Button disabled={!controller.canUndo || !editable} onClick={() => controller.step('undo')}>Undo</Button>
          <Button disabled={!controller.canRedo || !editable} onClick={() => controller.step('redo')}>Redo</Button>
          <Button disabled={!element || !!current || !!conflict || !!inspection} aria-pressed={solo && !!element}
            onClick={() => isolate(!solo)}>Solo</Button>
          <Button disabled={!!conflict || !!inspection || production?.pending} aria-pressed={history}
            onClick={() => { show(!history); compare(undefined); }}>History</Button>
          {!conflict && !history && production?.toolbar}
        </>}
        project={<div className="project-info">{title}</div>}
        hierarchy={layers(scene.hierarchy.roots)}
        chat={<div className="chat-content"><strong>{element?.name ?? 'Whole scene'}</strong>
          {chat(selected, controller.ready && !current && !history)}</div>}
        canvas={<Canvas {...{ scene, artwork, selected, solo, editable, inspection }}
          localActions={controller.localActions}
          select={id => { select(id); show(false); }}
          edit={change => controller.edit(change)} before={conflict ?? current?.target}
          comparison={conflict ? 'Saved / Local' : 'Snapshot / Current'} />}
        inspector={conflict ? <Conflict controller={controller} />
          : history ? <History controller={controller} api={session.api} review={current} compare={compare} />
          : inspection ? production?.inspector
          : element ? <>{production?.inspector}<Inspector key={element.id} scene={scene} element={element} disabled={!editable}
            edit={edit => controller.edit({ target: selected, edit })} /></>
          : <p className="panel-copy">Select a layer or click the canvas to edit. Double-click to go deeper, Ctrl-click for a single layer and Escape to move up.</p>}
      />
    </>}
  </main>;
}
