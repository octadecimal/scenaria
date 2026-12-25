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
Built props look like the approved concept.

Both faults need the same kind of comparison and approval, so they share a new
plan. [Prompted redesign](prompted-redesign.md) is complete and covers changes
that keep a prop's shape. [workspace/22](workspace.md#slice-22-two-complete-creative-journeys)
owns the two artist journeys, which can resume after Slice 2 or when the frame
track ends. They don't need
shape changes: step 3 asks for "a visible change", and material and color
redesigns already gave one in both themes.

On 25 December 2026 the owner also asked for Slice 8, which compares ways to
make built props look like the concept.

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

**Look: built props don't match the concept.** The app paints each layer from
words alone ([D15](../design/README.md)), so no prop sees the concept. In an
informal trial on 25 December, FLUX Kontext, an image-editing model already
installed on Desktop, got the concept crop and was told to clear everything
around the object. The trial used two concepts and three seeds, judged by the
agent that ran it.

| Tried | Seen |
| --- | --- |
| Today's request | Generic props with a glossy 3D look. Rendering at 1024 instead of 768 didn't visibly help. |
| A full written description of each prop | Closer pose, parts and materials, but another object. All six sphinxes had animal faces. |
| Kontext | The concept's design, color and light in 12 of 12, once the wording said to keep the object exactly as it is |

Kontext also left pale backdrop under the chest's coins in 3 of 3 and a pale
halo on all six props in the dark scene. Its seeds barely differ, so a retry may
repeat a fault. The wording was tuned on these two concepts, a person's eye
supplied the object names, and the cutouts skipped the app's finishing. Frames
have the same gap, and Slice 5 compares Kontext for them.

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
6. **Kontext joins the comparison** (25 Dec 2026). After an informal trial the
   owner said: "add Kontext to #165's frame comparison", the revision that
   added Slice 5. They judge every way of painting frames on one sheet, and the
   cutout round uses the winner. Props are planned separately.
7. **Props that look like the concept** (25 Dec 2026). Plainer design, a
   different look and soft detail all matter to the owner. Compare Kontext with
   today's build under frozen criteria, and change no default before the owner's
   verdict on the sheet. Slice 8 does this for props.

The arms, samples and limit in Slices 5 and 6 are proposals that merging this
revision approves. Slice 7's limits come in a later revision.

## Slices

Slices 1 and 3 are independent. Don't run their GPU jobs at the same time, and
let frames go first. Slices 5, 6 and 7 follow Slice 1 in that order and sit
after it below, out of number order. Keep paintings, private prompts and marks
outside the repository.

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

**Outcome** Evidence and a sheet for the owner on four ways to paint a
frame. The app doesn't change.

The [frame request](../../apps/worker/directions.ts) carries no style: a frame
the artist named gets nothing from the concept, and a default-named one gets
only its material and ornament. Props get the concept's art style phrase. Of
Slice 1's eight new golden and bronze paintings, the picture's edge cut two
along most of a side and a third at its corner ornaments. In an informal trial
on one concept, Kontext kept the concept's own frame where today's request
painted a generic picture frame. It invented a different bottom rail each time
and once an inner molding that shrank the opening. None of its frames has been
through fitting.

Each written arm adds one thing to the one before.

| Arm | Request |
| --- | --- |
| Today | Unchanged. It opens "Paint one isolated, straight-on rectangular reel frame with four complete rails and all outer edges in view." |
| Style | Today's, opening instead "*Style* game asset illustration of one isolated, straight-on rectangular reel frame with four complete rails and all outer edges in view." |
| Style with room | Style's, with its two sentences on the crop and the approved margins replaced by "On a frame *W* wide and *H* tall, make the rails *T* thick at the top, *R* on the right, *B* at the bottom and *L* on the left. Center the frame with clear empty backdrop between it and every edge of the image, about a tenth of the image on each side." |
| Kontext | The concept's crop of the frame's region, with "Replace everything around the *name* with a plain flat light gray background, also inside its opening. Keep the *name* exactly as it is, with the same colors, shading and painted style." Where the concept lacks a rail, add "Add a matching *side* rail so the frame has four complete rails." |

- **Style.** *Style* is the phrase prop requests use, read the same way. A
  concept with no recognized phrase gets "Stylized painted", as props do.
  "Painted" alone isn't recognized. A frame name that states its own style
  wins, and the request then opens "Game asset illustration of".
