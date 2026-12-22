# UI Revision v2

**Status:** proposed

On Dec 21, 2026 the owner chose Workbench in the pane layout study and
directed the plan and all its slices to merge on green. Build records the
slice pick after this plan merges.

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

## Proposed design and integration

Decision 1 changes [D3](../design/README.md#design-references) only in the
editable scene. Keep project identity in the header, the existing viewport,
selection, resizing, history and comparison behavior, and the expanded
plan before layers exist. Leave Home, concept review, build progress and
other workspace callers intact. Implement the expandable Chat entry part
of D24. History grouping, selective revert and branching remain separate.
The interaction details and thresholds below are proposals.

Before implementation, fetch `master` and check the merged editor and
comparison paths against [workspace](workspace.md) slices 1, 13, 16 and 20
and [prompted redesign](prompted-redesign.md) slices 4a, 5 and 7. Check
active work and open PRs again. Let overlapping editor or test changes
land first and recheck their contracts. Leave workspace/21a and workspace/22
with their owners, including artist acceptance. Preserve the gates on
prompted-redesign/4 and prompted-redesign/6.

Slices 1 and 2 can start together. Slice 3 uses both. Slice 4 can proceed
alongside 3 once 1 lands. Slice 5 connects navigation and verifies the whole
journey. Keep the scene controller, project session and Chat history as the
sources of truth. Derive display state in the editor. Clear it with the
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

## Slices

### Slice 1: Make room for the scene

- **Status:** proposed
- **Merge:** on green
- **Depends on:** workspace/16, workspace/20

Mockup: [A · Workbench, Dec 21 pane study](mockups/ui-revision-v2/1.html)

**Outcome** The editable scene uses Decision 1 at desktop and narrow widths.

**Changes for members** Chat has its own column. Layers and selection
controls share the Inspector. Either side can shrink to a labeled rail.

Own the scene layout in `Workspace.tsx`, `scene/SceneEditor.tsx` and scoped
styles under `apps/editor`. Reuse Ember controls, warm charcoal surfaces,
orange emphasis, distinct warnings, 13 px body type and 32 px controls.
Keep artwork dominant, with aligned labels and clear hover, focus, selected,
disabled and error states. Retain the layer tree, flags, locks, toolbar,
account and save status. Collapse Layers and Placement independently.
Provide separate scrolling bodies and fixed header and footer slots for
Chat and Inspector, plus a Scene action slot when Inspector is hidden.

Start with both sides visible where they fit. Below about 1,100 px show
at most one at a time. Clamp widths to protect the canvas, restore preferred
widths on expansion and keep both sides closable. Retain mounted content,
drafts, selection, scroll and canvas state. Use named toggles with expanded
state and keyboard and pointer separators. Move focus out of hidden content
to its visible control and keep hidden controls out of the tab order.

**Verify** Exercise the scene at all five sizes and rerun workspace tests.
Check no page overflow or clipped
tools, a usable canvas at least 300 px wide, more canvas width after closing
each open side and more usable Inspector space after folding Layers. Resize
by drag and keys, switch narrow panes and return to desktop. Check editing,
undo, History, conflict recovery and unaffected pre-scene screens.

### Slice 2: Reconstruct a long conversation from project data

- **Status:** proposed
- **Merge:** on green
- **Depends on:** workspace/13, prompted-redesign/5, prompted-redesign/7

**Outcome** A tested editor projection joins paged events with saved
comparisons without losing earlier prompts or repeating warnings.

Own a pure editor module and synthetic fixture with unit tests. Use
[ChatPage and JobSnapshot](../../libs/contracts/jobs.ts) and the scene.
Keep raw pages, cursors and both job openings intact. Order loaded entries
by sequence, allowing gaps. Key ordinary prompts by entry and comparisons
by action ID, using the earliest loaded opening and receipt member order.
Join activity and warnings by job, deduplicating the same issue across
history and snapshot. Show receipts missing their opening in a labeled
earlier comparisons group until paging places them in order. Preserve
identity when they move. Never infer identity from prompt text.

Model 66 logical entries before visual folding, including four comparison
prompts, their activity, about 40 routine updates and two ordinary issues.
Start with Redesign loaded and page back to Build and Concept. Count each
pair once and treat its warning as method detail. Use the following story.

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

**Verify** Assert the 66 entries after paging, four distinct comparison
keys, seven methods, one method warning and one blocked method. Cover a
pair split across pages, missing openings, repeated prompt text, out-of-order
completion, updated snapshots and a later variant replacing an applied one.
Check the live label against the target's active variant even when unselected.

### Slice 3: Find and inspect prompts in Chat

- **Status:** proposed
- **Merge:** on green
- **Depends on:** Slice 1, Slice 2

**Outcome** The full-height Chat from 1 displays the chronological groups
from 2 with stable paging and reachable controls.

**Changes for members** Find, filters and an attention strip lead directly
to earlier work. The composer stays at the bottom while messages scroll.

Own the Chat side of `live/LiveScene.tsx`, its components and styles, and
the shared history integration in `home/Jobs.tsx` and `home/Review.tsx`.
Keep one project history reader including reconnect gap repair, Earlier
messages, errors and retry. Keep non-comparison controls and issue links.
Render each comparison job's controls once, inside its method. Keep the
selected prop's draft, Generate variant and eligible local trial actions
with limits visible before submission. Hide the composer during review.

Use collapsible phases, one expandable entry per prompt and compact
comparison summaries with target, prompt, result and warning counts.
Fold runs of at least three routine summaries or actions. Keep prompts,
issues, milestones and actionable states discoverable. One expansion
shows both methods for a pair. Keep new submissions and the selected
prop's warning visible on reopen, respecting subsequent manual collapse.
Render each warning in one stable node with its method. Keep that ID
available to Compare and Apply through folds, filters and pane collapse.
Attention links identify the method and severity without repeating prose.

Pin attention and Find above the scroller. Search loaded text and all
comparison receipts, label the limit and offer Earlier messages without
losing the query. Support All, Prompts, Comparisons and Issues. Reveal and
focus matches inside folds, including activity. Preserve the first visible
entry and offset through prepends, updates and collapse. Follow new entries
only at the bottom. Back to latest clears obstructing filters and returns
to the newest entry. Keep keyboard navigation and visible focus throughout.

**Verify** Mount Chat with the fixture. Find “oxblood” without scrolling, reveal its
methods in one activation and find “moodier” only after paging. Check
empty results, retry, repeated paging, new events while reading and anchor
restoration. Run home, live, material and redesign browser coverage. Keep
the separate [Left lantern reload test](../../tests/browser/redesign.spec.ts)
through the real API and synthetic provider. Append 50 later entries, prove
the warning is outside the latest page, reload and select Left lantern.
Before and after Earlier messages assert one prompt and one warning, only
on Kontext, with the exact accessible Apply description and no issue retry.

### Slice 4: Keep the review decision in view

- **Status:** proposed
- **Merge:** on green
- **Depends on:** Slice 1, prompted-redesign/5, prompted-redesign/7

**Outcome** The Inspector and Scene slots from 1 keep the active comparison
and its actions visible during inspection.

**Changes for members** Scene labels distinguish current artwork from an
unapplied preview. Method details open on demand. Apply and Keep original
stay within reach even with the Inspector closed.

Own the inspection side of `live/LiveScene.tsx`, its extracted controls and
scene comparison presentation. Preserve the existing warning ID contract.
Name the target, Original, method and preview state on the canvas. Distinguish
ready, viewing, saved, blocked and in-scene artwork, including a saved
Original behind an applied result. Keep the saved comparison picker.
Show workflow, job and state in Method details. Omit unavailable seeds,
elapsed time and unverified crop data. Use existing authorized artwork for
thumbnails where available and labeled placeholders otherwise.

Pin Zoom, Isolated/In scene, Apply with the method name and Keep original
outside Inspector scrolling. Move this single action set to Scene when the
Inspector closes. Preserve zoom, split, mode and reviewed target across
method switches, details, resize and collapse. Keep a visible way back to
the current scene. Escape dismisses the innermost control first and leaves
review without applying when unhandled. Restore focus to the invoking
control or a visible fallback.

**Verify** In redesign and material tests change zoom, split and mode, switch
methods, collapse both sides and reopen at wide and narrow widths. Assert
unchanged values and in-viewport actions after scrolling. Verify no write on
preview, arrival or Keep. Preserve stale response rejection, revision,
selection, Original and lock checks, explicit Restore Original before a
sibling, uncertain submission recovery, undo and reopen. Exercise a blocked
sibling and single material result without changing retry or trial policies.

### Slice 5: Connect Chat, Layers and the active review

- **Status:** proposed
- **Merge:** on green
- **Depends on:** Slice 3, Slice 4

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
Record wide and narrow views and a short reproducible demo walkthrough.
Keep the Left lantern API regression with 50 later entries independent
of the staged story.

## Considered and set aside

Stage gave the widest study canvas during comparison, but a review tray
changes where artists make decisions. Threads splits the conversation
and needs subject identity absent from many events. Either direction or
another material departure requires separate owner direction. Defer
project-wide search and new metadata until supported by the data model.
