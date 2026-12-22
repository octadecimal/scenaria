# Prompted redesign

**Status:** active

Slices 1 through 3, including 2a, have merged. On 21 December 2026 the
owner requested a local editor comparison (Decision 7). Artist verdicts,
production defaults, hosted access and deployment remain separate.

[Planning index](../plans.md)

**Goal** An artist can select one prop, prompt a visible change to its
surface and compare the result in place. The prop keeps its shape and
placement, the rest of the scene stays intact and both versions survive
reopening ([D41](../design/README.md#first-milestone)).

## Why

The [live material and pattern checks](../journey-verification.md#supplemental-material-and-pattern-redesigns--20-december-2026)
kept the anchor and changed zero pixels outside the two footprints. Both
missed the requested look, even in the generated RGB. The assisted
[Aurora Palace studies](../design/README.md#studies-46--aurora-palace)
needed manual fitting. In Study 6 much of the gown stayed blue at two
denoise settings. Direct recoloring worked.

For a masked prop, [flux-variant/v4](../../libs/provider/workflows.ts) puts
the registered cutout on flat gray and resizes it to 768 pixels on the long
side. Image-to-image sampling uses guidance 4, denoise 0.74 and 20 steps.
One latent carries both shape and color. Across five denoise settings in
three scenes, 0.55–0.90 held too much of the old look. At 1.00 the text
took effect but registered overlap fell to 0.762 and 0.758 on the two
props. A [fresh BiRefNet matte and support recovery](../../libs/provider/layers.ts)
can still lose a base visible in the RGB.

**Local feasibility, 20–21 December 2026.** These were scripted trials
outside the worker and editor. Engineering judged appearance by eye before
matting. Prop geometry required silhouette intersection over union of at
least 0.90 against the prior mask in the same crop, without fitting, and
contact within two pixels. For the figure, the trial used the study matte
and Study 4's centered and scaled overlap of at least 85.5% instead.

| Subject and change | Structure control | Kontext |
| --- | --- | --- |
| Temple of the Sun statue, material | 0.945, contact −2, pass with a changed plinth color. 0.964, missed surface detail. | Partial change. Matte lost the plinth, 0.710 and 0.529. |
| Owner-supplied Beach theme, pattern | 0.943 and 0.959. Pattern too weak both times. Lost a small detail and contact moved +3 once. | 0.986 and 0.985, contact unchanged. Both passed, second pattern softer. |
| Aurora Palace figure, garment color | 95.3% with partial change, then 80.1% and both checks failed. | Blue share fell from 68.7% to 4.7% on the first run. Pose changed, 71.5% and 76.6%. |
| Held-out bird statue, material | 0.964, pass. Right look again but matte lost the pedestal, 0.735. | 0.982 and 0.981, contact unchanged. Both missed the material. |
| Held-out leaf, color | 0.978 and 0.973, contact unchanged. Both passed with a flatter style. | Right colors, larger outline, 0.490 and 0.647. |

Structure control passed both checks on 4 of 10 runs (14–33 seconds each).
Reusing the bird mask would bring that to 5. Kontext passed 2 of 10
(38–66 seconds each). Between them four subjects had a passing example.
Only the first Beach Kontext result has artist acceptance.

Each subject had two runs per method. For Temple and Aurora, Kontext
changed wording on the same seed. The control trial used one untuned set
of edge thresholds, strength and duration. Its summary reports 9 of 10 raw
overlaps at or above 0.94. The table mixes registered prop scores with
normalized figure scores, so use the individual results for comparison.

**Proposed treatment of the findings**

- **R1 and R2. Adopt for comparison.** Start with structure control for
  material and broad color changes. It held outlines across subject types
  but redrew interiors and suppressed new patterns. Include Kontext for
  patterns on rigid props, where it preserved detail. It redrew the leaf
  and figure.
- **R3. Defer automatic mask reuse.** Test it on the same RGB. The prior
  mask recovered two kinds of lost support but also kept edge defects and
  would clip the enlarged leaf. Low matte overlap can itself be the symptom
  of lost support. A copied mask always scores perfect overlap with itself.
  Require independent evidence of matching RGB boundaries before proposing
  a reuse rule. Keep fresh matting for changed or uncertain shapes.
- **R4. Adopt multiple candidates provisionally.** The two methods missed
  different details. Let the artist compare and choose, subject to the
  cost and routing decision below.
- **R5. Adopt [direct color](../../libs/refinements/color.ts)** for precise
  whole-prop changes. It preserves coverage and works offline. It cannot
  isolate a garment inside a figure.
- **R6. Adopt a matched comparison first.** The scripts did not exercise
  saved registration, dispatch or application. The first milestone is the
  comparison and separate owner verdict in Slice 3.
- **R7. Defer structural changes.** Neither method established reliable
  additions or reorientation. Leave those requests on the existing design
  path and outside the claims for surface changes.

## Decisions

1. **Direction** (20 Dec 2026). The owner requested a plan for structure
   control on materials and a second candidate from Kontext for patterns
   on rigid props. The production default remains undecided.
2. **Artist acceptance** (20 Dec 2026). The owner accepted the first Beach
   pattern result from Kontext by eye. This covers that image alone.
3. **Installation** (20 Dec 2026). The owner authorized one trial install
   on Desktop. Shakker-Labs FLUX.1-dev ControlNet Union Pro 2.0 is installed.
   It is ungated and in the FLUX.1 dev non-commercial license family.
   No other installation is authorized.
4. **Repository rules** ([AGENTS.md](../../AGENTS.md), standing on 20 Dec 2026).
   Compare methods on the same scenes with the same criteria, record inputs,
   manual steps, results and trade-offs here and separate engineering checks
   from artist acceptance. Update the design decision and rationale before
   changing a default. Avoid compatibility shims, use synthetic CI fixtures
   and keep private art and prompts out of tracked files.
5. **Kontext comparison configuration** ([#105](https://github.com/octadecimal/scenerra/pull/105)).
   Use the trial checkpoint's CLIP and VAE outputs with the separate Kontext
   UNET and the registered 768-pixel long side. Record the omission of
   `FluxKontextImageScale` when comparing results with the earlier trial.
6. **Trial dispatch** ([#107](https://github.com/octadecimal/scenerra/pull/107)).
   Require separate trusted local opt-in in the API and worker. Provider
   availability and restored jobs do not grant dispatch permission. Block
   unauthorized work before readiness probes or uploads.
7. **Local comparison** (21 Dec 2026). The owner asked for one prompt
   to run Structure Control and Kontext together so the artist can compare
   them in the editor and choose what to keep. This settles the pair for
   the experiment. It grants no image verdict or default change.

## Slices

**Proposed sequence.** After this amendment merges, 4a can start on the
strength of Decision 7. Its saved pair feeds 5 after mockup approval.
Neither needs a class verdict. Independently, 4 still awaits the evidence,
owner verdicts and figure decision for production. Only 6 could change
local defaults, under separate approval.

Use dedicated synthetic fixtures for this plan. Leave the journey provider
and wire doubles, [journey report](../journey-verification.md) and both
full artist runs with `workspace/22`. No slice needs that work or the
`workspace/21a` rehearsal to start. The existing refinement and editor
paths are available. Keep D15 plate-first assembly unchanged.

### Slice 1: Two versioned provider workflows

- **Status:** merged in #105
- **Merge:** on green

Added `flux-control/v1` and `flux-kontext/v1` for explicit local provider
tests. Both use the registered v4 guide, prompt suffix, BiRefNet matte,
support recovery and linked effects. Desktop discovery and synthetic
checks verified the dependencies and graph contracts.

Rules:

- Keep `flux-variant/v4` as the default. Enable the two new families only
  in trusted local tests and keep upgrades within the recorded family.
- For the matched comparison, keep the trial checkpoint's CLIP and VAE
  outputs with the separate Kontext UNET and use the registered 768-pixel
  long side without `FluxKontextImageScale`. Report this sizing difference
  when interpreting trial results.
- Check each method's menus and files at both probes. Missing dependencies
  block before upload, transient outages wait and uncertain submissions
  stay interrupted.

### Slice 2: A repeatable baseline through Scenerra

- **Status:** merged in #106
- **Merge:** on green

A [synthetic baseline](../../tests/redesign-preview.ts) exercises v4 through
Scenerra and keeps the same worker seed on retries. The [browser checks](../../tests/browser/redesign.spec.ts)
cover generated appearance, segmentation, placement, lighting, isolated
changes and persisted variants.

Rules:

- Bind each comparison job's seed in the trusted worker harness. Confirm it
  in the dispatched operation and saved layer evidence.
- Score the finished mask at alpha 128 in the registered crop. Require raw
  IoU of at least 0.90 and contact within two pixels for props. For the
  figure, use centered, uniformly scaled overlap of at least 85.5%.
  Treat pre-recovery coverage and prior-mask composites as diagnostics
  alongside the same generated RGB.
- Check the world anchor, visible contact, shadow, glow and appearance
  independently. Require zero changes outside both variants' combined
  prop-and-effects footprints.

### Slice 2a: Bind and validate the candidate methods

- **Status:** merged in #107
- **Merge:** on green
- **Depends on:** Slice 1, Slice 2

The [synthetic harness](../../tests/redesign-preview.ts) runs all three
design families on the registered prop, including prompts that normally
select direct color. The worker and recovery checks validate the saved
inputs and the returned evidence.

Rules:

- Require separate trusted local opt-in in the API and worker for trial
  designs. Provider availability and restored jobs never grant permission.
  Reject unauthorized work before readiness probes or uploads.
- Bind each test job's workflow, model, processing, seed and reference at
  submission. Keep the seed on dispatch retries. Repeat the original mask
  and workflow unless explicitly upgrading within the same family.
- Reject inconsistent model, render, settings, processing, seed or mask
  evidence before publication. Only `flux-variant` can fall back to v2
  for unmasked references.

### Slice 3: Same-scene comparison and artist verdict

- **Status:** merged in #108
- **Merge:** on green
- **Depends on:** Slice 2a

The private Desktop comparison ran 30 original and 12 corrective jobs through Scenerra. The matched engineering set kept 18 original rows and used the separately verified 12-run block for the two held-out props. Artist verdicts were pending on 2026-12-21.

Rules:

- Count an engineering pass only when the requested appearance is visible in the generated RGB, the finished cutout passes geometry and the rendered placement and isolation checks pass.
- Review each candidate with the original in place and isolated. Keep the accepted earlier Beach image separate from the verdict on these candidates.
- Keep the current routing. Every class still awaits the required artist verdicts. Pattern and broad colour also need a matched second held-out prop. The figure had no joint pass.

**Protocol.** The four props came from isolated copies of the built scenes. The copies restored the archived placement and enabled one hidden target per scene for inspection. The figure used study RGB and its archived matte in a separate test scene with a fixed placement. Each subject kept its registered crop, mask, pivot and linked effects across methods. Scenerra submitted, finished, published and applied candidates through the trusted local path. No hand fitting was used.

**Denominators.** The original schedule remains 30 slots. A scratch instruction-mapping error invalidated all 12 original held-out slots for appearance comparison. Those jobs ran and their records were preserved. The separate corrective schedule reused the subjects, registered inputs, settings and seeds, with only the exact archived instructions corrected. The worker inputs were checked against the independent archive before dispatch. All 12 corrective guides matched the original input bytes. The matched results below use 18 original and 12 corrective slots. 30 original and 12 corrective engine attempts were recorded. All 42 jobs published on their first attempt.

| Subject | Change class | Registered crop (px) | Model render (px) | Seeds | Evidence block |
| --- | --- | --- | --- | --- | --- |
| Temple statue | Material | 296 × 224 | 768 × 576 | 2330076993, 2330076994 | Original |
| Held-out bird statue | Material | 198 × 308 | 496 × 768 | 2026122201, 2026122202 | Corrective |
| Beach prop | Pattern | 185 × 220 | 640 × 768 | 3604809424, 3604809425 | Original |
| Held-out leaf | Broad colour | 268 × 255 | 768 × 736 | 2026122201, 2026122202 | Corrective |
| Aurora figure | Garment colour | 512 × 768 | 512 × 768 | 513203, 513204 | Original |

All graphs used 20 steps, CFG 1, Euler with the simple scheduler, a 768-pixel long side and the product BiRefNet matte and support recovery. The historical figure control trial used a different step count, guidance and matte.

| Workflow | Guidance | Denoise | Conditioning |
| --- | ---: | ---: | --- |
| `flux-variant/v4` | 4 | 0.74 | Registered colour guide |
| `flux-control/v1` | 4 | 1.00 | Canny 0.1/0.3, strength 0.7, steps 0–80% |
| `flux-kontext/v1` | 2.5 | 1.00 | Separate Kontext UNET with trial checkpoint CLIP and VAE. No graph resize node |

**Combined engineering gates.** A rigid prop or leaf needed registered IoU ≥ 0.90 and contact within ±2 px at alpha 128. The figure needed normalized IoU ≥ 0.855. Raw RGB appearance was assessed separately before using the finished coverage to inspect lost detail. The world anchor, visible contact anchor, linked effects and layouts held for every matched candidate. There were zero changed pixels outside the combined prop-and-effects footprint in each rendered comparison. Rendered artwork bounds shifted 0 to +1 px at the bottom edge as silhouettes changed within that footprint.

| Change class | Variant | Control | Kontext |
| --- | ---: | ---: | ---: |
| Material | 0/4 | 2/4 | 0/4 |
| Pattern | 0/2 | 0/2 | 2/2 |
| Broad colour | 0/2 | 2/2 | 0/2 |
| Garment colour | 0/2 | 0/2 | 0/2 |
| **Total** | 0/10 | 4/10 | 2/10 |

**Per-run results.** Crop Δ and render Δ are signed bottom-edge changes in registered and scene pixels, respectively. Normalized IoU applies only to the figure. Time is elapsed seconds for the local generation and publication turn. Every verdict is pending as of 2026-12-21.

| Subject | Method | Seed | RGB appearance | Crop IoU | Normalized IoU | Crop Δ | Render Δ | Geometry | Attempts | Seconds | Artist |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- |
| Temple statue | Variant | 2330076993 | Miss | 0.963 | — | 0 | 0 | Pass | 1 | 15.8 | Pending |
| Temple statue | Variant | 2330076994 | Miss | 0.975 | — | -1 | 0 | Pass | 1 | 13.9 | Pending |
| Temple statue | Control | 2330076993 | Pass | 0.945 | — | -2 | 0 | Pass | 1 | 22.8 | Pending |
| Temple statue | Control | 2330076994 | Miss | 0.964 | — | -1 | 0 | Pass | 1 | 20.3 | Pending |
| Temple statue | Kontext | 2330076993 | Miss | 0.526 | — | -38 | 0 | Fail | 1 | 18.2 | Pending |
| Temple statue | Kontext | 2330076994 | Miss | 0.527 | — | -38 | 0 | Fail | 1 | 17.1 | Pending |
| Held-out bird statue | Variant | 2026122201 | Miss | 0.807 | — | +5 | 0 | Fail | 1 | 21.9 | Pending |
| Held-out bird statue | Variant | 2026122202 | Miss | 0.964 | — | 0 | 0 | Pass | 1 | 14.9 | Pending |
| Held-out bird statue | Control | 2026122201 | Pass | 0.964 | — | -2 | 0 | Pass | 1 | 28.8 | Pending |
| Held-out bird statue | Control | 2026122202 | Pass | 0.735 | — | -1 | 0 | Fail | 1 | 19.1 | Pending |
| Held-out bird statue | Kontext | 2026122201 | Miss | 0.926 | — | 0 | +1 | Pass | 1 | 25.1 | Pending |
| Held-out bird statue | Kontext | 2026122202 | Miss | 0.951 | — | -1 | 0 | Pass | 1 | 16.3 | Pending |
| Beach prop | Variant | 3604809424 | Miss | 0.918 | — | -3 | 0 | Fail | 1 | 48.3 | Pending |
| Beach prop | Variant | 3604809425 | Miss | 0.955 | — | 0 | 0 | Pass | 1 | 18.6 | Pending |
| Beach prop | Control | 3604809424 | Miss | 0.943 | — | +3 | 0 | Fail | 1 | 51.7 | Pending |
| Beach prop | Control | 3604809425 | Miss | 0.959 | — | 0 | 0 | Pass | 1 | 26.6 | Pending |
| Beach prop | Kontext | 3604809424 | Pass | 0.984 | — | -1 | 0 | Pass | 1 | 29.5 | Pending |
| Beach prop | Kontext | 3604809425 | Pass | 0.985 | — | -1 | 0 | Pass | 1 | 19.8 | Pending |
| Held-out leaf | Variant | 2026122201 | Miss | 0.894 | — | +15 | 0 | Fail | 1 | 20.1 | Pending |
| Held-out leaf | Variant | 2026122202 | Miss | 0.895 | — | +8 | 0 | Fail | 1 | 23.7 | Pending |
| Held-out leaf | Control | 2026122201 | Pass | 0.978 | — | 0 | 0 | Pass | 1 | 27.7 | Pending |
| Held-out leaf | Control | 2026122202 | Pass | 0.973 | — | 0 | 0 | Pass | 1 | 23.1 | Pending |
| Held-out leaf | Kontext | 2026122201 | Pass | 0.720 | — | -3 | 0 | Fail | 1 | 23.2 | Pending |
| Held-out leaf | Kontext | 2026122202 | Pass | 0.673 | — | +1 | 0 | Fail | 1 | 26.2 | Pending |
| Aurora figure | Variant | 513203 | Miss | 0.810 | 0.718 | +3 | 0 | Fail | 1 | 22.1 | Pending |
| Aurora figure | Variant | 513204 | Miss | 0.781 | 0.626 | -15 | 0 | Fail | 1 | 13.0 | Pending |
| Aurora figure | Control | 513203 | Miss | 0.961 | 0.946 | +1 | 0 | Pass | 1 | 23.7 | Pending |
| Aurora figure | Control | 513204 | Miss | 0.900 | 0.780 | +4 | 0 | Fail | 1 | 18.9 | Pending |
| Aurora figure | Kontext | 513203 | Miss | 0.976 | 0.963 | 0 | 0 | Pass | 1 | 18.4 | Pending |
| Aurora figure | Kontext | 513204 | Pass | 0.557 | 0.747 | -12 | 0 | Fail | 1 | 15.9 | Pending |

**Trade-offs.**

- **Temple statue.** Variant kept the dark surface. Control produced ivory with visible grey lines on the first seed and made the plinth paler. The second seed put the veining mainly on the plinth. Kontext produced ivory with little distinct body veining and lost both plinths during matting.
- **Held-out bird statue.** Control produced dark oxidized bronze with green patina on both seeds. The second fresh matte broke up the sandstone pedestal. Variant gave a cool sheen and weak patina. Kontext spread green over the body and left a gap in the pedestal on its first seed despite passing the numerical geometry gate.
- **Beach prop.** Variant kept the red skin and Control produced a blush. Both lost the small leaf in the RGB. Reusing the mask cut a leaf shape from the backdrop. Kontext retained the leaf and produced distinct red stripes on gold on both seeds.
- **Held-out leaf.** Control produced red-orange colour and yellow veins on both seeds, with flatter shading than the original. Variant stayed green. Kontext produced the requested colours but redrew the lobes.
- **Aurora figure.** Control retained blue in the outer cloth. Kontext held the outline on its first seed and retained blue. Its second seed turned the cloth violet but lost the shape gate.

- **Beach reproduction.** Fixed-size Kontext reproduced the gold-and-red banded appearance and retained the stem and leaf. Its first seed used wider, more solid red bands than the accepted trial. The second seed had narrower, softer bands. The earlier graph scaled a larger guide before generating a 640 × 768 image. The new graph used the registered 640 × 768 guide directly and generated at that size.
- **Same-RGB diagnostics.** The Temple plinth was visible in raw RGB. Variant support recovery restored it on both seeds. Kontext lost it on both seeds. The prior mask restored those plinths and the bird pedestal with some edge defects. It clipped lobes and exposed backdrop on the redrawn leaf. Diagnostic masks were excluded from the pass count.
- **Figure colour.** The earlier colour-share diagnostic measured 68.7% blue pixels in the study cutout and 11.4% in the second Kontext result. That run missed the normalized geometry threshold.

### Slice 4: Record the supported redesign choices

- **Status:** proposed
- **Depends on:** Slice 3
- **Gates:** The owner approves a change for specific request classes after reviewing Slice 3 and settles the figure limit.

**Outcome** The [design brief](../design/README.md) explains which surface
changes warrant a new route and why, before any production switch.

Use the comparison from 3 to update the design record.

- Add the matched results, manual interventions and limits to D10.
- Update D41 with the approved scope, rationale and exclusions (Decision 4).
  Distinguish whole-prop color, surface changes and structural requests.

**Verify** Trace each choice to the results and owner verdict. Confirm
that v4 is still the default and D15 is intact.

### Slice 4a: Submit a redesign as one action

- **Status:** in progress
- **Merge:** after testing
- **Depends on:** Slice 3

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/110 (991cfcd) on 2026-12-21.

**Outcome** One explicit local surface comparison creates two independent
jobs atomically. The artist can recover the same pair after a lost reply
or reopen. Decision 7 fixes the methods for this trial only.

**Proposed contract**

- Add one typed comparison action to the [refinement API](../../apps/api/refinements.ts).
  Accept a project-scoped action ID, revision, element, original variant,
  appearance intent and prompt. Keep method, model and seed selection
  server-side. Separate the trial capability from the single-family test
  harness so ordinary prompts retain offline `guided-color/v1` and v4.
- Require separate trusted local API and worker opt-ins (Decision 6),
  including after recovery. Reject unauthorized work before probes or
  uploads. Neither browser input nor restored data can enable the trial.
- In one transaction check ownership and trusted trial permission first.
  Look up the action ID next. Return the saved group on identical replay
  even after selection or revision changes. Reject conflicting reuse.
  Only for a new action check the current revision, selection, registered
  masked prop and explicit surface intent. Expose eligibility to the editor.
  Figures and structural edits are unsupported. The [scene schema](../../libs/contracts/scene.ts)
  does not distinguish figures. Explain the limit at the action, without
  an allowlist, figure detection or automatic prompt classification.
- Freeze the same prompt, original, source, mask, crop, registration, pivot
  and linked effects. Draw one server seed per new pair and bind it to both
  jobs. Equal seed numbers do not imply identical noise across workflows.
  Commit the group, ordered `flux-control/v1` and `flux-kontext/v1` jobs,
  distinct job and request IDs, method-specific model and processing
  evidence and one opening Chat event per job in that transaction.
- Mark each grouped job with its project-scoped group identity. On
  [restore](../../apps/hosted/links.ts) validate both directions, exactly
  two distinct members in fixed method order, matching frozen inputs and
  seed, job receipts, Chat links and per-method evidence. Reject missing,
  orphaned or inconsistent links. A grouped job cannot become standalone
  if its group is lost. Recheck bindings at dispatch and publication.
  Update storage, contracts, client, snapshots and reconnect together.
  Group Chat by action ID across pages, never by text or timing.
- Publish independently in either order. Keep per-job pause, resume,
  cancel, waiting, dispatch retries with the saved seed and acknowledged
  interrupted retries or dismissal. Reject `retryElement` and `upgradeOf`
  against grouped jobs in [job control](../../apps/api/jobs.ts) and
  refinement submissions. Suppress their recovery affordances. Leave
  ordinary jobs and D70 outside the group unchanged.
- Blocked, failed and cancelled members stay terminal. Preserve both
  receipts and any usable result. Only an explicit new comparison can
  request another pair, with fresh validation, a new action ID and a new
  paired seed. Never replace a member, resubmit on reconnect or fall back.

**Verify** Test independently with synthetic API, worker and recovery
fixtures before the launcher exists. Fail the second enqueue and prove
rollback including events. Race replays and edits, lose a reply, switch
selection and repeat. Test conflicting IDs, wrong owners, stale new
requests, missing masks or intent, spoofed methods, each absent opt-in,
restored dispatch and both blocked retry paths. Corrupt a group, member
order, Chat link, input, seed or output evidence and require rejection.
Check independent settlement and retry, distinct new groups after failure
and no duplicate dispatch. With trial enabled and disabled, assert the
same ordinary prompts still select v4 and offline direct color.

### Slice 5: Choose a redesign in place

- **Status:** in progress
- **Merge:** after testing
- **Depends on:** Slice 4a

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/112 (14a9214c8230b5362760ef0436640212cdc0d392) on 2026-12-21.

Mockup: [Compare both, revision 2](mockups/prompted-redesign/5.html)

The owner approved this mockup on 21 December 2026.

**Outcome** The local editor uses 4a's paired receipt, readiness and
saved membership for the experiment in Decision 7.

**Changes for members** Artists can ask both methods to change a prop's
surface, inspect either result against Original and keep any of the three
after reopening.

**Desktop launcher**

- Add and document `npm run trial:redesign` as a dedicated Desktop path
  for the built editor, packaged API and creative worker. Bind the editor
  and API to `127.0.0.1` with same-origin requests and normal sign-in.
  Configure the worker with an explicit loopback ComfyUI origin. Keep
  provider access out of the browser. Require independent trusted
  `--api-trial` and `--worker-trial` options, each off by default.
- Use an isolated persistent trial directory for the database and art.
  Document first-run setup with a built scene containing a registered
  masked prop and how to reopen the same workspace after shutdown.
  Keep real GPU sessions private on Desktop. Never share those previews
  or reuse operator storage. The [synthetic harness](../../tests/redesign-preview.ts)
  uses disposable data and a double. Keep it separate. Leave packaged
  hosted API, private dev and worker entry points without trial opt-ins.

**Proposed interaction**

- In [Chat](../../apps/editor/live/LiveScene.tsx), offer **Compare both**
  separately from Generate variant for registered masked props in the
  local trial. Make the action explicit surface intent. Identify both
  methods, two jobs and the figure and structure limits before submission.
  Show one prompt per group and independent progress. Leave the scene
  editable while waiting. Never select a result when it arrives.
- Let the artist inspect any ready result immediately. Use the existing
  split canvas and Inspector with Original on the left and the named
  method on the right. Preserve zoom, divider and In scene or Isolated
  view while switching methods. A late response cannot replace the
  artist's selection. Keep original exits review without an edit.
- Keep ordinary per-job controls and interruption warnings. Hide issue
  retries and workflow upgrades for grouped jobs. Explain terminal states
  and any repair needed per method. Preserve Original, the prompt, history
  and usable results even when both methods are blocked. Offer **Start a
  new comparison** after repair or recheck. Explain it runs both again
  with a fresh seed. Recheck the current selection before sending. Keep
  identical prompts in different groups distinct.
- Apply only the displayed candidate through the existing endpoint.
  Recheck ownership, locks, current revision, element and original
  variant. After edits require Compare latest placement. If another
  variant is active, restore Original explicitly and compare again before
  applying a sibling. Label the group's frozen input **Original** even
  after Apply and reopen. Preserve undo and both published candidates.

**Verify** Launch and restart against a synthetic HTTP double. Confirm
persistent scene and group recovery, loopback binding and both independent
opt-in checks. Test the packaged hosted and private dev paths cannot
enable the trial even with launcher settings present. Exercise both
arrival orders, partial and total blocking, cancellation, failure,
interruption, explicit fresh pairs, late previews, lost replies, reconnect,
competing edits, locks and undo. Check one prompt per group, Slice 2
isolation, normal offline color and v4. For hands-on review in the private
Desktop editor, submit once, switch methods, drag the divider and check
contact and effects. Keep Original, then apply one result and reopen.
Find all three, restore Original and compare the other result. Record
artist judgments separately.

### Slice 6: Route approved surface changes by default

- **Status:** proposed
- **Depends on:** Slice 4, Slice 5
- **Gates:** The owner separately authorizes a production switch for named classes and approves its routing, candidate count and recovery mockup.

**Outcome** Only classes documented in 4 can use a new local default.
Extend the verified editor flow from 5 under that decision.

**Changes for members** Qualifying requests use the approved methods and
show what will run. Other requests keep their existing behavior.

**Verify** Check the approved routes with matched scenes and criteria
from 3. Cover precise offline color, structural and unclassified v4
requests, partial and total failure, saved choices and hosted exclusion.
Obtain hands-on acceptance before merging.

## Considered and set aside

- Further plain image-to-image denoise or guidance sweeps leave shape and
  color tied together. The five settings exposed both failure modes.
- More Kontext seeds for structural changes lack supporting evidence.
  Regional edits produced a hard clipped patch.
- Lower thresholds would hide drift. Paid and hosted image APIs fall
  outside this local provider comparison.

## Risks

**Open choices and proposed defaults**

- **Production routing.** Before 6 settle how to identify supported
  classes, which methods and seeds to use, and what wait and recovery
  choices to show. Keep the explicit trial independent of those answers.
- **Duplicate or misbound work.** A lost receipt can duplicate work. In 4a
  distinguish replay from an explicit fresh pair and check both members.
  A late preview can target the wrong artwork. Bind Apply to the displayed
  job and compared revision in 5.
- **Interior changes.** Changed plinth color, flatter style and lost detail
  still await artist review. Rejection excludes that use from promotion.
  Pattern and broad color still need matched second held-out props.
- **Figure.** Before 4, decide with the owner whether to document the
  limitation or commission further tuning. Prefer documenting it and
  retaining direct color for whole props only.
- **Hosted use.** D55 connects the hosted worker to the same Desktop
  provider. Model availability grants no permission. The control and edit
  models share the base model's non-commercial license family. Keep hosted
  use disabled throughout. A future change requires separate license
  review and authorization.
- **Other findings.** In 2 and 3, block a route for unexplained movement
  against the documented pivot rules. Record expected differences for
  artist review. Defer a same-image matting comparison to follow-up if
  losses persist in 3. A flip command stays outside this plan.
