import { setTimeout as delay } from 'node:timers/promises';
import { OperationInput, type ImageOperations, type OperationResult, type Workflow } from '../../libs/contracts/index.ts';
import type { openDatabase } from '../../libs/persistence/src/index.ts';
import {
  beginDispatch, currentClaim, releaseReservation, reserveNext, settle,
  type Claim, type Decision, type Job, type Outcome, type Publisher,
} from '../../libs/queue/index.ts';
import { runOperation } from './index.ts';
import { appMigrations } from '../../libs/migrations/index.ts';

type Database = ReturnType<typeof openDatabase>;
type Provider = ImageOperations & {
  probe?(workflow: Workflow, signal?: AbortSignal): Promise<'ready' | 'offline' | 'unknown_workflow' | 'missing_dependency'>;
};
type LocalStep = { local(): Promise<Decision> };
export interface Handler extends Publisher {
  input(job: Job): Omit<OperationInput, 'requestId'> | LocalStep;
  prepare(job: Job, result: OperationResult): Promise<Decision>;
}
interface Options {
  now?: () => number;
  timeoutMs?: number;
  probeTimeoutMs?: number;
  pollMs?: number;
}

function isBusy(error: unknown) {
  return error instanceof Error && 'errcode' in error
    && typeof error.errcode === 'number' && (error.errcode & 0xff) === 5;
}

// A cancellation poll is a pure SELECT and may restart in a fresh snapshot.
// A write callback or a failed commit must never be replayed.
async function transaction<Tx, T>(
  open: <R>(work: (tx: Tx) => R) => R, work: (tx: Tx) => T,
  poll?: { readOnly: true; signal: AbortSignal },
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let entered = false;
    try {
      return open(tx => {
        entered = true;
        return work(tx);
      });
    } catch (error) {
      if ((entered && !poll?.readOnly) || attempt >= 3 || !isBusy(error)) throw error;
      await delay(10 * 2 ** attempt, undefined, { signal: poll?.signal });
    }
  }
}

// A provider may ignore abort or never reply. Only the winner returns to the
// commit path. Observe cancellation from a separate API connection during I/O.
async function bounded<T>(
  db: Database, job: Claim, timeout: number, work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(), timeout);
  const polling = new AbortController();
  let poll = setTimeout(checkClaim, 250);
  async function checkClaim() {
    try {
      const active = await transaction(db.read, tx => currentClaim(tx, job),
        { readOnly: true, signal: polling.signal });
      if (!active) controller.abort();
    } catch (error) {
      // A busy snapshot says nothing about ownership. The operation deadline
      // still applies and publication always checks the claim in a write.
      if (!polling.signal.aborted && !isBusy(error)) controller.abort(error);
    }
    if (!signal.aborted && !polling.signal.aborted) poll = setTimeout(checkClaim, 250);
  }
  try {
    const aborted = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    return await Promise.race([work(signal), aborted]);
  } finally {
    clearTimeout(timer);
    clearTimeout(poll);
    polling.abort();
  }
}

async function perform(
  db: Database, reserved: Claim, provider: Provider | undefined, handler: Handler, options: Options,
  start: () => Promise<Claim | undefined>,
): Promise<Outcome> {
  const step = handler.input(reserved);
  if ('local' in step) {
    if (!await start()) return { kind: 'yield' };
    return step.local();
  }
  if (!provider) return { kind: 'offline' };
  const input = OperationInput.parse({ ...step, requestId: reserved.claim });
  try {
    const status = await bounded(db, reserved, options.probeTimeoutMs ?? 5000, async signal => {
      if (provider.probe) return provider.probe(input.workflow, signal);
      return await provider.available(input.workflow) ? 'ready' : 'offline';
    });
    if (status === 'offline') return { kind: 'offline' };
    if (status !== 'ready') return { kind: 'blocked' };
  } catch {
    return { kind: 'offline' };
  }
  const job = await start();
  if (!job) return { kind: 'yield' };

  // Distinguish a returned result rejected by the shared boundary from a
  // transport error. Only an explicit provider guarantee permits redispatch.
  let received = false;
  let result: OperationResult;
  try {
    result = await bounded(db, job, options.timeoutMs ?? 30 * 60_000, signal =>
      runOperation({
        available: workflow => provider.available(workflow),
        async run(request, abort) {
          const response = await provider.run(request, abort);
          received = true;
          return response;
        },
      }, input, signal));
  } catch (error) {
    if (received) return { kind: 'reject' };
    if (error && typeof error === 'object' && 'kind' in error) {
      if (error.kind === 'unavailable') return { kind: 'offline' };
      if (error.kind === 'failed') return { kind: 'reject' };
    }
    return { kind: 'interrupted' };
  }
  return handler.prepare(job, result);
}

export async function runTurn(
  db: Database, provider: Provider | undefined, handler: Handler, options: Options = {},
) {
  const now = options.now ?? Date.now;
  const job = await transaction(db.write, tx => reserveNext(tx, now(), options.probeTimeoutMs));
  if (!job) return false;
  let started = false;
  const start = async () => {
    const running = await transaction(db.write, tx => beginDispatch(tx, job, now()));
    started = !!running;
    return running;
  };
  try {
    const outcome = await perform(db, job, provider, handler, options, start);
    await transaction(db.write, tx => settle(tx, job, outcome, handler, now()));
  } catch (error) {
    if (!started && isBusy(error)) {
      // No provider or local step started. If cleanup is also busy, the
      // reservation will expire without changing progress or the retry budget.
      try {
        await transaction(db.write, tx => releaseReservation(tx, job));
      } catch (cleanupError) {
        if (!isBusy(cleanupError)) throw cleanupError;
      }
      return false;
    }
    // Unexpected handler or publication failures roll back all writes. Never
    // silently rerun a step whose provider may already have done the work.
    await transaction(db.write, tx => settle(tx, job, { kind: 'interrupted' }, handler, now()));
    throw error;
  }
  return true;
}

// Graceful shutdown finishes the current step. No API or browser connection
// participates in dispatch, backoff, or publication.
export async function runWorker(
  db: Database, provider: Provider | undefined, handler: Handler, signal: AbortSignal, options: Options = {},
) {
  db.migrate(appMigrations);
  while (!signal.aborted) {
    if (!await runTurn(db, provider, handler, options)) {
      await delay(options.pollMs ?? 250, undefined, { signal }).catch(error => {
        if (!signal.aborted) throw error;
      });
    }
  }
}
