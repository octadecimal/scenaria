# Scenerra workspace study

[Open the interactive mockup](1.html) in a browser. It works offline. The top
strip switches between Editor, Home and Phone review. Choose **100%** to inspect
the controls at their intended size. Reload to reset the sample project.

**Design review, 19 December 2026.** The brighter Ember palette was selected.
The workspace is a design reference. Individual controls and flows are still
open for review. The number in the filename reserves a place for the study
until a plan assigns it to a slice.

## What to try

1. In Base Game, select the title on the canvas. Watch the Hierarchy, Inspector
   and Chat attachment update together. Cycle the four title variants.
2. Move the title in Landscape, switch to Portrait and return. Artwork is
   shared, while placement and visibility belong to each layout. The dim area
   outside the safe area shows artwork available on wider or taller screens.
3. Select Reels, click a cell to lock it, then shuffle. The grid stands in for
   content that the game supplies at runtime.
4. Preview the warmer torchlight suggestion in Chat. Apply and undo it. Try
   Steer and Queue, expand the progress details and drag the divider above Chat.
5. Switch documents to inspect Free Spins, Egyptian Symbols and Assets. Use
   Home to see the initial prompt and recent projects. Phone review shows how
   someone away from the editor could review artwork and respond.

## Visual direction

Scenerra and Emotiona should feel like one suite. Use the same component
proportions, type roles, surfaces, borders and interaction states. A future
shared library is assumed. The study includes its own CSS and SVG artwork.

The current colors live in `.sc.p-ember` in [the HTML](1.html). The initial
brown treatment was too heavy. Brighter charcoal surfaces keep the warmth,
and orange `#ff8a2b` takes the role of Studio's mint. Use it for the primary
action, focus, selection markers and live progress. Yellow and rose distinguish
warnings and errors. The palette switcher also retains Plum, Emotiona and
First pass for comparison. It does not change the scene art.

The desktop study uses a 1600 × 900 frame with a 296 px left column and a
320 px Inspector. Body text is 13 px, with 32 px controls and 40 px rows.
Phone review uses 390 × 844, 14 px body text, 44 px controls and 56 px rows.
Inter falls back to system fonts. Fit scales the study as a whole, so smaller
desktop widths still need a layout review.

### Source references

Emotiona revision `865ef9b2` fixes the references to the versions used for this study.

- [Studio style guide](https://github.com/octadecimal/emotiona/blob/865ef9b2e54ba91745822376985fb383df441002/docs/studio-design/style-guide.md)
  and [CSS tokens](https://github.com/octadecimal/emotiona/blob/865ef9b2e54ba91745822376985fb383df441002/apps/studio/src/styles.css)
- [Studio mockups](https://github.com/octadecimal/emotiona/tree/865ef9b2e54ba91745822376985fb383df441002/docs/plans/mockups/studio-redesign)
  3 and 4 cover navigation, actions and the Inspector. See 7 and 8 for symbols
  and reels, 10 for game settings and 13 for optimization.

## Decisions still open

- Before there are editable layers, how should the concept, Chat and sidebars
  work together? Try one concept on the canvas with **Build Scene** as the
  primary action. Check the available space at 1280 and 1440 px.
- The study gives Export the primary position when idle, with only a progress
  line emphasized during a run. Confirm the right action for each stage.
- White handles keep selections visible against sandstone and gold. Check
  them against light artwork. Document tabs in the top bar and Art direction
  beside Inspector are also proposals.

## Prototype limits

No generation, persistent edits or exports occur. Free Spins reuses the scene
with a night tint. Most artwork variants use color changes. The toolbar,
resize handles, header Preview and Export are illustrative. Sidebars collapse
but do not resize horizontally. Symbols, Assets and phone approvals are partial
views. The outer screen, zoom and palette controls belong to the study.

Later studies can explore the build in progress, queued or failed requests,
history and branching, deeper canvas editing, asset updates and mobile review.
