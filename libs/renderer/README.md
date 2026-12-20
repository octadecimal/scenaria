# PixiJS scene views

Create one renderer per canvas with `await createSceneRenderer(canvas)`.
Call `render(view, images, options)` after an edit or view change and
`destroy()` on unmount. Rendering requires WebGL. The caller owns the
viewport, selection and the immutable map of straight RGBA bytes keyed by
variant, effect or concept ID. The renderer supplies provisional symbols.

- Use `conceptView(conceptId, size)` for the original and pass the draft grid
  as a third argument for an exact overlay. Only the opening is covered.
- Use `sceneView(scene)` for editing and supply a second argument with an
  element ID to isolate its visible subtree in place. The frame stays
  separate from the named Pixi reel container.
- Supply `crop` in scene pixels. The canvas backing size matches the crop.
  For comparison pass `compare: { before, split }` with the previous view and
  a fraction from 0 to 1. Both views need the same visible region.
- Use the latest render result's `hitTest({ x, y })` with canvas backing
  coordinates. Convert CSS coordinates using the canvas bounding rectangle.
  The result lists IDs from root to leaf, or is empty on a miss. The editor
  chooses the selection depth. Art uses alpha and each reel cell owns its
  full rectangle. The returned `reels` and hit targets last until the next render.

After `npm run build`, run `npm run preview` and open `/renderer.html`
for the synthetic fixture. Run `npm run test:browser -- renderer.spec.ts`
for pixel comparisons, registration and picking.

## Type declarations

PixiJS 8.24.0 raises TS2420 in `AbstractBitmapFont.d.ts` with
`exactOptionalPropertyTypes`. Its interface declares an optional
`distanceField`, while the implementing class requires a property that
can be undefined. The TypeScript project skips internal declaration-file
checks. All source files and calls to PixiJS retain strict type checks.
Remove `skipLibCheck` when a compatible declaration is available.
