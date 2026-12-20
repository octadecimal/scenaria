import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Id, OperationInput, RetryElement, Workflow, type BuiltScene } from '../../../libs/contracts/index.ts';
import { Button } from '../../../libs/ui/index.tsx';
import { denied } from '../home/http.ts';
import { Rejected } from '../scene/revisions.ts';
import { resource } from './session.ts';

const Details = z.object({
  warning: z.string().nullable(), canUpgrade: z.boolean(), elementId: Id, workflow: Workflow,
  operation: OperationInput.shape.operation, blockedReason: z.string().nullable(),
  retry: RetryElement.nullable(), upgradedBy: Id.nullable(),
});

export function Blocked({ path, signal, expire, jobId, jobCount, scene, ready, send }: {
  path: string; signal: AbortSignal; expire: () => void; jobId: string; jobCount: number;
  scene: BuiltScene; ready: boolean; send: (path: string, body: object) => Promise<boolean | undefined>;
}) {
  const [details, show] = useState<z.infer<typeof Details>>();
  const [failed, fail] = useState(false);
  const [submitted, submit] = useState(false);
  // A new job in another tab may have upgraded this exact request.
  useEffect(() => {
    const scope = new AbortController();
    const active = AbortSignal.any([signal, scope.signal]);
    void resource(path, '/refinements/' + jobId, Details, active).then(show, error => {
      // A blocked build or concept has no refinement. The resource helper
      // verifies project access before treating its 404 as an absent result.
      if (active.aborted || error instanceof Rejected) return;
      if (denied(error)) expire();
      else fail(true);
    });
    return () => scope.abort();
  }, [jobId, jobCount, path, signal, expire]);
  if (!details) return failed ? <p role="alert">Could not load the saved workflow.</p> : null;
  if (submitted || details.upgradedBy) return null;
  const { operation, elementId, workflow, retry } = details;
  const element = scene.hierarchy.elements.find(e => e.id === elementId);
  if (!element || !('variantId' in element)) return null;
  const current = scene.variants.find(v => v.id === element.variantId)!;
  function upgrade() {
    if (retry) {
      const { jobId, ...action } = retry;
      return { path: '/jobs/' + jobId + '/control', body: { ...action, workflow: 'latest' } };
    }
    if (operation.kind === 'concept' || operation.sourceId !== current.sourceId) return;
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
    {next && <Button disabled={!ready} onClick={async () => {
      if (!window.confirm('Run this request again with the latest workflow for ' + element.name + '?')) return;
      if (await send(next.path, { ...next.body, upgradeOf: jobId })) submit(true);
    }}>Use latest workflow</Button>}
  </div>;
}