- **Room.** The region and rail thicknesses stay as approved. Only the canvas
  grows, from a long side of 768 px to 960. Fitting already removes backdrop
  outside the frame, so the frame keeps its painted size. Painting takes about
  half again as long.
- **Kontext.** It paints at a long side of 1024 px, as tried. *Name* is the
  frame's name without a leading article, or "frame". Someone marks by hand
  which rails each concept lacks, which the app can't do yet. Its seeds barely
  differ, so painting a rejected frame again gives nearly the same frame, and
  rejections would stop builds.
- **Runner.** A job prepared as `flux-artwork` uploads no crop and finishes at
  768 px. So a runner in `tools/` builds each arm's graph from the app's
  workflows at that arm's size and sends Kontext the plain concept crop. It
  then calls the app's own fitting and opening punch at that size. Those are
  already exported, so the app doesn't change. Its Today frames must match the
  app's byte for byte. It takes the painting size as an input and isn't tied
  to frames, because the prop comparison reuses it. The app must not import it.

The slice covers:

- **Pilot.** Try each arm on two throwaway concepts, with at most three
  rewordings each. Check that Style with room leaves backdrop round the frame
  and doesn't thicken the rails. Decide whether Kontext gets the approved
  crop or a padded one, by the props pulled in and the rails touching the
  edge. Then freeze the wording, settings, concepts,
  regions, seeds and the limit below.
- **Concepts.** Write eight new concepts in clearly different styles and
  generate each once, with an empty background from the app's scenery request.
  Each must show a frame. None is the trial's Temple or
  pirate cove, or a pilot concept. At least six state a style the app
  recognizes. From each, take one frame region and opening as an artist would
  approve them, in varied sizes. At least three lack a rail. Four frames are
  named by material and ornament and four keep the default name. Those four
  concepts state a frame finish the app can read.
- **Paintings.** Seeds 9601 and 9602 for every concept and arm, 64 in all.
  Kontext's seeds barely differ, so the eight concepts are the independent
  cases.
- **Counts.** Run today's cutout on all 64. Trace the rails of accepted frames
  only and score them as Slice 1 did. A frame is clean when it is accepted
  without a fault. Record by eye any scenery or shading brought in, any frame
  cut off by the picture's edge and any changed opening, and the painting time.
- **Safe to pick.** An arm is safe when, of 16, it has at most two fewer clean
  frames than Today and at most two more rejected. This catches only a large
  drop.
- **Sheet.** All 16 sets go on it. Each shows the concept, then the four frames
  lettered in shuffled order, at their own size in that concept's empty
  background with reels, never the concept picture, cut with today's cutout.
  A rejected painting appears uncut and marked. The concept gives Kontext
  away, so the sheet is blind only between the three written arms.

The owner's pick is the decision, not a count. On each set they pick the best
frame or say none is better, for fit with the game, quality and lost detail.
Then they pick one request, and the best one other than Kontext. D41 and D55
keep Kontext out of the hosted app because of its non-commercial license.
"None is better than today's" is a valid answer. The report says which arms are
safe and how many sets and concepts each won. Luck alone would give an arm
about 4 of 16 sets.

**Verify** All 64 paintings come from the frozen inputs. The
[journey report](../journey-verification.md) records the inputs, manual steps,
counts and safe arms. The sheet holds every set.

A later plan revision records the owner's pick, and opens Slice 6 or marks it
`not kept`. If the pick is Kontext, that revision also settles, whichever
slice adopts it: a workflow of its own, how the app learns which rails a
concept lacks, D15, and hosted builds. Kontext also starts from an empty
latent. What conflicts with D15 is using the concept's pixels. If hosted
builds use another arm, it must be safe too, and Slice 7 tests both.

### Slice 6: Adopt the picked frame request

- **Status:** authorized on Dec 25, 2026
- **Merge:** after testing
- **Depends on:** Slice 5
- **Gates:** a plan revision that records the owner's pick on Slice 5's sheet

**Outcome** New builds paint frames with the picked request, ahead of the
cutout round. A saved frame keeps its own request and workflow version when it
is retried (D70), so only frames from new builds change.

Mark this slice `not kept` if the owner says none is better, picks an arm that
isn't safe, or the pick fails Verify or the owner's test. After a failure,
Slice 7's revision asks the owner whether the pick goes on. A pick that goes on
is adopted with the cutout in Slice 2. Sixteen frames can't rule out that a
safe pick is somewhat worse with today's cutout, which would mean more rejected
frames and stopped builds. Verify below is the second check.

