import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../apps/editor/live/live.css';
import { LiveScene } from '../../apps/editor/live/LiveScene.tsx';
import { openProject } from '../../apps/editor/live/session.ts';
import { SceneController } from '../../apps/editor/scene/controller.ts';
import { Button } from '../../libs/ui/index.tsx';
import { jobClient } from '../../libs/job-client/index.ts';
import { workbenchPage, workbenchStory } from '../workbench-fixture.ts';

const story = workbenchStory();
const project = { projectId: story.scene.projectId, sceneId: story.scene.sceneId, name: 'Harbor dusk' };
const account = { account: { id: 'demo', username: 'Demo' }, csrfToken: 'synthetic' };
const baseFiles = new Map<string, Uint8Array>();
const colors: Record<string, string> = {
  plate: '#2c4655', frame: '#8b6234', left: '#c87524', right: '#d4903b', urn: '#907970', sign: '#935935',
};
for (const variant of story.scene.variants) {
  const { width, height } = variant.crop.output;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = colors[variant.assetId] ?? '#49322a';
  if (variant.assetId === 'frame') {
    context.lineWidth = 26;
    context.strokeStyle = context.fillStyle;
    context.strokeRect(13, 13, width - 26, height - 26);
  } else if (['left', 'right', 'urn'].includes(variant.assetId)) {
    context.beginPath();
    context.ellipse(width / 2, height / 2, width * .47, height * .48, 0, 0, Math.PI * 2);
    context.fill();
  } else context.fillRect(0, 0, width, height);
  baseFiles.set(variant.id, new Uint8Array(context.getImageData(0, 0, width, height).data.buffer));
  for (const effect of Object.values(variant.effects ?? {})) {
    baseFiles.set(effect, new Uint8Array(width * height * 4));
  }
}
let failEarlier = false;
const rows = [...story.rows];
const stop = new AbortController();
const client = {
  ...jobClient(project.projectId, account.csrfToken, stop.signal),
  history: async (before: number) => {
    if (failEarlier) {
      failEarlier = false;
      throw new Error('Synthetic history interruption');
    }
    return workbenchPage(rows, before);
  },
  comparisonReadiness: async () => ({ enabled: false, eligible: [], limit: '' }),
};
const expire = () => stop.abort();
const fixture = openProject({ account, project, client, signal: stop.signal, expire });
const session = { ...fixture.session, api: {
  ...fixture.session.api,
  open: async () => story.scene,
} };
const controller = new SceneController(story.scene, session, () => false);
const documentSession = { ...fixture, session, artwork: () => baseFiles };
const refresh = async () => {};
function Demo() {
  const [snapshot, update] = useState(story.snapshot);
  return <LiveScene {...{ account, project, client, controller, expire, snapshot, refresh }}
    document={documentSession} signal={stop.signal} offline={false} conceptId="harbor-concept"
    info={null} status={<>
      <Button onClick={() => { failEarlier = true; }}>Interrupt history</Button>
      <Button onClick={() => {
        const last = rows.at(-1)!;
        const source = rows.find(row => !row.comparisonId)!;
        for (let i = 1; i <= 55; i++) rows.push({
          sequence: last.sequence + i, jobId: source.jobId, requestId: source.requestId, attempt: source.attempt,
          message: { kind: 'summary', text: 'Reconnected update ' + i },
        });
        update({ ...snapshot, chat: workbenchPage(rows), cursor: rows.at(-1)!.sequence });
      }}>Reconnect with 55 updates</Button>
    </>} />;
}
createRoot(document.body.appendChild(document.createElement('div'))).render(<Demo />);
