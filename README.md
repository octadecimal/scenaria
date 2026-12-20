# scenerra
Prompt-driven scene creation and art direction for slot games.

The [first editable scene](docs/plans/workspace.md) is the proposed milestone.
An artist generates a concept, builds an editable scene, refines a prop and
reopens the project with both versions of the artwork intact.

- The [design brief](docs/design/README.md) records product decisions and
  what the six feasibility studies established.
- The [workspace studies](docs/plans/mockups/workspace/README.md) demonstrate
  the interactions offline with simulated results.
- The [planning index](docs/plans.md) lists plans. See the
  [contributor guide](AGENTS.md) for validation commands.

## Local contract checks

Use Node.js 24.10 or later for SQLite transaction authorization and npm 11
or later. From a clean checkout, install the locked dependencies and
Chromium headless shell once.

```sh
npm ci
npx playwright install --with-deps chromium --only-shell
```

The following checks work offline after installation. Playwright starts a
private preview on loopback port 4284 and closes it after the journey.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:browser
```

For interactive inspection, run `npm run preview` after the build and open
the printed URL. Home offers a prompt-driven synthetic concept and the
sample Moonlit Garden project. Open the project to resize the panels and
compare the background with the composition. At `/contracts`, switch between
five roles, a nested group and an unbuilt scene. Expand **Validated JSON** to
inspect the selected document. Both screens use local fixtures. Stop the
preview with Ctrl+C.

## Shared boundaries

- [Contracts](libs/contracts/index.ts) exports Zod values and inferred types
  under the same names. Parse unknown inputs at the boundary. The
  [API](apps/api/index.ts) exposes parsers and the [worker](apps/worker/index.ts)
  checks operation requests and correlated results. Neither starts a service.
- In version 1, ordered roots and child IDs are frontmost first. Positions
  are parent-local anchor points. Pivots use cropped output pixels. The grid
  opening uses scene pixels, symbols are row-major and rotation uses radians.
  Each prop has ordered artwork, glow and shadow children. Effect tint belongs
  to the sprite, local transform and opacity to its layout placement, and
  both alpha mask IDs to the bound variant. File existence and ownership
  need a repository lookup outside the document schema.
- [Test helpers](libs/testing/index.ts) supply a frozen-plan example, scene
  factories, RGBA images keyed by ID and a fixed fake response for workflow
  `garden` version `v1`. Use these from tests and the component harness only.
