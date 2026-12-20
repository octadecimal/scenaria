# Layer engineering runs, 20 December 2026

These are automated engineering runs and full-size visual observations.
No human judgments were collected. Neither run counts toward artist
acceptance. Only original test prompts went to a trusted ComfyUI 0.25.0
host outside CI. ComfyUI-RMBG exposed BiRefNet-general with its support
files. The node API did not report a package revision. See the
[registry and dependencies](README.md#layers-and-revisions).

## Inputs

Use `flux-concept/v1` at 960 × 544, no references and these common
instructions appended on a new line.

> Front view, large empty white rectangular picture frame standing upright in the middle between the objects, landscape visible through it. Wide composition, no lettering.

For rectangles the order is x, y, width, height in source pixels.
Use the same removal union and plate prompt for both strategies.

### Harbor

Concept seed 718203, one attempt.

> Flat screen print in turquoise and navy of an arctic harbor, distant snowy mountains across a calm sea, sunlit pale boardwalk planks across the foreground. One bright red kettle on the far left and one yellow rubber duck on the far right standing on the boards.

Plate seed 718205. Remove (0,349,312,134), (303,108,359,360) and
(651,385,145,96).

> An empty pale wooden boardwalk, straight weathered floorboards receding in perspective, calm turquoise sea, distant snowy mountains, cyan sky, bright sunlight, minimalist screen print landscape, completely empty deck.

Extract (112,340,198,143), (675,378,125,110) and (300,101,370,371)
with opening (335,143,292,285) on the frame. Regenerate the first
crop with seed 718207.

> One ornate golden enamel kettle with a curved spout, red floral pattern, side view on simple teal backdrop.

### Desert

Concept seed 718204, one attempt.

> Photorealistic cinematic desert mesa at sunset, sandstone cliffs in the distance, smooth ochre tiled plaza in the foreground. One turquoise ceramic vase at far left and one dark green cactus in a blue pot at far right on the tiles.

Plate seed 718206. Remove (0,284,218,163), (330,105,309,340) and
(640,180,282,285).

> Empty smooth sandstone tiled patio at sunset, straight grout lines, distant red mesas and sunlit desert, photorealistic warm cinematic landscape, completely empty plaza.

Extract (59,273,171,170), (786,170,136,293) and (326,101,317,332)
with opening (366,142,232,248) on the frame. Regenerate the first
crop with seed 718208.

> A single rounded cobalt blue porcelain vase with delicate gold leaf inlay, sunset light, terracotta ground.

## Plate comparison

Both initial concepts included the two subjects and an open frame.
The harbor has more rounded highlights than a flat print. Two preflight
checks initially returned unavailable. Fresh probes succeeded before
submission. No failed submission was retried.

- The initial masked experiment used VAEEncodeForInpaint and full denoise
  once per theme. It cut a new pier across the harbor horizon. The desert
  acquired a sun, walls and misaligned paving inside sharp rectangular seams.
- The replacement `flux-plate/v1` ran once per theme using the same seeds.
  It preserved pixels outside the union and removed both props and frame.
  Horizontal interpolation and lower denoise reduced scene changes but
  stretched the harbor planks and smeared desert scrub and tiles. Reject
  these reconstructions for the supplied large rectangles.
- `flux-empty/v1` ran once per theme. Both are usable engineering candidates
  with no visible prop or frame ghosts. Planks recede continuously under
  both placements in the bright harbor, with changed mountains and clouds.
  The desert retains a continuous warmly lit tile grid and mesa silhouette
  but adds low walls and a central sun. Inspect these differences in context
  before choosing an alternative.
