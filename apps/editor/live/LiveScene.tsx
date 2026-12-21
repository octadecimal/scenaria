import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { JobControl, JobView, SubmitRefinement, type JobSnapshot, type Region } from '../../../libs/contracts/index.ts';
import { JobHttpError } from '../../../libs/job-client/index.ts';
import { Button } from '../../../libs/ui/index.tsx';
import { Chat, GenerationReady, useChatEntries, type IssueEntry } from '../home/Jobs.tsx';
import { denied } from '../home/http.ts';
import type { SceneController } from '../scene/controller.ts';
import { SceneEditor } from '../scene/SceneEditor.tsx';
import { Candidate, inspect, type Comparison, type Mark } from './inspection.tsx';
import { Blocked, endedWithoutResult } from './Blocked.tsx';
import { resource, type Access, type DocumentSession } from './session.ts';

type Props = Access & {
  controller: SceneController; document: DocumentSession; snapshot: JobSnapshot;
  status: ReactNode; info: ReactNode; conceptId: string | undefined;
  offline: boolean; refresh: () => Promise<void>;
};
type Mask = { kind: 'mask'; id: string; marks: Mark[]; drawing?: boolean; confirmed?: Set<Mark> };
type Mode = { kind: 'concept'; id: string; region?: Region } | { kind: 'candidate'; item: Candidate }
  | { kind: 'alternative'; item: Comparison }
  | Mask;

// Marks are immutable and only appended or undone. Each last mark identifies
// one exact prefix of this review, even when a redraw uses the same points.
function submitted(mask: Mask) {
  const last = mask.marks.at(-1);
  return !!last && mask.confirmed?.has(last);
}

function cancelStroke(current: Mode | undefined): Mode | undefined {
  if (current?.kind !== 'mask' || !current.drawing) return current;
  if (submitted(current)) return;
  return { ...current, drawing: false };
}

