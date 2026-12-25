# Generation fidelity

**Status:** active

The owner asked for this plan on 24 December 2026, frames first. Slices 1
and 3 are comparisons and can start. Slices 2 and 4 would change defaults, so
each waits for the owner's verdict. On 25 December the owner accepted the
redrawn outline for shape changes. No frame change is approved yet.

Slice 1 found no winning frame cutout. On 25 December 2026 the owner approved
one follow-up cutout round, then asked to fix how frames are painted first.
Slices 5 and 6 do that. Slice 7 is the cutout round, and Slice 2 now waits for
it instead of Slice 1.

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
3. **A fifth frame candidate** (25 Dec 2026). After the fourth candidate
   failed, the owner allowed one more attempt, the last. The limits, marks and
   scoring code stayed as frozen.
4. **One follow-up round with relaxed pass rules** (25 Dec 2026). The fifth
   candidate passed on the kept paintings and failed on the new ones. The owner
   approved one follow-up round: start from the fifth candidate, reject broken
   frames so they are painted again, allow thin shadow strips that can't be
   noticed, and test the result on new, unseen paintings. Earlier decisions
   stand: frames first, pale or busy-backdrop frames may be rejected or kept
   with a warning, only installed models, and no default change before the
   owner accepts the results.
5. **Painting first** (25 Dec 2026). The owner judged ten seen cutouts at their
   own size in real scenes, without knowing which was which. All five frames
   with thin strips were accepted as cutouts. One of today's faulty cutouts was
   "not good at all, many blotches". A frame the picture cuts off was "not
   good, cuts off detail", two "don't fit the game" and one "looks low
   quality". The owner then said: "fix how frames are painted first, then the
   cutout." Compare today's request with the concept's style added and with
   more room around the frame. The owner judges them side by side, and the
   cutout round uses the one they pick.

The limits, arms and tests in Slices 5 to 7 are proposals that merging this
revision approves.

## Slices

Slices 1 and 3 are independent. Don't run their GPU jobs at the same time, and
let frames go first. Slices 5, 6 and 7 follow Slice 1 in that order and sit
after it below, out of number order. Keep paintings, private prompts and marks outside the
repository.

### Slice 1: Compare frame cutouts

- **Status:** authorized on Dec 24, 2026
- **Merge:** on green

**Outcome** A comparison of cutout methods on identical paintings and a
before-and-after sheet for the owner. The scoring code, its frozen limits and
the winning cutout code are committed for Slice 2. The app doesn't use them yet.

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
  distance within which 95% of the two tracings agree if that is larger. On the
  kept paintings, today's cutouts must fail on every known fault and pass when
  clean. Correct the limits if they don't, then freeze them before any
  candidate runs.
- **Candidates.** Start with the second trial's method. The first revision fits
  a straight inner edge per side and fills lost rails from the intact painting.
  When the border isn't plain or the frame is pale, fall back to today's cutout
  and always flag it. Score at most five candidates, counting revisions. One
  may use other BiRefNet weights already installed for the same node, if their
  license allows hosted use.
- **Warning.** Build a check that works without marks, because the app won't
  have any. A first try caught 9 of 11 bad frames, missed Round 3 Temple and
  flagged about 6 of 21 clean ones. Freeze it and the final candidate before
  scoring the new paintings.

| An accepted frame fails when | Limit |
| --- | --- |
| A rail is in the wrong place | On any side, the middle value of the marked inner edge is inside the opening, or farther outside it than the app's own gap of 2 to 12 px, by more than the edge limit |
| Artwork starts too early or late, going outward from the opening to the marked inner edge. Where ornament crosses into the opening, the opening's edge counts instead. | Over the edge limit for a run longer than 8 px, or along more than 2% of the edge |
| Artwork ends short of the marked outer edge, or shadow or backdrop remains beyond it | Over the edge limit for a run longer than 8 px |
| Part of a rail is missing or streaky | Between the marked edges, less the edge limit, under 90% of the depth is solid for a run longer than 8 px |

**Verify** A candidate wins only if all of these hold:

- No accepted frame fails the table, in either set, unless it fell back. At most
  five kept paintings fall back.
- Every painting without four whole rails is rejected.
- Every kept painting that is clean today is still accepted, and so are all
  four golden seeds. Of all kept paintings with whole rails on a plain
  backdrop, at most two are rejected.
- Of the new golden and bronze paintings with whole rails on a plain backdrop,
  at most one is rejected and none falls back. If fewer than six of the eight
  qualify, report a painting problem instead.
