# Generation fidelity studies

Each study belongs to a slice of [Generation fidelity](../../generation-fidelity.md).
Open the HTML in a browser offline. Artwork, generation and results are
simulated, and nothing is saved.

## Draw a shape change

[Study 1](../../generation-fidelity.md#slice-4-adopt-the-accepted-shape-method)
uses `1.html`. It is **exploratory**. Only the owner can approve it, and
Slice 4 can't be built until then.

On 25 December 2026 the owner accepted the redrawn outline with the artist
drawing the change. The study shows the smallest tool for that drawing. It
follows the Mark source pattern: the canvas zooms to the prop, and the
Inspector holds the tools.

### What to try

The strip above the editor belongs to the study. Its controls pick an example
request, switch between the local and hosted app, and choose how the next
result comes out.

1. Select **Left statue** and type "Make the base much wider with two steps".
   The composer names Structure Control and says a drawing comes first. Choose
   **Draw the change**.
2. Choose **Stretch**. Drag a box over the lower half of the base, or move the
   box with the arrow keys, and raise **Width**. Do the same for the upper half
   with a smaller width. The dashed line is the room, and the labels count
   what is left on each side. The slider stops where the room ends.
3. Choose **Fruit** from the examples and draw a leaf with **Brush**. The prop
   has no green, so use **Other**. Drag past the dashed line to see a stroke
   stop there. Try **Erase**, **Undo**, **Reset** and **Show it on the canvas**.
4. Choose **Paint from drawing**. Compare the result side by side and in the
   scene. Small details differ from the original on purpose. Try **Try
   again**, **Edit the drawing**, **Apply candidate** and **Discard**. After
   applying, both versions stay under Variants.
5. Edge states. **Paint from drawing** is unavailable until something is
   drawn. **Edge vase** has no room, and the **Hosted** app has no Structure
   Control. Both fall back to today's method and say why. Set **Next result**
   to see a rejected or failed result. "Make it weathered bronze" and "Turn it
   to face left" route as they do today.

Everything except a freehand stroke works by keyboard. The layout holds from
1280 px wide.

### What the sketch test showed

Slice 3's drawings were made in code. A rough-sketch test
on 25 December repeated its three requests on four seeds with strokes placed
by hand and a simulated wobble. It is a feasibility reading, not a
qualification. The pictures stay outside the repository.

- All 24 renders met Slice 3's numeric limits. The differences were by eye.
- Flat strokes in one color were painted with light and material in every
  run. The artist doesn't need to shade, and a small unfilled gap was painted
  over.
- The result follows the outline almost stroke for stroke. Plain wobbly
  strokes gave wobbly handles, 0 of 4 by eye. With each stroke smoothed by the
  tool, the same strokes gave clean handles, 4 of 4. The leaf passed 4 of 4
  both ways.
- Stretching made the base wider. Brushing flat faces onto it came out as
  lumps and rails, 0 of 4 with or without smoothing. Two stretched strips
  with no edge between them mostly read as one block. A base drawn with
  stretches alone wasn't tested.

### Choices for the owner

- **Tools.** Brush, Stretch and Erase, with Undo and Reset. Brush colors come
  from the prop, with one free color for parts the prop lacks.
- **Stretch widens only.** A taller or narrower prop wasn't tested.
- **Room.** Drawing stops at the dashed line. A prop with no room keeps
  today's method, with a reason.
- **Result.** Side by side with the original, then in the scene. The whole
  prop is repainted, and the tool says so before and after.
- **Method name.** The composer shows "Structure Control, from your drawing".

One alternative was considered: no drawing at all, with preset moves such as
"widen the base" and "add a part here" that place stock shapes. It needs less
skill, but covers only shapes someone prepared in advance.

### Prototype limits

The result is a filter over the drawing, not a painting. Rejections are
staged. Stretch moves pixels without the checks a real crop needs. Chat
search, filters and the top bar are illustrative.
