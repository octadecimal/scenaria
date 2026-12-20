# Visual assessment

Import from `libs/assessment/index.ts`. The functions read straight RGBA
bytes and dimensions from decoded images or operation results. Use validated
geometry from the approval and pass `null` for unavailable images. Findings
use source pixels. Pivots use crop output coordinates, ready for a variant.
No function runs operations, mutates artwork or consumes retries.

1. Call `assessCutout` on an alpha cutout. When available, supply an
   independent expected alpha mask at the same output size. Without one,
   contact with a crop edge suggests clipping and internal losses are harder
   to detect. The base pivot averages the bottom contact pixels of the main
   silhouette. `assessFrame` checks the crop against the approved opening
   and returns its center in output coordinates.
2. Call `assessPlate` on the full-size plate. Pass all hidden source regions
   as `occluded`, even if the fill looks convincing. Use `prioritize` on
   combined findings. Holes and blocked cells come first. An unavailable
   check cannot establish readiness. The worker owns required-role checks,
   locks, cancellation and retry limits.
3. After assembly, call `compareComposition` on registered, equal-size
   images. Include old and new footprints of artist changes, including
   effects. The opening is excluded automatically. Only connected changed
   regions get detailed comparison. A positive occupancy delta indicates
   more foreground relative to the unchanged border. Contrast, texture
   and lighting can all change this estimate. The 31 largest changes retain
   detail, with overflow summarized for inspection.
4. Parse stored or transmitted advice with `Finding`. A review only offers
   Compare and Retry. Leave usable scenes editable. An empty list means
   no measured issue above threshold. Pixel evidence cannot establish
   artistic fidelity or recover unknown hidden content.

## Synthetic calibration

Run `node --test tests/assessment.test.ts`. The garden controls tolerate
three levels of RGB drift. The comparison flags changes above 16 levels
in alpha or any premultiplied color channel and counts edges at 40. A
57-level color change and a copied bright flame produce separate findings.
The plate must be fully opaque and every frame cell fully clear, including
a one-pixel obstruction. Seams require a new contrast step along 15% of a
repair perimeter and residuals require half the original strong edges to
survive. Both need at least four samples and only suggest inspection.

Alpha at 128 defines the prop silhouette. A second component or missing
or excess area around 5% of the silhouette warrants another attempt.
These are initial heuristics for synthetic pairs. Test real art and
semantic fidelity separately.
