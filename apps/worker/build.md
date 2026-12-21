# Build Scene worker

Route `build` jobs to `buildHandler(db, artworkRoot, currentApproval)`.
Pass the same guard to `buildResolver` and dispatch through
`layerProvider`. Keep the original decision through settlement so staged
files publish only with a running claim for the current frozen approval.
Before dispatch, a probe can block a reserved job. `reservedApproval`
checks the unexpired reservation and frozen plan before it posts a stop.

## Build and review

Confirmation pins `flux-scenery/v1` for the clean background and
`flux-artwork/v2` for the frame and props. The private checkpoint holds
the prompt from the approved concept's immutable artwork record. Each
request combines that direction with the approved element's role and
description. The frame request specifies the opening aspect, position
and thickness of each of the four rails. The prop request asks for one
centered studio subject with its longest side filling 70 to 80% of the
corresponding image dimension and room for lighting. Generic roles use
the identities in the concept direction when available. Otherwise the
first is a signature motif, and the rest are distinct complementary
accessories. Approved regions register the layers and exact runtime grid.

The worker saves the opaque plate first, then the frame and props.
`buildPreview.previews` lists their image IDs in that order. The final
asset, initial revision, `build` result and progress commit together.
Registration checks protect the opening and grid and can flag potential
rail gaps or tight lighting. The worker reports findings in Chat and keeps
the concept available for a whole-scene or focused comparison.

Each operation has two retries and the job has six retries total. Retries
keep the workflow and vary the seed by retry count. Resuming an
interrupted dispatch reuses its seed. An unsupported or missing build
checkpoint blocks before sampling. A stopped build retains any saved
previews. Use Edit Plan and confirm a corrected plan for a fresh build.

Artwork records retain the final prompts, seeds, generated RGB,
registered masks and separate glow and shadow files. Keep strokes are
limited to the generated source bounds, including after Apply or a
recolor. A completed editable scene is required for an element retry.

## Artist-directed repairs

Retry a flagged layer with the saved operation or choose an applicable
method. Local fill (`flux-plate/v6`) and Regenerate entire background
(`flux-empty/v2`) use the approved concept to guide plate repairs. Local fill
uses the initialization receipt for the opening only if the project, scene,
concept, dimensions and ordered removal rectangles match. Otherwise it
uses the frozen removal mask. The worker can report a full opening fill,
smooth patches, repaired texture or uncertain seams.

Extraction and reference-guided generation remain available for flat
artwork. The frame inspector compares all four rails with the approved
reference and flags a rail gap or restored rail pixels. The artist can
compare an explicit retry candidate at the current placement and choose
whether to apply it. That preserves the current selection while the
artist inspects the result and observes the current locks at Apply.

## Synthetic verification

Run `node --test tests/build.test.ts tests/layer-publication.test.ts`
with Node 24. To save the concept, registered composition, edited
composition and review JSON, set `SCENERRA_BUILD_PROOF` to an existing
empty test directory. The fixture uses the actual layer processor and
synthetic sampling and segmentation rasters with temporary SQLite and
the private artwork store.

## Generated image assessment

These historical results are from the former extraction-first path.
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
