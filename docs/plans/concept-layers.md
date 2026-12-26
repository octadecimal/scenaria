# Layers from the concept

**Status:** active
**Follows:** [Generation fidelity](generation-fidelity.md)

On 25 December 2026 the owner approved splitting the chosen concept into
layers instead of painting each layer from words, and this plan was written the
same day from a separate exploration. Merging it authorizes all ten slices.
Slices 6, 7 and 10 have gates, and the splitting method stays open until
Slice 5's comparison and the owner's pick.

[Planning index](../plans.md)

**Goal** After an artist chooses a concept, Build Scene turns that one picture
into a slot game screen that looks as good as the concept, in three layers. The
first useful milestone is a scene built in the app from a chosen concept, where
the screen at rest matches the concept, the symbols sit behind the frame's
rails and hiding the foreground shows a complete frame and scenery.

The three layers are:

- **Background:** the scenery.
- **Reels:** the frame's rails, its panel if it has one, the reel area and the
  symbols, which sit behind the rails so a game can spin them there. A panel
  is the surface inside some frames that the symbols sit on.
- **Foreground:** everything in front of the frame, as one layer.

Success is the owner looking at the built screen beside the concept and liking
it. Measurements support that judgement and don't replace it.

Other words used below:

- The **concept** is the picture the artist approved for Build Scene.
- **At rest** means no layer has moved, as the concept shows the scene.
- A **hidden area** is part of a layer that the concept doesn't show, because a
  layer in front covers it. A model has to invent it.
- The **reel area** is the opening inside the frame where the symbols go.
- A **key color** is one flat color that nothing else in the picture uses, so
  a program can find every pixel painted with it.

The layers must allow the symbols to spin behind the frame, the scene to drift
or animate slightly, and someone to hide or swap a layer. Landscape and
portrait need different arrangements. Portrait is later work.

## Why

