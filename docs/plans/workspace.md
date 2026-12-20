# The first editable scene

**Status:** proposed

The owner requested this plan on 20 December 2026 after reviewing the
[design brief](../design/README.md) and three workspace studies. All slices
are proposals. This plan authorizes no implementation or deployment.

[Planning index](../plans.md)

**Goal** An artist can turn a prompt into a scene, move one prop, hide the
other, correct a cutout, ask for a different version and come back tomorrow
to keep editing. Repeat the entire journey with a new theme in Scenerra.

## Why

The six assisted experiments in [D10](../design/README.md#d10--decomposition-evidence)
show why the test starts with a real prompt. The Temple painting had two rows
when three were requested. Segmentation missed both braziers. Filling behind
them changed the paving and columns. A separate study recovered hidden pixels
exactly only when given a known background. Moonlit Cove kept all 15 cells
clear after manual alignment. In Aurora Palace, a new owl silhouette could
match better while details still drifted, and an isolated gown edit could
miss its requested color.

These results support preserving source art, measuring openings and keeping
a clean background. They leave the quality of a newly generated background
and repeatability across themes open. The repository starts with design
evidence and a pinned planning command. There is no application to extend.

## Decisions

The numbers below match the owner's [design record](../design/README.md).
The dates record the choices. Scope follows D8–9 and D40–49. Long-term
directions constrain the data model without adding all their UI to this batch.

1. **D1** (19 Dec 2026) Start on Home, create from a prompt, review one concept first and adjust the breakdown before Build Scene.
2. **D2** (19 Dec 2026) Give manual edits priority, show progress and retain prompts, provenance and superseded variants.
3. **D3** (19 Dec 2026) Place Project, Hierarchy and Chat left of the canvas and Inspector right. Start the plan expanded and preserve the comparison split.
4. **D4** (19 Dec 2026) Share art between future layouts and give each layout its own placement and visibility.
5. **D5** (19 Dec 2026) Share linked art deliberately and review updates across projects.
6. **D6** (19 Dec 2026) Self-host projects and jobs. Start with ComfyUI behind a provider boundary.
7. **D7** (19 Dec 2026) Follow Studio's control proportions with the brighter Ember palette in Scenerra.
8. **D8** (19 Dec 2026) Prove the loop through real generation, approval, PixiJS editing, saving and reopening.
9. **D9** (19 Dec 2026) Test a background, frame, named runtime reels and two independent props. Accept a corrected hierarchy.

D10 records experiments. The decisions continue with rendering and editing.

11. **D11** (19 Dec 2026) Render by hierarchy and sibling order with inherited transforms, opacity and visibility.
12. **D12** (19 Dec 2026) Share parentage and allow future layout-specific ordering.
13. **D13** (19 Dec 2026) Position relative to the safe area by default.
14. **D14** (19 Dec 2026) Plan for visual authoring of responsive constraints.
15. **D15** (19 Dec 2026) Retain a clean background and combine extraction, reconstruction and reference-guided generation.
16. **D16** (19 Dec 2026) Guide mask refinement with Keep and Remove marks. Preserve the mask.
17. **D17** (19 Dec 2026) Link separate editable shadows and glow to the prop.
18. **D18** (19 Dec 2026) Select groups first, descend with double-click, ascend with Escape and select directly with Ctrl-click.
19. **D19** (19 Dec 2026) Default artwork changes to the selected instance.
20. **D20** (19 Dec 2026) Infer adjustable pivots and keep the anchor in place when switching variants.
21. **D21** (19 Dec 2026) End in the editor with a Chat summary and whole-scene or focused comparison.
22. **D22** (19 Dec 2026) Show the concept until a usable composition exists, then allow edits during refinement.
23. **D23** (19 Dec 2026) Undo manual changes independently of automatic updates.
24. **D24** (19 Dec 2026) Group prompt changes and support selective revert.
25. **D25** (19 Dec 2026) Explain overlapping restores and preserve alternatives for comparison.
26. **D26** (19 Dec 2026) Review additions to another layout before applying them by default.
27. **D27** (19 Dec 2026) Ask whether to hide or delete across layouts by default.
28. **D28** (19 Dec 2026) Try fitting a new element before rearranging existing artwork.
29. **D29** (19 Dec 2026) Support full, artwork and layout locks.
30. **D30** (19 Dec 2026) Allow one explicit manual adjustment without removing a lock.
31. **D31** (19 Dec 2026) Keep imperfect usable results editable and offer Refine or Retry on flagged elements.
32. **D32** (19 Dec 2026) Retry assembly blockers first and cosmetic flaws after a whole first pass.
33. **D33** (20 Dec 2026) Toggle the original and an exact reel preview before building.
34. **D34** (20 Dec 2026) Link chosen groups across future scenes.
35. **D35** (20 Dec 2026) Override individual shared properties locally.
36. **D36** (20 Dec 2026) Own shared components at project level.
37. **D37** (20 Dec 2026) Propose links in the related scene's build plan.
38. **D38** (20 Dec 2026) Let the engine trigger reusable overlays.
39. **D39** (20 Dec 2026) Defer dynamic text.
40. **D40** (20 Dec 2026) Finish one orientation before adding the second.
41. **D41** (20 Dec 2026) Move, resize, hide, correct and generate a new variant for a selected prop without disturbing the rest.
42. **D42** (20 Dec 2026) Finish with editable saved work. Portable export follows later.
43. **D43** (20 Dec 2026) Continue Build Scene through browser closure and API restart. Defer worker crash recovery.
44. **D44** (20 Dec 2026) Start with the desktop editor.
45. **D45** (20 Dec 2026) Support multiple projects with one editable scene each.
46. **D46** (20 Dec 2026) Reuse one provisional symbol set from concept through editing.
47. **D47** (20 Dec 2026) Test a familiar theme and a fresh prompt the owner chooses during testing.
48. **D48** (20 Dec 2026) Require both journeys entirely through Scenerra. Allow in-app guidance and retries.
49. **D49** (20 Dec 2026) Refine on the existing canvas and inspect the cutout alone and in place.
50. **D50** (20 Dec 2026) Keep repositories separate until the Studio batch finishes.
51. **D51** (20 Dec 2026) Later evolve Emotiona's Nx workspace and retain both histories.
52. **D52** (20 Dec 2026) Run the API and one TypeScript worker independently with a persistent queue.
53. **D53** (20 Dec 2026) Use NestJS for the API and keep shared logic framework independent.
54. **D54** (20 Dec 2026) Defer specialized Rust services.
55. **D55** (20 Dec 2026) Host development on the VPS with private worker access limited to Desktop ComfyUI.
56. **D56** (20 Dec 2026) Wait in the queue while ComfyUI is offline, allow cancellation and resume automatically.
57. **D57** (20 Dec 2026) Restrict each project, its art and its jobs to its owner.
58. **D58** (20 Dec 2026) Share SQLite behind repositories.
59. **D59** (20 Dec 2026) Resolve stable variant IDs to VPS files and back up privately to R2 with history intact.
60. **D60** (20 Dec 2026) Store complete versioned scene JSON separately from project, artwork and job metadata.
61. **D61** (20 Dec 2026) Start fresh manual undo and redo stacks on reopen.
62. **D62** (20 Dec 2026) Autosave, group idle manual edits and retain separate prompt and named restore points.
63. **D63** (20 Dec 2026) Give individual elements order overrides when the second layout arrives.
64. **D64** (20 Dec 2026) Use HTTP commands and SSE with persisted catch-up and no resubmission.
65. **D65** (20 Dec 2026) Validate shared TypeScript boundaries with Zod.
66. **D66** (20 Dec 2026) Use the same typed, attributed, lock-aware scene commands for artists and the art director.
67. **D67** (20 Dec 2026) Buffer loaded-scene edits in the open tab during short outages and surface conflicts.
68. **D68** (20 Dec 2026) Let the worker control execution and consult the art director at defined points.
69. **D69** (20 Dec 2026) Curate and version one tested ComfyUI workflow per supported operation.
70. **D70** (20 Dec 2026) Default to the recorded version, allow explicit upgrades and warn before switching.
71. **D71** (20 Dec 2026) Start with independent Scenerra accounts.
72. **D72** (20 Dec 2026) Provision accounts by server CLI and let artists sign in through Scenerra.
73. **D73** (20 Dec 2026) Compare the usable composition first and inspect only suspect elements while editing remains available.

## Proposed architecture

Use strict TypeScript in this repository. The React editor uses Tailwind,
shadcn/Radix, Hookstate, TanStack Router and an independent PixiJS renderer.
One local UI import path keeps a future move possible. The browser calls
only NestJS. Both processes read and write through the same repositories.
The worker alone can call a configured ComfyUI service. No release,
infrastructure change or external account access follows from this plan.

The proposed defaults below are reversible.

- Start in Landscape with a 5 × 3 example. Store an explicit grid, symbol
  arrangement and opening in scene coordinates. Let the artist correct the
  measured rectangle. Render the preview and runtime placeholder from this
  one specification. Keep the painting unchanged.
- Keep immutable inputs and results by ID. A project has a scene identity
  from creation and a current revision only after the first usable build.
  A built scene owns an ordered tree and one map of placements by layout.
  An instance selects an asset variant. Each variant retains its source,
  registration point, mask if any and generation record. The UI owns the
  viewport, pending commands, focus and selection.
- Record a command ID, expected revision, target and changed fields. Derive
  actor and owner on the server. Commit the result, revision and event in
  one transaction. A repeated request returns its prior result. Revalidate
  against current state before accepting late work. A move can coexist
  with replacement art. A competing art choice leaves a candidate only.
- Use a bounded art director for this loop. Derive an editable proposal
  from explicit grid and subject regions, analyze actual pixels and return
  typed decisions with evidence. Pass real text and images to the image
  workflows. Use explicit actions in Chat. Home sends the initial prompt,
  Explore sends variation text and a selected prop chip targets a variant
  prompt. Label the send action with its operation. Only Build Scene or
  its in-chat button can open confirmation. Never infer approval from text.
  Preserve unsupported drafts and explain the available actions.
  General conversation, subscription-backed agent harnesses and hosted
  inference remain separate open questions. Before either integration,
  check supported interfaces, eligibility, privacy and cost limits separately
  for personal and hosted use. Assume no paid API, borrowed session or
  automatic fallback. Revisit the approach if the two runs show that the
  bounded checks cannot support the artist.
- Defer phone access, the second layout, responsive constraints, generated
  symbols, Studio math and imports, export, Spine, animation, multiple scenes,
  component libraries, team UI, branches, multi-target prompt revert,
  autonomous agents and repository migration. Keep the earlier direction
  for these features in the design brief.

## Integration and verification

Start 4 and 4a together. After 4, start 1, 5, 9 and 17 in parallel.
Once both foundations land, 6, 7 and 8 can start together. Prioritize 9
and 10 for early evidence on real images. The first three IDs preserve
the approved studies.
Screen slices use synthetic inputs and callback tests independent of the
server. The API and worker can exercise real repositories before the UI is
connected. Join those paths in 15, 16 and 20, prove the full journey in 22
and exercise the packaged applications in 21a.
Only start prerequisites appear in the fields below.

Each slice owns the named modules and their tests. Keep the editor, API
and worker in separate app directories. Place shared schemas, scene logic,
rendering, persistence and provider code in separate libraries. Slice 4
owns the initial tools and shared primitives. Slice 13 publishes the wire
contracts that let UI and worker features proceed independently. Slice 22
owns the final app wiring. Keep unfinished features out of normal routes.
Coordinate changes to manifests, migration registration and CI at integration.

For each behavior start with a focused failing check. Extend the PR check
with lint, strict types, unit and integration tests, builds and applicable
browser journeys. Keep plan and offline mockup validation. Use synthetic
projects, fake providers and ephemeral storage in CI. Exercise curated
workflows separately in a trusted test environment. Check in synthetic inputs,
setup instructions and sanitized workflow definitions with explicit dependency
versions. A clean checkout must support offline tests after dependency
installation, without a study archive or prior project history. Do not expose
private art, prompts, provider endpoints or credentials to PR jobs or logs.

## Slices

### Slice 1: Ember workspace

- **Status:** in progress
- **Depends on:** Slice 4
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

Mockup: [Study 1 · workspace revision 3](mockups/workspace/1.html)

**Outcome** The desktop shell can show Home, recent projects and a scene
in the brighter Ember theme (D1, D3, D7). Only the palette was selected
from this study. Use its desktop proportions as a starting point.

Build the shared UI controls, comparison divider and workspace slots on
4's browser test host. Put Project and Hierarchy above Chat, canvas in the
center and Inspector on the right. Allow panel resizing and collapse. Use
keyboard focus, distinct error states and accessible Show and Hide hints.
Leave study controls, phone views and Export out.

**Verify** At 1280 and 1440 px, keyboard-navigate Home and the panels,
resize without losing the canvas and move the divider by pointer and keys.
Compare Ember at actual size to the reference.

### Slice 2: Concept review

- **Status:** in progress
- **Depends on:** Slice 1
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

Mockup: [Study 2 · concept review revision 2](mockups/workspace/2.html)

**Outcome** The concept screen can turn one direction into a confirmed,
editable production request (D1, D3, D9, D33, D46).

Use 1's panel slots and divider. Start with Chat open, one image and Build
Scene primary. Explore variations on demand. Keep the split across changes.
Start the Inspector plan expanded. Heading buttons toggle without persistent
icons and keep the count and Edit available. Edit names, grid, grouping and
order. Overlay labeled opening and subject rectangles on the painting. Drag
and resize them or nudge with the keyboard in source pixels. Keep the overlay
aligned through zoom. Validate required roles and keep grouped props individually
addressable. Allow other counts. Toolbar and Chat buttons confirm the same
selected ID, plan revision and dimensions. Provide a slot for exact preview.

**Verify** Feed synthetic concepts, compare, collapse, edit and regroup.
Correct a misplaced prop and opening visually. Confirm both paths yield
identical payloads, free text cannot approve, invalid openings block approval
and cancel sends nothing. Check focus and layout at both widths.

### Slice 3: Production review

- **Status:** in progress
- **Depends on:** Slice 1
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

Mockup: [Study 3 · Aurora Palace revision 1](mockups/workspace/3.html)

**Outcome** Production panels and canvas tools support review, correction
and candidate selection in context (D16, D21–22, D31, D41, D49).

Use 1's shell and divider. Present progress, individual previews, issue
flags and focused comparison. Keep the existing canvas mounted. In Refine,
show the unmasked source behind the registered prop, including missing edges.
Invert viewport, ancestor, prop and crop transforms to map Keep and Remove
strokes and brush footprints into full source pixels. Allow extending past
the original crop within the source. Provide adjustable size, undo,
clear and cancel. Offer isolated and in-scene previews, a removable target
chip, prompt input, Compare in Detail or Scene, Apply and Variants.

**Verify** Drive the screen with staged events and synthetic images. Check
marks past a clipped edge after movement, resize and zoom, both preview
modes, keyboard comparison and restoration of the original.
Cancel preserves the active image. A changed selection
cannot retarget an outstanding request.

### Slice 4: Executable contracts and test host

- **Status:** in progress
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** Contributors can build, validate and test shared TypeScript
contracts in a clean checkout (D53, D65).

Own root tooling, lockfile, app and library entry points, CI and a browser
component harness. Enable strict checks including indexed access and exact
optional properties. Define Zod schemas and inferred types for identity,
coordinates, hierarchy, layout, grid, variant references, an unbuilt scene
and a versioned built scene. Include job states, source dimensions and crop
transforms, operation inputs, approved breakdown and event envelopes. Model
shadow and glow as ordered child sprites with per-variant alpha mask IDs,
local transform, tint and opacity. Supply a five-role fixture, a nested
alternative, synthetic images and a fake operation interface. Keep domain
libraries free of UI, NestJS and database dependencies.

**Verify** Build and test in isolation, mount the fixture, round-trip both
documents and reject bad dimensions, references, duplicate IDs, cycles,
unknown versions and malformed external events.

### Slice 4a: Shared SQLite transactions

- **Status:** in progress
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** Both processes can safely compose repository writes and an
ordered event journal in one SQLite transaction (D52, D58, D64).

Own a standalone persistence library with one driver, foreign keys enabled
on every connection, WAL, bounded busy waits and a migration runner with
ordered, unique migration IDs. Use an explicit shared transaction handle
for all repositories, including journal appends keyed by project and
sequence. Keep payloads opaque here. Callers validate them using 4. Run
standalone database tests with the Node test runner on temporary files.
Use a separate test entry point until the root tooling collects it.

**Verify** Run migrations twice and from competing connections. Race
conditional writes from two processes. Roll back a simulated project,
job and event together after an injected failure. Confirm readers never
observe a partial commit or miss a committed event.

### Slice 5: Scene commands and manual undo

- **Status:** in progress
- **Depends on:** Slice 4
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** One pure scene library validates and applies edits to 4's
documents for both actors (D11, D17, D19–20, D23, D29–30, D66).

Allow one attributed `InitializeScene` command against an unbuilt identity
and current approval. Validate the whole ordered tree, grid, effects and
variant bindings. Reject attempts to replace an existing tree this way.
Implement move, resize, visibility, order, effect adjustments, pivot,
variant selection and locks. Use one sibling order, frontmost first in the
panel and reversed for rendering. Check ancestor locks. Propose a one-command
confirmation for manual override. Preserve world placement across differently
cropped variants. Derive inverse commands only for affected fields and
surface conflicts if later changes overlap.

Own pure drawing inputs for both renderers, including provisional symbol
assets, deterministic cell bounds, sprite transforms and tint. Composite
ordered sprites with source-over alpha. Register each mask to its variant.
Estimate a prop pivot from its contact edge and a frame pivot from its
opening. Save per-instance adjustments by variant. On switch, map the new
pivot to the current world anchor, retaining scale and rotation.

**Verify** Exercise nested transforms, invalid reparenting, instance-local
replacement, lock combinations and undoing a frame move after an automatic
prop update. Check adjusted pivots and grid bounds without a browser.
Reject repeated initialization and override replay. Redo preserves new art.

### Slice 6: Private projects and sign-in

- **Status:** in progress
- **Depends on:** Slice 4, Slice 4a
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** An operator can provision two accounts and each can own
multiple private projects (D45, D57–58, D71–72).

Implement account and project migrations and repositories through 4a,
CLI and NestJS session and project routes against 4's IDs. Use established
password hashing and session libraries, expiring secure cookies, origin
and request forgery checks, sign-in throttling and logout invalidation.
Create a separate scene identity with each project. Scope lookups to the
authenticated owner. Expose no public registration or arbitrary file routes.

**Verify** Apply migrations twice on a test database. Check creation,
listing, sign-in, logout, expired sessions, forged requests, duplicate
submissions and guessed IDs across accounts with no content leakage.

### Slice 7: Immutable artwork storage

- **Status:** in progress
- **Depends on:** Slice 4, Slice 4a
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** A storage adapter resolves 4's variant IDs to durable files
without embedding paths in scene data (D2, D16, D59–60, D69–70).

Own artwork metadata using 4a and file storage. Test independently with a
temporary database and project IDs. Keep original bytes, derivatives, source masks,
pivots, references, verbatim prompt, provider, model, available settings
and actual workflow version. Validate decoded type and bounds. Stage files,
verify digests and publish atomically before committing references. Handle
missing files visibly and quarantine unreferenced writes after failures.

**Verify** Reopen after moving the storage root. Test partial writes, corrupt
images, path traversal, cross-project reference injection and independent
retrieval of an older variant.

### Slice 8: Durable worker queue

- **Status:** in progress
- **Depends on:** Slice 4, Slice 4a
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** A standalone TypeScript worker processes jobs without the API
or browser (D43, D52, D56, D58, D64, D68).

Own the SQLite queue and worker runner using 4a's journal. Exercise
4's fake operations in a temporary database. Deduplicate by project and
request ID with matching payload. Atomically claim each queued job once.
Keep provider work outside transactions. Persist progress, pause at step
boundaries, resume, cancellation and terminal results. Give queued jobs
one step per turn. Persist each checkpoint and release the single worker
on pause or waiting. Allow a refinement after initial publication to run
between review steps. Recheck revision, locks and cancellation at commit.

Probe before dispatch with backoff. Offline waits consume no retries.
Only confirmed failed operations or rejected results count against limits.
Treat an uncertain dispatch or lost reply as interrupted. Stop that attempt,
reject late publication and never resubmit it automatically. Explicit retry
creates a new attempt on the same job after warning that prior work may
still run. Resume at the interrupted step with the last committed checkpoint.
Allow dismissal without losing saved work. Dismissal closes the job as
cancelled, enabling Edit plan if the scene is still unbuilt.

**Verify** Race claims and cancellations, simulate duplicate requests, a
lost provider reply and exhausted retries. Restore provider availability
with no API running. One waiting request starts, a cancelled one stays
cancelled and a late completion cannot publish. Check that a paused account
cannot starve another and interleaved review never overwrites a newer edit.

### Slice 9: Prompt to concept image

- **Status:** in progress
- **Depends on:** Slice 4
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** A provider adapter takes a new prompt and returns real concept
art plus validated provenance through 4's operation interface (D6, D69–70).

Own the ComfyUI client, availability checks and versioned workflow registry.
Map only declared inputs into an allowlisted graph. Bound time and output
size, correlate results to requests and reject unexpected sources. Never
take graphs, provider addresses or file paths from browser input. Preserve
the prompt and record any separate composition instructions. Require an
explicit choice before using a newer workflow when rerunning old work.

**Verify** Use a fake endpoint for malformed output, missing workflow,
explicit upgrade, cancellation and timeout. In a trusted test run verify a
real concept and its recorded settings from the curated graph. Keep model
files and private test output outside the repository.

### Slice 10: Layer and revision workflows

- **Status:** in progress
- **Depends on:** Slice 9
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** The adapter can prepare a clean plate, extract and refine a
mask and regenerate a prop or frame against a reference (D15–16, D41, D69–70).

Extend 9's registry with one tested graph per additional provider operation.
Use a supplied region to isolate an object, combine removal regions for the
background and retain the unmasked source and source-to-crop mappings.
Support reconstruction under the frame and both props and an alternative
reference-guided empty background when reconstruction changes the scene.
Support opening transparency, expanding a crop to include Keep marks,
mask guidance and reference plus text for a new variant. Generate a soft
contact shadow from the lower silhouette and a feathered glow mask around
the subject locally. Return registered alpha sprites with every prop variant.
Record processing versions. These are editable lighting approximations.

**Verify** Test crop boundaries, mark polarity, hole and edge detection,
version availability and unavailable capabilities. Run each graph on safe
test art. As soon as 9 is available, generate novel concepts in two distinct
styles using public test prompts, separate from the owner's acceptance theme.
Compare reconstructed and independently generated plates with both objects
removed. Inspect paving or other continuous features, ghosting, light,
opening clearance and edge quality at full size. Capture workflow versions,
seeds, attempts, failures and human judgments. If neither strategy yields
a usable plate for a theme, repair and repeat before declaring the workflow
viable. Keep independent work moving. This engineering test cannot count
as either artist run.

### Slice 11: Transactional revisions and history

- **Status:** in progress
- **Depends on:** Slice 5, Slice 6, Slice 7
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** Reopening a project restores the current scene and earlier
artwork choices (D42, D57, D60–62, D66–67).

Compose 5's validator, 6's owner guard and 7's stable references in the
scene repository and HTTP endpoints. Store complete snapshots, command
receipts and attributed changes. Validate every nested reference. Create
manual restore points after idle, distinct prompt points and named snapshots.
Expose create, list, compare and restore endpoints. Restore as a new revision
against the reviewed head using 5's validated commands. Check affected locks
and ownership and keep all newer revisions accessible. Reject changed heads
and incompatible structures without applying partial restores.

Keep granular undo in memory. Accept 4a's transaction handle for the worker.
Include scene, receipt and event in the same commit. On a stale base,
accept only provably independent edits. Return a conflict with the saved
revision otherwise.

**Verify** Reopen from disk and compare IDs, selected variants, order and
transforms. Simulate lost acknowledgments, reused IDs with different input,
concurrent edits, failed commits, foreign variant IDs and history reads
from another account. Confirm atomic rollback and no duplicate edits.
Restore an older snapshot and recover the newer variant. Test blocked
restores against locked and concurrently modified scenes.

### Slice 12: PixiJS scene and exact reels

- **Status:** in progress
- **Depends on:** Slice 5
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** A UI-independent renderer displays the same grid and art
placements in review and editing (D9, D11, D13, D17–20, D33, D46).

Render 5's evaluated transforms and order with hit testing, safe area,
clipping and registered pivots. Consume 5's sprites, provisional symbols
and cell bounds for the overlay and named runtime container. Separate
the frame from symbols. Expose scene, crop, isolated and comparison views
to the editor without importing editor state.

**Verify** Preview a 5 × 3 grid over a painting with two rows. Assert every
cell fits and measure identical bounds and symbol IDs in both views. Use
pixel fixtures for ordering, transformed hit tests, hiding a parent with
effects and exchanging differently sized variants without anchor drift.

### Slice 13: Job commands and reconnection

- **Status:** in progress
- **Depends on:** Slice 6, Slice 7, Slice 8
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** The browser can submit, monitor and cancel private work and
fetch its artwork through the API (D43, D56–57, D64–65).

Define shared HTTP and SSE schemas with examples for concept, frozen
approval, build progress, refinement and candidate selection. Include
owner-checked pause, resume, cancel, interrupted attempt dismissal and
explicit retry by job or flagged element. Validate permitted transitions.
Bind 6's access checks to 7's file reads and 8's queue. Validate job inputs
and project references. Keep worker handlers independent of NestJS.

Own the project Chat schema and persistence. Save verbatim prompts,
typed actions, issue flags, director responses and summaries with the
associated request or result in 4a's transaction. Serve paged history,
current state and a cursor, then replay later events and tail the journal over SSE.
Deduplicate events and recover gaps by fetching state again. Recheck
authorization on reconnect and end streams on lost access.

**Verify** With a fake job, close the client and restart only NestJS while
the worker runs. Reconnect during and after completion. Exercise a race at
the snapshot boundary. Verify one submission and deny a second account
job reads, control, Chat, streams, thumbnails and originals. Test pause,
resume, duplicate retry and interrupted dismissal across API restart.

### Slice 14: Persisted concept choices

- **Status:** in progress
- **Depends on:** Slice 9, Slice 13
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** A single prompt creates a project with one generated direction.
Further requests add alternatives without losing the original (D1, D33, D45).

Connect 9's operation to 13's private job lifecycle. Own the concept job,
draft breakdown and approval endpoints. Use 4a to create project, initial
job, Chat entry and event once per account and request ID. Propose an
editable opening and subject regions from image bounds and expected
composition. Mark uncertain placements for correction.
Store each direction and its draft separately. Freeze the selected concept,
grid, breakdown and references together on confirmation. Submit exactly
one Build Scene job against that snapshot when its handler is enabled.

If blocked or cancelled before initialization, allow Edit plan to copy the
frozen inputs into a new draft. Supersede the old attempt. Reconfirmation
creates a fresh snapshot and one new build. For simplicity rebuild all
layers, retaining prior results for inspection. After initialization,
retry individual elements instead of reinitializing the scene.

**Verify** Test concurrent submit, failed generation with an existing
concept, edited group nesting, stale confirmation and cross-project inputs.
With the trusted adapter, recover the same concept after disconnecting.
Use a fake build handler to inspect the frozen inputs. Inject a failure
before enqueue and confirm no orphan project. Block a build, correct its
opening, confirm twice and verify exactly one replacement job.

### Slice 15: Home to approval

- **Status:** in progress
- **Depends on:** Slice 2, Slice 12, Slice 13
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** The editor can sign in, open a recent project, submit a prompt
and review a concept through the HTTP client (D1, D33, D45–46, D64).

**Changes for members** Home shows only your projects. The exact grid can
be checked against the original before confirming the scene.

Own routing, session state, scoped subscriptions and the concept controller.
Connect 2's screen to 12's exact preview and 13's job client. Use contract
responses in browser tests until 14 is available. Save the adjusted plan
before approval. Update the grid live as the opening moves. Show pending,
failed, waiting and interrupted states. Offer explicit retry or dismissal
with 8's warning. Reopening an existing project retrieves state and Chat
without starting another request. Clear cached content and subscriptions
on account changes.

**Verify** Test sign-in failure, first prompt, reload, alternate selection,
grid correction, repeated confirmation, cancel and session expiry. Verify
a second account never sees the first account's cached items.

### Slice 16: Edits that survive reopening

- **Status:** in progress
- **Depends on:** Slice 1, Slice 11, Slice 12
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** A saved scene opens in the Ember workspace for further editing
(D17–18, D20, D23, D29–30, D41, D61–62, D67).

**Changes for members** Canvas, Hierarchy, Inspector and Chat follow the
selection together. A save indicator distinguishes pending and saved work.

Connect 1's shell to 12's hit testing and 11's revision endpoints. Own the
scene controller, handles, lock confirmations, manual undo and History.
Inject artwork lookup, session identity and automatic change notifications.
Use fixture bytes, account changes and events with real revision saves here.
Slice 20 supplies the authenticated client and live stream.
Move, resize, reorder and hide. Adjust pivots and each effect's position,
scale, opacity and color. Provide a solo view for plate inspection. Autosave,
create named snapshots and show grouped, named and prompt entries. Compare
and explain affected changes before confirming a whole restore. Reset
session undo and redo after restoring.

Buffer loaded edits in the tab during outages. Warn on navigation, disable
new generation and retry the
same IDs in order on reconnect. Stop on conflict, retain visible local
changes and show the saved state for comparison. Let the artist explicitly
discard pending changes or reapply selected edits as new validated commands
against the reviewed revision. Confirm dropped edits. Reset undo and redo
to the saved base and track reapplied edits normally. Never retry as a
different account. Defer browser-reload recovery.

**Verify** Use a saved nested fixture. Exercise click, double-click, Escape,
Ctrl-click, locks and manual undo across an automatic update. Disconnect
during a save and test lost acknowledgments and both conflict choices.
Name, compare and restore a prior state. Verify the next edit saves.
After saving, reopen with matching state and empty undo and redo stacks.

### Slice 17: Visual assessment and repair decisions

- **Status:** in progress
- **Depends on:** Slice 4
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** A bounded director analyzes actual images and returns validated
recommendations for the worker (D15, D20, D31–32, D65, D68, D73).

Own pure image analysis against 4's coordinates and synthetic image pairs.
Prefer extraction for a clean distinctive silhouette. Recommend a tighter
crop or regeneration on clipping, missing regions or merged subjects.
Check plate coverage, seams, possible residual silhouettes and frame
clearance. Compare a registered composition to its concept using edge,
region occupancy and color differences. Exclude
intentional grid replacement and known artist changes. Only inspect implicated
regions in detail after the global pass. Return category, region, evidence,
confidence and an allowed next action. The worker controls all execution.

**Verify** Inject known holes, duplicate flames, clipped edges, palette shifts
and a blocked cell. Require blocker priority, localization and no correction
for expected differences or pristine controls. Calibrate thresholds on safe
example pairs. A low-confidence or unavailable assessment must surface a
review request with Compare and Retry. Never claim a semantic match from
pixel similarity. Unknown occluded content always needs artist inspection.
Stop automatic changes if evidence is insufficient. Keep usable scenes
editable while awaiting inspection.

### Slice 18: Build Scene orchestration

- **Status:** in progress
- **Depends on:** Slice 10, Slice 11, Slice 13, Slice 17
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** A worker builds an editable first composition, reviews it and
keeps useful results when quality varies (D9, D15, D21–22, D31–32, D68, D73).

Own the build handler. Test against a frozen approval fixture. Run 10's
operations with 13's job contracts and consult 17 for extraction, placement
and repair. Preserve the plate, open frame, named reels and two independent
props with 10's shadow and glow children. Follow the approved tree.
Emit asset previews, then call 5's InitializeScene via 11 as soon as the
background covers the scene, all required roles resolve and the grid fits.
Check the current approval and active attempt, append the revision and
record progress in one 4a transaction. Composite 5's shared draw inputs
headlessly for comparison. The worker needs no browser or WebGL.

Use 8's retry accounting with two retries per operation and six per job.
Retry blockers immediately. If still blocked, preserve the concept and
completed assets. Let the artist correct the region or opening and retry
from a newly confirmed plan. Run targeted visual review after the first
usable pass. Apply only compatible corrections to the live scene. Keep
alternatives, flag unresolved flaws and summarize differences
and affected regions. Respect pause and cancellation between steps and
guard every scene publication against a cancelled or stale job.

**Verify** Test missing masks, bad geometry, retry exhaustion, cancellation
during commit, progress through API restart and editing during review.
Check the worker composite against an independent fixture. Confirm no
flattened painting stands in for a missing layer. Reject a late first
publication after a corrected approval. Run 17 on new images generated
with 10 and compare flags and misses to human inspection. Tune or disable
unreliable automated corrections before relying on them.

### Slice 19: Guided correction and prompted variants

- **Status:** in progress
- **Depends on:** Slice 10, Slice 11, Slice 13
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** A selected prop can acquire a corrected cutout and a genuinely
new prompted variant (D2, D16, D19–20, D41, D49, D70).

Own refinement jobs and candidate endpoints. Use 13's authenticated
requests and 10's operations. Bind source, mask, strokes, target instance,
prompt and workflow to a base revision. Validate full source coordinates,
including strokes outside the old crop. Reject foreign or mismatched marks.
Estimate the new registration with 5. Map a manual pivot through shared
source coordinates when possible. For regenerated art, show the inferred
pivot for adjustment. Align to the latest world anchor. Switch the prop
and registered effect masks together, preserving manual effect settings.
Keep candidate and current separate until explicit Apply through
11's commands. Preserve original, mask lineage, placement and effect links.
Warn on old workflow unavailability. Retain a superseded result without
choosing it and recheck locks on Apply.

Handle 13's flagged-element retry using the recorded inputs. Offer a new
fill or reference-guided empty background for a plate, enforce opening
clearance for a new frame and support re-extraction or regeneration for
a prop. Compare before replacing just that element.

**Verify** Correct an edge and request a different design on a fixture.
Check actual output changes inside the target, unchanged unrelated fields,
new movement during generation, conflicting art, cancellation and missing
workflow. Switch different crops after adjusting a pivot. Check world
coordinates, effect masks and offsets. Retry each role separately and
reject a frame that clips cells. Reopen and recover all three prop variants.

### Slice 20: Live production and refinement

- **Status:** in progress
- **Depends on:** Slice 3, Slice 15, Slice 16
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** Build Scene, visual review and subsequent edits share one
continuous editor session (D21–22, D31, D43, D49, D56, D64, D67).

**Changes for members** The approved concept gives way to an editable
scene during production. You can inspect a flagged area, retry it or
compare a replacement without leaving the canvas.

Own workflow navigation between 15's approval and 16's scene controller.
Bind 3's controls to production and variant requests. Supply 16 with 13's
artwork and event client and 15's session identity. Keep the concept
and available asset previews visible until the first usable revision.
Show “Waiting for ComfyUI”, pause, resume, cancel, progress and the Chat
summary. Allow Edit plan after a blocked first build. For interrupted work,
show the uncertainty warning and allow dismissal or explicit retry. Route a
flag to the applicable Refine or Retry and an individual summary entry
to a focused comparison. Preserve selection and the latest local placement
when a preview arrives. Require explicit acceptance of workflow upgrades.

**Verify** Replay delayed and out-of-order events through the editor using
synthetic responses. Test close and return, cancellation while waiting,
blocked assembly, lock during retry, correction and comparison at two zoom
levels. Restore the original and confirm only the selected prop changes.
With real private file routes and SSE, reopen a saved fixture, inspect a
plate, observe an automatic update, then switch accounts while unsaved.
Verify no pending edit or cached artwork crosses accounts.

### Slice 21: Hosted service and restore rehearsal

- **Status:** in progress
- **Depends on:** Slice 8, Slice 11
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** Operators can recover the database and artwork together and
verify service isolation before hosting (D52, D55, D58–59).

Own service definitions, configuration checks and recovery tooling. Exercise
8's independent worker and 11's persisted project with disposable data.
Describe the editor, API, worker, SQLite and artwork on one VPS, separate
systemd units, private browser access and worker-only tailnet access to the
configured ComfyUI service. Give the worker its own unprivileged service
identity. Restrict egress to the Desktop using a host rule that permits
only that identity to reach the configured service address and port.
Also limit the VPS tailnet grant to that service. Fail closed if the
policy is absent. Use Emotiona's release and Litestream practices
as references. Keep secrets outside artifacts. Back up SQLite and immutable
art separately to private R2, recording a consistent recovery point and
verifying all referenced hashes before declaring it recoverable.

**Verify** Rehearse in isolation using a private storage double. Restore to
an empty directory with jobs disabled. Check ownership via 11 and decode
both current and history-only files through the storage adapter. Fail on
a missing file. In a disposable network with a test endpoint, allow the
worker identity, deny the API identity and deny other Desktop ports to
both. Actual deployment, network changes and a live R2 restore require
separate operational authorization.

### Slice 21a: Packaged recovery check

- **Status:** in progress
- **Depends on:** Slice 21, Slice 22
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** The recovery rehearsal exercises the integrated application
artifacts with disposable data (D55, D59).

Use 21's service definitions and restore tooling with 22's built editor,
API and worker. Validate packaged paths, configured provider endpoint and
service startup against a local provider double. Keep restored jobs paused.

**Verify** Restore and sign in. Display current and history-only variants
in the browser. Deny the second account access through the real API.
Verify provider reachability from the worker unit and denial from the API
unit. Open and save with the worker and provider offline. No live host changes.

### Slice 22: Two complete creative journeys

- **Status:** in progress
- **Depends on:** Slice 14, Slice 18, Slice 19, Slice 20
- **Merge:** after testing

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/1 (2669704a30abe8053e2595dbba2151d6d4fec76e) on 2026-12-20.

**Outcome** Full-stack browser tests and two real artist runs prove the
complete creative journey (D8–9, D47–48).

Own end-to-end fixtures, the integrated acceptance checklist and test report.
Connect 14's real approval to 18's build and 19's refinement through 20.
Run browser automation with a deterministic provider in CI. Compare worker
and PixiJS output on the same synthetic scene, including pivots, effects and
all reel cells. Exercise API restart, provider offline and brief connection
loss separately. Verify opening, editing and saving while Desktop is absent.

Use a trusted test stack with the real provider for both acceptance runs.
Start with a familiar theme such as Temple of the Sun. The owner supplies
a fresh second theme at test time. For each, use only Scenerra's UI.

1. Submit a new prompt from Home. Review the actual generated concept,
   toggle the exact grid, correct the breakdown and approve Build Scene.
2. Inspect the complete background alone and then the five roles together.
   Check all cells against the frame. Move and resize one prop and hide the
   other. Inspect both revealed areas for holes, duplicates and lighting
   remnants. Confirm linked effects follow their parent.
3. Guide an extraction with Keep and Remove. Inspect both views and apply.
   Prompt the selected prop for a visible change. Compare the result, check
   the requested change by eye and switch back and forth. The anchor stays
   fixed and everything outside the edited group's old and new footprints
   stays unchanged.
4. Save, close, reopen from Home and edit again. Confirm the same artwork,
   masks, hierarchy, order, grid, placement, visibility, original and new
   variants. Confirm the prompt log, flags and completion summary survive.
   Check the two projects remain independent.

**Verify** Record pass or failure per step, relevant workflow versions,
retry counts, corrections and visible differences without publishing private
inputs. Require acceptable art and successful isolation on both themes.
A script, external repair, prepared result or artist use of ComfyUI invalidates
that run. Identify the missing capability, address it and repeat the affected
journey. A green simulation alone leaves acceptance open.

## Considered and set aside

- Extracting everything from a single painting keeps visible details close
  to the concept but invents occluded pixels. Independently generating every
  layer helps coverage but risks changing identities and composition. The
  hybrid uses a retained plate, source crops and targeted regeneration.
- A single API process would simplify local startup but stop active generation
  on restart. One database-backed worker isolates that lifetime without a
  separate queue service.
- A general agent could interpret more requests but would add unresolved
  inference, privacy and cost decisions. Test the bounded director with real
  prompts and explicit artist corrections first.

## Risks

- A plausible plate can still change architecture or light. Compare the
  exposed regions at full size with both props absent. Retry reconstruction
  or regenerate the background before accepting distracting changes.
- Pixel tests cannot establish taste or prompt fidelity. Record those judgments
  independently. Two themes demonstrate the loop, with no reliability claim
  for arbitrary themes or untested model configurations.
- A provider may lack a required workflow, model or permitted use. Report
  that capability gap and keep existing projects editable. Confirm usage
  rights before distribution. Avoid silent provider changes or paid retries.
- Keep SQLite transactions short. Watch contention, queue delays and storage
  growth. Preserve all history-referenced artwork and rehearse recovery before
  relying on backups. Automatic worker crash recovery remains out of scope.
