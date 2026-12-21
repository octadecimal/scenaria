# Prompted redesign

**Status:** proposed

The owner requested this plan on 20 December 2026 after the live redesign
checks and local generation trials. No slice, production default change or
deployment is authorized.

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

## Slices

**Proposed sequence.** Start 1 and 2 together. Join the graphs and the
baseline in 2a before running 3. After a positive verdict, 4 and 4a can
start together once their respective gates clear. Only 5 switches the
local default. A negative verdict leaves current behavior in place.

Use dedicated synthetic fixtures for this plan. Leave the journey provider
and wire doubles, [journey report](../journey-verification.md) and both
full artist runs with `workspace/22`. No slice needs that work or the
`workspace/21a` rehearsal to start. The existing refinement and editor
paths are available. Keep D15 plate-first assembly unchanged.

### Slice 1: Two versioned provider workflows

- **Status:** in progress
- **Merge:** on green

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/103 (1b0a6ea54b3da2ca991637c2538871d5781e9683) on 2026-12-21.

**Outcome** The adapter can exercise both methods locally without changing
normal workflow selection (Decisions 1 and 3).

Pin the following proposed graphs in [the registry](../../libs/provider/workflows.ts).

- Give `flux-control/v1` and `flux-kontext/v1` separate `regenerate`
  families in `selectLayerWorkflow`, each with its own latest version.
  Keep `flux-variant/v4` as the default and expose the new graphs only
  to local tests until 2a adds the worker guard.
- In `layers.ts` and `design.ts`, share v4's registered gray `designGuide`, `designPrompt` suffix,
  768-pixel long side rounded to multiples of 16, 20 Euler steps, simple
  scheduler and CFG 1. Require decoded dimensions to match the planned
  render. Keep generated RGB under alpha, BiRefNet, `recoverSupport`
  and linked effects. Record model files, processing version, settings and
  reference mask. Validate family-specific evidence in `matchesDesign`.
- For control use `CheckpointLoaderSimple` with FLUX.1 dev FP8, guidance
  4 and an empty latent at denoise 1.00. Feed Canny edges (0.1/0.3)
  through `ControlNetLoader` and `ControlNetApplyAdvanced` with
  `flux1-dev-controlnet-union-pro-2.0.safetensors`, strength 0.7,
  start 0 and end 0.8.
- For Kontext propose `UNETLoader` with
  `flux1-dev-kontext_fp8_scaled.safetensors`, `DualCLIPLoader`,
  `VAELoader` and reference conditioning at the fixed render size,
  guidance 2.5, full denoise, no regional mask or `FluxKontextImageScale`.
  Verify the loader types and pin all installed filenames before freezing
  either graph. Record any differences from the trial. Missing dependencies
  block the method. No downloads or silent substitutions.
- In [the adapter](../../libs/provider/index.ts) and
  [runner](../../apps/worker/runner.ts), preserve `missing_dependency`
  through both the initial probe and the pre-upload recheck. Check node
  menus and file inventories. A missing required node, file or a 404 on
  its discovery endpoint blocks the job. Transient outages wait. Uncertain
  submissions stay interrupted.

**Verify** Extend the [provider HTTP double](../../libs/provider/tests/endpoint.ts)
to check graph inputs, non-square output, dimensions, mask and model
evidence. Simulate a missing dependency at either probe, including removal
between probes. Assert blocked state, zero uploads and zero submissions.
Check offline recovery and unchanged v4, build and repair selection.

### Slice 2: A repeatable baseline through Scenerra

- **Status:** in progress
- **Merge:** on green

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/103 (1b0a6ea54b3da2ca991637c2538871d5781e9683) on 2026-12-21.

**Outcome** A trusted test stack reproduces a v4 redesign and measures
generation, segmentation and placement separately.

Use the real submission, queue, worker and candidate publication.

- In a private test harness, bind a fixed seed to each job in the run
  manifest. Supply it at the worker handler's input boundary on every
  attempt. Check it against `OperationInput` and saved layer evidence.
  Use a v4 design request outside the direct-color grammar. This needs
  neither a new public field nor a change to the stored refinement spec.
- Score the finished registered cutout after `recoverSupport`, which may
  restore prior coverage locally. Threshold both masks at alpha 128 in
  crop coordinates. For props use raw IoU ≥ 0.90 and
  absolute bottom-row delta ≤ 2 pixels. For the figure use only Study 4
  normalized overlap ≥ 85.5% as its geometry gate. Record the pre-recovery
  matte and whole prior mask on identical RGB as separate diagnostics.
