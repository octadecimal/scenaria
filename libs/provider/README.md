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

## Layers and revisions

Use a worker-scoped `createComfyProvider(origin, { resolve })`. The trusted
async resolver receives the parsed operation and cancellation signal. Check
project ownership, file identity and decoded dimensions in the worker, then
return the full, opaque RGBA `source` for `sourceId`. Never accept a path,
graph, URL or model from a job. Supply these extra fields as applicable.

- For a frame, return `opening` in source coordinates. It must fit the crop.
  The final opening stays transparent even after Keep strokes.
- For refinement, return `prior: { sourceId, maskId, region, alpha }` with
  matching IDs, original source rectangle and one coverage byte per pixel
  in that rectangle. Keep the full unmasked source for later expansion.
  Brush coordinates are source pixels. Later strokes win.

Use `selectLayerWorkflow(kind, recorded?, 'latest'?)` with an operation kind,
or `'empty'` for the alternative inpaint strategy. Omit the last argument
unless the artist explicitly chooses an upgrade. Probe the saved version.
Dispatch once with `runLayer(input, signal)` to get the complete result.
`run` is for callers that need only the operation pixels. Never resubmit an
interrupted request automatically.

| Kind | Workflow | Processing |
| --- | --- | --- |
| extract | biref-cut/v1 | BiRefNet-general on the source crop |
| refine | guided-mask/v1 | Add Keep and subtract Remove from prior coverage |
| inpaint | flux-plate/v1 | Clear the union, mask latent sampling, denoise 0.48 and blend inside the seam |
| empty | flux-empty/v1 | New full image from a cleared reference, denoise 0.78 |
| regenerate | flux-variant/v1 | Prompt and reference crop at 512 long side, denoise 0.68, then BiRefNet-general |

All FLUX graphs use the concept checkpoint and sampler settings except for
denoise. Use ComfyUI 0.25.0 with the existing ComfyUI-RMBG
`BiRefNetRMBG` node and pre-provisioned BiRefNet-general weights and support
files. The adapter checks the node menu and local file inventory. Do not
enable downloads on the worker. The trusted host retains randomly named
input PNGs, history and output. Keep these private.

Each source may have up to 1,572,864 pixels and 2,048 per side. Plates
need multiples of 16 and at most 64 removal rectangles. Use tight regions
including cast shadows. Large spans may smear. Compare both strategies
and inspect previously hidden content. Brush work is bounded to 16,384
points and 32 million candidate pixels per request.

Persist `result.rgba` at `result.dimensions` as the processed asset, alongside
`provenance`. The original provider `png` can be a matte or an intermediate
image at sampling size. For non-plates, `variant` contains the source-to-output
`crop`, unmasked crop RGBA, one-byte `alpha` and, for props, registered
white RGBA `effects.shadow` and `effects.glow` with soft alpha for tinting.
Use separate immutable files for these. For a regenerated variant retain
its new unmasked RGB as the source of future corrections, replacing the
corresponding region in a private copy of the full source. Keep its parent
reference. The lighting sprites approximate the lower silhouette and outer
halo. Artists can adjust them independently.

Run `node --test libs/provider/tests/*.test.ts` offline. See the
[engineering runs](layer-proof.md) for safe prompts and limitations.
