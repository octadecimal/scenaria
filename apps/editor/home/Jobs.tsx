import { useState } from 'react';
import type { ChatMessage, JobControl, JobSnapshot, JobView } from '../../../libs/contracts/index.ts';
import { Button } from '../../../libs/ui/index.tsx';
import { denied } from './http.ts';
import type { jobClient } from '../../../libs/job-client/index.ts';

type Client = ReturnType<typeof jobClient>;

function messageText(message: ChatMessage) {
  switch (message.kind) {
    case 'prompt': return message.prompt;
    case 'action': return ({
      cancel: 'Cancellation requested', pause: 'Pause requested', resume: 'Resume requested',
      retry: 'Retry requested', dismiss: 'Interruption dismissed', build: 'Build approved',
      refine: 'Refinement requested', retryElement: 'Element retry requested', select: 'Candidate selected',
    })[message.action.kind];
    default: return message.text;
  }
}

export function Chat({ snapshot, client, expire }: { snapshot: JobSnapshot; client: Client; expire: () => void }) {
  const [older, setOlder] = useState<JobSnapshot['chat']>();
  const [failed, fail] = useState(false);
  const before = older ? older.before : snapshot.chat.before;
  const entries = [...(older?.entries ?? []), ...snapshot.chat.entries];
  return <>
    {before && <Button onClick={async () => {
      try {
        const page = await client.history(before);
        setOlder({ before: page.before, entries: [...page.entries, ...older?.entries ?? []] });
        fail(false);
      } catch (error) {
        if (denied(error)) expire();
        else fail(true);
      }
    }}>Earlier messages</Button>}
    {failed && <p role="alert">Could not load earlier messages.</p>}
    {entries.map(entry => <p key={entry.sequence} className={entry.message.kind === 'prompt' ? 'chat-prompt' : ''}>
      {messageText(entry.message)}
    </p>)}
  </>;
}

export function JobStatus({ job, busy, control }: {
  job: JobView; busy: boolean; control: (job: JobView, command: JobControl) => void;
}) {
  const { state, warning, attempt } = job;
  const active = ['waiting', 'queued', 'running', 'paused'].includes(state);
  return <div className="job">
    <strong role="status">{state === 'queued' ? 'Pending' : state[0]!.toUpperCase() + state.slice(1)}</strong>
    {active && <><progress value={job.progress} max={1} />
      <div className="cr-row">
        <Button disabled={busy} onClick={() => control(job, { kind: 'cancel' })}>Cancel job</Button>
        {state === 'paused' && <Button disabled={busy} onClick={() => control(job, { kind: 'resume' })}>Resume</Button>}
      </div></>}
    {state === 'interrupted' && <>
      <p role="alert">{warning}</p>
      <div className="cr-row">
        <Button disabled={!warning || busy} onClick={() => control(job, { kind: 'retry', attempt, acknowledged: true })}>
          Retry anyway
        </Button>
        <Button disabled={busy} onClick={() => control(job, { kind: 'dismiss', attempt })}>Dismiss</Button>
      </div>
    </>}
  </div>;
}

export async function controlJob(client: Client, job: JobView, command: JobControl) {
  try {
    await client.control(job.id, command);
  } catch (error) {
    if (denied(error)) throw error;
    // A prior response may have been lost. Reconcile even a conflict without replaying the control.
    const current = await client.job(job.id);
    if (command.kind === 'retry' && current.attempt > job.attempt) return;
    if (command.kind === 'resume' && current.state !== 'paused') return;
    if (['dismiss', 'cancel'].includes(command.kind) && current.state === 'cancelled') return;
    throw error;
  }
}
