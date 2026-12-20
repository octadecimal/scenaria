import { setTimeout as delay } from 'node:timers/promises';
import { OperationInput, type ImageOperations, type OperationResult } from '../../libs/contracts/index.ts';
import type { openDatabase } from '../../libs/persistence/src/index.ts';
import {
  claimNext, currentClaim, settle, type Claim, type Decision, type Job, type Outcome, type Publisher,
} from '../../libs/queue/index.ts';
import { runOperation } from './index.ts';

type Database = ReturnType<typeof openDatabase>;
export interface Handler extends Publisher {
  input(job: Job): Omit<OperationInput, 'requestId'>;
  prepare(job: Job, result: OperationResult): Promise<Decision>;
}
interface Options {
  now?: () => number;
  timeoutMs?: number;
  probeTimeoutMs?: number;
  pollMs?: number;
}

// A provider may ignore abort or never reply. Only the winner returns to the
// commit path. Observe cancellation from a separate API connection during I/O.
async function bounded<T>(
  db: Database, job: Claim, timeout: number, work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(), timeout);
  const poll = setInterval(() => {
    try {
      if (!db.read(tx => currentClaim(tx, job))) controller.abort();
    } catch (error) {
      controller.abort(error);
    }
  }, 250);
  try {
    const aborted = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    return await Promise.race([work(signal), aborted]);
  } finally {
    clearTimeout(timer);
    clearInterval(poll);
  }
}

async function perform(
  db: Database, job: Claim, provider: ImageOperations, handler: Handler, options: Options,
): Promise<Outcome> {
  const input = OperationInput.parse({ ...handler.input(job), requestId: job.claim });
  try {
    const online = await bounded(db, job, options.probeTimeoutMs ?? 5000,
      () => provider.available(input.workflow));
    if (!online) return { kind: 'offline' };
  } catch {
    return { kind: 'offline' };
  }
  const current = db.read(tx => currentClaim(tx, job));
  if (!current || current.pauseRequested) return { kind: 'yield' };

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
  db: Database, provider: ImageOperations, handler: Handler, options: Options = {},
) {
  const now = options.now ?? Date.now;
  const job = db.write(tx => claimNext(tx, now()));
  if (!job) return false;
  try {
    const outcome = await perform(db, job, provider, handler, options);
    db.write(tx => settle(tx, job, outcome, handler, now()));
  } catch (error) {
    // Unexpected handler or publication failures roll back all writes. Never
    // silently rerun a step whose provider may already have done the work.
    db.write(tx => settle(tx, job, { kind: 'interrupted' }, handler, now()));
    throw error;
  }
  return true;
}

// Graceful shutdown finishes the current step. No API or browser connection
// participates in dispatch, backoff, or publication.
export async function runWorker(
  db: Database, provider: ImageOperations, handler: Handler, signal: AbortSignal, options: Options = {},
) {
  while (!signal.aborted) {
    if (!await runTurn(db, provider, handler, options)) {
      await delay(options.pollMs ?? 250, undefined, { signal }).catch(error => {
        if (!signal.aborted) throw error;
      });
    }
  }
}
