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
  Brush coordinates are continuous source pixels. Later strokes win.
- For prop redesign with `flux-variant/v3` or `flux-variant/v4`, supply the same `prior` structure
  from the frozen design input. Its region must equal the requested crop.
  Missing, empty or mismatched coverage fails before upload.

Throw `ProviderError('failed', ...)` for a deterministic resolver rejection
such as an invalid source ID. Unexpected resolver failures, including
database contention, are treated as unavailable before upload. Missing
resolver configuration and mismatched operation and workflow IDs fail
validation. Unknown recorded versions remain blocked by the worker probe.

Use `selectLayerWorkflow(kind, recorded?, 'latest'?)` with an operation kind,
or `'reconstruct'` to select localized inpainting. Omit the last argument
unless the artist explicitly chooses an upgrade. Probe the saved version.
A plate-first build explicitly records `flux-scenery/v1` for `inpaint` and
`flux-artwork/v2` for `regenerate`. Pass each recorded workflow to the
selector. Without a recorded workflow the selector keeps the reference-guided
defaults, including Local fill under `reconstruct`. A rerun retains its
recorded strategy and version.

Dispatch once with the worker's `runOperation`. Its validated `result.layer`
contains the original provider PNG, operation, processing versions, any
sampler settings and actual seed, plus the registered variant when present.
The provider's direct `runLayer` also exposes these through separate
provenance, PNG and variant fields. Never submit both. Upload failures
occur before dispatch. Temporary outages return unavailable and definite
rejections fail. Never automatically resubmit an interrupted prompt.

| Kind | Workflow | Processing |
| --- | --- | --- |
| extract | biref-cut/v4 | BiRefNet-general on the source crop, with recovery for interrupted ornament and molded frames |
| refine | guided-mask/v2 | Sample Keep and Remove strokes at pixel centers over prior coverage |
| reconstruct | flux-plate/v6 | Masked sampling with supported lines and smooth lighting across open gaps, denoise 0.48 |
| inpaint | flux-empty/v2 | Full reference-guided generation, denoise 0.78, can change exterior scenery |
| regenerate | flux-variant/v4 | Isolated prop at 768 long side, guidance 4, denoise 0.74, then BiRefNet-general and support recovery |
| inpaint (explicit) | flux-scenery/v1 | Empty latent at scene dimensions, opaque output from written scenery direction |
| regenerate (explicit) | flux-artwork/v1 | Empty latent at 768 long side, then BiRefNet-general and resize to the approved crop |
| regenerate (explicit) | flux-artwork/v2 | Same sampling and registration, with frame backing cleanup and a prop silhouette check |

The workflow version pins local processing as well as the ComfyUI graph.

Both plate-first workflows still require resolver validation of the approved
source. They send the worker's final prompt verbatim and use full denoise
with an empty latent. The worker's frame and prop prompts describe a single
isolated subject against a plain background. The provider uploads no raster.
Scenery preserves the approved removal regions in the operation record and
returns the whole generated plate without compositing or repair.

Artwork segments the generated image and resizes its RGB and coverage
separately. The output matches the approved source-space crop and retains
unmasked generated RGB for later Keep strokes. Frames measure the generated
silhouette and the four inner rail contours. Both RGB and matte use the same
piecewise fit to the approved crop and opening. The matte clears the measured
backing between the rails before the final opening punch. Neighboring traces
filter isolated contour changes. Clearance for continuous ornament can move
the straight rails by up to one twentieth of the shorter opening side,
rounded and bounded to 2–12 output pixels. The opening clips any remaining
protrusions. Frames with unmeasurable geometry or rails that would stretch
more than four times their whole-frame scale return a failed artwork result
so the worker can request a fresh seed.

Artwork v2 can clear connected backing around the opening when nearby
scanlines agree on an adjacent change from panel to rail material. Strong
brightness changes and the available rail depth limit the search so a
neutral bevel remains visible. When coverage changes, v2 measures the rails
again and fits RGB and matte together using the revised opening. The cleanup
preserves unmasked RGB and the approved opening. For props, v2 checks the
main half-opaque connected component at render size. It requires a visible span of at least one
quarter of the longer canvas edge and rejects competing components or a
nearly filled canvas. A failed check is a definite artwork failure eligible
for a fresh seed.

Props receive separate shadow and glow masks. The original
PNG, actual sampling dimensions, model, segmenter, seed and settings are
available in layer evidence for artwork. Both workflows use existing installed
nodes and weights.

