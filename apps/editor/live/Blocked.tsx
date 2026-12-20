import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Id, OperationInput, Workflow, type BuiltScene, type JobSnapshot } from '../../../libs/contracts/index.ts';
import { Button } from '../../../libs/ui/index.tsx';
import { denied } from '../home/http.ts';
import { resource } from './session.ts';

const Details = z.object({
  warning: z.string().nullable(), canUpgrade: z.boolean(), elementId: Id, workflow: Workflow,
  operation: OperationInput.shape.operation, blockedReason: z.string().nullable(),
});
type Entry = JobSnapshot['chat']['entries'][number];

export function Blocked({ path, signal, expire, entry, entries, scene, ready, send }: {
  path: string; signal: AbortSignal; expire: () => void; entry: Entry; entries: Entry[];
  scene: BuiltScene; ready: boolean; send: (path: string, body: object) => Promise<boolean | undefined>;
}) {
  const [details, show] = useState<z.infer<typeof Details>>();
  const [failed, fail] = useState(false);
  const [submitted, submit] = useState(false);
  useEffect(() => {
    const scope = new AbortController();
    const active = AbortSignal.any([signal, scope.signal]);
    void resource(path, '/refinements/' + entry.jobId, Details, active).then(show, error => {
      if (active.aborted) return;
      if (denied(error)) expire();
      else fail(true);
    });
    return () => scope.abort();
  }, [entry.jobId, path, signal, expire]);
  if (!details) return failed ? <p role="alert">Could not load the saved workflow.</p> : null;
  const { operation, elementId, workflow } = details;
  const element = scene.hierarchy.elements.find(e => e.id === elementId);
  if (!element || !('variantId' in element)) return null;
  const current = scene.variants.find(v => v.id === element.variantId)!;
  const action = entry.message.kind === 'action' ? entry.message.action : undefined;
  const retry = action?.kind === 'retryElement' ? action : undefined;
  const source = retry && entries.find(e => e.message.kind === 'issue' && e.message.issueId === retry.issueId);
  function upgrade() {
    if (retry && source) {
      const strategy = operation.kind === 'inpaint' ? workflow.id === 'flux-plate' ? 'reconstruct' : 'inpaint'
        : operation.kind === 'extract' || operation.kind === 'regenerate' ? operation.kind : undefined;
      return { path: '/jobs/' + source.jobId + '/control', body: {
        kind: retry.kind, elementId, issueId: retry.issueId, strategy, workflow: 'latest',
      } };
    }
    if (retry || operation.kind === 'concept' || operation.sourceId !== current.sourceId) return;
    const target = { kind: 'refine', revisionId: scene.revisionId, elementId, variantId: current.id };
    if (operation.kind === 'refine' && operation.maskId === current.maskId) {
      return { path: '/refinements', body: { workflow: 'latest', sourceId: current.sourceId, maskId: current.maskId,
        payload: { ...target, change: { kind: 'mask', marks: operation.marks } } } };
    }
    if (operation.kind === 'regenerate') return { path: '/refinements', body: { workflow: 'latest',
      payload: { ...target, change: { kind: 'prompt', prompt: operation.prompt } } } };
  }
  const next = details.canUpgrade && upgrade();
  return <div className="live-issue">
    <strong>{element.name} · {workflow.id} {workflow.version}</strong>
    <p>{details.warning ?? 'Workflow blocked.'}</p>
    {next && !submitted && <Button disabled={!ready} onClick={async () => {
      if (!window.confirm('Run this request again with the latest workflow for ' + element.name + '?')) return;
      if (await send(next.path, next.body)) submit(true);
    }}>Use latest workflow</Button>}
  </div>;
}
