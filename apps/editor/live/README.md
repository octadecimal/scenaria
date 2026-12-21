# Live scene editor

Run `npm run build` and `node --import tsx tests/live-preview.ts 4320`
from the repository root. Open [Scenerra](http://127.0.0.1:4320/) and
sign in as `artist` with password `test`. Choose **Lantern garden**.
The demo uses synthetic artwork in a temporary project. It runs the
private API, event stream and refinement worker locally. The image
provider supplies a synthetic raster. New concept generation is unavailable.

- Open **Check the left edge** in Chat or the flag beside **Left lantern**.
  Move the comparison divider and use **Zoom**.
- Choose **Refine cutout**, mark an area to keep or remove, then choose
  **Refine marked area**. You can also enter a prompt for a new variant.
- Compare the result in isolation or in the scene. **Apply candidate**
  changes the selected prop. **Undo** restores its previous artwork.
  A second tab shows saved changes. The account `other` with password
  `test` starts with no projects.

Use Ctrl+C or create the empty stop file printed at startup to close just
this instance and remove its temporary data.

## Integration

[Live](Live.tsx) opens the first built revision after approval and keeps a
single [scene controller](../scene/README.md) through subsequent job and
revision events. Fetch private artwork through the current project session.
Clear the decoded images when that session ends.

Use the shared Chat history for issue links, including earlier pages.
Use Compare concept to review the assembly. Use source coordinates for
corrections and compare each candidate with its registered effects.
For a refinement, [the candidate endpoint](../../api/README.md#guided-correction-and-prompted-variants)
provides the current revision, variant and effective pivot for comparison.
Require another comparison after a revision change. Retry uncertain Apply
receipts with the original IDs. Keep lock consent bound to that request.
