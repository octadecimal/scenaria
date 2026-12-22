# UI Revision v2

**Status:** proposed

On Dec 21, 2026 the owner chose Workbench in the pane layout study and
directed the plan and all its slices to merge on green. This explicit
instruction replaces the usual hands-on testing and approval pause for
these PRs. Build records the slice pick after this plan merges.

[Planning index](../plans.md)

**Goal** An artist can find an earlier prompt in a busy project, compare
its results on a large canvas and tell which artwork is in the saved scene
before making a change.

## Why

At `dc256eb`, [Workspace](../../apps/editor/Workspace.tsx) gives Chat the
space left under Project and Hierarchy in a 296 px column.
[LiveScene](../../apps/editor/live/LiveScene.tsx) puts job controls, the
composer, local trial and every saved comparison above the event list.
Scrolling past the same controls to find an older prompt gets harder with
every comparison. A warning can outlive the page containing its prompt.

The synthetic study exercised 66 entries and four comparisons. Workbench
kept the scene between conversation and selection details, with 756 px
of canvas at a study width of 1,524 px. Its fixed 840 px height, simulated
saves and invented metadata limit what the study proves. Check the actual
editor at shorter heights and verify persistence separately.

## Decisions

1. **A · Workbench** (owner, Dec 21, 2026). Give Chat the full left pane,
   keep Scene in the center and put Layers above contextual controls in the
   right Inspector. Let artists collapse panes and sections to reclaim room
   and reveal advanced controls on demand.
2. **Visual fidelity** (owner, Dec 21, 2026). Give each builder the
   Workbench mockup as a reference and match it as closely as possible,
   aiming for a perfect visual match.

## Workbench visual reference

Apply Decision 2 throughout. Give each builder and reviewer the local HTML
linked from their slice. Open it offline before work and again during review.
Each copy contains the same study so later slices keep their reference
when an earlier slice retires its copy. Compare the product inside
`#stage`. Exclude the study frame, guide, annotations and notes.

- Match the single 48 px app bar, brand, project name, toolbar, save status
  and panel toggles. Start with 392 px Chat and 328 px Inspector, 46 px
  pane headers, 7 px dividers with centered grips and 44 px collapsed rails
  with vertical labels, icons and context. Use a dotted 18 px canvas grid,
  centered artwork, 16 px side insets and the compact Scene status row.
- Match the Ember palette and contrast. Use canvas `#1d1a19`, chrome
  `#2a2624`, cards `#34302d`, wells `#211e1c`, raised surfaces `#443e3a`,
  text `#fffaf5` and orange `#ff8a2b`. Keep warning yellow `#ffd95e`, blocked
  pink `#ff8fa1` and preview cyan `#7fdcf0` distinct, with text and icons.
- Follow the Inter and Segoe UI font stack, 14 px type on 21 px lines,
  15 px pane titles, 13 px semibold button text, 32 px buttons and layer
  rows, 28 px compact buttons, and 18 and 14 px rounded stroke icons.
  Match spacing, radii, weight, line wrapping, shadows, 2 px focus outlines
  and the hover, pressed, disabled, expanded and selected states.
- Reproduce the attention strip, search results with highlighted matches,
  filter pills, sticky phase labels, dashed update folds, prompt bubbles,
  status chips and pinned composer. Match the 30 px thumbnail strip, 44 px
  search previews and 58 px method thumbnails. Preserve the orange live
  marker, cyan preview border, labeled split with handle, disclosures and
  pinned review controls.

For each UI slice, capture the reference stage and corresponding real
editor surface in the same browser at the same scale, fonts, stage size,
selection and interaction state. Set the actual stage width accounting
for study padding. Compare at 1,524 × 840, 1,000 × 840 and 700 × 840.
Use the additional viewport checks below to exercise flexible heights.
Compare relevant states side by side or overlaid, measuring pane bounds,
bar, headers, dividers, rails and control sizes in CSS pixels against the
reference. Cover reset, Find and expanded pair (steps 1–2), both previews
and 2× scene (3–5), details (6), collapse and restore (7–8) and return
to latest (9) across the owning slices. Repeat the complete sequence in 5.
For the data-only slice compare fixture content and states directly.

Fix avoidable differences and recapture before delivery. Include the
compared states, measurements and any remaining differences with reasons
in each PR. Allow only the study exclusions above, invented data or
metadata, and adjustments required by live behavior, accessibility or
available space. Preserve the real scene aspect ratio and controls.

