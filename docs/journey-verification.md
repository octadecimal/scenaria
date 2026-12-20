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
replayed. With the synthetic provider unavailable, the same project can be
reopened, edited and saved. A whole-prop cobalt recolor finishes locally,
retains the mask, effects and placement, and leaves the scenery unchanged.
An explicit design request waits for image generation. When the browser
goes offline, an edit stays pending until reconnect. The test checks that
the edit saves and the missed candidate appears without reloading. It also
drops a save reply after SQLite commits it and verifies that retrying does
not create a second revision.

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
   candidate in Isolated and In scene views, then apply. Prompt for a design
   change such as a new pedestal shape and compare the generated candidate.
   Confirm the requested design, stable anchor and unchanged surroundings
   outside both footprints. Switch to the original and back from Artwork
   variant. In a separate comparison, request a whole-prop color change such
   as “Make this cobalt blue” and check that the color changes while the
   silhouette and contact hold. Keep both candidates available to inspect
   after reopening.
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
| Temple of the Sun baseline | Desktop ComfyUI through Scenerra | Completed the UI steps through reopen and another edit. Assembly and prompted fidelity failed the artistic check. |
| Temple of the Sun repeat | Fresh engineering prompt with the v2 defaults | Completed the UI steps. The plate and prop contact improved. Frame and prompt fidelity still failed. |
| Midnight Arctic Conservatory | Second engineering-selected theme with the v2 defaults | Completed the UI steps. Background, frame and prompt fidelity failed. |
| Fresh owner theme | Owner supplies prompt at test time | Pending. |

### Temple of the Sun baseline · 20 December 2026

| Step | Result | Observed in Scenerra |
| --- | --- | --- |
| Concept and approval | Pass | Generated one painting, toggled Exact grid, fitted the 5 × 3 opening, adjusted the frame and both prop crops, named the two guardians and approved revision 2. |
| Assembly and layout | Fail | All 15 cells drew. Most carved rails were missing and the background left a smooth rectangle and light spill where the doorway had been. Background Solo showed that both prop sites were filled. Moving and widening one guardian carried its glow with it. Hiding the other exposed continuous floor and wall without a duplicate statue. The shadow was too subtle to assess separately. Both props showed tight lighting warnings. The missing rails had no frame flag. |
| Guided and prompted variants | Guided pass, prompted fidelity fail | Marked Keep and Remove, reviewed the candidate in Isolated and In scene, and applied it. The next prompt produced a visible replacement with a gold collar, but it was muted blue-green, omitted the pedestal and shifted the apparent contact point. The inspector kept the same X, Y and scale, and the surrounding scenery looked unchanged by eye. Switched to the original and back to the prompted candidate. |
| Reopen and edit | Pass for observable scene state | Closed the tab and reopened from Home. The hierarchy, reel grid, hidden guardian, selected candidate, both other versions, refinement controls, flags, completion summary and prompt log returned. Moved the left guardian again and saw Saved. The UI did not expose a byte-level comparison of the recovered masks or isolation; the synthetic checks cover those. |

The rehearsal followed the pinned `flux-concept/v1`, `flux-empty/v1`,
`biref-cut/v1`, `guided-mask/v2` and `flux-variant/v1` workflow path.
Submitted one concept, one build, one correction and one prompted variant.
There were zero manual retries. The UI exposed manual actions and final
results. Per-layer automatic retry counts and fallback provenance remain unknown.

### Repeat rehearsals with base `e50c71e` · 20 December 2026

Both runs used the isolated Desktop stack through Scenerra's UI. Engineering
selected both fresh prompts. Owner acceptance and the owner-supplied theme
remain pending.

| Step | Temple of the Sun repeat | Midnight Arctic Conservatory |
| --- | --- | --- |
| Concept and approval | Pass. Generated a gold doorway and separate sphinxes. Used Exact grid and adjusted the opening and all three subject crops before approving revision 2. The painting itself had no distinct bottom rail. | Pass. Generated a four-sided silver frame, telescope and separate winter urn against aurora-lit glass. Used Exact grid and corrected the opening and all three crops before approving revision 2. |
| Assembly and layout | Fail. All 15 cells drew. The plate filled the prop sites without obvious duplicates and reduced the doorway artifact to faint mottling. It also changed the wall lighting and added potted plants. The extracted frame had ragged side and top edges and a missing bottom rail. The editor flagged both restored rails and the missing bottom rail. The right sphinx lost its pedestal during extraction. Moved and resized the left sphinx and hid the right. Its glow followed and the revealed floor and wall were continuous. | Fail. All 15 cells drew. Frame ornament returned on all four sides, with visible gaps and broken sections. The plate filled the prop sites and gave them a continuous floor, but replaced the aurora and glass with an interior and a large gray panel behind the reels. The editor flagged rail recovery and a smooth rectangle. Moved and resized the telescope and hid the urn. The telescope's glow followed and neither revealed prop site showed an obvious duplicate or hole. |
| Guided correction and prompted variant | Guided pass, prompted fidelity fail. Compared and applied a Keep/Remove candidate in both views. The prompted replacement was blue with a gold collar and a full pedestal, an improvement over the baseline. Its head and pedestal design changed. The visible pedestal reached the floor at a similar height and the numeric placement and scale held. The surrounding scenery looked unchanged in comparison. Switched to the original and back. | Guided pass, prompted fidelity fail. Compared and applied a Keep/Remove candidate in both views. The new telescope gained a red band, a cross brace and a hanging attachment. The entire tube did not turn red. The scale, placement and apparent floor contact held, and the surrounding scenery looked unchanged. Switched to the original and back. |
| Reopen and edit | Pass for observable state. Reopened the project from Home after closing the tab. The hidden right sphinx, grid, hierarchy, three variants, scale, flags and Chat summary returned. Saved another move and verified it again after editing the conservatory. | Pass for observable state. Reopened from Home after closing the tab. The hidden urn, grid, hierarchy, three variants, scale, flags and Chat summary returned. Saved another telescope move. The independent Temple project kept its selected replacement and placement. |

Both paths used the configured `flux-concept/v1`, `flux-empty/v2`,
`biref-cut/v2`, `guided-mask/v2` and `flux-variant/v2` defaults. Each run
submitted one concept, build, guided correction and prompt variant.

- Temple's one manual Regenerate frame retry used the pinned frame repair
  default `flux-variant/v1`. The candidate showed a thin right rail, returned
  only a partial top and still lacked a complete bottom rail. Kept the
  original frame.
- Conservatory's one manual Local fill retry used `flux-plate/v2`. It brought
  back the aurora and glass around the opening, but left broad horizontal
  streaks across the three removal regions. Kept the original plate.
- Time from submitting to observing the results in the UI, rounded up to
  roughly five seconds, was within 45 seconds for the Temple concept,
  60 for its build, 20 for its correction and 80 for its variant.
  The conservatory was within 70, 100, 55 and 80 seconds respectively.
  Its Local fill candidate was first inspected within about 155 seconds.
  These observations include queueing and inspection delay.

The repeat establishes that the revised workflow can surface the problems
and preserve projects through reopen. The generated assembly and the two
prompted replacements still need better artistic fidelity. Live visual
comparison covers what the UI exposes. The automated journey checks cover
mask bytes and changes outside the edited footprints.
