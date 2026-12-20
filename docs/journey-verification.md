# Verify the first editable scene

## Synthetic checks

With dependencies and Chromium installed, run `npm run build` and
`npm run test:browser -- tests/browser/journeys.spec.ts`. The tests create
two projects from public fixture prompts. The fixtures generate different
colors through the real concept, build, and refinement handlers. They use
temporary SQLite, isolated artwork, real HTTP and SSE, and no image service.

The browser compares the live Pixi canvas at native resolution with the
worker's CPU composite. The fixtures use integer texel scaling to keep
nearest-neighbor comparisons reproducible across renderers. The tests also
check each of the 15 cells, the clean plate, the moved and hidden props, linked
effects, correction masks, and variants. A separate test restarts only the
API during generation, makes the provider unavailable, and drops a save
response after the API commits it.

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
| Synthetic themes | Playwright full-stack browser and pixel comparisons | Both use deterministic images for the checks above. |
| Temple of the Sun rehearsal | Desktop ComfyUI through Scenerra | Concept, grid correction and build observed. The frame lost most of its rails, leaving the grid on an exposed background block. Artistic acceptance remains open. |
| Fresh owner theme | Owner supplies prompt at test time | Pending. |

The Temple concept used the configured `flux-concept/v1`. The build
uses the pinned `flux-empty/v1` and `biref-cut/v1` defaults. The frame
failure is visible even though all 15 cells can be drawn. The background
has no transparent gap, but a large smooth rectangle and a light spill
remain where the frame and opening were. The worker flagged background
differences and tight lighting crops on both props.