**No layer of a built scene is the concept's own art.** Build Scene paints the
background, the frame and each prop from words and cuts them out
([D15](../design/README.md#creative-workflow)). An exploration on 25 December
2026 swapped one rebuilt layer at a time into eight concepts:

- The repainted frame and props cost the most. Their design was plainer, their
  size and light were wrong, and they didn't sit on the ground.
- The repainted background cost less on its own, but it changed the
  composition, so nothing else matched its light.
- Today's method rejected its own frame on 3 of 8 concepts, with both seeds,
  and 4 of 16 props.

[Generation fidelity](generation-fidelity.md) found the same. The owner saw no
good frame in 8 of 16 sets, and no prop painted from the concept qualified.

**Two ways of splitting the concept worked well enough to compare.** Every
trial ran on one machine: ComfyUI 0.25.0, an RTX 4070 Ti with 12 GB, FLUX.1
dev, FLUX.1 Kontext dev and BiRefNet. The concepts were 1152 × 672 px, all from
one concept recipe. Each result is one try unless noted. The agent that ran
the exploration judged the results, so they are engineering results, not
artist acceptance. Pictures, wording and scripts stay outside the repository.

*Staged removal.* Kontext, an image-editing model already installed, edits the
concept in stages. One or two edits remove the foreground objects and another
removes the frame. From the picture without the foreground, a last edit paints
the inside of the frame a key color to mark the reel area. A layer is cut where
two stages differ, so every visible pixel stays the concept's own and only
hidden areas are invented. Each edit takes about 35 s, and a scene needs three
or four.

- With edit wording written by hand, all eight concepts looked right at rest.
  The frame separated on 7 of 8. On the eighth, a stage whose frame is its
  curtains, the frame stayed in the background and the scene still played.
- On four new concepts, with wording taken automatically from the concept's
  text, one was clean and two were usable with faults: invented clutter behind
  an object, and a frame only partly separated. The fourth was unusable
  because the concept had no frame. There the key-color edit found no large
  central area, so that edit also works as a check of the concept.
- At rest, 1 to 6% of the pixels outside the symbols differed from the concept
  by more than 10 levels, in thin bands along layer edges.
- Hidden areas were sometimes wrong. One wall needed three extra tries, another
  scene kept leftover branches and a dark patch, and small scenery items moved.
  Cut edges looked rough under large movement. A frame that is part of the
  scenery couldn't be separated.
- For portrait, one more edit repainted the background tall and a fixed rule
  refitted the reels and foreground. 7 of 8 looked right, though one rule
  placed them roughly.

*A layer-splitting model.* Qwen-Image-Layered, under the Apache 2.0 license,
returns a background and see-through layers in one step. It needs 30.2 GB in
three files, and ComfyUI 0.25.0 runs it with built-in nodes. A split took
about 130 s on the 12 GB card, which can't hold the whole model. It ran on the
same eight concepts, with the concept's own text, three layers and one seed:

- The background was clean on all eight. Hidden areas were better than staged
  removal's: no leftover branches, and scenery items stayed put.
- Objects came off whole, with soft edges.
- It chooses what to take off and couldn't be steered. The frame became its own
  layer on 4 of 8, once exactly as wanted. On 3 it stayed in the background,
  and on 1 nothing came off.
- The layers weren't always the three wanted. The frame and objects could share
  a layer, and an object could stay in the background.
- At 1152 × 672 px it failed, taking off one small object. At 768 × 448 px it
  was consistent across three seeds on one concept, so its pixels are soft. The
  builds kept the concept's pixels and took only the model's transparency and
  hidden areas. About 1 to 2% of pixels then differed at rest.
- A second pass on the background never fully freed the frame. It failed on
  two concepts and partly worked on a third. Asking for four layers didn't
  separate the frame from the objects.

| Need | Staged removal | Layer-splitting model |
| --- | --- | --- |
| Symbols behind the frame | Yes when the frame separates or has a panel: all 8 played | Yes, though on 4 of 8 the reel area came from the key-color edit |
| Slight drift | Yes, with rough edges on large moves | Yes, with softer edges |
| Hide the foreground | Yes | Only what it took off |
| Hide or swap the frame | 7 of 8 | 4 of 8 |
| Portrait | 7 of 8 with one more edit | Not tested |

Neither method is ready to be the default on this evidence. The hand-written
wording that made staged removal look right isn't available in the app, and the
layer-splitting model couldn't be steered. A mix of the two is untested.

## Decisions

1. **Split the concept, method open** (25 Dec 2026). The owner said "yes, go
   ahead with splitting the concept. But I'm open to still exploring". It is
   recorded as [Decision 8 of generation fidelity](generation-fidelity.md#decisions).
   It approved the direction only. It chose no method or model and changed no
   generation default.
2. **Three layers, no separate props for now** (25 Dec 2026). The owner said
   "having just a separate background, reels, and foreground for a game that
   looks great would be a huge win", and that an object such as a vase "can
   just be part of a foreground". Separately movable props are outside this
   plan.
3. **Stay open about technique** (25 Dec 2026). The owner asked for creative and
   open-minded solutions, without "getting hung up on any particular
   technique".
4. **Qwen-Image-Layered may be downloaded and tested** (25 Dec 2026). This
   allows the test in Slice 5. It doesn't adopt the model as an app dependency.

The [rules for changing generation defaults](../../AGENTS.md#changing-generation-defaults)
also apply. Compare the old and new methods on the same scenes and criteria,
record the inputs, manual steps, results and trade-offs, and revise the design
decision before the default changes. Keep engineering results separate from the
owner's verdict.

## Proposed design

Merging this plan approves the proposals in this section and in the slices.
They are not decisions the owner has already made.

### How the recommendations are treated

The exploration made seven recommendations, and its evidence suggested three
more choices.

| Recommendation | Proposed | Where |
| --- | --- | --- |
| Make layers from the concept the way a chosen concept becomes a scene, replacing painted backgrounds, frames and props | Adopt. Symbols don't change: the runtime reels keep the provisional set ([D46](../design/README.md#first-milestone)). | Slices 8 and 10 |
| Keep the method open and compare candidates in one matched comparison first | Adopt | Slice 5 |
| Keep the concept's own pixels wherever the concept shows them, and use a model only for hidden areas | Adopt, as one shared function that every method goes through | Slice 3 |
| Check the concept before splitting: one large central reel area must be found, and a failure says so plainly | Adopt | Slices 4 and 8 |
| When a frame can't be separated, keep it in the background and still play | Adopt | Slices 2, 5 and 8 |
| Revise D15 and the D10 evidence, with rationale, before the default changes | Adopt | Slice 6 |
| Portrait and separate props from the foreground's objects are later work | Defer. They are named under [Later work](#later-work). | None |
| Cut each foreground object out separately and keep the cutouts | Defer. The concept is kept, so a later plan can cut its objects again. | None |
| Run the layer-splitting model at 768 × 448 px | Adopt for Slice 5, the only size that worked | Slice 5 |
| Word the edits automatically from the concept's text | Adopt. Artists can't write edit wording ([D48](../design/README.md#first-milestone)), so no counted run uses hand wording. | Slice 5 |

Each adopted mechanism is stated in its slice with what it must achieve and how
the slice checks it.

### The three-layer scene

The editor shows the layers frontmost first, as it does today
([D11](../design/README.md#scene-and-runtime-contracts)):

1. **Foreground:** one picture with transparency, and no separate glow or
   shadow. The concept's own shadows stay in its pixels.
2. **Reels:** a group holding, frontmost first, **Frame** (the rails, with the
   reel area left clear), **Runtime reels** (the symbols) and **Panel** (the
   surface behind the symbols). The Frame and Panel appear only when the split
   separates them. Otherwise they stay part of the background, and the symbols
   still play in the reel area.
3. **Background:** the scenery, with no transparent pixel.

Concept review approves Background, Reels with its Runtime reels, and
Foreground. The build adds Frame and Panel inside Reels when it separates them,
as it adds each prop's artwork, glow and shadow today. Scenes that have props
stay valid, including the tour sample and scenes built before Slice 8, and
keep their tools.

### Where the new method runs

Kontext runs only in the local app today. Like Structure Control and the
redrawn outline, it shares the FLUX.1 dev non-commercial license family, and
hosted use needs a separate license review
([D41](../design/README.md#first-milestone), D55). Staged removal, the mix and
the reel-area check in Slice 4 all use Kontext.

Proposed: follow the drawn shape change. If the picked method needs a model
that only the local app may run, the local app switches in Slice 8. The hosted
app keeps today's Build Scene and says why, until a license review allows the
model there or the owner chooses otherwise. Slice 10 waits for that. If the
picked method needs no such model, both apps switch together. Where the
reel-area check can't run, concept review keeps today's estimate of the
opening, which the artist corrects.

### Today's behavior and what happens to it

This plan replaces something members use, so Slice 1 records today's behavior
first and Slice 8 depends on that record. These are the behaviors known now,
with the proposed outcome for each. Slice 8 classifies each one as kept,
changed on purpose or dropped, and asks the owner before dropping anything the
record finds that this list doesn't name.

| Today | After Slice 8 |
| --- | --- |
| Concept review proposes Left subject, Right subject, Reel frame, Runtime reels and Background, with regions at fixed proportions of the picture | Changed. It proposes Background, Reels and Foreground. The opening starts from the reel area found in the concept. There are no subject regions to draw and no groups to make. |
| A name set in Edit plan changes what that prop paints | Dropped. Nothing is painted from names. Layer names stay editable. |
| The exact grid preview before Build Scene ([D33](../design/README.md#creative-workflow)) | Kept |
| Build Scene paints a background, then the frame and each prop, from words | Changed. It splits the concept with the picked method. |
| Previews appear as each layer is saved, then the first editable scene | Kept, with the split's layers as previews |
| A painted frame without a measurable opening is painted again, and three rejections in a row stop the build | Changed. A concept without a reel area can't be built, and concept review says so before Build Scene. A frame that can't be separated stays in the background, and Chat says so. |
| Flags for a missing or restored rail, a tight glow crop and an unusually smooth background patch | Changed. Rail and glow flags go, because the frame and objects are the concept's own. The smooth-patch flag stays for hidden areas. |
| Layers list: Background, Reel frame, Runtime reels, and each prop with its Artwork, Glow and Shadow | Changed to the [three-layer scene](#the-three-layer-scene) |
| Move, resize, hide, lock, undo, Compare concept, save, reopen and History | Kept |
| Retry a flagged layer with its saved method, and Regenerate frame | Changed. A three-layer scene offers no Retry for one layer, and Regenerate frame goes. A new build from Edit plan tries the next seed. |
| Local fill and Regenerate entire background for the background | Local fill is kept for hidden areas (Slice 9). Regenerate entire background isn't offered on three-layer scenes, because it repaints from words. |
| Refine a prop's cutout with Keep and Remove | Changed. It is also offered on Foreground and Frame (Slice 9). |
| A prompted change, an exact color, a material change or a drawn shape change on a selected prop | Kept on scenes with props. Not offered on three-layer scenes, which have none (Decision 2). |
| Linked glow and shadow for each prop ([D17](../design/README.md#scene-and-runtime-contracts)) | Not part of three-layer scenes. Kept on scenes with props. |
| Tours run on a sample scene with props | Kept |

### Repair tools

The frame and prop repairs were built for layers painted from words. No user
data is deleted under any proposal here: saved artwork, variants and history
stay.

| Tool | Proposed | Why |
| --- | --- | --- |
| Frame cutout work: fitting a painted frame to the opening, restoring lost rails, the rail gap and restored-rail flags, and Regenerate frame | Retire in Slice 10 | The frame is now the concept's own, so there is no painted frame to fit, repair or flag |
| Drawn shape change ([generation-fidelity/4](generation-fidelity.md#slice-4-adopt-the-accepted-shape-method)) | Keep unchanged for props | A three-layer scene has no prop to reshape. The tool returns with separate props, and its tour runs on the sample. |
| [Prompted redesign](prompted-redesign.md) of a prop, including exact color and material changes | Keep unchanged for props | It changes one prop and keeps the rest of the scene unchanged ([D41](../design/README.md#first-milestone)). One shared foreground can't isolate a single object. |
| Refine with Keep and Remove | Change: also refine the Foreground and Frame against the concept | Rough cut edges are a known fault of both methods |
| Local fill | Change: also repair a hidden area of the Background or Panel | Wrong hidden areas are the other known fault |
| Regenerate entire background | Retire on three-layer scenes, and remove in Slice 10 | It repaints from words and loses the concept's pixels |
| Retry a flagged layer | Change: not offered for one layer of a three-layer scene. A new build from Edit plan tries the next seed. | The layers come from one split and must agree at rest, so one layer can't be split again alone. Kontext's seeds also barely differ, so a retry may repeat a fault. Refine and Local fill are the repairs. |

### Open questions and proposed answers

1. **Which method becomes the default.** Slice 5 compares them and the owner
   picks. Proposed: the owner's pick on the sheet decides, not a count, and
   "none" is a valid answer. Slices 6, 7, 8 and 10 wait for the pick. Slices
   1, 2, 3, 4 and 9 are the same for every method and don't. If the owner picks
   none, a plan revision marks Slices 6, 7, 8 and 10 not kept or replaces them.
2. **Whether the workspace plan's artist journeys wait.**
   [workspace/22](workspace.md#slice-22-two-complete-creative-journeys) is in
   progress and owned by its build, so this plan doesn't edit it. Its artist
   runs require acceptable art, and the evidence above names today's
   per-layer painting as why builds look worse. Proposed: the two artist runs
   wait for Slice 8. Its steps also name two props: move one, hide the other,
   and prompt a selected prop. Proposed, in Slice 6's revision of D47: drift
   the foreground slightly and hide it, and refine its edge with Keep and
   Remove. The prompted change of a prop returns with separate props. The
   workspace build adapts its own section once Slice 6 merges, before its
   artist runs resume.
3. **What happens to the frame and prop repair tools.** See
   [Repair tools](#repair-tools). Slices 9 and 10 carry the changes.
4. **Whether Qwen-Image-Layered may become an app dependency.** It matters only
   if the pick uses it. Proposed: Slice 7's gate asks the owner then, with
   Slice 5's figures for size, time and memory. The model would be provisioned
   on the machine that runs ComfyUI, like the other models. The app never
   downloads it.
5. **Portrait.** Proposed: a later plan. D40 finishes one orientation first,
   the scene document holds only a landscape layout, and the layer-splitting
   model has no portrait result yet.
6. **Where the new method runs.** See
   [Where the new method runs](#where-the-new-method-runs). Merging approves
   that proposal, and the owner can change it before Slice 8 starts. Slice 10's
   gate depends on it.

## Slices

Only Slices 6, 7, 8 and 10 wait for the method. The others are the same for
every method. Slice 9 sits before Slice 8 below, out of number order, because
Slice 8 depends on it.

| Can start together | After |
| --- | --- |
| Slices 1, 2, 3 and 4 | This plan merges |
| Slice 5 | Slices 3 and 4 |
| Slice 9 | Slices 2 and 3 |
| Slices 6 and 7 | Slice 5 and the owner's pick |
| Slice 8 | Slices 1, 2, 3, 4, 6, 7 and 9 |
| Slice 10 | Slice 8, and its gate |

Slice 3 owns the rule that keeps the concept's pixels. Slices 5, 8 and 9 call
it and never copy it. Slice 2 owns the scene contract. Slices 2 and 9 change
editor files that [guided tours](guided-tours.md) and its open pull request
#172 also change, so the build orders those merges. No slice deploys, and none
changes the hosted app's generation without the answer above.

Slices without a `Risk` were judged to carry none of the listed kinds. Slice 6
changes only a document. Slices 3, 4, 5, 7 and 9 add code that no member can
reach until Slice 8, and none of them changes stored data.

### Slice 1: Record how Build Scene works today

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Touches:** `docs/journey-verification.md`, `tests/browser/**`, `tests/journey-*.ts`, `tests/build.test.ts`, `tests/live-*.ts`

**Outcome** A record of what members do and see from an approved concept to
the first editable scene, and of every repair the editor offers on each layer,
with the test that proves each behavior. Nothing changes for members.

The slice covers:

- Record each behavior in
  [Today's behavior](#todays-behavior-and-what-happens-to-it), and any other
  found on the way, with the control's words, the Chat messages and flags, and
  the layers list.
- Name the test that proves each one. Where none does, add a browser journey
  with the deterministic provider, or say why no test can.
- Attach screen captures of the synthetic journey to the pull request. Don't
  commit them.
- List the behaviors found that this plan doesn't name, so the owner can decide
  on them before Slice 8.

**Verify** Every listed behavior has a test or a reason. The new journeys pass
in CI against today's Build Scene.

### Slice 2: Scenes with three layers

- **Status:** authorized on Dec 25, 2026
- **Merge:** after testing
- **Risk:** data
- **Touches:** `libs/contracts/scene.ts`, `libs/contracts/concepts.ts`, `libs/scene/**`, `libs/renderer/**`, `libs/testing/**`, `apps/editor/scene/**`, `apps/editor/live/LiveScene.tsx`, `apps/editor/renderer.ts`, `tests/contracts.test.ts`, `tests/scene-*.ts`, `tests/renderer.test.ts`, `tests/browser/**`

**Outcome** A saved scene can hold the
[three-layer scene](#the-three-layer-scene). The worker's composite, the PixiJS
renderer and the editor's Layers list draw it, and the artist can hide, move,
lock and undo each layer. Every saved scene, including the tour sample, opens
as before. Nothing changes for members yet, because no build makes a
three-layer scene until Slice 8.

The slice covers:

- Widen the approved plan and the built scene. Each still needs one background
  and one runtime reels container. A frame and props become optional, and a
  scene has at most one foreground. Frame and Panel may sit only inside the
  Reels group, and the build may add them there (Decision 2).
- Make Foreground and Panel pictures with a mask and no glow or shadow
  children.
- Take draw order from the tree alone, so the symbols draw above the Panel and
  below the Frame.
- Keep prop-only tools off the new layers.
- Add a synthetic three-layer scene to `libs/testing`, and a preview like
  Lantern garden for the owner's test.
- Add no schema version and no migration. Every stored document still parses.

`Risk` is data because a mistake in the widened schema could stop saved scenes
from opening. Expect about 700 changed lines.

**Verify** Every existing fixture and the tour sample parse and draw exactly
as before. The synthetic scene composites to its known picture in the worker
and the renderer within 1 level, with the symbols between Panel and Frame.
Hiding Foreground shows the known background, a scene without a Frame still
draws its symbols, and moving Reels moves its children together. The owner
opens an existing project and the three-layer preview.

### Slice 3: Layers that keep the concept's pixels

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Touches:** `libs/concept-layers/**`, `tests/concept-layers.test.ts`

**Outcome** One shared function turns a concept, each layer's coverage and a
method's fill for hidden areas into the layers' pictures, and measures how the
result differs from the concept at rest. Coverage is how opaque a layer is at
each pixel. Every method in Slice 5 and the build in Slice 8 go through this
function, so no method paints over a pixel the concept shows. Nothing changes
for members.

The slice covers:

- The function takes the concept, the Foreground's coverage, the Frame's and
  Panel's coverage when a method separates them, the method's opaque background
  and its fills for the Frame and Panel, and the reel area.
- A layer takes the concept's pixel wherever any of it shows at rest, that is,
  wherever the layers in front don't fully cover it. It takes the method's
  fill only where they do. Inside the reel area, the layer behind the symbols
  takes the method's fill when the method paints one there, so painted symbols
  don't show between the runtime ones. Otherwise it keeps the concept's
  pixels. The Frame stays clear there.
- At rest, the layers must reproduce the concept outside the reel area within
  1 level per channel. The exploration's builds differed in 1 to 6% of pixels
  along edges, and this rule removes those bands at rest. Slice 5 judges by eye
  whether it leaves halos when a layer drifts.
- Coverage and fills may come at another size, such as the layer-splitting
  model's 768 × 448 px. The function scales them to the concept's size the same
  way for every method.
- It reports three measures for Slices 5 and 8: the share of pixels outside the
  reel area that differ from the concept by more than 10 levels, any
  transparent pixel in the background, and any Frame coverage inside the reel
  area. Only the first may be above zero.

Expect about 500 changed lines.

**Verify** Synthetic concepts made from known layers, with soft edges and a
panel, reassemble within 1 level outside the reel area. Moving the Foreground
shows the known fill where it was hidden and the concept's pixels everywhere
else. A fill that differs from the concept changes nothing at rest. The same
coverage at two sizes gives the same layers.

### Slice 4: Find the reel area before splitting

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Touches:** `libs/provider/**`, `libs/contracts/operations.ts`

**Outcome** A versioned workflow asks Kontext to paint the inside of the
concept's frame a key color. A check then finds one large central area of that
color and returns it as a rectangle in concept pixels, or refuses the concept
in plain words. Nothing in members' flows calls it until Slice 8.

The slice covers:

- Add one curated workflow ([D69](../design/README.md#project-guidance-and-runtime-direction))
  on installed models, behind the same local grant as the other Kontext
  workflows. Its wording is fixed and names nothing from the concept.
- The area must be one connected region of the key color, near the middle of
  the picture and large enough for the grid. The slice sets these limits on
  synthetic pictures, and they are frozen before Slice 5's first counted run.
- A refusal says what is missing, such as "This concept has no clear reel area
  inside a frame." Slice 8 shows it.
- The exploration ran this edit on the picture without the foreground. Here it
  runs on the concept itself, before any split. Slice 5 measures whether that
  works as well, and a method may run it again on its own intermediate
  picture.
- Without the local grant, the check says it is unavailable, and callers keep
  today's opening estimate.

**Verify** With the loopback test double, a centered key-color rectangle is
found. An area off center, two small areas, a thin strip and no key color are
each refused. The graph uses only ComfyUI 0.25.0 core nodes and installed
models. One trusted run on two new concepts, one with a frame and one without,
gives the expected answers. The pull request records the run in words.

### Slice 5: Compare ways to split the concept

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 3 and Slice 4
- **Touches:** `tools/trial-layers.ts`, `tests/trial-layers.test.ts`, `tests/layer-scoring.ts`, `docs/journey-verification.md`

**Outcome** A matched comparison of three ways to split the concept, on the
same concepts, seeds and frozen criteria, recorded as the
[rules for generation defaults](../../AGENTS.md#changing-generation-defaults)
require, and a private sheet for the owner's verdict. No default changes
(Decision 1). A plan revision records the owner's pick.

The slice covers:

- There are three candidates (Decision 3). The first is staged removal. The
  second is the layer-splitting model at 768 × 448 px with three layers
  (Decision 4). The third is a mix, untested so far: the layer-splitting model
  first, then one Kontext edit to remove a frame it left in the background,
  then the key-color edit for the reel area. All three use Slice 4's check and
  pass their layers through Slice 3's function.
- Wording comes automatically from the concept's text, as the app would take
  it. [The direction parser](../../apps/worker/directions.ts) names the
  objects and the frame. No counted run uses hand wording, so the exploration's
  hand-worded results are a ceiling, not a baseline.
- At least 12 concepts are written for this test and weren't used in the
  exploration. Each is generated once with `flux-concept/v1` at 1152 × 672 px
  with a recorded seed. They include at least one frame that is part of the
  scenery, such as stage curtains, one concept with no bottom rail, one dark
  panel on a dark wall and one concept with no frame. Each candidate runs each
  concept with the same two seeds. The exploration's eight concepts may run as a
  separate set marked as seen, which doesn't count.
- Before the first counted run, the concept texts, seeds, wording rules, runner,
  Slice 4's limits and the criteria below are hashed. None changes afterwards.
- Markers who aren't told the method or seed mark these criteria by eye on
  shuffled pictures:
  - **Plays:** the reel area is found, the grid fits inside it, no painted
    symbol from the concept shows between the runtime ones, and where the frame
    separated, its rails draw over the symbols.
  - **Foreground hidden:** the frame and scenery are complete, with no hole,
    leftover piece of an object, invented object or moved scenery item.
  - **Reels hidden,** where the frame separated: the scenery behind it is
    complete, with no leftover rail.
  - **The three layers:** every foreground object is in the Foreground, and no
    part of the frame is.
  - **Frame:** separated, or kept in the background. Keeping it is counted, not
    a fault.
  - **Drift:** with the Foreground moved by 1% of the picture's width and Reels
    by 0.5%, no halo or rough edge shows at actual size.
  - **Concept check:** the concept without a frame is refused, and no concept
    with one is.
- The runner measures Slice 3's difference at rest, the time for each split,
  failures and manual steps. A difference above 0.5% is a runner fault to fix
  before scoring. Counted runs allow no retry and no manual step.
- The record sets out the trade-offs: model size, memory and time, the
  licenses, and what each method needs installed. Kontext is local only today,
  and the layer-splitting model is under Apache 2.0.
- A private sheet shows each concept beside each method's assembled screen and
  its view with the Foreground hidden, shuffled and unnamed. For each concept
  the owner says which they like, if any, and then picks a method or none. The
  pick decides, not a count. The verdict is recorded apart from the engineering
  results.
- The app never imports the runner. The runner's tests hold it to Slice 3's
  function and Slice 4's check byte for byte on synthetic pictures, so the
  comparison measures what the app would ship.
- A new section in the journey report gives the inputs, manual steps, counts
  and trade-offs in words and numbers. Pictures, concept texts and wording stay
  private.

Expect about 1,000 changed lines, mostly the trial runner.

**Verify** The runner's tests pass in CI on synthetic pictures without
ComfyUI. The record lists every counted split, with none dropped or retried.
The plan revision with the owner's pick merges before Slices 6 and 7 start.

### Slice 6: Record the design change

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 5
- **Gates:** a plan revision that records the owner's pick on Slice 5's sheet
- **Touches:** `docs/design/README.md`

**Outcome** The design brief says how new scenes are built and why, before any
default changes.

The slice covers:

- Replace D15 with layers from the concept and the picked method, with the
  rationale from Slice 5 and Decision 1. A short note keeps what D15 was and
  why it changed. The studies stay as they are.
- Add the comparison to the D10 evidence, with the owner's verdict apart from
  the engineering results.
- Revise D9 to the three layers (Decision 2), D17 to say three-layer scenes
  keep the concept's own shadows, and D41 to say a prompted change applies to
  scenes with props.
- Revise D47 as proposed in
  [the open questions](#open-questions-and-proposed-answers), so the workspace
  build can adapt its artist journeys.

**Verify** The plan and mockup checks pass, and every changed link resolves.
The owner reads the revised decisions in the pull request.

### Slice 7: Workflows for the picked method

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 5
- **Gates:** the plan revision that records the owner's pick also sets this
  slice's workflows and checks, and the owner approves Qwen-Image-Layered as an
  app dependency if the pick uses it
- **Touches:** `libs/contracts/operations.ts`, `libs/provider/**`, `apps/worker/layer-provider.ts`

**Outcome** Curated, versioned workflows for the picked method, and one
provider operation that returns each layer's coverage and the method's fills
for Slice 3's function. Nothing in members' flows calls it until Slice 8.

The slice covers:

- Take the graphs from Slice 5's runner without changing a setting, so the app
  gives the comparison's result.
- Probe for every model the method needs. A missing model reports a missing
  dependency, as other workflows do.
- Record the workflow ID and version with each layer
  ([D69 and D70](../design/README.md#project-guidance-and-runtime-direction)).

**Verify** On the loopback double, the graphs equal the runner's for the same
inputs. One trusted run on three of Slice 5's concepts repeats their counted
results.

### Slice 9: Repair a concept layer

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 2 and Slice 3
- **Touches:** `libs/refinements/**`, `libs/contracts/jobs.ts`, `apps/worker/refinements.ts`, `apps/api/refinements.ts`, `apps/api/README.md`, `apps/editor/live/LiveScene.tsx`, `apps/editor/live/inspection.tsx`, `tests/refinements.test.ts`, `tests/refinement-routing.test.ts`, `tests/live-*.ts`, `tests/browser/**`

**Outcome** On a three-layer scene, Refine with Keep and Remove corrects the
edge of the Foreground or Frame against the concept, and Local fill repaints a
wrong hidden area of the Background or Panel. Both keep the original for
comparison and change the scene only when the artist applies the result.
Nothing changes for members until Slice 8 builds such scenes.

The slice covers:

- The artist marks Keep and Remove on the concept, as on a prop today
  ([D16 and D49](../design/README.md#creative-workflow)).
- A changed edge runs Slice 3's function again, so the layers behind take the
  concept's pixels wherever they now show.
- Local fill uses the existing local fill workflow, inside hidden areas only.
  Pixels the concept shows stay the concept's.
- The prop tools stay as they are for props.

**Verify** On the synthetic scene, Remove marks shrink the Foreground and the
difference at rest stays within 1 level, because the Background shows the
concept's pixels where the Foreground was. Keep marks restore the edge. Local
fill changes only hidden pixels. Compare, Apply, Undo and Restore Original work,
and reopening keeps both versions.

### Slice 8: Build scenes from the concept

- **Status:** authorized on Dec 25, 2026
- **Merge:** after testing
- **Depends on:** Slice 1, Slice 2, Slice 3, Slice 4, Slice 6, Slice 7 and Slice 9
- **Risk:** data
- **Touches:** `apps/worker/build.ts`, `apps/worker/build-art.ts`, `apps/worker/build.md`, `apps/worker/concepts.ts`, `apps/worker/creative.ts`, `libs/concepts/**`, `libs/contracts/concepts.ts`, `libs/contracts/jobs.ts`, `apps/editor/concept/**`, `apps/editor/home/Review.tsx`, `tests/build.test.ts`, `tests/layer-publication.test.ts`, `tests/concept-plan.test.ts`, `tests/concepts.test.ts`, `tests/journey-*.ts`, `tests/browser/**`, `docs/journey-verification.md`

**Outcome** Build Scene splits the chosen concept into background, reels and
foreground with the picked method, wherever that method may run.

**Changes for members** In concept review, the opening starts from the reel
area found in the concept, and a concept without one says so plainly and can't
be built. The plan lists Background, Reels and Foreground, with no subject
regions to draw or props to name. Build Scene shows the split's layers as
previews and opens a scene whose layers keep the concept's look. Hiding the
Foreground shows the frame and scenery. A frame that can't be separated stays in
the background, and Chat says so. The rail and glow flags are gone. If the
method needs a local-only model, the hosted app keeps today's Build Scene and
says why.

The slice covers:

- Run Slice 4's check with each new concept, which adds about 35 s, and use its
  rectangle as the opening estimate. This is proposed so the artist learns
  before editing the plan. Where the check can't run, the estimate stays as it
  is today.
- Propose the new breakdown in [the concept worker](../../apps/worker/concepts.ts)
  and show it in concept review.
- Split with Slice 7, assemble with Slice 3, publish the previews and
  initialize the scene. Retries keep today's limits of two for each step and
  six for each job, and vary the seed.
- Keep an unseparated frame in the background and still initialize a scene that
  plays (recommendation 5).
- Classify every behavior in Slice 1's record as kept, changed on purpose or
  dropped, and cite this plan for each drop. Ask the owner before dropping one
  this plan doesn't name.
- Update [the build notes](../../apps/worker/build.md).
- Note in the pull request that this answers the gate on
  [guided-tours/7](guided-tours.md#slice-7-prompt-to-scene). That plan's
  revision is separate.

`Risk` is data because Build Scene writes new kinds of scene documents and
artwork records. Expect about 900 changed lines.

**Verify** A synthetic build journey with the deterministic provider turns a
concept with a reel area into a three-layer scene, refuses one without a reel
area before any build, and plays a scene whose frame stayed in the background.
Each behavior in Slice 1's record matches its classification. A trusted run in
the local app on at least three new concepts, one of them awkward, uses only
Scenaria's UI ([D48](../design/README.md#first-milestone)) and reports the
difference at rest. The owner builds a scene from a new prompt, compares it
with the concept at rest, hides the Foreground and drifts each layer.

### Slice 10: Retire painting layers from words

- **Status:** authorized on Dec 25, 2026
- **Merge:** after testing
- **Depends on:** Slice 8
- **Gates:** the hosted app no longer builds scenes with today's method, as
  [Where the new method runs](#where-the-new-method-runs) describes
- **Touches:** `apps/worker/build-art.ts`, `apps/worker/directions.ts`, `apps/worker/refinements.ts`, `apps/editor/live/LiveScene.tsx`, `libs/provider/**`, `libs/assessment/**`, `libs/refinements/**`, `tools/trial-requests.ts`, `tools/trial-props.ts`, `tests/**`

**Outcome** Code that only painting layers from words used is removed. Saved
scenes and their artwork stay.

**Changes for members** On scenes built before Slice 8, retrying the
background, the frame or a prop's painting, Regenerate frame and Regenerate
entire background say the method is no longer available, as any retired
workflow does ([D70](../design/README.md#project-guidance-and-runtime-direction)).
Those scenes still open and edit, and their props keep the prompted and drawn
changes.

The slice covers:

- Remove the background and layer painting workflows that only Build Scene
  uses, and the word splits that only feed them. Remove painted-frame fitting,
  rail restoring, the rail gap and restored-rail flags, and the prop repairs
  that only painted props use.
- Remove the trial runners and scoring code that measure painted frames and
  props. Git history keeps them.
- Keep anything another tool still imports, such as the direction parser if the
  picked method uses it. Trace each removal by its imports.

Most changed lines are deletions.

**Verify** Every suite passes. A scene built before Slice 8 opens, edits and
shows the plain message on a retired retry. The tour sample is unchanged.

## Later work

- **Portrait.** A later plan. Staged removal's extra edit gave 7 of 8, with
  rough placement by one rule.
- **Separate props from the foreground.** A later plan can cut the concept's
  foreground objects again and bring back moving, hiding and redesigning a
  single prop (Decision 2).
- **A prompted change to the whole foreground or background.** Not planned.

## Considered and set aside

- **Building up**, by painting the scenery, then adding the frame, then the
  objects. It never reached the concept's look, and adding objects disturbed
  the frame in 5 of 9 edits.
- **Painting the concept so it separates more easily.** The look held in 5 of
  6, but the splits were no cleaner.
- **Using the concept unchanged as the background.** It matches at rest, but
  nothing can move or be hidden.
- **Today's per-layer painting.** See [Why](#why).
- **A second pass of the layer-splitting model, or asking it for four layers.**
  Neither freed the frame.
- **Running the layer-splitting model at the concept's full size.** It failed
  at 1152 × 672 px.
- **Hand-written edit wording.** It worked best, but an artist using only
  Scenaria can't supply it.
- **Keeping each foreground object's cutout now.** Separate props are out of
  scope, and the kept concept lets a later plan cut them again.

## Risks

- **Twelve concepts are still few,** and all come from one concept recipe. The
  comparison names its awkward cases, and the owner's verdict decides. Slice 8
  adds a trusted run on new concepts.
- **Automatic wording is weaker than hand wording.** On four fresh concepts
  only one was clean. Slice 5 measures this directly, and the mix doesn't depend
  on wording to find objects.
- **Hidden areas can be wrong.** One wall needed three extra tries. Slice 9's
  repairs and Slice 5's "Foreground hidden" mark address it, and a retry may
  repeat a fault.
- **Edges can halo when a layer drifts.** Slice 3 keeps the concept's pixels at
  rest, which may show soft edge colors once a layer moves. Slice 5 judges
  drift at actual size.
- **The layer-splitting model doesn't fit in 12 GB.** It took about 130 s and
  may swap with the FLUX models on a busy machine. Slice 5 records time and
  memory, and Slice 7's gate asks the owner before adopting it.
- **A local-only model leaves the hosted app behind.** It keeps today's Build
  Scene and says why until a license review or the owner's choice.
- **Shared editor files.** Slices 2, 8 and 9 touch files that the guided tours
  slices also change. The build orders those merges, and this plan edits none
  of the tours' sections.