export function LiveScene({ controller, document, project, snapshot, status, info, client, conceptId,
  signal, account, expire, offline, refresh }: Props) {
  useSyncExternalStore(controller.subscribe, controller.snapshot);
  const [selected, setSelected] = useState('');
  const [mode, review] = useState<Mode>();
  const [zoom, scale] = useState(2);
  const [isolated, isolate] = useState(false);
  const [tool, choose] = useState<Mark['mode']>('keep');
  const [radius, resize] = useState(4);
  const [prompts, write] = useState(new Map<string, { text: string }>());
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const [pending, setPending] = useState(false);
  const [strategies, setStrategies] = useState(new Map<string, string>());
  const requests = useRef(new Map<string, object>());
  const generation = useRef(0);
  const { scene } = controller;
  const element = scene.hierarchy.elements.find(e => e.id === selected);
  const variant = element && 'variantId' in element ? scene.variants.find(v => v.id === element.variantId) : undefined;
  const draft = prompts.get(selected);
  const prompt = draft?.text ?? '';
  const concept = conceptId ?? scene.variants.find(v => v.assetId === variant?.assetId)?.sourceId
    ?? scene.variants[0]?.sourceId;
  const ready = controller.ready && !offline && !busy;
  const entries = useChatEntries(snapshot);
  const issues = entries.flatMap(({ message, jobId }) => message.kind === 'issue'
    ? [{ ...message, jobId }] : []);
  const flags = issues.filter(issue => issue.elementId === selected);
  const candidates = snapshot.jobs.flatMap(job => job.state === 'completed' && job.result?.kind === 'candidate'
    && job.result.elementId === selected ? [{ ...job.result, jobId: job.id }] : []);
  const alternatives = snapshot.jobs.flatMap(({ result }) => result?.kind === 'build'
    ? (result.alternatives ?? []).filter(a => a.elementId === selected && a.variant.assetId === variant?.assetId)
    : []);
  const marks = mode?.kind === 'mask' ? mode.marks : [];
  function paint(edit: (list: Mark[]) => Mark[]) {
    review(current => current?.kind === 'mask' ? { ...current, drawing: false, marks: edit(current.marks) } : current);
  }
  const brush = { marks, mode: tool, radius,
    begin: () => review(current => current?.kind === 'mask' ? { ...current, drawing: true } : current),
    cancel: useCallback(() => review(cancelStroke), []),
    commit: (mark: Mark) => paint(list => [...list, mark]),
  };
  const inspection = mode?.kind === 'mask'
    ? variant && mode.id === variant.id ? inspect(scene, selected, zoom, false, { kind: 'mask', variant, brush }) : undefined
    : mode && inspect(scene, selected, zoom, isolated, mode);

  // An automatic replacement can remove the overlay before pointer-up.
  useEffect(() => {
    if (!inspection && mode?.kind === 'mask' && mode.drawing) review(cancelStroke);
  }, [inspection, mode]);
  useEffect(() => () => {
    generation.current++;
    setPending(false);
    review(cancelStroke);
  }, []);
  function select(id: string) {
    generation.current++;
    setPending(false);
    setSelected(id);
    review(undefined);
    fail('');
    isolate(false);
  }
  async function show(id: string, load: () => Promise<Mode>, magnification = 2) {
    select(id);
    const token = generation.current;
    setPending(true);
    try {
      const next = await load();
      if (!signal.aborted && generation.current === token) {
        review(next);
        scale(magnification);
      }
    } catch (error) {
      if (denied(error)) expire();
      else if (generation.current === token) fail('Preview unavailable. Check the latest artwork and try again.');
    } finally {
      if (generation.current === token) setPending(false);
    }
  }
  function compare(id: string, region?: Region) {
    if (!concept) return;
    void show(id, async () => {
      await document.image(concept, scene.layouts.landscape.size);
      return { kind: 'concept', id: concept, ...(region && { region }) };
    }, id ? 2 : 1);
  }
  function compareCandidate(id: string, jobId: string, elementId = selected) {
    const target = scene.hierarchy.elements.find(e => e.id === elementId);
    if (!target || !('assetId' in target)) return;
    void show(elementId, async () => {
      const item = await resource(document.path, '/candidates/' + id, Candidate, signal);
      if (item.elementId !== elementId || item.artwork.variant.id !== id || item.jobId !== jobId ||
        item.artwork.variant.assetId !== target.assetId) throw new Error('Candidate does not match selection');
      await document.variant(item.artwork.variant);
      return { kind: 'candidate', item };
    });
  }

  // A placement edit can advance the revision while a receipt is missing.
  // Match by intent, then replay the entire original command including its revision.
  async function send(path: string, body: object) {
    if (!ready || signal.aborted) return;
    const key = JSON.stringify([path, body], (field, value) => field === 'revisionId' ? undefined : value);
    const schema = path === '/refinements' ? SubmitRefinement : JobControl;
    const command = schema.safeParse(requests.current.get(key) ?? { requestId: crypto.randomUUID(), ...body });
    const invalid = 'Check your request. For a large correction, try fewer or shorter strokes.';
    if (!command.success) {
      fail(invalid);
      return;
    }
    requests.current.set(key, command.data);
    wait(true);
    fail('');
    try {
      const job = await resource(document.path, path, JobView, signal, account.csrfToken, command.data);
      requests.current.delete(key);
      if (endedWithoutResult(job)) {
        const outcome = job.state === 'failed' ? 'failed' : 'was ' + job.state;
        fail('The previous request ' + outcome + '. Submit again to start a new job.');
        return;
      }
      return job.id;
    } catch (error) {
      if (denied(error)) expire();
      else if (error instanceof JobHttpError && [400, 409].includes(error.status)) {
        requests.current.delete(key);
        fail(error.status === 400 ? invalid : 'Check the latest artwork and active jobs before trying again.');
      } else fail('Request not confirmed. Check progress before trying again.');
    } finally {
      if (!signal.aborted) await refresh();
      wait(false);
    }
  }
  async function refine(change: { kind: 'prompt'; prompt: string } | { kind: 'mask'; marks: Mark[] }) {
    if (!variant) return;
    const token = generation.current;
    const payload = { kind: 'refine', elementId: selected, variantId: variant.id,
      revisionId: scene.revisionId, change };
    const done = await send('/refinements', { payload, ...(change.kind === 'mask' && {
      sourceId: variant.sourceId, maskId: variant.maskId,
    }) });
    if (done) {
      if (change.kind === 'mask') {
        // Clear the exact submitted draft even if a privacy check interrupted
        // its preview. A stroke in progress can still commit a newer draft.
        review(current => {
          if (current?.kind !== 'mask' || change.marks.some((mark, i) => mark !== current.marks[i])) return current;
          if (!current.drawing && current.marks.length === change.marks.length) return;
          return { ...current, confirmed: new Set(current.confirmed).add(change.marks.at(-1)!) };
        });
        return;
      }
      write(previous => {
        // Selection can change while submitting. Clear only the exact draft
        // we sent, even if a new draft happens to have the same words.
        if (previous.get(selected) !== draft) return previous;
        const next = new Map(previous);
        next.delete(selected);
        return next;
      });
      if (generation.current === token) select(selected);
    }
  }
  function compareIssue({ elementId, region }: IssueEntry['message'], jobId: string) {
    const result = snapshot.jobs.find(j => j.id === jobId)?.result;
    const target = scene.hierarchy.elements.find(e => e.id === elementId);
    if (result?.kind === 'candidate' && result.elementId === elementId && target &&
      'variantId' in target && target.variantId !== result.variantId) {
      compareCandidate(result.variantId, jobId, elementId);
    } else compare(elementId, region);
  }
  function renderIssue({ message, jobId }: IssueEntry) {
    const target = scene.hierarchy.elements.find(e => e.id === message.elementId);
    if (!target || !concept) return null;
    return <Button disabled={!controller.editable} onClick={() => compareIssue(message, jobId)}>
      Compare {target.name} · {message.text}
    </Button>;
  }
  const item = mode?.kind === 'candidate' ? mode.item : undefined;
  const outdated = item && (item.currentRevision !== scene.revisionId || item.current !== variant?.id);
  const inspector = <div className="scene-fields live-actions">
    {pending && <p role="status">Loading preview…</p>}
    {error && <p role="alert">{error}</p>}
    {inspection && <>
      <h3>{element?.name ?? 'Whole scene'}</h3>
      {inspection.revealed && <p>Hidden artwork is visible only during review.</p>}
      <label>Zoom · {zoom}×<input type="range" min="1" max="5" step=".5" value={zoom}
        aria-label="Zoom" onChange={e => scale(Number(e.target.value))} /></label>
      {mode?.kind === 'mask' && <>
        <div className="scene-row">{(['keep', 'remove'] as const).map(name =>
          <Button key={name} aria-pressed={tool === name} onClick={() => choose(name)}>
            {name === 'keep' ? 'Keep' : 'Remove'}
          </Button>)}</div>
        <label>Radius · {radius} source px<input type="range" min="1" max="36" value={radius}
          onChange={e => resize(Number(e.target.value))} /></label>
        <div className="scene-row">
          <Button disabled={!marks.length || mode.drawing} onClick={() => paint(list => list.slice(0, -1))}>Undo mark</Button>
          <Button aria-busy={busy} disabled={!ready || !marks.length || mode.drawing || submitted(mode)} tone="primary"
            onClick={() => refine({ kind: 'mask', marks })}>Refine marked area</Button>
        </div>
        {!mode.drawing && submitted(mode) && <p>These marks were submitted. Change them to refine again.</p>}
      </>}
      {(item || mode?.kind === 'alternative') && <div className="scene-row">
        <Button aria-pressed={isolated} onClick={() => isolate(true)}>Isolated</Button>
        <Button aria-pressed={!isolated} onClick={() => isolate(false)}>In scene</Button>
      </div>}
      {item && <>
        {outdated ? <Button onClick={() => compareCandidate(item.artwork.variant.id, item.jobId)}>
          Compare latest placement</Button>
          : item.superseded ? <p>Another version is selected. This candidate is preserved.</p>
          : <Button tone="primary" disabled={!ready || item.current === item.artwork.variant.id} onClick={() => {
            controller.applyCandidate(item.currentRevision, document.apply(item));
            select(selected);
          }}>Apply candidate</Button>}
      </>}
      <Button onClick={() => select(selected)}>Done reviewing</Button>
    </>}
    {mode?.kind === 'mask' && !inspection && <p role="alert">
      Artwork changed. Select {mode.id} to resume these marks, or start a new correction.
    </p>}
    {(!inspection || mode?.kind !== 'mask') && variant && <>
      {flags.map(flag => <div key={flag.issueId} className="live-issue">
        <p>{flag.text}</p>
        {element && 'variantId' in element &&
          <label>Retry method<select value={strategies.get(flag.issueId) ?? ''}
            onChange={e => setStrategies(new Map(strategies).set(flag.issueId, e.target.value))}>
            <option value="">Saved method</option>
            {element.kind !== 'background' ? <>
              <option value="extract">Extract again</option>
              <option value="regenerate">{element.kind === 'frame' ? 'Regenerate frame' : 'Regenerate'}</option>
            </> : <>
              <option value="reconstruct">Local fill</option><option value="inpaint">Regenerate entire background</option>
            </>}
          </select></label>}
        <Button disabled={!ready} onClick={() => send('/jobs/' + flag.jobId + '/control', {
          kind: 'retryElement', issueId: flag.issueId, elementId: selected, strategy: strategies.get(flag.issueId) || undefined,
        })}>Retry element</Button>
      </div>)}
      {element?.kind === 'prop' && variant.maskId && <Button disabled={pending} onClick={() =>
        show(selected, async () => {
          await document.image(variant.sourceId, variant.crop.source);
          return { kind: 'mask', id: variant.id, marks: [] };
        })}>Refine cutout</Button>}
      {alternatives.map(({ elementId, variant }, i) => <Button key={variant.id} disabled={pending}
        onClick={() => show(selected, async () => {
          await document.variant(variant);
          return { kind: 'alternative', item: { elementId, artwork: { variant }, pivot: variant.pivot } };
        })}>Compare alternative {i + 1}</Button>)}
      {candidates.map(({ variantId, jobId }, i) => <Button key={jobId} disabled={pending}
        onClick={() => compareCandidate(variantId, jobId)}>Compare candidate {i + 1}</Button>)}
    </>}
  </div>;
  return <SceneEditor controller={controller} title={project.name} session={document.session}
    artwork={document.artwork} controls={status} production={{
      selected, inspection, inspector, pending,
      select: id => {
        // A drag reselects its target even while the mask is suspended.
        if (id !== selected || mode?.kind !== 'mask') select(id);
      },
      toolbar: <Button disabled={!concept} onClick={() => compare('')}>Compare concept</Button>,
      flag: id => {
        const issue = issues.findLast(issue => issue.elementId === id);
        const name = scene.hierarchy.elements.find(e => e.id === id)?.name;
        return issue && <Button className="live-flag" aria-label={'Inspect ' + name} title={issue.text}
          onClick={() => compareIssue(issue, issue.jobId)}>!</Button>;
      },
    }} chat={(_, canGenerate) => <>
      <GenerationReady value={ready && canGenerate}>{info}</GenerationReady>
      {snapshot.jobs.filter(j => j.state === 'blocked').map(job =>
        <Blocked key={job.id} path={document.path} jobId={job.id} jobs={snapshot.jobs}
          {...{ scene, signal, expire, send }} ready={ready && canGenerate} />)}
      {element?.kind === 'prop' && variant && !inspection && <>
        <label>Refine {element.name}<textarea className="live-prompt" aria-label="Refinement prompt" rows={2}
          placeholder="Describe how the finished prop should look…"
          value={prompt} maxLength={8192} onChange={e => {
            const text = e.target.value;
            write(previous => new Map(previous).set(selected, { text }));
          }} /></label>
        <Button disabled={!ready || !canGenerate || !prompt.trim()}
          onClick={() => refine({ kind: 'prompt', prompt })}>Generate variant</Button>
      </>}
      <Chat {...{ snapshot, client, expire, renderIssue }} />
      {!selected && error && <p role="alert">{error}</p>}
    </>} />;
}
