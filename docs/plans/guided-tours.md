# Guided tours

**Status:** active

The owner asked for this plan on 25 December 2026 and approved a working study
of the first tour the same day. All seven slices are authorized. Slice 7 has a
gate.

[Planning index](../plans.md)

**Goal** Anyone can open Tours and watch a short tour of a current workflow in
the real editor, on a sample scene. They can take over at any moment, and come
away able to do it on their own project. The first useful milestone is the
Tours menu with **Redesign a prop**, after Slice 2.

## Why

- **No help in the app.** Scenaria has no tour or in-app help. Its workflows
  have hidden rules: words choose the method, a result waits as a candidate,
  and a shape change needs a drawing.
- **The study works.** It ran the real [LiveScene](../../apps/editor/live/LiveScene.tsx)
  on sample data and played eight steps in 74 seconds. Taking over, **Next**,
  **Back** and **Replay** worked in Chromium at 1440 × 900 and 1100 × 720.
- **Long tours shrink.** Another of the owner's products began with a hands-on
  tour of about 10 minutes and ended with one hands-free tour of about 2, on
  isolated data, opening on the finished result.
- **Tour engines grow.** That product's controller reached about 1,950 lines,
  with state bugs around moving between steps, retries and **Back**. This plan
  keeps the player small and each tour a list of steps.

Not checked in the study: reduced motion, keyboard-only use, screen readers,
windows narrower than 1100 px, real generation, and accounts with generation
off.

## Decisions

1. **Short tours, one for each workflow** (owner, 25 Dec 2026). Each runs about
   30 to 75 seconds, with **Play all** to run them in order. Start with
   Redesign a prop.