**Changes for members** Frames follow the concept's style, or keep the
concept's own frame. With room or Kontext, a frame takes longer to paint.

The slice covers:

- Update D15 first, with the comparison and the owner's pick.
- **Style.** Only the request changes. Each frame saves its request, so no new
  workflow version is needed.
- **Style with room.** Release a new `flux-artwork` version that paints frames
  at 960 px. Props stay at 768 px, so prove that their pixels don't change for
  the same generated image. The earlier version stays for saved artwork.
- **Kontext.** As the revision that records the pick settles it.

**Verify** A script builds both journey themes three times with default names
and once with a named frame. Each frame request matches the pick. No build
stops at the frame, and at most three of the eight frames have their first
painting rejected, which is today's rate. The owner then tests a build of each
theme.

### Slice 7: Finish the frame cutout

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 5
- **Gates:** a plan revision, approved by the owner, that sets this slice's
  limits for the picked request, once Slice 6 is merged or not kept

**Outcome** One revised cutout, a check that rejects broken and cut-off frames,
and a verdict from paintings nobody has seen. If it passes, the cutout, the
check and the revised scoring are committed for Slice 2. The app doesn't use
them yet.

This is an outline. The limits, counts and odds depend on the picked request,
above all if it is Kontext, so the gate's revision sets them. The owner has
settled this much (Decisions 4 and 5):

- Start from the fifth candidate, with at most three revisions, tuned only on
  paintings already seen.
- Reject a broken frame, or one the picture's edge cuts off badly, so that it
  is painted again.
- Allow a thin strip of shadow beside a rail. Pale blotches and pale outlines
  are faults.
- Score once, on paintings from new concepts never used before, painted with
  the picked request and the hosted one if it differs, or today's if none was
  picked. Fix the limits before
  anyone views those paintings, and mark them before either cutout runs.
- The owner judges the result on a sheet that shows each frame in a real scene.
  That judgment is Slice 2's gate.
- If the candidate fails, the frame track ends, today's cutout stays and
  Slice 2 is marked `not kept`.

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
- Release a new `flux-artwork` version and retire the earlier ones. Saved
  artwork stays. A retry on it warns and offers the new version, as D70
  allows, and a build still running on an earlier one stops. Props use the
  same workflow, so prove that their pixels don't change for the same
  generated image.
- If Slice 6 didn't adopt the owner's pick, adopt it here as Slice 6
  describes.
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

### Slice 8: Compare props painted from the concept

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green

**Outcome** A scored comparison and a sheet for the owner's verdict (Decision 7).
The app doesn't change. Merging approves the methods and limits proposed here.

| Method | How it works |
| --- | --- |
| Today | The current `flux-artwork` version paints from the app's written request |
| Kontext | Gets the concept crop and "Replace everything around [object] with a plain flat light gray background. Keep [object] exactly as it is, with the same colors, shading, lighting and painted style." |

The slice covers:

- **Same finishing.** Prepare and finish both as the current `flux-artwork`
  version, with Kontext's own graph and settings swapped in. Record the version.
  The app's cutout, silhouette check and lighting apply unchanged. So does the
  build's check of each layer, which rejects a prop that enters the reel opening.