- Check the [documented pivot rules](../../apps/api/README.md#guided-correction-and-prompted-variants)
  in [rendered coordinates](../../libs/scene/drawing.ts). A generated
  design measures its own base and carries the automatic contact offset
  from a correction. A manual pivot on the original stays there. A pivot
  set on the candidate wins. Check the expected world anchor, visible
  contact, shadow and glow separately.

**Verify** Build a seed-sensitive synthetic double with known masks and
a lost base. Exercise both sides of each threshold, a changed shape and
an unexpected shift with unchanged placement fields. Check Compare, Apply,
switching back and reopening. Require zero changed pixels outside the union
of the two prop-and-effects footprints. Verify ordinary whole-prop color
still runs locally.

### Slice 2a: Bind and validate the candidate methods

- **Status:** in progress
- **Merge:** on green
- **Depends on:** Slice 1, Slice 2

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/103 (1b0a6ea54b3da2ca991637c2538871d5781e9683) on 2026-12-21.

**Outcome** The trusted stack runs all three families on the same frozen
prop. A hosted worker cannot dispatch either trial method.

Join 1's registered workflows to 2's repeatable path before collecting evidence.

- In [refinements](../../libs/refinements/index.ts), allow an injected
  test policy at submission to select one of the three design families
  before `colorTarget`. Freeze the chosen workflow with the original
  revision, prop, source, crop, mask and prompt. Reject unregistered inputs
  for the new families in `bindDesign`. Limit its v2 fallback to the
  `flux-variant` family. Expose no graph, seed or test switch to clients.
- Update `refinementInputs`, `retryInputs`, API upgrade checks,
  [worker staging](../../apps/worker/refinements.ts) and
  [recovery validation](../../apps/hosted/refinements.ts) together.
  Preserve the recorded family and input on repeat. Upgrade only by
  explicit choice within that family (D70). Reject mismatched workflow,
  processing, model, seed or reference evidence before publication.
- Require explicit trusted local configuration in both API and worker.
  Deny the two new methods by default, including restored jobs and retries.
  Enforce the worker check before probing or uploading. Keep hosted
  entry points disabled for both even when Desktop advertises every file.

**Verify** Use synthetic jobs for all three methods, including a prompt
that would normally select direct color. Check the actual seed, mask,
evidence, replay, retry, upgrade and restore. Reject tampering. With a
ready provider double, prove a hosted submission is denied and a queued
trial job blocks without provider traffic. Ordinary hosted v4 still works.

### Slice 3: Same-scene comparison and artist verdict

- **Status:** in progress
- **Merge:** on green
- **Depends on:** Slice 2a

Picked for a build from merged Plan PR https://github.com/octadecimal/scenerra/pull/103 (1b0a6ea54b3da2ca991637c2538871d5781e9683) on 2026-12-21.

**Outcome** This plan records the matched engineering results and the
owner's separate verdict. Use the tested paths from 2a without code changes.

Run the following comparison privately on Desktop ComfyUI (RTX 4070 Ti, 12 GB).

- Use isolated copies of the built scenes for the four props, including
  the bird and leaf. Register the study figure in a private test scene.
  Verify every source, crop, mask, pivot, placement and linked effect
  before dispatch. For each subject freeze one private instruction and
  two seeds across all three methods, 30 core runs. No hand fitting.
  Use the product finish throughout. The earlier figure control trial
  used 18 steps, guidance 3.5, 512 × 768 and the study matte.
- Judge the requested appearance on unmasked RGB and check the finished
  cutout for lost detail. Apply 2's geometry and placement checks to all
  methods. Compare the diagnostic masks for missing supports, clipping,
  fringe and exposed backdrop. Never count them as extra passes.
- Keep every scheduled run in the denominator. Log attempts and failures.
  Bounded queue retries reuse the seed. Count `rejected_output` and
  exhausted memory-error retries as failures. Resolve interruptions
  explicitly. Never replace a failed seed or promote from incomplete data.
- Retain a sanitized table here with the inputs by class, crop dimensions,
  seeds, workflow settings and versions, manual steps, retries, timings,
  individual scores and trade-offs (Decision 4). Show the owner originals
  and candidates privately, isolated and in place, including bases, fine
  detail and style. Record dated accept, reject or pending per example
  separately from engineering and Decision 2.

**Verify** Reconcile runs with provenance. Require more passes on both
gates together than v4 in the same class, intact placement and isolation,
and an owner-accepted pass per covered subject. A single subject cannot
establish a class default. Before promoting a class represented once,
repeat the matched protocol on a second held-out prop for that class
(six further runs). Without that evidence, Beach remains an example only.
Record the owner's separate decision on each proposed default.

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

- **Status:** proposed
- **Depends on:** Slice 3
- **Gates:** The owner approves the supported classes, how artists identify the requested change, which candidates run and what to offer if all are blocked.

**Outcome** One action creates the approved set of candidate jobs atomically
and can be replayed or reopened without duplicating work.

Use 3's approved methods to test the contract in isolation. Keep production
routing off until 5.

- Give the [refinement API](../../apps/api/refinements.ts) one typed
  submission with a project-scoped action ID and approved intent.
  Resolve allowed methods and seeds on the server. In one transaction
  validate ownership and revision, freeze one common input and persist
  the group, ordered job IDs, per-job request IDs and seeds. Pass each
  saved seed to the worker and publish each result independently. Reject
  conflicting replay. Identical replay returns the original group even
  after a scene edit.
- Update contracts, jobs, refinement storage, client and recovery checks
  together. Preserve an opening Chat event per job as required by
  [recovery](../../apps/hosted/links.ts). Return persistent membership
  on snapshot and reconnect so the editor can show one prompt.
  Keep retries and cancellation tied to individual jobs. Preserve the
  local-only guard from 2a. Update callers and tests together. If older
  test builds need support, ask the owner before adding it (Decision 4).

**Verify** Test concurrent edits, lost replies, conflicting IDs, cross-project
denial, event replay and recovery. For pairs, fail the second enqueue and
prove rollback, then test independent settlement. Verify candidate count,
seed policy, group membership on reopen and no duplicate dispatch.

### Slice 5: Choose a redesign in place

- **Status:** proposed
- **Depends on:** Slice 4, Slice 4a
- **Gates:** The owner approves a mockup of the chosen routing, comparison, partial results and all-blocked recovery.

**Outcome** The local editor uses the approved defaults from 4 and the
grouped submission from 4a. The artist controls which result to apply.

**Changes for members** Artists can inspect alternatives in place, keep
the original and return to saved choices after reopening.

Wire the approved flow into the live editor.

- Keep eligible precise whole-prop changes on `guided-color/v1`.
  Leave structural and unclassified design requests on v4. Show the
  approved number and kind of candidates for supported surface changes.
- Show results as they arrive. Explain blocked methods individually.
  If none can run, preserve the draft and original, offer the approved
  recovery action and never silently switch. Keep the scene editable.
- Reuse Compare and Apply. Recheck locks and revision, compare again after
  edits and never auto-apply late results. Restore the original and compare
  again before applying another result bound to it.

**Verify** Use a dedicated synthetic HTTP double for the packaged worker
with workflow-specific responses and missing files. Exercise the approved
routes, both completion orders for pairs, partial and total failure,
cancellation, reconnect, offline color, competing edits, undo and reopen.
Check one visible prompt and 2's isolation rules. Confirm hosted routing
stays unchanged. Show the owner supported cases privately in the Desktop
editor for hands-on acceptance of appearance, contact and saved choices.

## Considered and set aside

- Further plain image-to-image denoise or guidance sweeps leave shape and
  color tied together. The five settings exposed both failure modes.
- More Kontext seeds for structural changes lack supporting evidence.
  Regional edits produced a hard clipped patch.
- Lower thresholds would hide drift. Paid and hosted image APIs fall
  outside this local provider comparison.

## Risks

**Open choices and proposed defaults**

- **Routing.** Before 4a, the owner chooses how to distinguish surface
  changes from structure and whether to classify automatically, offer
  both methods or let artists choose one. Prefer explicit surface intent
  and class in the editor. Keep ambiguous free text on its existing path.
  Propose one result per qualifying method, or two distinct seeds when
  just one qualifies. Show the measured wait before deciding.
- **All candidates blocked.** Before 4a, decide whether to offer a separate
  v4 submission or wait for operator repair. Prefer a new, explicit v4
  request after checking the current selection. This changes families
  and cannot use D70's same-family upgrade.
- **Interior changes.** In 3, ask the owner to judge changed plinth color,
  flatter style and lost detail. Keep these pending until reviewed.
  Rejection excludes that use from 4 and 4a.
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