2. **The study sets the pattern for every tour** (owner, 25 Dec 2026, "Yeah I
   like it."). A tour plays itself with a virtual cursor. A click or key in the
   editor stops it and hands over control. It always runs on a sample scene, so
   a person's projects are never touched.

## Proposed design

Merging this plan adopts these choices. They are proposals, not decisions the
owner has already made.

### The tours

| Tour | Line in the menu | Needs | Slice |
| --- | --- | --- | --- |
| Redesign a prop | Describe a new look, compare it and apply it | Generation | 2 |
| Arrange the scene | Move, resize, lock and undo | Nothing | 3 |
| Draw a shape change | Widen a base or add a part by drawing it | The local app | 4 |
| Fix a cutout | Repair an edge that was cut badly | Generation | 5 |
| Find earlier work | Search Chat and restore from History | Nothing | 6 |
| Prompt to scene | From your first prompt to editable layers | Generation | 7 |

The menu lists only tours that exist, in this order.

Every tour can be watched by every account, and the app says when an account
can't do the same on its own projects. The row and the opening card add one
line: "Generation is off for your account, so you can only watch this for now."
or "This runs only in the local app." These come from `generationDisabled` and
`localMaterialRouting` in the [session](../../apps/editor/home/http.ts). The
sample itself always behaves like the local app, as in the study.

### The sample can't reach a project

Replacing `window.fetch`, as the study did, is not acceptable in the app.
`LiveScene` already receives its project through two objects, but some calls go
around them:

| Where | Goes around by |
| --- | --- |
| `LiveScene` and [Blocked](../../apps/editor/live/Blocked.tsx) | Calling `resource(document.path, …)` for candidates, refinements and job control |
| [Thumbnail](../../apps/editor/live/Thumbnail.tsx) | Calling `artwork(client.file(id), …)` when the pixels aren't loaded |
| [The drawing step](../../apps/editor/live/shape.tsx) | Reading and writing `localStorage` itself |

Slice 1 moves all three behind the `DocumentSession` that
[openProject](../../apps/editor/live/session.ts) returns. The real one uses
HTTP and `localStorage`. The sample's uses memory. `LiveScene` also asks for
only the client calls it makes: comparison readiness, compare, control, job and
history. The sample then has no URL, file path or event stream to give it.
History and scene edits need nothing new, because
[revisions](../../apps/editor/scene/revisions.ts) and `SceneController` already
take their transport and their confirmation question as arguments.

A sample edit goes through `applyEdit`, the function the server uses. A sample
job returns a prepared result. No server or database change is needed.

### What moves out of `tests/`

[UI Revision v2](ui-revision-v2.md#proposed-design-and-integration) keeps the
test adapters out of the shipped editor. That stays true for the adapters, the
simulated failures and the 66-entry story. Two things move on purpose: the
Saffron Quay scene, from `harborScene` in the
[fixture](../../tests/workbench-fixture.ts), and its artwork sheet. A tour needs
a complete scene that is known to work, and the study was approved on this one.
The tests import both from their new place, so there is one copy.

The sheet is a 285 KB PNG of drawn, synthetic art. Keep it a PNG. The
[hosted app](../../apps/api/private-dev.ts) serves only `.js`, `.css`, `.svg`,
`.png` and `.webmanifest` files from `/assets/`.

### Where a tour lives

- **An overlay, not a page.** The [editor](../../apps/editor/home/Editor.tsx)
  shows the tour over whatever is open, and the address stays the same. A new
  route would need a server change, because the hosted app serves only Home and
  projects. It would also reload the page and lose unsent prompts.
- **The open project waits underneath.** It is hidden with React's `Activity`,
  which the editor already uses during a sign-out check. Its events and saving
  stop while hidden. Selection, unsent prompts, marks, open drawings and undo
  stay. A brush stroke in progress is dropped.
- **Unsaved edits are saved first.** If the scene is still saving, the menu
  says "Saving your changes…" and the tour starts when that finishes. If it
  can't save, because of a conflict or a lost connection, the tour doesn't
  start: "Your last change isn’t saved yet. Save it, then start a tour." Hiding
  the project also removes its warning about leaving with unsaved work, so a
  tour must never hide unsaved work.
- **Back to my work** and **Exit** remove the sample and show the project or
  Home again. The project reconnects and reads the latest scene, as it does
  after a sign-out check. Reloading the page also ends the tour.
- **Nothing else leaves the page.** In the sample, the Scenaria name in the bar
  isn't a link, because following it would unload the hidden project. **Tours**
  is unavailable while Home is creating a project, because the page then moves
  to that project by itself.
- **Loaded on demand.** The button, menu and list of tours are in the main
  bundle. The player, sample and artwork load when a tour starts. Like a
  project, a tour loads `pixi.js/unsafe-eval` first, because the hosted app's
  security policy blocks `eval`. Artwork loads as an image from the same site,
  which that policy allows.

### How a tour runs

- **A step is data.** It has a title, body, optional note, the control to
  highlight, what to ask the person to try, a list of actions, reading times
  and a `done` test. Actions are click, type, press a key, drag, set a slider
  and wait for something. The player holds all the behavior.
- **`done` means ready for the next step.** It reads the sample's own saved
  data and the state of marked controls, never the wording on the page.
- **One way to move.** **Back**, **Replay** and **Resume tour** rebuild the
  sample and replay the earlier steps instantly. **Next** goes straight on when
  the step is done, and performs it in place when nothing has touched the sample
  since the last step. After a takeover or a partly played step it rebuilds
  first. Nothing tries to repair a sample the person has changed.
- **Finding controls.** Steps use a small, typed list of names, written as
  `data-tour` attributes on the real controls and looked up only inside the
  sample. Changing a label can't break a step. The player scrolls any target
  into view, wherever it is.
- **Telling a person from the tour.** The browser marks real input as trusted
  (`isTrusted`) and the tour's own as not. A trusted press, click, key or text
  entry inside the sample hands over control. Scrolling, Tab and modifier keys
  don't. Screen readers and voice control often send only a click, so listening
  for presses alone would miss them.
- **Dragging.** A page can't capture a pointer that isn't real, so a simulated
  drag can fail or do nothing. A check in Chromium confirmed that cutout marks
  would ignore one. One shared helper skips capture for untrusted events. Slice
  2 uses it for the divider, and Slices 3 and 5 for the canvas and the marks.
- **Ending a drag.** The divider and the marks end a drag only when capture is
  lost, so a simulated one would stay open and block the next real one. Make
  both also end on release and on cancel, as the canvas does. The player always
  finishes with a release. If a person takes over midway, it cancels its own
  drag before their press reaches the control.
- **Confirmations.** While the tour acts, it answers the editor's question
  itself and the card says the editor asks first. When a person acts, they get
  the real dialog.
- **When a step fails.** A step that can't find its control or finish within 10
  seconds stops the tour. The card says "This step didn’t finish. Replay the
  tour, or go back to your work." Hidden browser tabs pause the tour, so waiting
  there doesn't count.
- **Following the control.** While a highlight is showing, its position is read
  once per frame. Nothing runs when no tour is open.

### Keyboard, screen readers and window size

- **Focus** starts on **Pause** in the card. If the tour's own action moves
  focus into the editor, the player puts it back. After a person takes over,
  focus is theirs.
- **F6** moves between the card and the highlighted control. The card's
  description says so.
- **Escape** depends on where focus is. In the menu it closes the menu. In the
  card it leaves the tour. In the editor it does what the editor does today,
  such as closing a review, and counts as taking over.
- **Announcements.** Each step's number, title and text are read once, politely.
  Changes of status are read separately. The cursor and highlight are hidden
  from screen readers.
- **Reduced motion.** A tour starts paused, with no traveling cursor, and text
  appears whole. **Next** performs each step.
- **Size.** Tours need a window at least 1100 px wide, the point where the
  [Workbench](../../apps/editor/Workbench.tsx) shows both side panes. Below it,
  the rows are unavailable: "Tours need a window at least 1100 px wide. Widen
  this window to start one." A tour that becomes too narrow pauses and says the
  same.

### Keeping tours correct

- **One browser journey for each tour**, in CI, against the built app, with two
  passes. The first uses reduced motion and chooses **Next** through every step,
  checking the sample after each. The second plays the tour once in full at
  normal motion, on Playwright's simulated clock, which other suites already
  use. Aim for under 30 seconds for both. Slice 2 proves first that the
  simulated clock works with the canvas.
- **Copy matches the editor.** When a step clicks a button, the journey checks
  that the card names the button by its current label.
- **Nothing leaves the sample.** Each journey records every request from the
  moment a tour starts. Only files under `/assets/` and the editor's own
  `GET /session` check are allowed. Browser storage must be unchanged.
- **Length.** A unit test adds up each tour's pauses and typing, and fails when
  it falls outside 30 to 75 seconds or doesn't match the time in the menu.
- A change to a workflow updates its tour in the same pull request.

## Slices

Slice 1 comes first, then Slice 2. Slices 3, 4 and 5 don't need each other, but
build and merge them one at a time, in any order. Each keeps its steps and
sample in its own file, yet all three add to the list of tours and the names of
controls, and some edit the same editor files. Slice 6 is the last tour without
a gate.

No slice deploys, bills or starts generation.

**Merging on green.** On 25 December 2026 the owner directed this plan and all
its slices to merge on green ("Merge all on green"). This replaces the approval
of each revision and the hands-on testing that
[AGENTS.md](../../AGENTS.md#checks) asks for, including for the slices with a
`Risk`. Every check under **Verify** must still pass before a slice merges.
Slice 7 still waits for its gate. The owner can try the tours at any time after
they merge.

**Known issue, fixed separately.** With 19 layers listed, **Compare candidate**
and **Apply candidate** sit at the bottom of the Inspector and can be out of
view at 1440 × 900. Don't build a workaround into a tour.

### Slice 1: Run the editor on a sample scene

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Risk:** data
- **Touches:** `apps/editor/live/**`, `apps/editor/home/Jobs.tsx`, `apps/editor/tours/**`, `tests/workbench-*.ts`, `tests/tours*.test.ts`, `tests/browser/**`

**Outcome** The real `LiveScene` runs on an in-memory sample that has no way to
reach a project. Nothing changes for members. The new sample isn't linked from
the app yet.

The slice covers:

- Put the calls listed in
  [The sample can't reach a project](#the-sample-cant-reach-a-project) behind
  `DocumentSession`: reading and sending project data, loading a picture, and
  keeping a drawing. Keep every error, retry and access rule, and the current
  storage key for saved drawings. Keeping a drawing must still report failure.
- Narrow the client that `LiveScene`, `useChatHistory` and `controlJob` accept.
- Move the Saffron Quay scene and its artwork into `apps/editor/tours/`, and
  point the tests at them.
- Add the sample: edits, one job at a time with progress, applying a result, and
  drawings kept in memory. Every sample starts fresh and shares nothing but
  decoded artwork.
- Give each tour its own input to the sample: a scene, its pictures, its Chat,
  jobs and issues, and a function that returns a job's result. Later tours then
  add a file instead of changing the sample. The first input is the urn's.
- Mount it in a browser test the way `workbench-chat.tsx` mounts its story.

`Risk` is data because **Save for later** closes the drawing step only when the
browser confirms it kept the drawing. Losing that answer in the move would throw
the drawing away, and no test covers it today. The server contract and stored
data stay the same. Expect about 850 changed lines, many of them moved.

**Verify** Before the move, add a test where browser storage fails: **Save for
later** says so and the drawing stays open. It passes before and after the move.
The existing editor suites pass without changed expectations. In the
sample, selecting the urn, generating, comparing, applying, undoing and redoing
work while the test blocks every request and fails on any attempt. Saving a
drawing in the sample leaves `localStorage` untouched.

### Slice 2: Tours menu and Redesign a prop

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 1
- **Risk:** data
- **Touches:** `apps/editor/home/**`, `apps/editor/tours/**`, `apps/editor/live/**`, `apps/editor/scene/**`, `apps/editor/Workbench.tsx`, `libs/ui/**`, `tests/tours*.test.ts`, `tests/browser/**`

Mockup: [Redesign a prop](mockups/guided-tours/2.html), with its
[study notes](mockups/guided-tours/README.md)

**Outcome** Tours opens from Home and from an open project, and Redesign a prop
plays from start to finish in the shipped app.

**Changes for members** A **Tours** button appears at the top right of Home and
in the editor's bar. It opens a menu with one tour. Starting it hides the open
project until the tour ends. Nothing in the project changes.

The slice covers:

- **What to keep from the study.** The menu, the "Sample scene" chip and
  **Exit** in the bar, the card and its controls, the status lines, the eight
  steps and their wording, the before and after pictures on the opening card,
  and the end card. The [study notes](mockups/guided-tours/README.md#approved-choices)
  list them.
- **What not to copy.** The study replaced `window.fetch`, found controls by
  their visible text, followed them with timers and showed times for tours that
  didn't exist. It also skipped some actions when replaying quickly.
- **Not shown yet.** **Play all** waits for Slice 3. The end card offers a next
  tour only when there is one.
- **Entry and return.** One button beside the account name serves Home, concept
  review and the editor. Save first, hide the project and restore it, as
  proposed above, with the limits on leaving the page. Also handle a sign-out in
  another tab during a tour.
- **Drags.** Add the capture helper and make the divider end a drag on release
  and cancel. The pane dividers use the same control, so check them too.
- **Player.** Build the parts of [How a tour runs](#how-a-tour-runs) that this
  tour needs. Keep the steps in their own file. The player is a small state
  machine with one function for every jump, tested without a browser. If it
  passes about 400 lines, simplify before adding features.
- **Access and size**, as proposed above.

`Risk` is data because a mistake in hiding or restoring an open project could
lose someone's edits. Expect about 1,050 changed lines, a third of them tests.
Keep it whole, because the owner can only judge the menu, player and first tour
together. If it passes about 1,200, split where the risk is: ship tours from Home
first, and add starting from an open project as Slice 2a.

**Verify**

- Unit tests with a fake clock cover pausing, taking over during every kind of
  action, **Next** after a step is done, skipped or half done, **Back** from
  each step, quick repeated presses, a failed step and leaving midway.
- The browser journey passes both ways. It also takes over with a click, a key
  and a click with no press before it. It takes over while the tour drags the
  divider, then drags the same divider for real.
- With reduced motion, **Next** through an untouched tour never rebuilds the
  sample.
- Starting from a project with a slow save waits for it. A conflict or lost
  connection blocks the start. After the tour, selection, an unsent prompt, a
  mark, a drawing and undo are still there, a change made elsewhere has
  arrived, and one more edit saves. The Scenaria name in the sample goes
  nowhere, and **Tours** can't start while Home is creating a project.
- The tour also runs on the hosted server's test with its security policy, and
  the browser reports no violation.
- Opening Home or a project loads no tour code or sample artwork.
- Check by keyboard alone, with a screen reader, with reduced motion, at
  1440 × 900 and 1100 × 720, and at 1099 px for the message. Check an account
  with generation off.

After it merges, invite the owner to play it, take over, and start it from a
project with recent edits.

### Slice 2a: Start a tour from an open project

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 2
- **Risk:** data
- **Touches:** `apps/editor/home/**`, `apps/editor/tours/**`, `apps/editor/live/**`, `apps/editor/scene/**`, `tests/tours*.test.ts`, `tests/browser/**`

Slice 2 passed about 1,200 changed lines, so it was split as its text directs.
This part was in Slice 2 and keeps its authority and merge policy.

**Outcome** Tours also opens from an open project and from concept review, and
the project is intact when the tour ends.

**Changes for members** The **Tours** button also appears in the editor's bar
and in concept review. Starting a tour hides the open project until the tour
ends. Nothing in the project changes.

The slice covers saving first, hiding the project and restoring it, as
[Where a tour lives](#where-a-tour-lives) proposes, and a sign-out in another
tab while a tour covers a project.

`Risk` is data because a mistake in hiding or restoring an open project could
lose someone's edits.

**Verify**

- Starting from a project with a slow save waits for it. A conflict or lost
  connection blocks the start.
- After the tour, selection, an unsent prompt, a mark, a drawing and undo are
  still there, a change made elsewhere has arrived, and one more edit saves.
- Opening a project loads no tour code or sample artwork.
- The entry works by keyboard, and at 1440 × 900, 1100 × 720 and 1099 px.

After it merges, invite the owner to start a tour from a project with recent
edits.

### Slice 3: Arrange the scene and Play all

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 2
- **Touches:** `apps/editor/tours/**`, `apps/editor/scene/**`, `tests/tours*.test.ts`, `tests/browser/**`

**Outcome** A second tour covers placing props, and **Play all** runs every tour
in the menu in order.

**Changes for members** The menu gains **Play all** and Arrange the scene. The
end of a tour offers the next one.

The slice covers:

- **Steps:** the arranged result, select a prop on the canvas, drag it, resize
  it with its handle, lock it, then undo and redo. Say where to type exact
  values. Say that an adjustment to a locked prop asks first.
- **Canvas drags** through the shared capture helper. Real drags don't change.
- **Play all.** Each end card stays for about four seconds, names the next tour
  and moves on. Taking over or pausing stops that. The card shows which tour of
  how many is playing. Every tour starts with a fresh sample. After the last
  one, offer **Replay** and **Back to my work**.

**Verify** The journey for this tour passes, and a real drag, resize and locked
adjustment still pass their existing tests. Taking over while the tour drags the
prop cancels that drag, and a real drag of the same prop then works. **Play all**
runs every tour in the list, read from the list itself, stops when someone takes
over, resumes and ends correctly.

### Slice 4: Draw a shape change

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 2
- **Touches:** `apps/editor/tours/**`, `apps/editor/live/shape.tsx`, `apps/editor/live/LiveScene.tsx`, `tests/tours*.test.ts`, `tests/browser/**`

**Outcome** A tour of the drawing step that merged in #164.

**Changes for members** The menu gains Draw a shape change. Outside the local
app it says that this runs only there.

The slice covers:

- **Steps:** the widened result, a prompt that opens the drawing step, the room
  around the prop, the Stretch box and its width, a mention of Brush for added
  parts, **Paint from drawing**, side by side and in the scene, then apply. Say
  that the whole prop is painted again.
- **Result.** Make it in the browser from the drawing itself, with `redraw` from
  [shapes](../../libs/shapes/index.ts). It then matches whatever a person draws
  after taking over. Say so on the card: "In this sample the result is your
  drawing. The real one is painted again from it."
- **Source picture.** The drawing step starts from the prop's source picture,
  and the sample's concept shows the urn already in bronze. Build a source with
  the original urn from the sample's own layers.
- Stretch works by keyboard and slider, so this tour needs no simulated stroke.

**Verify** The journey for this tour passes, and the result's outline is as wide
as the drawing. A person who takes over and draws something else gets that
shape. The note appears for a hosted account and not for a local one.

### Slice 5: Fix a cutout

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 2
- **Touches:** `apps/editor/tours/**`, `apps/editor/live/inspection.tsx`, `apps/editor/live/LiveScene.tsx`, `apps/editor/scene/SceneEditor.tsx`, `tests/tours*.test.ts`, `tests/browser/**`

**Outcome** A tour of repairing a badly cut edge.

**Changes for members** The menu gains Fix a cutout.

The slice covers:

- **Steps:** the repaired edge, the flag in Layers, the comparison it opens,
  **Refine cutout**, a Remove mark and a Keep mark, **Refine marked area**,
  compare the candidate, then apply it.
- **Sample.** Make the bad edge in the browser by leaving some of the sample's
  concept around the right lantern's tassel. The clean lantern is the result
  for any marks, and the card says this tour uses a saved result.
- **Marks** through the shared capture helper, ending on release and cancel. A
  canceled stroke leaves no mark. Real strokes don't change.

**Verify** The journey for this tour passes, with both marks drawn on the
source. Taking over during a simulated stroke leaves no mark, and a real stroke
then works. Existing tests for marks, including interrupted ones, still pass.

### Slice 6: Find earlier work

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 3, Slice 4, Slice 5
- **Touches:** `apps/editor/tours/**`, `apps/editor/live/ConversationChat.tsx`, `apps/editor/live/LiveScene.tsx`, `apps/editor/scene/History.tsx`, `apps/editor/scene/SceneEditor.tsx`, `tests/tours*.test.ts`, `tests/browser/**`

**Outcome** A tour of finding an old prompt, reopening its result and restoring
an earlier scene. It completes the ungated set.

**Changes for members** The menu gains Find earlier work, and **Play all** runs
five tours.

The slice covers:

- **Steps:** find a prompt in Chat, open it in the conversation, select its prop
  and compare the saved candidate again, open History, compare a snapshot and
  restore the scene.
- **Ordinary results only.** Saved comparisons of two methods come only from a
  local trial, so most people never see them. Use a normal candidate.
- **History in the sample.** Add a named snapshot, comparing and restoring, with
  the same rules as the server: locks stay, and `changesBetween` decides what
  can be restored. The editor asks before restoring, and restoring clears undo.
  The card says both.

**Verify** The journey for this tour passes, and a lock set before restoring
stays. After it merges, invite the owner to run **Play all** and judge the five
tours together: pace, wording and order.

### Slice 7: Prompt to scene

- **Status:** authorized on Dec 25, 2026
- **Merge:** on green
- **Depends on:** Slice 6
- **Gates:** the owner decides whether new scenes keep today's layers or use a
  simpler split into background, reels and foreground, with a plan revision
  that updates this slice

**Outcome** A tour from the first prompt to an editable scene.

**Changes for members** The menu gains Prompt to scene.

The owner is exploring the simpler split because built layers look worse than
the concept. That could change most of this tour, so this is an outline:

- **Steps:** a prompt, the concept, the reel opening and regions, **Build
  Scene**, the build's progress, and the first editable scene.
- Say honestly why built layers can differ from the concept, in the words the
  build confirmation uses at that time.
- [ConceptReview](../../apps/editor/concept/ConceptReview.tsx) already takes its
  pictures and actions from outside, so the sample can supply them. The prompt
  form on Home sends its own request and needs the same treatment as Slice 1.

**Verify** The journey for this tour passes. The revision that opens the gate
sets the rest.

## Considered and set aside

- **One long overview.** People leave long tours, and one change to the editor
  would break all of it. **Play all** gives the same path from short parts.
- **Tips inside a person's own project.** They could come later. A tip can't
  show a result without generating one, and a tour must never change real work.
- **Recorded video.** It goes out of date silently and nobody can take over.
- **A page of its own, such as `/tours`.** It needs a server change and loses
  unsent prompts. Links to a tour could be added later without one.
- **Hiding tours an account can't use.** Watching shows what the local app or
  generation offers. A clear label is more useful than a missing row.
- **Finding controls by label.** It needs no attributes, but every wording
  change would break steps. The journey checks the wording instead.
- **A tour library.** Most highlight controls and show text. Playing, taking
  over and rebuilding would still be ours to write.
- **Starting a tour by itself on a first visit.** The owner asked for a menu.

## Risks

- **Tours go stale.** The editor changes often. The journeys catch broken steps
  and renamed buttons, but not advice that has become wrong. The slice that
  changes a workflow owns its tour.
- **The player grows.** New tours should add steps, not behavior. A new kind of
  action needs a reason in its pull request.
- **Rebuilding is slow.** **Back** rebuilds the sample, which starts a new
  canvas. It worked in the study, but nobody measured it on a slow computer.
  The card says "Setting up the sample scene…" meanwhile.
- **Browser zoom counts as a narrow window.** At 200% on many screens, tours are
  unavailable. The message says why, but it is a real limit for people with low
  vision.
- **Going offline** pauses the sample, because the editor watches the browser's
  connection. The step stops with the usual message.
- **The sample looks simpler than real work.** Its art is drawn, not generated.
  Notes on the cards say when a result was prepared.
