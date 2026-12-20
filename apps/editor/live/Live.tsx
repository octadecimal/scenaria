import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { JobSnapshot } from '../../../libs/contracts/index.ts';
import { Button } from '../../../libs/ui/index.tsx';
import { Workspace } from '../Workspace.tsx';
import { Painting } from '../home/Artwork.tsx';
import { Frame } from '../home/Editor.tsx';
import { denied, type Concepts } from '../home/http.ts';
import { SceneController } from '../scene/controller.ts';
import { LiveScene } from './LiveScene.tsx';
import { openProject, type Access } from './session.ts';
import './live.css';

type Props = Access & {
  offline: boolean; refresh: () => Promise<void>;
  snapshot: JobSnapshot; current: Concepts['current']; status: ReactNode; info: ReactNode; chat: ReactNode;
};

export function Live(props: Props) {
  const { project, account, client, signal, expire, snapshot, current, status, info, chat } = props;
  const { projectId, sceneId } = project;
  const document = useMemo(() => openProject({ project: { projectId, sceneId, name: project.name },
    account, client, signal, expire }), [projectId, sceneId, project.name, account, client, signal, expire]);
  const [controller, setController] = useState<SceneController>();
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [preview, inspect] = useState('');
  useEffect(() => {
    if (controller) {
      document.invalidate();
      return;
    }
    let active = true;
    void document.initial().then(scene => {
      if (!active || signal.aborted) return;
      fail(false);
      if (scene) setController(new SceneController(scene, document.session, question => window.confirm(question)));
    }, error => {
      if (signal.aborted || !active) return;
      if (denied(error)) expire();
      else fail(true);
    });
    return () => { active = false; };
  }, [document, controller, snapshot, signal, expire, attempt]);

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
