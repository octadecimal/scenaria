import { z } from 'zod';
import { OperationSteps } from '../contracts/index.ts';

const tick = z.object({
  type: z.literal('progress'),
  data: z.object({ prompt_id: z.uuid(), node: z.string(), value: z.int(), max: z.int() }),
});

export function observeSampler(origin: URL, client: string, node: string, signal: AbortSignal,
  report: (steps: OperationSteps) => void) {
  const url = new URL('/ws', origin);
  url.protocol = origin.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('clientId', client);
  let socket: WebSocket;
  try {
    socket = new WebSocket(url);
  } catch {
    return;
  }
  let prompt: string | undefined;
  let early: { prompt: string; steps: OperationSteps } | undefined;
  let stopped = false;
  socket.addEventListener('message', ({ data }) => {
    if (stopped || signal.aborted || typeof data !== 'string' || data.length > 8192) return;
    let message: unknown;
    try { message = JSON.parse(data); } catch { return; }
    const event = tick.safeParse(message);
    if (!event.success || event.data.data.node !== node) return;
    const { prompt_id, value, max } = event.data.data;
    const steps = OperationSteps.safeParse({ step: value, total: max });
    if (!steps.success) return;
    if (prompt === undefined) early = { prompt: prompt_id, steps: steps.data };
    else if (prompt === prompt_id) report(steps.data);
  });
  function close() {
    if (stopped) return;
    stopped = true;
    signal.removeEventListener('abort', close);
    socket.close();
  }
  signal.addEventListener('abort', close, { once: true });
  return {
    acknowledge(id: string) {
      prompt = id;
      if (!stopped && !signal.aborted && early?.prompt === id) report(early.steps);
      early = undefined;
    },
    close,
  };
}