## Proposed design and integration

Decision 1 changes [D3](../design/README.md#design-references) only in the
editable scene. Keep project identity in the header, the existing viewport,
selection, resizing, history and comparison behavior, and the expanded
plan before layers exist. Leave Home, concept review, build progress and
other workspace callers intact. Implement the expandable Chat entry part
of D24. History grouping, selective revert and branching remain separate.
The study's exploratory interactions and the thresholds below are proposed
implementation defaults. Merging this plan adopts them for these slices.
Only choices confirmed by the owner appear under Decisions.

Before implementation, fetch `master` and check the merged editor and
comparison paths against [workspace](workspace.md) slices 1, 13, 16 and 20
and [prompted redesign](prompted-redesign.md) slices 4a, 5 and 7. Check
active work and open PRs again. No competing redesign change was pending
at `dc256eb`. Let overlapping editor or test changes
land first and recheck their contracts. Leave workspace/21a and workspace/22
with their owners, including artist acceptance. Preserve the gates on
prompted-redesign/4 and prompted-redesign/6. Neither those choices nor
artist review blocks this work. Retain independent local API and worker
opt-ins and deny the trial paths on hosted systems.

Slices 1 and 2 can start together. Slice 3 uses both and establishes one
comparison presentation for Chat and Inspector. Slice 4 uses that shared
interface to place review controls and warnings. Slice 5 connects navigation
and verifies the whole journey. Keep the scene controller, project session
and Chat history as the sources of truth. Clear editor display state with the
project or account, including on access loss. No new service, persisted
preferences, schema changes, generation routes, job semantics or deployment.

Use focused failing tests before behavior changes and preserve existing
coverage through refactors. For each slice run the repository plan and
mockup checks, lint, typecheck, unit tests, build and affected browser
journeys. Check UI changes in a working synthetic preview. Use CI for full
browser and applicable packaged recovery checks. Share only synthetic data.

Use 1,524 × 840, 1,440 × 900, 1,280 × 720, 1,000 × 720 and 700 × 720 for
the layout and integrated checks. Keep the busy story reproducible from
the test fixture after the study retires. For browser coverage mount editor
components with fixture adapters under `tests/browser`, following the
`chat-issues.tsx` pattern. Keep those adapters out of the shipped editor.

Use Tab and Shift+Tab to reach controls, Enter or Space to toggle sections,
and Left/Right or Home/End to adjust focused separators by step or to
their limits. Expose the current value and range. Support `[` for Chat,
`]` for Inspector and `/` for Find. Never intercept typing, composition,
modified shortcuts or keys handled by a field or dialog. On collapse,
focus the surviving toggle if focus would be hidden. On return, restore
the invoking control, falling back to the relevant rail or Scene heading
if the original control is gone.

## Slices

### Slice 1: Make room for the scene

- **Status:** in progress
- **Merge:** on green
- **Depends on:** workspace/16, workspace/20

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/122 (2a477b00583eed29026299b8a46c3a4f4fd20a85) on 2026-12-21.

Mockup: [A · Workbench, Dec 21 pane study](mockups/ui-revision-v2/1.html)

**Outcome** The editable scene uses Decision 1 at desktop and narrow widths.

**Changes for members** Chat has its own column. Layers and selection
controls share the Inspector. Either side can shrink to a labeled rail.

Own the scene layout in `Workspace.tsx`, `scene/SceneEditor.tsx` and scoped
styles under `apps/editor`. Reuse Ember controls and apply Decision 2.
Update D3 in the design brief with the dated Workbench choice. Use the
study's section chevrons in the editable scene. Preserve the pre-layer
plan's heading toggles, hints and lack of a permanent disclosure icon.
Keep artwork dominant, with aligned labels and clear hover, focus, selected,
disabled and error states. Retain the layer tree, flags, locks, toolbar,
account and save status. Collapse Layers and Placement independently.
Provide separate scrolling bodies and fixed header and footer slots for
Chat and Inspector, plus a Scene action slot when Inspector is hidden.

Start with both sides visible where they fit. Below 1,100 px show at most
one at a time, capped at 360 px. Below 760 px use the study's single
overlay up to 420 px wide, hide dividers and keep a clear way to close it.
Keep toolbar actions accessible when compacted. Clamp widths to protect
the canvas, restore preferred widths on expansion and keep both sides
closable. Retain mounted content, drafts, selection, scroll and canvas
state. Use named toggles with expanded
state and keyboard and pointer separators. Move focus out of hidden content
to its visible control and keep hidden controls out of the tab order.

Own Escape in `SceneEditor`. The existing editable guard skips inspection.
Handle an unconsumed Escape before that guard, including from Zoom.
Let the innermost field, popup or dialog handle it first and honor
`defaultPrevented`. Next close a narrow overlay, then exit redesign review
via the same callback as Keep original, then move up the hierarchy only
while editable. Take one action per press. Connect the callback from
`LiveScene` here and preserve the reviewed prop and draft on exit.

**Verify** Exercise the scene at all five sizes and rerun workspace tests.
Check no page overflow or clipped tools, a usable canvas at least 300 px
wide with overlays closed, more visible canvas after closing each open
side and more usable Inspector space after folding Layers. Resize
by drag and keys, switch narrow panes and return to desktop. Test Escape
from an overlay, Zoom and Scene, including a consumed key and a subsequent
hierarchy step. Check editing,
undo, History, conflict recovery and unaffected pre-scene screens.

### Slice 2: Reconstruct a long conversation from project data

- **Status:** in progress
- **Merge:** on green
- **Depends on:** workspace/13, prompted-redesign/5, prompted-redesign/7

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/122 (2a477b00583eed29026299b8a46c3a4f4fd20a85) on 2026-12-21.

Mockup: [Workbench story and fixture states](mockups/ui-revision-v2/2.html)

**Outcome** A tested editor projection joins paged events with saved
comparisons without losing earlier prompts or repeating warnings.

Own a pure editor module and synthetic fixture with unit tests. Use
[ChatPage and JobSnapshot](../../libs/contracts/jobs.ts) and the scene.
Keep raw pages, cursors and both job openings intact. Order loaded entries
by sequence, allowing gaps. Reuse `groupComparisonPrompts` from
`libs/job-client` on the combined pages, as Home does. Key ordinary prompts
by entry and comparisons by action ID. Retain receipt member order.
Join activity and warnings by job, deduplicating the same issue across
history and snapshot. Show receipts missing their opening in a labeled
earlier comparisons group until paging places them in order. Preserve
identity when they move. Never infer identity from prompt text.

Provide one method state calculation to Chat, Inspector and Scene. Match
the target element's current variant against the receipt Original and
each completed result. Derive viewing from the reviewed action and job,
and availability from each job's state. A previously applied result can
remain saved after a different variant goes live. Report neither Original
nor a sibling as live when none matches. Keep save progress separate.

Model 66 logical entries before visual folding, including four comparison
prompts, their activity, about 40 routine updates and two ordinary issues.
Use the real `chatHistory` page rule in every fixture adapter. The story
has 70 raw rows including three extra paired openings and one
`comparisonIssue`. Return the newest 50 in sequence order, then the 20
strictly before the first returned sequence. End with a null cursor.
This puts “moodier” on the earlier page and “oxblood” on the latest.
Count each pair once and attach the warning to its method.

| Prop | Saved comparison and scene state |
| --- | --- |
| Left lantern | Oxblood paper and gold wave band. Both ready, Original live. Only Kontext warns “Tight crop. Inspect the shadow and glow at the edges.” |
| Stone urn | Weathered bronze. Structure Control alone, applied and saved. Original available. |
| Right lantern | Indigo paper. Structure Control ready, Kontext blocked. |
| Title sign | Red lacquer. Two ready results and a clipped lettering issue. |

Use contract-valid synthetic pages, receipts, jobs, scene and candidate
responses for the editor harness. Mixing trial types and four props is
fixture setup only. The study's repaired tassel and open lettering issue
have no live resolution field. Retain both as reported issues without
claiming either is resolved or counting open issues. Derive phase labels
from explicit job results, actions and receipts. Leave ambiguous activity
unclassified and in order. Keep synthetic annotations out of runtime code.

**Verify** Compare prompts, order, targets and initial, viewed and saved
states against the study per Decision 2. Assert 66 entries after paging,
four distinct comparison keys, seven methods, one method warning and one
blocked method. In a separate fixture put 49 later entries after two
adjacent job openings to split the pair across a 50-row boundary. Check
one stable group before and after paging. Also cover missing openings,
repeated prompt text, out-of-order completion, updated snapshots and a
later variant replacing an applied one.
Check the live label against the target's active variant even when unselected.

### Slice 3: Find and inspect prompts in Chat

- **Status:** in progress
- **Merge:** on green
- **Depends on:** Slice 1, Slice 2

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/122 (2a477b00583eed29026299b8a46c3a4f4fd20a85) on 2026-12-21.

Mockup: [Workbench Chat and Find](mockups/ui-revision-v2/3.html)

**Outcome** The full-height Chat from 1 displays the chronological groups
from 2 with stable paging and reachable controls.

**Changes for members** Find, filters and an attention strip lead directly
to earlier work. The composer stays at the bottom while messages scroll.

Own Chat and the shared comparison components in `live/LiveScene.tsx`,
plus history integration in `home/Jobs.tsx` and `home/Review.tsx`. Keep
selection, displayed group and review state in `LiveScene`. Feed the
projection from 2 and one Compare callback to the Chat card and saved
artwork panel. Both may show Compare through the same method component.
Keep one project history reader including reconnect gap repair, Earlier
messages, errors and retry. Keep non-comparison controls and issue links.
Render job status and pause, resume, cancel and recovery controls only
once per comparison job in Chat. Keep fresh-pair recovery on its card.
Keep the selected prop's draft, Generate variant and eligible local trial
actions with limits visible before submission. Hide the composer during
review.

Use collapsible phases, one expandable entry per prompt and compact
comparison summaries with target, prompt, result and warning counts.
Fold runs of at least three routine summaries or actions. Keep prompts,
issues, milestones and actionable states discoverable. One expansion
shows both methods for a pair. Keep new submissions and the selected
prop's warning visible on reopen, respecting subsequent manual collapse.
Own the single warning renderer. At rest, keep the text beside its Compare
button inside the method row in `Local comparison 1` or its corresponding
group. During review of that method, move the text beside Apply with the
method name. Return it on switch or exit. Retain one
`comparison-warnings-<jobId>` target for both Compare instances and the
matching Apply, even through folds, filters and pane changes. Use counts
or links elsewhere, including search hits and Method details. Never
repeat the warning text or describe the sibling with it.

Count only method warnings and blocked methods in attention. Link each
to its method. Offer an Issues filter for those methods and every loaded
ordinary report, including the tassel and lettering after paging. Preserve
ordinary Compare links, plain text fallback and latest per-layer flags.
Do not infer resolution or label historical reports as open.

Own a shared thumbnail component for both panes and Find. Draw prepared
variants from `document.artwork()` with known dimensions. For other ready
results in view, use the existing `artwork` helper with
`client.file(result.variantId)`, project path and abort signal. Downsample
to thumbnail size. Deduplicate
by variant, limit to two concurrent loads and bound the thumbnail cache.
Cancel obsolete work and release images on session end. Respect access
denial. Use labeled placeholders while loading or unavailable. Never
start a comparison or fetch all candidates and effects to populate a list.

Pin attention and Find above the scroller. Search loaded text and all
comparison receipts, label the limit and offer Earlier messages without
losing the query. Support All, Prompts, Comparisons and Issues. Reveal and
focus matches inside folds, including activity. Preserve the first visible
entry and offset through prepends, updates and collapse. Follow new entries
only at the bottom. Back to latest clears obstructing filters and returns
to the newest entry. Keep keyboard navigation and visible focus throughout.

**Verify** Mount Chat with the fixture. Compare reset and steps 1–2
against Decision 2. Find “oxblood” without scrolling, reveal its
methods in one activation and find “moodier” only after paging. Check
empty results, retry, repeated paging, new events while reading and anchor
restoration. Assert two attention items for the story even after paging.
Check request bounds with offscreen cards, failed loads and account change.
Run home, live, material and redesign browser coverage. Keep
the separate [Left lantern reload test](../../tests/browser/redesign.spec.ts)
through the real API and synthetic provider. Append 50 later entries, prove
the warning is outside the latest page, reload and select Left lantern.
Before and after Earlier messages assert one prompt and one warning, only
on Kontext. Check the exact accessible Apply description during review
and keep the assertion that there is no issue retry.

### Slice 4: Keep the review decision in view

- **Status:** in progress
- **Merge:** on green
- **Depends on:** Slice 3

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/122 (2a477b00583eed29026299b8a46c3a4f4fd20a85) on 2026-12-21.

Mockup: [Workbench review and Inspector](mockups/ui-revision-v2/4.html)

**Outcome** The Inspector and Scene slots from 1 keep the active comparison
and its actions visible during inspection.

**Changes for members** Scene labels distinguish current artwork from an
unapplied preview. Method details open on demand. Apply and Keep original
stay within reach even with the Inspector closed.

Own the inspection controls and scene comparison presentation. Consume
the shared method rows, Compare callback, thumbnails and movable warning
from 3 in the slots from 1. Use the projection from 2 throughout.
Name the target, Original, method and preview state on the canvas. Distinguish
ready, viewing, saved, blocked and in-scene artwork, including a saved
Original behind an applied result. Keep the saved comparison picker.
Show workflow, job and state in Method details. Omit unavailable seeds,
elapsed time and unverified crop data.

Pin Zoom, Isolated/In scene, Apply with the method name and Keep original
outside Inspector scrolling. Move this single action set to Scene when the
Inspector closes. Keep the active method's full warning visible beside
Apply even with Chat collapsed or filtered. When an overlay would cover
the controls, reserve an unobscured strip for them and the warning.
Preserve zoom, split, mode and reviewed target across
method switches, details, resize and collapse. Keep a visible way back to
the current scene. Use the Escape and focus handling from 1.

**Verify** Compare steps 3–8 against Decision 2. In redesign and material
tests change zoom, split and mode, switch methods, collapse both sides
and reopen at wide and narrow widths. Assert unchanged values, visible
actions and one visible Kontext warning beside Apply with its accessible
description even after scrolling or hiding Chat. Test Escape from Zoom
and the overlay without selection loss. Replace an applied result and
verify all panes agree on the live artwork. Verify no write on
preview, arrival or Keep. Preserve stale response rejection, revision,
selection, Original and lock checks, explicit Restore Original before a
sibling, uncertain submission recovery, undo and reopen. Exercise a blocked
sibling and single material result without changing retry or trial policies.
After reopening, check candidate and job IDs, the active artwork selection,
the saved Original and the ability to restore it and compare again.

### Slice 5: Connect Chat, Layers and the active review

- **Status:** in progress
- **Merge:** on green
- **Depends on:** Slice 4

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/122 (2a477b00583eed29026299b8a46c3a4f4fd20a85) on 2026-12-21.

Mockup: [Workbench integrated journey](mockups/ui-revision-v2/5.html)

**Outcome** An artist can move between the actual timeline and Inspector
from 3 and 4 without losing the comparison or their place.

**Changes for members** Show in Chat and Method details connect the same
saved comparison across panes, including when only one pane fits.

Own the cross-pane state and focus wiring in the integrated scene, the
synthetic demo entry in the test harness and its Playwright journey. Use
the action, element and job IDs for navigation. Reveal the exact saved
group and appropriate pane, expand its ancestors and focus the destination.
Keep a search jump separate from applying or changing artwork. Respect
selection and Original requirements before Compare. Restore the Chat
anchor on return. A stale or unavailable target must explain the problem
without redirecting an action to another result.

**Verify** Run the 66-entry fixture through the real editor at all five
sizes. Find the oxblood prompt, open once, inspect the Kontext warning,
compare Kontext then Structure Control against Original, open and close
details, hide and restore both panes, Keep original and return to latest.
Repeat with keyboard only. Assert stable focus, draft, anchor, split, zoom
and mode, one warning with correct accessible descriptions, and no clipped
actions or horizontal page scroll. Confirm the urn's live result, blocked
right method and two sign candidates. Check account change and reconnect.
Record the full Decision 2 comparison and a short reproducible demo
walkthrough. Verify disabled trials stay unavailable, including on hosted
paths. Confirm typing shortcuts in a prompt leaves the draft and focus intact.
Keep the Left lantern API regression with 50 later entries independent
of the staged story.

## Considered and set aside

Stage gave the widest study canvas during comparison, but a review tray
changes where artists make decisions. Threads splits the conversation
and needs subject identity absent from many events. Either direction or
another material departure requires separate owner direction. Defer
project-wide search and new metadata until supported by the data model.
