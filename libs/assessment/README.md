# Visual assessment

Import from `libs/assessment/index.ts`. The functions read straight RGBA
bytes and dimensions from decoded images or operation results. Use validated
geometry from the approval and pass `null` for unavailable images. Findings
use source pixels. Pivots use crop output coordinates, ready for a variant.
No function runs operations, mutates artwork or consumes retries.

1. Call `assessCutout` on an alpha cutout. Supply an independently established
   expected alpha mask at the same output size when available. Never derive
   this reference from the candidate. Without one, keep the candidate for
   Compare and Retry and retain the approved placement. A null pivot gives
   the Build Scene worker no authority to move the subject. A supported
   pivot averages the lowest matching contacts, including a grounded base
   below detached parts. Shared top or side contact still needs inspection.
   `assessFrame` checks the crop against the approved opening and returns
   its center in output coordinates.
2. Call `assessPlate` on the full-size plate. Pass all hidden source regions
   as `occluded`, even if the fill looks convincing. Use `prioritize` on
   combined findings. Holes and blocked cells come first. An unavailable
   check cannot establish readiness. The worker owns required-role checks,
   locks, cancellation and retry limits.
3. After assembly, call `compareComposition` on registered, equal-size
   images. Include old and new footprints of artist changes, including
   effects. Signed integer footprints are clipped to the canvas. The
   opening is excluded automatically. At least four visible pixels and
   1% of the canvas must remain comparable. Diagonally adjacent changes
   are grouped without crossing exclusions. A positive occupancy delta indicates
   more foreground relative to the unchanged border. Contrast, texture
   and lighting can all change this estimate. The 31 largest changes retain
   detail, with overflow summarized for inspection.
4. Parse stored or transmitted advice with `Finding`. For cutout repairs,
   `region` locates the defect in source pixels. Only `tighter-crop` supplies
   a separate `suggestedCrop` for the next extraction. It encloses the
   expected subject with one output pixel of padding where possible.
   Recheck the source and approval before retrying. If a rectangle cannot
   exclude the extra subject, stop for Compare and Retry. Leave usable
   scenes editable. An empty list means
   no measured issue above threshold. Pixel evidence cannot establish
   artistic fidelity or recover unknown hidden content.

## Synthetic calibration

Run `node --test tests/assessment.test.ts`. The garden controls tolerate
three levels of RGB drift. The comparison flags changes above 16 levels
in alpha or any premultiplied color channel and counts edges at 40. A
57-level color change and a copied bright flame produce separate findings.
The plate must be fully opaque. Frame checks skip pixels straddling the
outer rim after resampling. Even one obstructed interior pixel counts in
each cell it overlaps. Cells without a complete sample need review.
Seams require a new contrast step along 15% of a
repair perimeter and residuals require half the original strong edges to
survive. Both need at least four samples and only suggest inspection.

Alpha at 128 defines the prop silhouette. Ignore a one-pixel fringe in
either direction. Missing area above 5% of the reference or excess area
above 5% of the candidate triggers a finding.
These are initial heuristics for synthetic pairs. Test real art and
semantic fidelity separately.
