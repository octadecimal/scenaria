# Concept generation in the worker

Configure `createComfyProvider(origin)` with one trusted, private ComfyUI
origin in the worker. Keep that origin and the graph out of API inputs.
There is no alternate provider. The adapter supports the shared
[`ImageOperations`](../contracts/operations.ts) interface.

1. Use `selectConceptWorkflow()` for new work. For a rerun pass the saved
   workflow. Call `await provider.probe(workflow, signal)` before dispatch.
   Dispatch only when `ready`. Wait on `offline`. For `unknown_workflow`
   or `missing_dependency`, retain the artwork and warn the artist.
   The compatibility method `available` returns true only for `ready`.
   Only after an explicit upgrade choice call
   `selectConceptWorkflow(recorded, 'latest')` and probe again.
2. Call `runOperation(provider, input, signal)` once. The worker validates
   the returned concept against the request. Store `result.png` privately
   with `result.provenance`. Direct callers of `provider.runWithProvenance`
   still receive `{ result, png, provenance }` from one submission.
   PNG metadata may contain the graph and prompt. Use `result.rgba` for
   pixel work. The record keeps verbatim text, optional composition
   instructions, actual seed, dimensions, model, settings and workflow.
3. Handle `ProviderError.kind` in the worker. An unavailable workflow
   was never dispatched. A failed operation was rejected, reported an
   execution failure, refused the output download or returned invalid
   pixels. A lost reply, timeout or transient download error (HTTP 408,
   429 or 5xx) interrupts the attempt. Generation may still be running
   or already complete. Never automatically resubmit it.
   Cancellation stops polling and discards late output. It leaves the
   shared ComfyUI queue alone.

## Curated workflow

[`flux-concept/v1`](workflows.ts) uses ComfyUI 0.25.0 core nodes and
the single-file FLUX.1 dev FP8 checkpoint `flux1-dev-fp8.safetensors`
in the configured checkpoints directory. Provision it separately on the
trusted host. No custom nodes, external inference or downloads are needed
by the adapter. The workflow uses Euler with the simple schedule, 20 steps,
guidance 3.5, CFG 1 and full denoise. A new graph or settings change needs
a new version and a trusted run.

This text-only workflow rejects nonempty references. Each text field is
limited to 8,192 UTF-16 code units. Each side must be a multiple of 16
from 16 through 2,048, with at most 1,572,864 pixels. JSON replies are
limited to 512 KiB and the single PNG to 8 MiB. The default deadline is
five minutes, with a five-second probe and a bounded native decode.

## Verification

After `npm ci`, run `node --test libs/provider/tests/concept.test.ts`.
The tests use only a loopback HTTP double and synthetic pixels.

On an authorized machine outside CI, set `SCENERRA_COMFY_ORIGIN` in the
process environment and run `node libs/provider/smoke.ts` once. It checks
for an idle queue, submits an original tea-garden prompt, verifies the
record and prints the temporary PNG location. Inspect the blue teapot,
ornate frame and copper ornament. ComfyUI retains its normal output and
history. Keep both copies outside Git and never publish the service or
its history. The smoke run does not start or stop any service.