- **Shared runner.** Slice 5 needs the same Kontext step. Whichever is built
  first writes it in `tools/`, for any picture, request, seed, region and size,
  with or without an opening. The other reuses it. Neither waits, but their GPU
  runs must not overlap. Kontext stays on Desktop (D41, D55). Props paint at
  768 px, not Slice 5's 1024, to match today's props.
  [Earlier Kontext runs](../design/README.md#matched-prompted-redesign-evidence)
  kept fine detail at that size.
- **Concepts.** Tune on the trial's Temple and dark cove. Score four new ones: a
  watercolor village whose prompt names no props, a dark crypt in oil paint, a
  bright paper-cut candy kingdom, and a Japanese garden print with one prop
  partly hidden and one cut off. The last three prompts name one prop per side.
  Take the first of six fixed seeds that fits. Failing that, take the first with
  two props, cut one with the crop if needed, and report what is missing.
- **Fixed first.** Before any method runs, fix the requests, two seeds per prop,
  the opening and hand-set crops, with a tenth to spare around each object where
  the picture allows. List its visible parts and mark where it meets the ground.
  Both methods share one background per concept. That is 56 runs: 4 concepts, 4
  backgrounds, 16 for tuning Kontext, revision included, and 32 scored.
  Passed-over concepts add at most 20.
- **Object names.** Elements keep their default names, so [object] is the phrase
  the app reads from the prompt for that side, or "the main foreground object"
  without one.
- **Missing parts.** Asking Kontext to add something loosened the look. Only a
  cut-off prop also gets "Complete the part that is cut off". Its crop isn't
  padded, so it may come back smaller.
- **Freeze.** On the trial's saved cutouts, scaled to their scene crops, the
  chest's backdrop patches must fail and clean props pass. Correct the limits if
  not, then freeze them before any new run. Kontext gets at most one revision of
  its wording or the backdrop's gray, on the tuning concepts and the same for
  every object. Then score the new concepts once.

| A prop fails when, counting scene pixels at least half opaque | Applies to |
| --- | --- |
| The app's own checks reject it | Both |
| An 8 by 8 square fits inside leftover backdrop, scenery or painted shadow, marked by eye | Both |
| It touches the crop's edge for more than 8 px in a row | Both |
| By eye, it is another object, lacks a listed part or gains one nobody asked for | Kontext |
| The app's contact point is over 5% of the crop's height off the ground line, unless the prop was cut off | Kontext |

A rejected prop skips the other rows. Today's method never sees the concept, so
report its last two rows without failing it. Unlike a build, nothing is retried,
so both methods look worse here.

**Verify** Kontext qualifies with 12 of 16 passes on the new concepts, including
at least two in each, so that three styles can't hide a fourth that fails. At
most two more of its 16 results than of today's may fail any of the first three
rows. Its seeds barely differ, so 16 results are closer to 8 cases, and one bad
prop counts twice.

- **Marking.** Two markers judge shuffled, unnamed files. A disagreement is a
  failure. The methods look different, so this isn't truly blind.
- **What D15 asks for.** Assemble each background and its accepted props with the
  app's own code, hiding the reels and a placeholder frame. Hide, then move, each
  prop alone. Finished scenery shows where it was, and only the prop and its
  effects change. List every manual step.
- **Reported only.** The pale halo: the share of the outline at least 40 of 255
  levels lighter than what is on both sides. Clipped-glow warnings. How often a
  second seed clears a fault.
- **The owner's sheet.** Show every scored result beside its concept crop,
  enlarged and in the scene. A rejected painting appears uncut and marked. Is
  Kontext closer to the concept than today's in design, look and detail? Should
  it replace today's for new scenes? Qualifying is not a yes.

Synthetic tests in CI cover each measured limit. Record the results in the
[journey report](../journey-verification.md), and show the sheet either way.

Adoption would first need a new D15, and answers on hosted builds, Retry, object
names, missing parts, and placement and glow when a prop fills its crop.

## Considered and set aside

- **More `flux-variant/v4` settings.** Five strengths were already tried. They
  either kept the old look or lost the outline.
- **Kontext for shape changes.** It missed all four tries on 20 December, with
  detached leaves, a lost plinth and a clipped patch.
- **Larger renders or other style words for today's props.** Neither brought them
  closer to the concept. Dropping "game asset" kept the 3D look, and flat-painted
  wording changed the look but not the design.
- **Matching a Kontext prop's colors to the concept afterwards.** It added little
  once the wording kept the colors. It remains a backup.
- **A written description of the concept, for props or the background.** Deferred.
  It didn't give props the concept's design. It made backgrounds consistent
  across seeds, but painted an avenue instead of the concept's gateway, and one
  seed added a pyramid and people. Slice 8 shares one background between methods,
  so it can't answer this. The owner would first decide who writes it: the
  artist, or a vision model, which is a new dependency.
- **Erasing part of Structure Control's outline.** Not run. From the code, the
  erased picture gains a new edge at the cut, the blank area may be read as
  "leave this plain", and starting from noise loses the prop's color.
- **Nearly square frames or missing bottom rails in concepts.** The artist can
  fit the opening during review. New concept wording needs its own comparison.
- **A warning that reads the painting a second way.** It could flag leftover
  strips, but it needs a second rail reader, which is more than a short
  follow-up. Slice 7 rejects broken frames and flags fallbacks instead.
- **Rejecting every frame that touches the picture's edge.** At Slice 1's size
  that was three of eight golden and bronze paintings, one of them only at its
  corner ornaments. That alone would stop about one build in 20. Small contacts
  go to the owner on the sheet instead.
- **Room by wording alone.** A frame painted smaller in the same picture is
  stretched back to size and loses detail.
- **Other known misses.** Mismatched pairs, "the statue" missing the material
  method, pale polished gold and ragged Keep and Remove edges have other causes.
