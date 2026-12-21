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

**Proposed sequence.** Start 1 and 2 together. Join them in 3. Only a
supported change proceeds to 4 and then 5. The merged refinement and editor
paths already support this work. No slice needs `workspace/22` to start.
That slice retains the [journey report](../journey-verification.md) and
both full artist runs. This comparison cannot close them. Leave D15
plate-first assembly and the packaged recovery rehearsal unchanged.

### Slice 1: Two versioned provider workflows

- **Status:** proposed

**Outcome** The local ComfyUI adapter can run both methods on a registered
prop without changing normal workflow selection (Decisions 1 and 3).

Keep graph definitions and file checks inside the adapter.

- Pin the graphs, models, nodes and local processing in `libs/provider`.
  Use FLUX.1 dev FP8, an empty latent at denoise 1.00 and Canny edges
  from the registered guide at 0.1/0.3. Apply
  `flux1-dev-controlnet-union-pro-2.0.safetensors` at strength 0.7
  through 80% of sampling. Use `flux1-dev-kontext_fp8_scaled.safetensors`
  with guidance 2.5 and no regional mask. Use 20 Euler steps and the
  simple scheduler for both. Pin the installed loader dependencies too.
- Preserve generated RGB under alpha, registered crop, matte, support
  recovery and linked effects. Record the actual method, seed, settings,
  model files, processing version and reference mask in the layer evidence.
- Probe each workflow's required nodes and exact loader choices before
  upload. Check the provider's file inventory where a menu can offer a
  download. A missing file or node blocks that method with
  `missing_dependency`. An offline provider waits. Never download,
  silently switch or require either new model for unrelated operations.

**Verify** Extend the [HTTP double](../../libs/provider/tests/endpoint.ts)
with synthetic PNGs. Assert graph inputs, registered output and evidence.
Remove each required dependency in turn and check zero uploads and submissions
on a failed probe. Confirm v4, independent layers and repairs still select
their existing workflows.

### Slice 2: A repeatable baseline through Scenerra

- **Status:** proposed

**Outcome** A trusted test stack can repeat a v4 redesign on a fixed prop
and seed and distinguish a generation miss from lost coverage or placement.

Use the existing refinement and comparison paths.

- Freeze the source, crop, prior mask, placement, prompt, workflow and seed
  in an isolated test run. Supply the method and seed from the test stack
  only. Use the real refinement submission, queue, worker, provider and
  candidate publication. Keep arbitrary graphs and test overrides out of
  the public API. Normal redesigns currently take a random seed.
- Measure the unmasked RGB, fresh matte and finished cutout separately.
  Record raw overlap and contact delta in crop pixels before any alignment.
  Check the study's normalized measure separately on synthetic silhouettes.
  Check [pivot mapping](../../libs/refinements/index.ts) and
  [rendered placement](../../libs/scene/drawing.ts) separately, including
  artist pivots, shadow and glow. Trace any shift before crediting a pass.

**Verify** Use the [deterministic provider](../../tests/journey-provider.ts)
and synthetic scenes in CI (Decision 4). Reproduce a fixed seed, a lost
base, a changed shape and a moved anchor. Check boundary values and prove
that an unchanged numeric placement cannot conceal shifted contact.
Compare, apply, switch back and reopen. Require zero changed pixels outside
the union of the old and new group footprints.

### Slice 3: Same-scene comparison and artist verdict

- **Status:** proposed
- **Depends on:** Slice 1, Slice 2

**Outcome** This plan records whether either method beats v4 for a given
kind of change, with the owner's verdict beside the engineering results.

The comparison needs both real graphs from 1 and the repeatable path from 2.

- Bind both methods to the frozen design input and validate their evidence
  at publication. Run all five subjects on Desktop ComfyUI (RTX 4070 Ti,
  12 GB). Stage the study figure as a registered test prop. Use the same
  saved input, private instruction and two fixed seeds per subject across
  all three methods, 30 runs total. Hold framing and finishing constant.
  Record any workflow-specific conditioning. Use no hand fitting. Confirm
  that all three went through the worker with the intended seed and mask.
- Apply the gates above to every method. Use the same product matte for
  all three, reporting the figure's normalized score separately. Inspect
  appearance in RGB and again after cutting out. Check contact, anchor and
  isolation as in 2. Compare prior and fresh masks on identical RGB for
  lost supports, clipping, fringes and exposed backdrop. Keep that
  diagnostic separate from the fresh-matte scores.
