# PixiJS scene views

Pass a fresh canvas to `await createSceneRenderer(canvas)`. The first call
claims it immediately. Concurrent calls and later attempts on that canvas
reject, even after failed initialization or destruction. Pixi loses the
WebGL context during destruction, so reusing the element can freeze the tab.
Call `render(view, images, options)` after an edit or view change. Call
`destroy()` on unmount. Repeated destruction is safe. Rendering requires
WebGL. The caller owns the viewport, selection and the immutable map of
straight RGBA bytes keyed by variant, effect or concept ID. The renderer
supplies provisional symbols.

- Use `conceptView(conceptId, size)` for the original and pass the draft grid
  as a third argument for an exact overlay. Only the opening is covered.
- A scene's grid can name a reel mask in `grid.maskId`: a gray picture the size
  of the concept, where 255 shows the symbols and 0 hides them. Supply its RGBA
  bytes in the same map. Only the mask cuts the symbols, and each reel draws
  extra symbols above and below its cells to reach the mask's edge. Without a
  mask, the opening is the mask. The worker's `composite` draws the same picture.
- Pass a reel offset in cells as the third argument of `sceneView` to draw a spin.
  A reel repeats after `reelLength(grid)` cells. `checkReels` measures whether
  only the mask cuts the symbols, and flags reels whose mask reaches a whole
  symbol past the grid.
- Use `sceneView(scene)` for editing and supply a second argument with an
  element ID to isolate its visible subtree in place. The frame stays
  separate from the named Pixi reel container.
- Supply `crop` in scene pixels. The canvas backing size matches the crop.
  For comparison pass `compare: { before, split }` with the previous view and
  a fraction from 0 to 1. Both views need the same visible region.
- Use the latest render result's `hitTest({ x, y })` with canvas backing
  coordinates. Convert CSS coordinates using the canvas bounding rectangle.
  Picking samples the centre of the clicked backing pixel, including when
  choosing the side of a comparison. The result lists IDs from root to leaf,
  or is empty on a miss. The editor chooses the selection depth.
  Art uses alpha and each reel cell owns its
  full rectangle, as far as the reel mask shows it. The returned `reels` and hit targets last until the next render.

## React lifecycle

Use a host element ref and create a canvas inside each effect setup.
Strict Mode may replay setup before the first initialization finishes.
Remove that setup's canvas in cleanup and destroy any late result.
Keep edits in a separate render effect.

```tsx
useEffect(() => {
  const canvas = document.createElement('canvas');
  host.current!.append(canvas);
  let disposed = false;
  let renderer: Awaited<ReturnType<typeof createSceneRenderer>> | undefined;
  createSceneRenderer(canvas).then(instance => {
    if (disposed) return instance.destroy();
    renderer = instance;
    onReady(instance);
  }, error => {
    if (!disposed) onError(error);
  });
  return () => {
    disposed = true;
    renderer?.destroy();
    canvas.remove();
  };
}, [onReady, onError]);
```

Use stable callbacks and clear any retained renderer reference on cleanup.

## Verification

After `npm run build`, run `npm run preview` and open `/renderer.html`
for the synthetic fixture. Run `npm run test:browser -- renderer`
for pixel comparisons, registration and picking.

## Type declarations

PixiJS 8.24.0 raises TS2420 in `AbstractBitmapFont.d.ts` with
`exactOptionalPropertyTypes`. Its interface declares an optional
`distanceField`, while the implementing class requires a property that
can be undefined. The TypeScript project skips internal declaration-file
checks. All source files and calls to PixiJS retain strict type checks.
Remove `skipLibCheck` when a compatible declaration is available.
