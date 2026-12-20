import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ConfirmPlan } from '../../../libs/contracts/index.ts';
import { Button } from '../../../libs/ui/index.tsx';
import { ConceptReview, type Direction } from '../concept/ConceptReview.tsx';
import { stillCurrent, validated, type Plan } from '../concept/plan.ts';
import { ExactPainting, Painting } from './Artwork.tsx';
import { Frame } from './Editor.tsx';
import { Chat, controlJob, JobStatus } from './Jobs.tsx';
import { Approval, conceptRequest, denied, Draft, read, type Session } from './http.ts';
import { useProject } from './useProject.ts';

type Edit = { base: number; plan: Plan };
type Props = { id: string; session: Session; signal: AbortSignal; expire: () => void; status: ReactNode };

export default function Review({ id, session, signal, expire, status }: Props) {
  const csrf = session.csrfToken;
  const { state, offline, client, refresh, path } = useProject(id, csrf, signal, expire);
  const [edits, setEdits] = useState(new Map<string, Edit>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const variation = useRef<{ key: string; requestId: string }>(undefined);
  const confirmation = useRef<{ key: string; requestId: string }>(undefined);

  // A committed save can arrive through the journal even if its HTTP reply was lost.
  useEffect(() => {
    if (!state) return;
    setEdits(previous => {
      const next = new Map(previous);
      for (const { plan } of state.concepts.directions) {
        const edit = previous.get(plan.conceptId);
        if (edit && stillCurrent(plan, validated(edit.plan))) next.delete(plan.conceptId);
      }
      return next.size === previous.size ? previous : next;
    });
  }, [state]);

  async function run(operation: () => Promise<void>) {
    if (pending.current || signal.aborted) return false;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await operation();
      return true;
    } catch (error) {
      if (denied(error)) expire();
      else setError('Could not verify the change. Check the latest project state before trying again.');
      return false;
    } finally {
      if (!signal.aborted) await refresh();
      pending.current = false;
      setBusy(false);
    }
  }

  if (!state) return <Frame status={status}><p className="panel-copy" role="status">Connecting to project…</p></Frame>;
  const { concepts, project, snapshot } = state;
  const { current, directions } = concepts;
  const base = path + '/concepts';
  const prompt = snapshot.chat.entries.find(entry => entry.message.kind === 'prompt')?.message;
  const original = prompt?.kind === 'prompt' ? prompt.prompt : '';
  const chat = <Chat snapshot={snapshot} client={client} expire={expire} />;
  const source = (concept: string) => ({ url: client.file(concept), projectPath: path, signal, expire });

  async function explore(concept: string, text: string) {
    return run(async () => {
      let prompt = text.trim() ? text : original;
      let before = snapshot.chat.before;
      // Explore with no text always reuses the first prompt, even after Chat has paged.
      while (!text.trim() && before) {
        const page = await client.history(before);
        const first = page.entries.find(entry => entry.message.kind === 'prompt')?.message;
        if (first?.kind === 'prompt') prompt = first.prompt;
        before = page.before;
      }
      const key = JSON.stringify([concept, prompt]);
      if (variation.current?.key !== key) variation.current = { key, requestId: crypto.randomUUID() };
      await client.submit(conceptRequest(prompt, variation.current.requestId));
      variation.current = undefined;
    });
  }

  function conflict(plan: Plan) {
    const edit = edits.get(plan.conceptId);
    return !!edit && edit.base !== plan.planRevision && !stillCurrent(plan, validated(edit.plan));
  }
  const info = <div className="project-info">
    <strong>{project.name}</strong>
    {offline && <p role="status">Reconnecting…</p>}
    {error && <p role="alert">{error}</p>}
    {current && <p role="status">{current.job ? 'Scene approved' : 'Build unavailable · Approval saved. No job started.'}</p>}
    {current?.canEdit && <Button disabled={busy} onClick={() => run(async () => {
      await read(base + '/edit', Draft, signal, csrf, { approvalId: current.frozen.approval.approvalId });
      setEdits(new Map());
    })}>Edit plan</Button>}
    {!current && directions.some(draft => draft.uncertain.length) &&
      <p>Check the proposed opening and subject positions before building.</p>}
    {directions.map(({ plan }, index) => !current && conflict(plan) && <div key={plan.conceptId}>
      <p role="alert">Concept {index + 1} plan changed elsewhere. Your local edits are still visible.</p>
      <Button onClick={() => {
        const next = new Map(edits);
        next.delete(plan.conceptId);
        setEdits(next);
      }}>Use saved plan</Button>
    </div>)}
    {snapshot.jobs.filter((job, index) => job.state !== 'completed' || index === snapshot.jobs.length - 1)
      .map(job => <JobStatus key={job.id} job={job} busy={busy}
        control={(job, action) => run(() => controlJob(client, job, action))} />)}
  </div>;

  const choices = directions.map(({ plan }, index): Direction => {
    const title = 'Concept ' + (index + 1);
    const { conceptId } = plan;
    return {
      title, conflict: !current && conflict(plan),
      image: <Painting key={conceptId} source={source(conceptId)} name={title} />,
      plan: current?.frozen.approval.conceptId === conceptId
        ? current.frozen.approval : edits.get(conceptId)?.plan ?? plan,
    };
  });
  const selected = choices.find(choice => choice.plan.conceptId === current?.frozen.approval.conceptId) ?? choices[0];
  if (!selected) return <Frame status={status}>
    <div className="workspace-home project-wait">
      <h1>Concept generation</h1>
      {info}
      <div className="chat-content">{chat}</div>
      {['failed', 'blocked', 'cancelled'].includes(snapshot.jobs.at(-1)?.state ?? '') &&
        <Button disabled={busy} onClick={() => explore('', '')}>Generate again</Button>}
    </div>
  </Frame>;

  async function approve(plan: Plan) {
    const done = await run(async () => {
      const { conceptId, source } = plan;
      const draft = directions.find(item => item.plan.conceptId === conceptId);
      if (!draft || current?.job || (current ? !stillCurrent(plan, current.frozen.approval) : conflict(draft.plan))) {
        throw new Error('Stale plan');
      }
      let saved = current?.frozen.approval ?? draft.plan;
      if (!current && edits.has(conceptId)) {
        const updated = await read(base + '/draft', Draft, signal, csrf, {
          ...draft, plan: { ...plan, planRevision: saved.planRevision },
        });
        saved = updated.plan;
        if (!stillCurrent({ ...plan, planRevision: saved.planRevision }, saved)) throw new Error('Changed plan');
        setEdits(previous => {
          const next = new Map(previous);
          next.delete(conceptId);
          return next;
        });
      }
      const key = JSON.stringify(saved);
      if (confirmation.current?.key !== key) confirmation.current = { key, requestId: crypto.randomUUID() };
      await read(base + '/confirm', Approval, signal, csrf, ConfirmPlan.parse({
        requestId: confirmation.current.requestId, conceptId, planRevision: saved.planRevision, source,
      }));
    });
    if (!done) throw new Error('Approval failed');
  }

  return <ConceptReview key={current?.frozen.approval.approvalId ?? 'draft'}
    directions={[selected, ...choices.filter(choice => choice !== selected)]}
    project={info} prompt={original} chat={chat} status={status} busy={busy} frozen={!!current}
    canReconfirm={current?.job === null}
    onExplore={explore} onChange={plan => {
      const saved = directions.find(item => item.plan.conceptId === plan.conceptId)!;
      const revision = edits.get(plan.conceptId)?.base ?? saved.plan.planRevision;
      setEdits(new Map(edits).set(plan.conceptId, { base: revision, plan: { ...plan, planRevision: revision + 1 } }));
    }}
    exactPreview={plan => <ExactPainting key={plan.conceptId} plan={plan} source={source(plan.conceptId)} />}
    onApprove={approve} />;
}