- Retain a sanitized results table here (Decision 4) with subject, change
  class, crop dimensions, seeds, workflow versions, settings, manual steps,
  retries, time, per-run scores, failures and trade-offs. Show the owner the
  original and all candidates privately, isolated and in place. Include the
  bases, fine detail and style. Date each verdict and record accept, reject
  or pending separately from engineering and Decision 2.

**Verify** Reconcile every run with its saved provenance. Compare pass counts
by method and class against v4, including misses on held-out props. Propose
a method only if more runs pass both gates, placement and isolation hold
and the owner accepts a passing example for each covered subject.
Record the owner's separate decision on changing that class's default.
Keep v4 wherever evidence or approval is missing. A negative verdict
completes the comparison and leaves the default alone.

### Slice 4: Record the supported redesign choices

- **Status:** proposed
- **Depends on:** Slice 3
- **Gates:** The owner approves a change for specific request classes after reviewing Slice 3 and settles the figure limit.

**Outcome** The [design brief](../design/README.md) explains which surface
changes warrant a new route and why, before any production switch.

Use the comparison from 3 to update the design record.

- Add the matched results, manual interventions and limits to D10.
- Update D41 with the approved scope, rationale, rejected cases and
  remaining limits (Decision 4). Preserve the distinction between precise
  whole-prop color, generated surface changes and structural requests.

**Verify** Trace each recommendation to the recorded results and owner
verdict. Confirm that the default is still unchanged and D15 is intact.

### Slice 5: Choose a redesign in place

- **Status:** proposed
- **Depends on:** Slice 4
- **Gates:** The owner chooses how methods are selected and approves a mockup of candidate comparison, partial results and failure states before editor work.

**Outcome** New prompts use the routes justified in 4. The artist controls
which result, if any, replaces the selected prop.

**Changes for members** Artists can inspect alternatives in place, keep the
original and return to their saved choices after reopening.

The proposed flow uses the approved scope from 4.

- For surface edits, offer both approved methods where supported. Keep one
  job and request ID per candidate. Group them under one artist action
  and freeze the same revision, source, mask and prop for both.
  Preserve local `guided-color/v1` for eligible whole-prop colors. Keep
  recorded workflows on retries and require explicit upgrades (D69–70).
- Reuse Compare and Apply. Publish results independently, show the blocked
  method if a dependency is missing and allow another result to be inspected.
  Keep the scene editable. Recheck locks and revisions, require fresh
  comparison after edits and never auto-apply a late result. Restore the
  original and compare again before applying another result bound to it.

**Verify** Exercise both orders of completion, partial failure, cancellation,
replay, offline color, a competing edit, undo and reopen with the packaged
[provider double](../../tests/journey-wire.ts). Confirm no duplicate work,
cross-project access or changes outside the two footprints. Repeat supported
cases privately through the editor on Desktop. Show the owner the requested
change, fixed contact and reopened alternatives for hands-on acceptance.

## Considered and set aside

- Further plain image-to-image denoise or guidance sweeps leave shape and
  color tied together. The five settings exposed both failure modes.
- More Kontext seeds for structural changes lack supporting evidence.
  Regional edits produced a hard clipped patch.
- Lower thresholds would hide drift. Paid and hosted image APIs fall
  outside this local provider comparison.

## Risks

**Open choices and proposed defaults**

- **Method selection.** Before 5, have the owner choose between automatic
  classification, running both methods or offering a method choice. Prefer
  both for an explicit surface edit when both qualify, with the artist
  picking the result. Show the measured wait. Where just one method
  qualifies, propose two seeds from it. Keep other requests on their
  existing path.
- **Interior changes.** In 3, ask the owner to judge changed plinth color,
  flatter style and lost detail. Treat these as pending until reviewed.
  Rejection excludes that use from 4.
- **Figure.** Keep it as a failure case in 3. Before 4, decide with the
  owner whether to document the limitation or commission further tuning.
  Prefer documenting it and retaining direct color for whole props only.
- **Hosted use.** Keep trials local. The control and edit models share the
  base model's non-commercial license family. The owner needs a license
  review before enabling either on the hosted instance. Permission for
  that use remains unresolved. No deployment follows.
- **Other findings.** Trace pivot and contact in 2 and 3. A reproducible
  shift blocks the affected route. Defer a same-image comparison of matting
  models to follow-up if losses persist in 3. A flip command changes
  orientation and stays outside this plan.