Local fill v6 (`plate-v8`) can retain scenery visible through the approved
reel opening. The worker supplies the opening separately. Inset all four
sides by one seventh of the shorter side, rounded up, with an eight-pixel
minimum. Always mask every prop. Reject a remaining area smaller than
16 × 16 or less than half visible. A strong contour spanning six rows
can indicate a painted symbol. If the only obstruction is a small
contour touching an edge, trim one eighth of the inset's shorter side
from that edge and check the smaller area once more. If both left and
right edges have small intrusions, bound their vertical spans separately
by the same margin. Trim both sides once and repeat every check on the
remaining center. Allow two broad
horizontal transitions, such as a horizon and a shoreline, if separated
by more than 16 rows and more than one eighth of the inset height.
Closely spaced or repeated bands suggest rails. When these checks fail,
fill the whole opening and flag it for inspection. The checks can miss
faint symbols or mistake complex scenery for artwork.

Record `approvedOpening` and `preservedInterior` in processing settings
when the worker supplied the opening. A null interior indicates fallback.
Split only the temporary mask. The request and both inspection lists
keep the original frame and prop ordering. Use the retained span's mean
lighting by row to carry horizons across open gaps, and borrow only
bounded fine detail from the clear part of that row. Flat scenery gets
no artificial grain.

V6 also changes how v5 handles a fallback rectangle
that spans a fully masked row or column or reaches a corner of the canvas.
A single remaining donor can otherwise stretch a cut edge across the
whole gap. Keep the earlier seam treatment on runs with retained strips
under eight pixels wide. On the other runs, solve the light
field across the union of affected gaps, keeping exterior pixels fixed.
Anchor adjacent rows or columns where a brightness step of at least
16 levels has the same sign in every donor strip at the ends of the
actual masked run. Two-sided gaps need at least eight pixels per side.
One-sided gaps still need the full v5 strip length. Mark the remaining
diffused areas uncertain and exclude their unsupported projections from
the sampler check. The sample blend, graph and saved versions are unchanged.

Local fill v5 (`plate-v7`) starts from the saved v4 guide. For each
rectangle, compare adjacent rows and columns in the nearest 8 to 20
retained pixels on each side. At a canvas edge, require a continuous
run a quarter as long as the gap, rounded up and bounded to 16–96
pixels. Divide it into consecutive strips at least eight pixels wide.
Trim the outer fifth of each channel's differences at each end of the
sorted samples. Look for brightness steps of at least 16 levels on
one strip. Reject strong channel changes that reverse or fade below
eight levels on any other strip.

Continue lines only with matching steps at least four pixels apart and
at least two matches per conflict on that axis. An unsupported axis
can contribute gentle lighting changes only. Subtract the local
profiles, smooth the remaining light within the rectangle at several
scales, then restore the lines. Use this same evidence when evaluating
sampler bands. Where an adjacent removal or narrow strip blocks the
comparison, or neither axis qualifies, keep the v4 guide for that gap.
Saved v4 jobs always use the original guide.

Both v5 and v4 (`plate-v6`) use the same mask nodes as v3. The graph replaces
the worker's stock exclusion phrase with a positive instruction to continue
the surrounding surfaces, lighting, horizon and texture. It retains the
scene description. The operation records the original text for replay.

Each gap uses only contiguous strips outside the approved removal union.
Interpolate colors across rows and columns, favoring agreement between
opposite sides. At the join, continue the local gradient or a short,
low-amplitude repeating texture. This avoids mirroring entire objects.
Compare directional bands with the two projections separately. Keep
supported structure and suppress unsupported stripes. Estimate the local
color shift in an 11 × 11 window restricted to the mask. Retain small
lighting changes and bounded fine detail, attenuating both when the
sample disagrees with the guide. Fade these contributions in over twelve
pixels using the shortest horizontal and vertical path to retained pixels
across the whole mask. Smooth competing projections along inside corners
while keeping the first masked pixel fixed. When one strip has fewer than
eight pixels and its opposite has at least eight, use the longer one for
the interior color. If neither reaches eight pixels, use that axis only
within the twelve-pixel seam. Defer its contribution until after filling
the interior from the other direction or from supported neighboring runs.
Use neutral gray where neither supplies evidence. Keep the original
exterior byte-for-byte and preserve sampler holes for rejection. With
no exterior use the sampler and flag every region.

