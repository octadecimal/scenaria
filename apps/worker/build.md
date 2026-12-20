# Build Scene worker

Route only `build` jobs to `buildHandler(db, artworkRoot, currentApproval)`.
Pass the same guard to `buildResolver` and dispatch its layer operations with
`layerProvider`. Forward the handler's publication callbacks, including
`stopped` and `exhausted`, and keep the original in-memory decision until settlement.
The guard must return the current frozen build for the running claim or
`undefined`. The handler compares the entire payload in the write transaction.
Use the same project database for the job, artwork store and scene.
If a probe blocks dispatch, `reservedApproval` checks the unexpired
reservation and frozen plan before posting a stop message and any saved
review findings. Only a running claim can publish artwork.

New confirmations pin `flux-scenery/v1` for the clean background and
`flux-artwork/v2` for the frame and props in the private checkpoint. It also
retains the prompt from the approved concept's immutable artwork record.
Each request combines that direction with the approved element's role and
description. The frame request includes the measured opening aspect, position
and rail thicknesses. Leave room on all four sides of the approved opening.
The v2 prop request asks for one centered studio asset. Its longest side
fills 70–80% of the corresponding image dimension, with margin for lighting
and a solid neutral background. Named props retain the approved name.
Generic roles use any subject identity specified for that role in the concept
direction. Otherwise the first prop depicts a signature motif and later props
depict complementary accessories with distinct silhouettes. The approved
scene positions place the assets during assembly.
Approved regions register the generated layers and the exact runtime grid.
The artwork records retain the final prompts, seeds, generated RGB, masks
and effect files. Keep strokes clip at the real bounds of the generated
source, including after a saved correction or recolor. Automatic retries
keep the same method and vary the seed by retry count. An interrupted
dispatch reuses its seed when resumed.

Saved independent v1 checkpoints retain their workflow and prompt wording.
Repeating a saved operation retains its prompt, including when the artist
explicitly selects the latest workflow version. The latest version applies
its output checks to that saved wording, including stricter silhouette size
checks for props. Saved legacy checkpoints retain their methods and versions.
A legacy job queued before its first turn uses Local fill (`flux-plate/v6`, processing
`plate-v8`), extraction and reference-guided correction. A retry by saved
method keeps its workflow family. The explicit Local fill and Regenerate
entire background strategies use the approved concept to guide repairs.
The build resolver supplies the approved opening separately. On Local
fill v6 retry, use the initialization receipt only when its project,
scene, concept, dimensions and ordered removal rectangles match.
Legacy prop-only requests and mismatched or malformed approvals retain
the full removal mask from the frozen operation. Inspect the
opening when the worker flags a full fill or possible painted symbols.
Every asset is staged separately. Before
initialization, `buildPreview.previews` lists immutable image IDs in plate,
frame, then approved prop element order. The final required asset, the
initial revision, its `build` result and progress commit together. A stopped
pre-initialization job keeps its previews for inspection. Correct the plan
and confirm a fresh job. Element retry needs a saved scene.

