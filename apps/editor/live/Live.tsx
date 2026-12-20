import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { JobSnapshot } from '../../../libs/contracts/index.ts';
import { Button } from '../../../libs/ui/index.tsx';
import { Workspace } from '../Workspace.tsx';
import { Painting } from '../home/Artwork.tsx';
import { Frame, OpenScene } from '../home/Editor.tsx';
import { denied, type Concepts } from '../home/http.ts';
import { SceneController } from '../scene/controller.ts';
import { LiveScene } from './LiveScene.tsx';
import { openProject, type Access } from './session.ts';
import './live.css';

type Props = Access & {
  offline: boolean; refresh: () => Promise<void>; sceneUpdates: number;
  snapshot: JobSnapshot; current: Concepts['current']; status: ReactNode; info: ReactNode; chat: ReactNode;
};

export function Live(props: Props) {
  const { project, account, client, signal, expire, snapshot, current, status, info, chat } = props;
  const { projectId, sceneId } = project;
  const document = useMemo(() => openProject({ project: { projectId, sceneId, name: project.name },
    account, client, signal, expire }), [projectId, sceneId, project.name, account, client, signal, expire]);
  const [controller, setController] = useState<SceneController>();
  const opened = useContext(OpenScene);
  useLayoutEffect(() => {
    if (!opened || !controller) return;
    opened.current = controller;
    return () => { opened.current = null; };
  }, [controller, opened]);
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [preview, inspect] = useState('');
  const opening = useRef<Promise<Awaited<ReturnType<typeof document.initial>>>>(undefined);
  // Build progress can reveal the first editable scene. Once open, only
  // revisions and reconnects should pause generation for a scene read.
  const update = controller ? props.sceneUpdates : snapshot;
  useEffect(() => {
    if (controller) {
      if (navigator.onLine) document.invalidate();
      return;
    }
    let active = true;
    // Keep one initial read in flight across progress bursts. A stale unbuilt
    // response still needs one fresh read if the first revision arrived meanwhile.
    const shared = !!opening.current;
    const read = opening.current ??= document.initial().finally(() => { opening.current = undefined; });
    void read.then(scene => {
      if (!active || signal.aborted) return;
      fail(false);
      if (scene) setController(new SceneController(scene, document.session, question => window.confirm(question)));
      else if (shared) retry(n => n + 1);
    }, error => {
      if (signal.aborted || !active) return;
      if (denied(error)) expire();
      else fail(true);
    });
    return () => { active = false; };
  }, [document, controller, update, signal, expire, attempt]);

  if (controller) return <LiveScene {...props} controller={controller} document={document}
    conceptId={current?.frozen.approval.conceptId} />;

  const plan = current?.frozen.approval;
  const result = current?.job?.result;
  const previews = result && 'previews' in result ? result.previews : [];
  const file = previews.includes(preview) ? preview : plan?.conceptId;
  return <Frame status={status}>
    <Workspace project={info} hierarchy={<div className="panel-copy">{plan?.elements.map(e =>
      <p key={e.id}>{e.name}</p>)}</div>} chat={<div className="chat-content">{chat}</div>}
      toolbar={<h1>{plan ? 'Building scene' : 'Opening scene'}</h1>}
      canvas={<div className="artboard live-board">
        {file && <Painting key={file} name={file === plan?.conceptId ? 'Approved concept' : 'Asset preview'}
          source={{ url: client.file(file), projectPath: document.path, signal, expire }} />}
        {error && <p role="alert">Scene unavailable. <Button onClick={() => retry(attempt + 1)}>Try again</Button></p>}
      </div>}
      inspector={<div className="scene-fields">
        {plan && <Button aria-pressed={file === plan.conceptId} onClick={() => inspect('')}>Approved concept</Button>}
        {previews.map((id, index) => <Button key={id} aria-pressed={file === id}
          onClick={() => inspect(id)}>Preview asset {index + 1}</Button>)}
      </div>} />
  </Frame>;
}
