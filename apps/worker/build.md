# Build Scene worker

Route only `build` jobs to `buildHandler(db, artworkRoot, currentApproval)`.
Pass the same guard to `buildResolver` and dispatch its layer operations with
`layerProvider`. Forward the handler's publication callbacks, including
`stopped`, and keep the original in-memory decision until settlement.
The guard must return the current frozen build for the running claim or
`undefined`. The handler compares the entire payload in the write transaction.
Use the same project database for the job, artwork store and scene.

The first local turn pins the selected workflows. The worker generates
an independent plate, extracts the frame and props and regenerates rejected
cutouts against the concept. Every asset is staged separately. Before
initialization, `buildPreview.previews` lists immutable image IDs in plate,
frame, then approved prop element order. The final required asset, the
initial revision, its `build` result and progress commit together. A stopped
pre-initialization job keeps its previews for inspection. Correct the plan
and confirm a fresh job. Element retry needs a saved scene.

Review renders the first saved revision with the shared CPU compositor.
The job result continues to identify that revision even as edits advance
the head. Compare differences outside the runtime grid. Chat issues carry
source rectangles and unique IDs. An optional fourth argument to the
handler can supply independently verified masks registered to a prop crop.
Without that evidence, keep the approved placement and flag uncertain
regions. Regenerate only a measured missing or clipped part in a changed
area. Require exact reference alpha, agreement with visible concept RGB
within 16 levels, and no lighting warning to select the replacement.
Use the original revision and selection as edit preconditions. A concurrent
move survives. A lock, incompatible edit or uncertain candidate leaves the
new artwork available in the appended previews.

## Synthetic verification

Run `node --test tests/build.test.ts tests/layer-publication.test.ts`.
Set `SCENERRA_BUILD_PROOF` to an existing empty test directory to also
write the registered concept, first composition, artist edit and review
JSON. The fixture uses the actual layer processor with synthetic sampling
and segmentation rasters, temporary SQLite and the private artwork store.
No live image service or browser participates in the build.

The two rectangular props are solid between x = 16–35 and 284–303 at
y = 94–153. Visual inspection showed the two surrounding halos, the gold
frame, and all 15 symbols. Comparison flagged 24 × 64 regions around both
props, including the lighting. It did not report the deliberate grid
replacement or classify the halos as damage. The plate behind each object
is still marked for inspection. A cutout missing its upper section can be
localized with an independent mask. Without that reference, pixel changes
alone cannot identify a missing part or prove artistic fidelity. The
worker leaves that judgment to Compare and Retry.