- White stone rejections are reported, not counted. Pale frames are a known limit.
- On today's cutouts and the winner's, the warning catches every missing rail
  and every backdrop band longer than 8 px, including Round 3 Temple. Leaving
  out fallbacks, it flags at most 1 in 5 clean frames. Report the rough edges
  it misses.

Synthetic tests in CI cover a shadow under a rail, a patch of backdrop, a
missing rail and a white frame on white. Record the results in the
[journey report](../journey-verification.md). If no candidate wins, stop and
report. Don't tune on the new paintings.

### Slice 5: Compare frame requests

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 1

**Outcome** Evidence and a blind sheet for the owner on how the frame is
painted. The app doesn't change.

Two causes are tested apart (Decision 5). The
[frame request](../../apps/worker/directions.ts) carries no style: a frame the
artist named gets nothing from the concept, and a default-named one gets only
its material and ornament. Props get the concept's art style phrase. And of
Slice 1's eight new golden and bronze paintings, three ran off the picture.

| Arm | Request |
| --- | --- |
| Today | Unchanged |
| Style | Today's, starting with the concept's art style phrase as prop requests do, for named and default-named frames alike |
| Room | Today's, painted on a canvas an eighth larger on every side, with the request giving the larger crop and margins |
| Both | Style and Room together |

The app paints the frame's region with a long side of 768 px, and fitting
stretches the painted frame to fill the region. So a frame painted smaller in
the same picture would lose detail. The Room arm paints a long side of 960 px
instead, which keeps the frame's painted size and costs about half again as
much painting time. Both is a separate arm because the cutout round uses the
pick, and an untested mix can't be the pick.

The slice covers:

- **Scenes.** Write two concepts for this test in clearly different styles,
  such as a sunlit painted temple and a neon pixel-art arcade, and generate a
  background for each. Use two region sizes, Slice 1's and one with half again
  the rail room, and a default-named and a named frame. That is eight scenes.
- **Paintings.** Seeds 9601 to 9603 in every scene and arm, 96 in all. Fewer
  than 24 an arm can't show a difference of a quarter.
- **Marks.** Before any cutout runs, record by eye whether each painting has
  four whole rails on a plain backdrop, with no scenery or shading brought in,
  and where a rail touches the picture's edge. Trace the rails as Slice 1 did.
- **Sheet.** For seeds 9601 and 9602, show each scene's four frames side by
  side in its own background with reels, at their own size, cut with today's
  cutout and lettered in shuffled order. A rejected painting appears uncut and
  marked. That is 16 sets. In each the owner marks every frame usable or not,
  for fit with the game, quality and lost detail, and picks the best.

An arm qualifies when, against Today on the same 24 paintings, it has at most
two more of each of these: paintings without four whole rails on a plain
backdrop, paintings today's cutout rejects, and accepted frames with a fault
under the Slice 1 score. Report the same counts with the fifth candidate, and
frames cut off along more than a quarter of a side. These limits are fixed
before any painting.

**Verify** An arm wins when it qualifies, the owner finds it usable in at least
four more sets than Today, and picks it as best more often than any other
qualifying arm. A tie goes to the arm that changes less. If none wins, today's
request stays, Slice 6 is marked `not kept` and Slice 7 uses today's request.
Record the results in the [journey report](../journey-verification.md).

### Slice 6: Adopt the picked frame request

- **Status:** authorized on Dec 25, 2026
- **Merge:** after testing
- **Depends on:** Slice 5
- **Gates:** the owner picks a request on Slice 5's sheet

**Outcome** New builds and **Regenerate frame** paint frames with the picked
request. It doesn't wait for the cutout: an arm can win only if it is no worse
with today's cutout.

**Changes for members** Frames follow the concept's style, keep their ornament
inside the picture, or both, as picked. With more room, a frame takes about
half again as long to paint.

The slice covers:

- Update D15 first, with the comparison and the verdict. D15 says layers use
  the concept's written theme and style. Frames lost the style when each layer
  was given only its own part of the direction.
- A saved frame keeps its request until the artist regenerates it. If the
  canvas changes, release the workflow version D70 needs.

**Verify** A script builds both journey themes three times with default names
and once with a named frame. Each frame request matches the picked arm, and no
more frames are rejected than today's request gave in Slice 5. The owner then
tests a build of each theme.

### Slice 7: Finish the frame cutout

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 5
- **Gates:** the owner picks a request on Slice 5's sheet, or says none wins

**Outcome** One revised cutout, a check that rejects broken and cut-off frames,
and a verdict from paintings nobody has seen. The owner gets a sheet that shows
each frame in a real scene. If the test passes, the cutout, the check and the
revised scoring are committed for Slice 2. The app doesn't use them yet.