Both inspection lists use zero-based removal indices. `uncertainRegions`
flags unsupported bands, pixels without a direct row or column anchor,
a lone strip of fewer than eight pixels, opposing strips differing by
at least 24 levels when one is under eight pixels,
or local mean drift of at least 48 levels in any channel. V5 also flags
blocked continuations, repeated local conflicts and distant edges lacking
local support. Conflicts and distant edges must span at least four pixels
to trigger inspection. Distant edges never supply color.
`repairedRegions` flags rectangles where more than 5% of pixels changed
by at least 24 levels in a channel from the decoded sample. Compare
perspective lines, lighting, texture and the revealed prop sites in Solo.
See the [comparisons and limits](layer-proof.md#local-fill-v6).

Saved Local fill v3 (`plate-v5`, denoise 0.52) clears every subject before extending
visible texture along rows and columns. Where the side strips lack detail,
the guide favors texture from above and below. The upload keeps that RGB
under transparent pixels so LoadImage supplies the union to
`SetLatentNoiseMask`. The worker retains the original PNG separately.
The published plate copies the source exactly outside the union. Inside
it blends from the guide at the seam to the sample eight pixels inward.
Compare local mean colors and chroma, two-axis texture and repeated
peaks at multiple scales. A donor with similar directional features
can support the sample. An already striped guide is unreliable for
replacing another pattern. Inspect `repairedRegions` for partial or
full texture substitutions and `uncertainRegions` for weak evidence or
a possible mismatch. Both list zero-based removal indices. Even detailed
fills and supported stripes get an inspection warning if the local mean
color or chroma loss differs by at least 48 levels from the selected
donor without a repair. An additional 24-pixel probe flags unsupported
broad stripes for inspection without using it to replace artwork.
It needs visible contrast on both sides inside the mask and can miss
wider, irregular or low-contrast bands. Check for repetition, shifted
horizons and softened edges. With no visible context the sampler gets
a neutral guide and its output is used as-is with an inspection warning.

Frame extraction v4 (`cutout-v6`) runs v3 first. A saliency mask can
leave only a corner, or select the artwork inside the opening. When
more than half of a measured frame is missing, v4 can use the original
concept to recover coverage. Each of the four sides needs at least
three separated parallel color transitions spanning most of the opening.
The first step must be near the opening. A long gap ends the search.
A continuous gradient counts once, even when rounding pushes some
pixels below the edge threshold. A new step needs a low-contrast
interval or a reversal in the same color channel. Each change must be stronger
than its continuation beyond either end of the crop. At least one
pair of opposite rails must show two distinct steps that continue
in the same direction of contrast into both corners of each rail.
Each side keeps its own measured depth. Only coverage below half opacity
is raised. RGB and crop registration stay fixed, the opening is cleared
last and the total restored pixel count still prompts inspection.

Compare the isolated layer with the concept. Rectangular contours can
include scenery around sculpted corners or mistake wall trim for a rail.
Inspect the sill in particular. A nearby two-pixel stripe across the
frame can look like a molded lip and bring in part of the floor.
Curved, faint, cropped or widely spaced details may have too little
evidence. A step can form a shallow sill. Regenerated artwork has a
different silhouette and remains outside this source-based recovery.

Frame extraction v3 (`cutout-v5`) also accepts a shade repeated in two
adjacent twelve-pixel spans at two neighboring depths. Each span needs
at least nine paired opaque pixels. Where the connected area exceeds
twelve times its observed coverage, only seeded cross-sections with
a distinct inside edge can grow, up to twelve pixels deep.
This can recover carved rails with no solid run. Recovery needs connected material
along the approved opening and changes only coverage. A missing sill
cannot be reconstructed from the crop bounds. Similar-colored scenery
can fool this check. Compare all four sides after any automatic recovery.

### Earlier versions and unchanged operations

Mask v1 retains corner sampling (`cutout-v1`), while v2 uses `cutout-v2`.
Reconstruction v1 retains the shipped global feather (`plate-v2`),
including the small-image exception. Reconstruction v2 (`plate-v3`)
uses both axes of the local removal union at any image size. These
changes reuse the same remote nodes, models and settings. The earlier
`plate-v1` in the proof was a pre-release experiment. It is not a
supported replay target. Keep those original outputs for comparison.

For the other three operations, v1 remains available for replay.

- Extraction v1 (`cutout-v1`) only clears the opening in the returned
  matte. For frames, v2 (`cutout-v3`) also looks for connected material
  continuing matching opaque runs at two adjacent depths along the
  opening. It samples scenery outside the crop, since symbols in the
  opening can share the rail color. Each side uses its own observed
  depth, falling back to the opposite side or the narrowest measurement.
  Long, faint sections can recover while fractional edges and small gaps
  stay intact. Settings record `restoredRailPixels`. Any restoration
  prompts inspection. The opening is cleared last. Similar wall
  colors and fragmented ornament can still confuse this heuristic. Prop
  masks, manual corrections and regenerated frames bypass recovery.
  A generated crop lacks independent exterior context. Its new silhouette
  can differ from the source, so inspect the returned mask directly.
- Full generation v1 (`plate-v2`) interpolates colors along each row.
  V2 (`plate-v4`) mirrors texture from both sides of each missing span,
  then fills fully hidden rows vertically. When horizontal context is
  eight pixels or less, the longer available axis takes priority. A completely
  hidden canvas still has only a neutral guide. For smooth generated
  regions, v2 checks the exposed perimeter of each connected group.
  A sustained step against detailed surroundings triggers a repair from
  generated scenery. All suspect regions are excluded as donors.
  Settings list zero-based indices into the operation's removal regions
  in `repairedRegions`, with an empty array when no repair was made.
  Check for repeated detail and changed perspective.
- Automatic Build Scene repairs and retries that switch to Regenerate
  default to v1 (`cutout-v1`) to keep full reference color, guidance 3.5
  and denoise 0.68. Saved jobs keep their workflow version. Frames and
  historical repairs without registered coverage can upgrade to v2
  (`cutout-v4`), which reduces reference saturation to 0.25. Both v1 and
  v2 sample the full crop at 512 long side with the verbatim prompt.
- Prop redesign v3 (`design-v1`) composites the selected coverage onto
  neutral gray before resizing. Coverage-weighted luminance below 128
  selects gray 192, otherwise 64. The subject keeps its original position
  and scale in the crop. Saturation and sampler settings match v2. The
  single graph samples approximately 2.25 times as many pixels at the
  same aspect ratio. This can increase runtime and memory use.
  The artist prompt comes first, followed by instructions about visible
  details, orientation and base contact. Settings record the full
  `positivePrompt`, `referenceMaskId`, `backdrop` and `referenceSaturation`.
  The returned artwork gets its own segmentation and contact point.
  Check details, angle, contact, colors and materials before applying.
- Prop redesign v4 (`design-v2`) keeps the v3 graph. It can restore bright,
  continuously attached support below the generated cutout when the new side
  edges are distinct against the backdrop and the prior mask overlaps the
  support. The provider raster before resizing supplies color and continuous
  body coverage at thin contacts and creases. Recovery measures attachment
  across the source pixels contributing to each output pixel, so a
  partially covered edge can still connect. Weak runs need support from
  surrounding material or a short color ramp. Recovery traces attachment
  down from the body through each provider row. A backdrop slit can split
  a surface even when most of each output row appears connected, and faint
  matte coverage alone cannot bridge a sustained gap.
  Shoulders above contact need visible side edges on both
  sides, and sustained, centered contours can taper into a rounded foot.
  Keep is available for a shoulder whose opposite edge is ambiguous.
  Settings record `restoredSupportPixels`, including zero when the evidence
  is weak. Keep still edits the generated source.

Prop redesign v3 and v4 have synthetic test coverage. Live quality and
artist acceptance are pending.

All FLUX graphs use the concept checkpoint. Use ComfyUI 0.25.0 with the existing ComfyUI-RMBG
`BiRefNetRMBG` node and pre-provisioned BiRefNet-general weights and support
files. The adapter checks the node menu and local file inventory. Do not
enable downloads on the worker. The trusted host retains randomly named
input PNGs, history and output. Keep these private. LoadImage metadata
has its own 16 MiB limit because it lists the input directory. During
authorized private host maintenance, after stopping writers and reconciling
queued, running and interrupted jobs, archive or expire only confirmed
Scenerra uploads (scenerra_ plus UUID and .png) no longer referenced by any
job. The adapter never deletes shared inputs or sends queue control calls.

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
halo. Artists can adjust them independently. Leave at least eight blur
radii of clear space around a prop (one radius is the shorter crop side
divided by 40, rounded to at least one pixel). A tight crop can truncate
the effects. Surface `result.layer.lightingClearance === 'tight'` as a
review warning. Only the warning ignores coverage below 8/255 (about 3%)
to avoid flagging faint mask noise. The provider preserves every alpha
value, the approved crop and placement. Prop results require both lighting
version and clearance. Frames carry neither field.
Prompt edits can change ornament and silhouette while
preserving unwanted colors. Compare candidates before applying them.

Run `node --test libs/provider/tests/*.test.ts` offline. See the
[engineering runs](layer-proof.md) for safe prompts and limitations.
