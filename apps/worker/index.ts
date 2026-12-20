import { OperationInput, OperationResult, type ImageOperations } from '../../libs/contracts/index.ts';

export async function runOperation(provider: ImageOperations, raw: unknown, signal: AbortSignal) {
  const input = OperationInput.parse(raw);
  const { requestId, workflow: { id, version } } = input;
  signal.throwIfAborted();
  const result = OperationResult.parse(await provider.run(input, signal));
  signal.throwIfAborted();
  if (result.requestId !== requestId || result.workflow.id !== id || result.workflow.version !== version) {
    throw new Error('Operation response mismatch');
  }
  return result;
}