Decision 4 sets the direction.
[The comparison](../journey-verification.md#frame-cutout-comparison--25-december-2026)
has the results this builds on.

The slice covers:

- **Seen paintings.** Slice 1's 63 paintings and Slice 5's 96 are for tuning
  only. Any measurement may be used on them, including the scoring code. Their
  results aren't evidence, and the report may say only whether they got worse.
- **Fresh paintings.** First, generate 40 with the picked request, or today's
  if none won: Slice 5's eight scenes, seeds 9501 to 9505. Record their hashes
  and don't open them.
- **Scoring.** Use the scoring code as corrected in Slice 1, with the strip
  rule below. Deeper leftovers and missing, misplaced or cut-short rails fail
  as before.
- **Limits.** They were set on paintings in today's style. Measure the same
  strips and edge contacts on the picked request's Slice 5 paintings and report
  where they sit. A limit may be tightened, never loosened. Commit the revised
  scoring. The limits are then frozen.
- **Check.** A frame it rejects is painted again. It rejects a broken frame,
  reading only the finished cutout and the approved opening: on each side,
  count the solid pixels on every line across the rail, and reject when a run
  longer than 8 px has under half that side's middle count. It also rejects a
  frame whose rail touches the picture's edge along more than a quarter of a
  side, read from the painting before it is fitted.
- **Candidate.** Start from the fifth candidate. Score at most three revisions
  on the seen paintings, then freeze one with the check.
- **Warning.** Drop Slice 1's warning, which compared a cutout with the reading
  that made it. A frame that falls back to today's cutout is always flagged.
  Nothing else is flagged.
- **Fresh test.** Only after the freeze, view and mark the fresh paintings as
  Slice 1 did, tracing six of them twice. Score them once, with today's cutout
  and the frozen candidate. Tune nothing afterwards.

| Leftover artwork beside a rail, longer than 8 px | Verdict |
| --- | --- |
| Any pixel more than 16 px from the marked rail | Fault |
| Paler than the rail beside it by more than 10, and more than 15 from its hue | Fault. It is backdrop, which shows as blotches or a pale outline. |
| Anything else | A thin strip. Not a fault. List it with its depth, length, lightness and hue. |

Color is CIELAB, against the middle color of the rail within 15 px. Lightness
is the value 90% of the strip stays under. Hue leaves lightness out.

This is looser than Slice 1 and was written after seeing results. The depth
limit has room: accepted strips reach 12 px and the next leftover seen is at
53 px. The color rule rests on little. Among seen strips paler than their rail,
those on three accepted frames reach hue 11 and those on two faulty cutouts
start at 20. Round 3 Temple's debris is dark, so it passes the score. The owner
called that cutout decent.

Of the 45 seen paintings with whole rails, leaving out white stone, a rail
touches the picture's edge in four: two along 75% to 98% of a side and two
along 4% to 11%. On the 81 stored cutouts from both methods, the broken-frame
part of the check rejects all five with a rail under half solid and none of
the other 76. The edge part isn't built or tried yet.

**Verify** The frozen candidate passes only if all of these hold on the fresh
paintings:

- Every painting is rejected that lacks four whole rails, or whose rail touches
  the picture's edge along more than a quarter of a side. The rest qualify.
- At least 24 of the 40 qualify. If not, report a painting problem instead of
  a verdict.
- No accepted frame has a rail under half solid, and at most four have any
  other fault. A frame that fell back gets no exemption. A fault that appears
  under only one of two tracings counts.
- At most seven qualifying paintings are rejected.
- At most 16 of the 40 are rejected for any reason. At that rate three
  rejections in a row stop about one build in 16. Today it is about one in 8.
- Report rejections for each scene, each frame that touches the picture's edge
  at all, and each shadow band deeper than 8 px.

| If the cutout's true rate is | It passes that line about |
| --- | --- |
| 1 faulty frame in 20 | 99 times in 100 |
| 1 in 10 | 87 in 100 |
| 1 in 4 | 16 in 100 |
| 15 of 100 qualifying paintings rejected | 93 in 100 |
| 30 of 100 | 28 in 100 |
| 30 of 100 paintings rejected for any reason | 94 in 100 |
| 50 of 100 | 13 in 100 |

The figures assume 30 qualifying paintings and 27 accepted frames.

On Slice 1's paintings, the frozen candidate must reject the broken golden
frame, and still accept without a fault at least 28 of the 30 kept frames the
fifth candidate cleaned. This is a floor, not evidence.

Synthetic tests in CI cover a thin strip that passes, a leftover deeper than
16 px, a pale strip beside a dark rail of another hue, a missing piece of rail,
a frame with a bite out of one rail and a frame that runs off the picture.

The sheet shows every fresh painting, lettered in shuffled order without
verdicts, with its cutout at its own size in its scene's background with
reels. Rejected paintings appear as rejected. A second sheet shows each thin
strip, edge contact and fault enlarged four times and outlined, with a key.
The owner judges the first sheet before opening the second. That judgment is
Slice 2's gate.

There is one fresh set and one scoring. If the candidate fails, stop and
report. The frame track then ends, today's cutout stays and Slice 2 is marked
`not kept`. No cutout or check code is committed. Record the results in the
[journey report](../journey-verification.md) either way.

### Slice 2: Adopt the better frame cutout

- **Status:** authorized on Dec 24, 2026
- **Merge:** after testing
- **Depends on:** Slice 7
- **Gates:** the owner accepts the cutouts on Slice 7's sheet, thin strips
  included

**Outcome** New builds use the Slice 7 cutout and its check, and so does
**Regenerate frame** on a frame they made. Other frame repairs, such as
**Extract again**, keep their current methods.

**Changes for members** Frames keep their rails and lose most debris along the
inner edge. A thin strip of shadow may remain beside a rail. A frame that is
broken or cut off by the picture's edge is painted again without the artist
asking. The Inspector flags a frame that used the older cutout and offers a
retry. It doesn't flag a leftover strip, a rail that sits a few pixels off or a
rough edge on a frame the new cutout made.

The slice covers:

- Update D15 first, with the comparison and the verdict.
- Release a new `flux-artwork` version and retire v2. Saved artwork stays. A
  retry on it warns and offers the new version, as D70 allows, and a build
  still running on v2 stops. Props use the same workflow, so prove that their
  pixels don't change for the same generated image.
- Add the Slice 7 check to builds and frame retries. A frame it rejects is
  painted again like any other rejected frame, and three in a row still stop
  the build.
- Flag every frame that fell back to the older cutout. The existing warning for
  a possible missing rail stays.
- When a build stops at the frame, say so. The message now blames the region and
  opening. Suggest approving again for new seeds or changing the description.

**Verify** Saved scenes still open and accept edits. A script builds both
themes three times with default names. Trace the six frames by hand. At least
five pass the Slice 7 rules without a retry from the Inspector, none has a
missing rail, and every frame that fell back is flagged. Report automatic
retries and each thin strip. The owner then tests a build of each theme. If
Slice 7 fails or the owner doesn't accept its cutouts, mark this slice
`not kept`.

### Slice 3: Compare ways to change a prop's shape

- **Status:** authorized on Dec 24, 2026
- **Merge:** on green

**Outcome** Evidence and a sheet for the owner. The app doesn't change.

| Method | How it works | What is unknown |
| --- | --- | --- |
| Today, `flux-variant/v4` | Starts from the existing picture | Whether more room alone helps. The failures under Why used the original crop. |
| Fresh design | Paints a new prop with the current `flux-artwork` version, from the description saved at build plus the change | Whether it follows proportions. It makes a new statue or apple, not the same one. |
| Redrawn outline | First alters the picture to the wanted shape: stretches the pedestal, or roughly paints the leaf or handles. Structure Control takes its edges from that picture and starts from it too, so color can survive. The whole prop is painted again and nothing is pasted. | Whether the result looks painted or just stretched. Someone must draw or mark the change. |

All three use the same larger crop, inside the source image, with room for the
change. The redrawn outline needs a trial graph, because `flux-control/v1`
starts from noise. It can use one uploaded picture for both the edges and the
start. Before the first run, fix the props, wording, crops, altered pictures,
sampling settings and eight seeds per request. Run each method on the first
four seeds, 36 runs in all.

| Request | Passes when |
| --- | --- |
| Round 2 sphinx: a much wider pedestal with two steps | Pedestal width divided by statue width is at least 1.4 times the original ratio, and two steps are visible |
| Round 1 apple: a large leaf pointing right | The leaf's tip is right of the stem, its length is at least half the apple's width and its area at least 8% of the apple's |
| A stone urn not yet used for shape changes: two large curved handles | Each side has a handle with a see-through hole, and total width is at least 1.3 times the body |

Check first that the six failed results under Why fail these limits. Measure
only finished renders, with extents marked by someone who isn't told the method.
A stretched pedestal can meet the ratio by itself, so the render must also show
both steps and no smeared texture.

**Verify** Every pass also needs one connected object clear of the image edge,
its base within 2 scene pixels of the original contact point, and no scene
pixels changed outside the old and new prop, shadow and glow. Scale a fresh
design to the original prop's height, which the app can also do by itself.
Record separately, by eye, whether it is still the same prop.

Judge each kind of request on its own. A method that passes three of the first
four seeds runs the other four, and qualifies with six of eight. Each
alternative gets one revision, which may change its wording, altered pictures
or settings but not the crop or seeds. If nothing qualifies, stop and report.
The next step would be a new model, which needs the owner's decision. Record
the results and manual effort in
[D10](../design/README.md#matched-prompted-redesign-evidence).

### Slice 4: Adopt the accepted shape method

- **Status:** authorized on Dec 24, 2026
- **Merge:** after testing
- **Depends on:** Slice 3

Mockup: [Draw a shape change](mockups/generation-fidelity/4.html), with its
[study notes](mockups/generation-fidelity/README.md)

On 25 December 2026 the owner accepted the redrawn outline on Slice 3's sheets,
with the artist drawing the change, and approved this mockup.

**Outcome** A wider base or an added leaf or handle uses the redrawn outline,
from the artist's own drawing.

**Changes for members** Asking for a wider base or an added leaf or handle opens
a drawing step on the prop. The result follows the drawing, so the outline
really changes. The composer names the method before it runs, and the tool says
that the whole prop is painted again.

The slice covers:

- Update D41 first, with the comparison, the sketch test and the verdict.
- **Drawing step.** Build the approved mockup: Brush, Stretch and Erase, with
  Undo, Reset and a view of the original. Brush colors come from the prop, with
  one free color for a part the prop lacks. Smooth each brush stroke. Give each
  stretched part a lit top edge in the prop's own light tone. Open requests for
  a wider base or for steps on Stretch, because brushing faces onto a base
  failed twice in the sketch test. Stretch only widens. **Save for later** keeps
  the drawing in that browser, not in the project.
- **Room.** The redesign crop may grow inside the prop's source picture until it
  meets the picture's edge, the reel opening or a neighboring prop, as they are
  in that picture. Moving the prop in the scene doesn't change its room. Today
  a built prop's crop can't grow, because its `sourceBounds` equals its crop.
  Drawing stops at the edge of the room. Record the smallest margin that counts
  as room. Keep the prop's contact point, both versions and the rest of the
  scene.
- **Workflow.** Add a workflow with its own id. It takes its edges, starting
  colors and mask from the drawing, using only models and nodes already
  installed. As a new `flux-control` version it would become that family's
  latest and take over material requests and their upgrades. Pin both tested
  settings: denoise 0.80 when the drawing has any brush stroke, otherwise 0.74.
  A drawing that mixes Stretch and Brush is untested, so check one. The app
  must not import the trial code.
- **Routing.** [Route](../../libs/refinements/routing.ts) only requests that
  widen a base, pedestal or plinth, add steps to one, or add leaves or handles
  to the prop, and nothing else. As with materials, one unknown or second change
  keeps `flux-variant/v4`. So do figures and garments by today's test (D41),
  patterns, and untested requests such as rotation, a taller prop or widening a
  whole prop. The prop's own name never counts as a request. These rules replace
  the study's word list.
- **Result.** Show it side by side with the original, then in the scene, with
  **Apply candidate**, **Try again**, **Edit the drawing** and **Discard**. Say
  before and after that the whole prop is painted again. Reject a result with a
  detached part over 0.5% of the prop, the Slice 3 limit. Today's redesigns
  aren't checked for that.
- **When it can't run.** A prop without room, or the hosted app, where Structure
  Control stays off (D55), uses today's method and says why.

**Verify** Through the app, from a drawing made with its tools, each of the
three Slice 3 requests meets that slice's limits on at least three of four
seeds. Routing tests cover those three wordings, a figure, a pattern, a mixed
request and a prop named after a leaf. Material and color requests, their
retries and their upgrades run as before. Everything except a freehand stroke
works by keyboard. Applying, undoing and reopening keep both versions, and
reloading keeps a saved drawing. The owner then tests each adopted kind of
change with their own drawing, which no test has covered yet.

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
- **A warning that reads the painting a second way.** It could flag leftover
  strips, but it needs a second rail reader, which is more than a short
  follow-up. Slice 7 rejects broken frames and flags fallbacks instead.
- **Rejecting every frame that touches the picture's edge.** At Slice 1's
  size that was three of eight paintings, which alone would stop about one
  build in 20. Small contacts go to the owner on the sheet instead.
- **Room by wording alone.** A frame painted smaller in the same picture is
  stretched back to size and loses detail.
- **Other known misses.** Mismatched pairs, "the statue" missing the material
  method, pale polished gold and ragged Keep and Remove edges have other causes.
