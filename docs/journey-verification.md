# Verify the first editable scene

## Synthetic checks

With dependencies and Chromium installed, run `npm run build` and
`npm run test:browser -- tests/browser/journeys.spec.ts tests/browser/journey-entrypoints.spec.ts`.
The browser tests create
two projects from public fixture prompts. The fixtures generate different
colors through the real concept, build, and refinement handlers. They use
temporary SQLite, isolated artwork, real HTTP and SSE, and no image service.

The browser compares the live Pixi canvas at native resolution with the
worker's CPU composite. The fixtures use integer texel scaling to keep
nearest-neighbor comparisons reproducible across renderers. The full-frame
check covers registered pivots and effects at the chosen integer scales.
Fractional-scale and rotated views can still hit sampling ties. The tests
measure each of the 15 cells, the unobstructed plate, the moved and hidden
props, linked effects, both opposing mask changes and both old and new
variant footprints. The cobalt replacement's visible center and bottom
edge are also checked against the saved placement. The synthetic plate
verifies complete coverage and registration with known background pixels.
Its output does not model ComfyUI reconstruction quality.

The outage test stops and restarts the Nest API while an independent worker
connection finishes a build. The same tab reconnects and catches up from the
saved job snapshot. The check does not establish that missed SSE events were
replayed. It makes the synthetic provider unavailable while a saved project can
still be reopened, edited and saved. When the browser goes offline, an edit
stays pending until reconnect. The test checks that it saves and that the
missed candidate appears without reloading. It also drops a save reply after
SQLite commits it and verifies that retrying does not create a second revision.

The packaged entry point test starts the built API and worker as separate
processes. A local HTTP double returns correlated workflow history and
synthetic PNGs to the real ComfyUI adapter. The worker handles a concept,
an approved build and a prompted candidate. The test holds the plate response
while restarting the API process and uses the existing session to check the
same running job. Releasing the response lets the original worker finish the
scene.

To try these fixtures from Home, run
`node --import tsx tests/journey-preview.ts synthetic` after building.
Sign in as `artist` with password `test`. The launcher prints the loopback
URL and its private temporary directory. Stop with Ctrl+C or create a
`stop` file inside that directory. The launcher removes its synthetic data.

## Private artist checklist

Use an isolated local Desktop preview with the existing loopback ComfyUI,
the [curated workflow dependencies](../libs/provider/README.md), and the
editor and API from the same revision. With `SCENERRA_COMFY_ORIGIN` set in
the process environment, run
`node --import tsx tests/journey-preview.ts desktop`. Sign in as
`artist` with password `test`. Keep the preview and its files private.
Ctrl+C or the instance's `stop` file closes the preview and retains
the generated evidence in its private directory.

1. From Home, submit a Temple of the Sun prompt. Check the generated painting,
   then toggle Exact grid. Adjust the opening and crop regions until the
   5 × 3 cells fit the painted frame. Approve Build Scene.
2. Solo Background and inspect the areas previously covered by the props and
   frame. Put all five roles back on the canvas and inspect each cell and the
   frame. Move and resize one prop and hide the other. Check the revealed
   scenery and whether the glow and shadow follow the moved prop.
3. On the moved prop, use Refine cutout with Keep and Remove. Compare the
   candidate in Isolated and In scene views, then apply. Prompt for a visible
   change and compare again. Confirm the intended result, stable anchor and
   unchanged scenery outside the old and new footprints. Switch to the
   original and back from Artwork variant.
4. Return to Home, close the scene and reopen it. Check the same hierarchy,
   draw order, grid, pose, masks, visibility, variants, prompt log, flags and
   completion summary. Edit again. Repeat with a fresh theme supplied by the
   owner and verify that changes to one project leave the other intact.

Record each step as pass, fail or pending, along with workflow versions,
retries, manual corrections and visible differences. Keep private prompts
and imagery in the trusted stack. Both themes need acceptable artwork and
isolation from first prompt through reopen, using only the Scenerra UI.

## Acceptance report

| Journey | Evidence | Result |
| --- | --- | --- |
| Synthetic themes and recovery | Playwright browser journeys, pixel comparisons and packaged loopback test | Pass locally. This verifies wiring, persistence and registration with deterministic images. Artistic acceptance requires the two live journeys. |
| Temple of the Sun rehearsal | Desktop ComfyUI through Scenerra | Completed the UI steps through reopen and another edit. Assembly and prompted fidelity failed the artistic check. |
| Fresh owner theme | Owner supplies prompt at test time | Pending. |

### Temple of the Sun rehearsal · 20 December 2026

| Step | Result | Observed in Scenerra |
| --- | --- | --- |
| Concept and approval | Pass | Generated one painting, toggled Exact grid, fitted the 5 × 3 opening, adjusted the frame and both prop crops, named the two guardians and approved revision 2. |
| Assembly and layout | Fail | All 15 cells drew. Most carved rails were missing and the background left a smooth rectangle and light spill where the doorway had been. Background Solo showed that both prop sites were filled. Moving and widening one guardian carried its glow with it. Hiding the other exposed continuous floor and wall without a duplicate statue. The shadow was too subtle to assess separately. Both props showed tight lighting warnings. The missing rails had no frame flag. |
| Guided and prompted variants | Guided pass, prompted fidelity fail | Marked Keep and Remove, reviewed the candidate in Isolated and In scene, and applied it. The next prompt produced a visible replacement with a gold collar, but it was muted blue-green, omitted the pedestal and shifted the apparent contact point. The inspector kept the same X, Y and scale, and the surrounding scenery looked unchanged by eye. Switched to the original and back to the prompted candidate. |
| Reopen and edit | Pass for observable scene state | Closed the tab and reopened from Home. The hierarchy, reel grid, hidden guardian, selected candidate, both other versions, refinement controls, flags, completion summary and prompt log returned. Moved the left guardian again and saw Saved. The UI did not expose a byte-level comparison of the recovered masks or isolation; the synthetic checks cover those. |

The rehearsal followed the pinned `flux-concept/v1`, `flux-empty/v1`,
`biref-cut/v1`, `guided-mask/v2` and `flux-variant/v1` workflow path.
Submitted one concept, one build, one correction and one prompted variant.
There were zero manual retries. Per-layer automatic retry counts and
fallback provenance were not exposed in the UI. Repeat with a fresh prompt
after the frame and plate findings are addressed. Both live themes still
need acceptable artwork.