For legacy builds, reject a likely copy of the painting if at least 95% of pixels in every
removal rectangle match within 16 levels per RGB channel. For the frame,
judge the rails and both rims independently of the opening. Check each
removal rectangle for [surviving contours](../../libs/assessment/README.md#synthetic-calibration).
Reject a residual when at least 16 edges and 85% of the original strong
edges match, or when that rectangle also passes the 95% pixel test.
Otherwise flag the residual for inspection. Small subjects in a uniform
crop and strong scenery edges can cause false rejections. Displaced
contours, nonlinear recoloring, clipping and detail below the original
edge threshold can still escape detection.

The plate check separately counts contours wholly inside the reel opening.
A match flags the opening for inspection without triggering a retry or
rejection. Painted symbols can show through transparent parts of runtime
symbols, but scenery visible through the frame can also match.

An empty opening can coexist with missing rails. On an extraction or
reference-guided regeneration, compare the registered frame with the
concept on all four sides and report each suspect band on the frame itself.
Use the concept from the scene's initialization receipt after regeneration
replaces the source. Independently generated frames are checked against the
registered opening and runtime grid. Visible gaps along an opening edge
are reported against the generated frame itself.
When extraction restores any rail pixels, ask the artist to inspect all
four edges on builds and candidates. A narrow strip can hide a missing
outer edge. This caution alone neither triggers regeneration nor assigns
differences across the whole crop to the frame.
Separately flag a smooth rectangular patch surrounded by textured
scenery on the background. For `plate-v4` through `plate-v8`, check every removal rectangle
identified by the zero-based indices in `layer.settings.repairedRegions`
even if a partial repair hid the original seam. For `plate-v5` through `plate-v8` also inspect
`uncertainRegions` for weak guides, strong color differences from the
selected donor, or broad bands with no matching directional texture.
Neither warning triggers another generation. Builds and retry candidates
remain available for comparison. Only the artist applies a candidate.

Review renders the first saved revision with the shared CPU compositor.
The job result continues to identify that revision even as edits advance
the head. Compare differences outside the runtime grid. Chat issues carry
source rectangles and unique IDs. Independent builds report asset defects
and keep the concept available for manual comparison. An optional fourth
argument to the handler can supply verified masks for legacy extraction builds.
Without that evidence, keep the approved placement and flag uncertain
regions. Regenerate only a measured missing or clipped part in a changed
area. Require exact reference alpha, agreement with visible concept RGB
within 16 levels, and no lighting warning to select the replacement.
Use the original revision and selection as edit preconditions. A concurrent
move survives. A lock, incompatible edit or uncertain candidate leaves the
new artwork available in the appended previews. For comparison, read
`result.alternatives ?? []` from the build snapshot or result event.
Each entry pairs an `elementId` with a full `variant` (`VariantRef`).
Use its preview ID, crop, pivot and own glow and shadow IDs with the
current placement. Its presence never selects it. Older builds omit
this field. Publication and recovery validate the link against the first
revision and the stored artwork, including its parent.

Automatic correction is off by default. Applying a verified correction
clears the replaced prop's cutout and lighting warnings. Saving an
alternative leaves those warnings intact. First-pass comparison regions
remain available, including those inside a corrected crop. A region
is linked to a cutout when exactly one artwork mask covers its entire
box opaquely. A difference inside the frame crop that overlaps a rail
warning and no prop crop also links to the frame, even where the lost
art is transparent. The plate carries mixed or ambiguous regions and overflow.
Comparison alone cannot establish which layer caused a difference.
Untagged findings in older checkpoints are retained.
An exhausted correction leaves a warning and moves on to the next prop.
Each operation still has at most two retries and the job has six in total.

## Synthetic verification

Run `node --test tests/build.test.ts tests/layer-publication.test.ts`.
Set `SCENERRA_BUILD_PROOF` to an existing empty test directory to also
write the registered concept, first composition, artist edit, review
JSON and regression examples. The fixture uses the actual layer processor
with synthetic sampling and segmentation rasters, temporary SQLite and
the private artwork store.
No live image service or browser participates in the build.

The damaged-frame fixture also saves `frame.png`, `plate.png`,
`fragment.png` and `warnings.json`. It retains three upper fragments and
puts a smooth fill across the opening. Saved-method retries resolve to
the original workflow and variant. The test also regenerates the frame,
extracts the candidate again and verifies that fresh warnings survive.

The two rectangular props are solid between x = 16–35 and 284–303 at
y = 94–153. Visual inspection showed the two surrounding halos, the gold
frame, and all 15 symbols. Comparison flagged 24 × 64 regions around both
props, including the lighting. It did not report the deliberate grid
replacement or classify the halos as damage. The plate behind each object
is still marked for inspection. A cutout missing its upper section can be
localized with an independent mask. Without that reference, pixel changes
alone cannot identify a missing part or prove artistic fidelity. The
worker leaves that judgment to Compare and Retry.

## Generated image assessment

Ran the slice 17 checks offline on the saved 960 × 544 Harbor and Desert
images from the [layer engineering runs](../../libs/provider/layer-proof.md).
The comparisons below use the recorded visual observations from those runs.
Human comparison of flags and misses remains open.

Replayed the worker's plate check on the saved outputs using the original
frame and two prop crops. Both independent plates passed. Both concepts
were blocked when copied exactly, brightened by 17 levels, darkened to
70%, or scaled to 47%, 40% or 30% with 69 added to each channel. These
controls rounded and clamped RGB to bytes and preserved alpha. Each kept
every measured strong contour in all three crops. **All six visually
poor reconstructions also passed the copy check.** With the worker crops,
only the full-denoise plates had seam flags, at the Harbor kettle and
Desert cactus. The tight Harbor repair retained 162 of 163 strong edge
pairs inside the opening and triggered an advisory there. Its scenery
illustrates why this warning cannot establish that symbols remain. The
seam counts below use the historical removal rectangles.

- With the actual frame and prop crops, both independent plates produced
  three occlusion reminders each and no other findings. Using the broad
  removal rectangles instead added a possible seam at the Desert frame,
  where the engineering notes describe continuous paving.
- Both early full-denoise plates triggered seams at all three broad
  rectangles. After interpolation, Desert had two seam warnings and
  Harbor had none despite its stretched boards. Tight repairs triggered
  only one seam at the Harbor duck. Neither faint frame outline triggered
  a residual warning. No plate had a hole.
- The four prop cutouts each returned one uncertain finding without a
  reference mask. They did not isolate the kettle fringe or cactus sky
  color. Original, guided and regenerated frames all cleared the 5 × 3
  grid check. That check missed the missing rail material outside the
  opening in both originals and the regenerated Harbor frame.
- Assembled each independent plate with both lit props, the test grid
  and first the extracted frame, then the guided frame. Each comparison
  against its concept returned 31 differences and one uncertain overflow
  region. The largest changed component shrank from 72,156 to 66,558
  pixels in Harbor and from 192,054 to 186,207 in Desert. These broad
  differences include changed scenery and cannot confirm a rail repair.
