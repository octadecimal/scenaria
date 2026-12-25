# Generation fidelity

**Status:** active

The owner asked for this plan on 24 December 2026, frames first. Slices 1
and 3 are comparisons and can start. Slices 2 and 4 would change defaults, so
each waits for the owner's verdict. No default change is approved yet.

[Planning index](../plans.md)

**Goal** A built frame keeps its four rails with no leftover backdrop, and a
prompt that asks for a different shape gives one.

Both faults need the same kind of comparison and approval, so they share a new
plan. [Prompted redesign](prompted-redesign.md) is complete and covers changes
that keep a prop's shape. [workspace/22](workspace.md#slice-22-two-complete-creative-journeys)
owns the two artist journeys, which can resume after Slice 2. They don't need
shape changes: step 3 asks for "a visible change", and material and color
redesigns already gave one in both themes.

## Why

The [24 December rehearsals](../journey-verification.md#temple-and-beach-with-separated-directions--24-december-2026)
carried both faults forward.

**Frames: many good paintings get bad cutouts.** The current code was replayed
on all 51 distinct frame paintings kept since 20 December.

| Measured | Result |
| --- | --- |
| Accepted | 32 of 51 |
| Accepted with a fault visible by eye | At least 9 of 32. Two lost part of a rail and five kept backdrop. The others have rough inner edges. |
| Rejected although four whole rails were painted on a plain backdrop | 4 of 19, including both failed "a golden frame" seeds. Most of the rest are old requests that painted scenes or people. |

- **Lost rails.** BiRefNet, the model that cuts out the frame, dropped rails
  that were in the painting. It sometimes kept backdrop instead.
- **Leftover backdrop.** [Frame registration](../../libs/provider/frame-registration.ts)
  looks outward from the middle for the first strong color edge, which can be
  a shadow on the backdrop. Replaying Round 3 reproduces its debris exactly.
- **No warning.** The debris sits in the gap of up to 12 pixels between the
  approved opening and the rail. The opening itself is always cleared, so
  checking only that would pass every bad frame. The
  [rail gap check](../../apps/worker/build-art.ts) counts the debris as rail,
  so the Inspector offers no retry.
- **Stopped builds.** Three rejected frames in a row stop a build. If half are
  rejected, that is about 1 build in 8, by arithmetic rather than measurement.

Two offline trials used the same paintings. The first removed all the backdrop
by color. It restored lost rails whole but kept shadows outside some frames.
The second cleared backdrop inside BiRefNet's outer edge and patched lost rails.
It fixed four of the five leftover-backdrop cases, including Round 3, and left
16 clean frames looking unchanged on contact sheets. Rough edges stayed rough,
the patched rails were streaky, and both failed golden seeds were accepted but
still damaged. Removing backdrop looks achievable. Restoring rails is the open
problem.

**Shape changes: the current method holds the old outline.** Over three rounds
of `flux-variant/v4`, a "much wider" pedestal went from 409 to 407, 279 to 273
and 249 to 252 pixels. A large leaf pointing right came out small, then thin
and pointing left, then thin and pointing right. The method starts from the
existing picture, and [earlier trials](prompted-redesign.md#why) found that
this ties shape to color. A redesign must also use the original crop. One
pedestal had no room to grow, but the other two did and still missed.

## Decisions

1. **Scope and order** (24 Dec 2026). The owner asked for one short plan
   covering both faults, with frames first.
2. **Standing rules** ([AGENTS.md](../../AGENTS.md#changing-generation-defaults)).
   Compare methods on the same scenes and criteria, record manual steps, and
   update D15 or D41 before changing a default. The owner's verdict is separate
   from engineering results. Use only
   [models already installed](prompted-redesign.md#decisions).

## Slices

Slices 1 and 3 are independent but share one GPU, so frames go first. Keep
paintings, private prompts and marks outside the repository.

### Slice 1: Compare frame cutouts

- **Status:** authorized on Dec 24, 2026
- **Merge:** on green

**Outcome** A repeatable score, a comparison of cutout methods on identical
paintings, and a before-and-after sheet for the owner. The app doesn't change.

The slice covers:

- **Paintings.** Tune on the 51 kept paintings. Before tuning, generate 12 more
  with the unchanged request: golden, carved bronze and white stone frames,
  four fixed seeds each. Score these once, with today's method and the final
  candidate.
- **Marks.** Before any candidate runs, record by eye whether each painting has
  four whole rails and a plain backdrop, and list the faults in today's cutout.
  Trace both edges of every whole rail, following the ornament. Have frame
  registration also return its mapping, so the marks follow each candidate's
  own fit and distances are in scene pixels.
- **Score.** Trace five paintings twice. The edge limit is 3 px, or the
  distance within which 95% of the two tracings agree if that is larger. Today's
  cutouts must fail on every known fault and pass when clean. Correct the
  limits if they don't, then freeze them before any candidate runs.
- **Candidates.** Start with the second trial's method. The first revision fits
  a straight inner edge per side and fills lost rails from the intact painting.
  Use today's cutout when the border isn't plain or the frame is pale. Score at
  most four candidates, counting revisions. Other installed cutout models are
  untested on frames and may be one of them.
- **Warning.** Build a check that works without marks, because the app won't
  have any. A first try caught 9 of 11 bad frames, missed Round 3 Temple and
  flagged about 6 of 21 clean ones.

| An accepted frame fails when | Limit |
| --- | --- |
| Artwork starts too early or late, going outward from the opening to the marked inner edge | Over the edge limit for a run longer than 8 px, or along more than 2% of the edge |
| Artwork ends short of the marked outer edge, or shadow or backdrop remains beyond it | Over the edge limit for a run longer than 8 px |
| Part of a rail is missing or streaky | Between the marked edges, less the edge limit, under 90% of the depth is solid for a run longer than 8 px |

**Verify** A candidate wins only if all of these hold:

- No accepted frame fails the table, in either set. The one exception is a frame
  that used today's cutout as described above and is flagged by the warning.
- Every kept painting that is clean today is still accepted, and so are all
  four golden seeds. Of all kept paintings with whole rails on a plain
  backdrop, at most two are rejected.
- Of the new golden and bronze paintings with whole rails on a plain backdrop,
  at most one is rejected. If fewer than six of the eight qualify, report a
  painting problem instead.
- White stone results are reported separately. Rejecting a pale frame is a
  known limit. Accepting a bad one without a warning is a failure.
- On today's cutouts and the winner's, the warning catches every missing rail
  and every backdrop band longer than 8 px, including Round 3 Temple. It flags
  at most 1 in 5 clean frames. Report the rough edges it misses.

Synthetic tests in CI cover a shadow under a rail, a patch of backdrop, a
missing rail and a white frame on white. Record the results in the
[journey report](../journey-verification.md). If no candidate wins, stop and
report. Don't tune on the new paintings.

### Slice 2: Adopt the better frame cutout

- **Status:** authorized on Dec 24, 2026
- **Merge:** after testing
- **Depends on:** Slice 1
- **Gates:** the owner accepts the winning cutouts on Slice 1's sheet

**Outcome** New builds and **Regenerate frame** use the winning cutout.

**Changes for members** Frames keep their rails and lose the debris along the
inner edge. The Inspector flags a frame that still looks wrong and offers a
retry.

The slice covers:

- Update D15 first, with the comparison and the verdict.
- Release a new `flux-artwork` version. Props use the same workflow, so prove
  that their pixels don't change for the same generated image.
- Add the Slice 1 warning to builds and frame retries.
- When a build stops at the frame, say so. The message now blames the region and
  opening. Suggest approving again for new seeds or changing the description.

**Verify** Saved scenes still open and accept edits. A script builds both
themes three times with default names. At least five of the six frames pass the
Slice 1 score without a retry from the Inspector, and any missing rail or
backdrop band is flagged. Report automatic retries. The owner then tests a
build of each theme. If no candidate is accepted, mark this slice `not kept`.

### Slice 3: Compare ways to change a prop's shape

- **Status:** authorized on Dec 24, 2026
- **Merge:** on green

**Outcome** Evidence on whether an installed model can follow a shape request,
and a sheet for the owner. The app doesn't change.

| Method | How it works | What is unknown |
| --- | --- | --- |
| Today, `flux-variant/v4` | Starts from the existing picture in its original crop | This is the baseline. |
| Fresh design | Paints a new prop with the build method, `flux-artwork/v2`, from its description plus the change | Whether it follows proportions. It makes a new statue or apple, not the same one. |
| Redrawn outline | Gives Structure Control an edge map of the wanted shape: the pedestal stretched, or the leaf and handles roughly drawn. Sampling starts from the picture altered the same way, so color can survive. The whole prop is painted again and nothing is pasted. | Whether the result looks painted or just stretched. Someone must draw or mark the change. |

The redrawn outline needs a trial graph without the Canny step in
`flux-control/v1`, which makes its own edges. Both alternatives get a larger
crop with room for the change. Run each method on three requests with the same
four seeds, 36 runs in all. Before the first run, fix the props, wording, crops,
seeds, edge maps, altered pictures and sampling settings.

| Request | Passes when |
| --- | --- |
| Round 2 sphinx: a much wider pedestal with two steps | Pedestal width divided by statue width is at least 1.4 times the original ratio, and two steps are visible |
| Round 1 apple: a large leaf pointing right | The leaf's tip is right of the stem, its length is at least half the apple's width and its area at least 8% of the apple's |
| A stone urn not yet used for shape changes: two large curved handles | Each side has a handle with a see-through hole, and total width is at least 1.3 times the body |

These limits define "much wider" and "large" for this test. Check first that the
six failed results under Why fail them. Measure only finished renders, with
extents marked by someone who isn't told the method. A stretched pedestal can
meet the ratio by itself, so the render must also show both steps and no
smeared texture.

**Verify** Every pass also needs one connected object clear of the image edge,
its base within 2 pixels of the original contact point, and no scene pixels
changed outside the old and new prop, shadow and glow. First scale a fresh
design so its unchanged part matches the original width, and record that step.
Record separately, by eye, whether it is still the same prop.

Judge each kind of request on its own. A method that passes three of four seeds
gets four more, and qualifies with six of eight overall. Each alternative gets
one revision, which may change its edge maps and settings. If nothing qualifies,
stop and report. The next step would be a new model, which needs the owner's
decision. Record the results and manual effort in
[D10](../design/README.md#matched-prompted-redesign-evidence).

### Slice 4: Adopt the accepted shape method

- **Status:** authorized on Dec 24, 2026
- **Merge:** after testing
- **Depends on:** Slice 3
- **Gates:** the owner accepts a method on Slice 3's sheet, with a decision and
  approved mockup for who draws the change if the redrawn outline wins

**Outcome** The kinds of shape request that passed use the accepted method.

**Changes for members** Asking for a wider base or an added part changes the
prop's outline. The composer names the method before it runs and says when it
will make a new object.

The slice covers:

- Update D41 first, with the comparison and the verdict.
- Allow a larger redesign crop when the scene has room. Keep the contact
  point, both versions and the rest of the scene.
- [Route](../../libs/refinements/routing.ts) only the kinds of request that
  passed. The leaf wording isn't recognized as a shape change today. Rotation,
  removal and other untested requests stay on `flux-variant/v4`.
- Keep Structure Control off for hosted use (D55).

**Verify** Each adopted request meets the Slice 3 limits through the app.
Applying, undoing and reopening keep both versions. Material and color requests
route as before. The owner then tests each adopted kind of change. If no method
is accepted, mark this slice `not kept`.

## Considered and set aside

- **More `flux-variant/v4` settings.** Five strengths were already tried. They
  either kept the old look or lost the outline.
- **Kontext for shape changes.** It missed all four tries on 20 December, with
  detached leaves, a lost plinth and a clipped patch.
- **Erasing part of Structure Control's outline.** Not run. From the code, the
  erased picture gains a new edge at the cut, the blank area may be read as
  "leave this plain", and starting from noise loses the prop's color.
- **Nearly square frames or missing bottom rails in concepts.** The artist can
  fit the opening during review. New concept wording needs its own comparison.
- **Other known misses.** Mismatched pairs, "the statue" missing the material
  method, pale polished gold and ragged Keep and Remove edges have other causes.
