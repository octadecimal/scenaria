// Today's Build Scene, from an approved concept to the first editable scene.
// docs/journey-verification.md names the behaviors these journeys prove.
import { expect, test, type Page } from '@playwright/test';
import type { ImageOperations } from '../../libs/contracts/index.ts';
import { journeyPreview } from '../journey-preview.ts';
import { themes } from '../journey-provider.ts';

type Stack = Awaited<ReturnType<typeof journeyPreview>>;
type Change = (result: Awaited<ReturnType<ImageOperations['run']>>) => void | Promise<void>;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const region = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });

test.use({ viewport: { width: 1680, height: 1000 } });

async function concept(page: Page, stack: Stack) {
  await page.goto(stack.origin);
  await page.getByLabel('Username').fill('artist');
  await page.getByLabel('Password').fill('test');
  await button(page, 'Sign in').click();
  await page.getByLabel('Scene prompt').fill(themes[0].prompt);
  await button(page, 'Generate concept').click();
  await expect(page.getByRole('heading', { name: 'Concept review' })).toBeVisible();
}

async function confirmBuild(page: Page) {
  await button(page, 'Build Scene').first().click();
  await button(page, 'Confirm build').click();
}

// Changes what the synthetic provider returns for one layer of the build.
function changeLayer(stack: Stack, layer: 'background' | 'frame', change: Change) {
  const provider = stack.fixture!.provider;
  const run = provider.run;
  provider.run = async (input, signal, report) => {
    const result = await run(input, signal, report);
    const { operation } = input;
    const matches = layer === 'background' ? operation.kind === 'inpaint'
      : operation.kind === 'regenerate' && operation.region.width > operation.dimensions.width / 2;
    if (matches) await change(result);
    return result;
  };
  return () => { provider.run = run; };
}

test('concept review proposes fixed layers and offers these corrections before a build', async ({ page }) => {
  test.setTimeout(60_000);
  const stack = await journeyPreview();
  try {
    await concept(page, stack);
    const inspector = page.getByRole('region', { name: 'Inspector' });
    await expect(page.getByText('Check the proposed opening and subject positions before building.')).toBeVisible();
    await expect(page.getByText(
      'Review the opening and subjects, or describe a variation. Only Build Scene opens confirmation.')).toBeVisible();
    await expect(inspector).toContainText('Your prompt sets the theme. Descriptive names guide the background, '
      + 'frame and props. The regions and reel opening set the layout.');
    await expect(inspector).toContainText('5 elements');
    await expect(inspector).toContainText('5 × 3 reels · Revision 1');
    await expect(inspector.locator('.layer-list > li')).toHaveText([
      'Left subjectprop', 'Right subjectprop', 'Reel frameframe', 'Runtime reelsreels', 'Backgroundbackground',
    ]);
    await expect(button(page, 'Spin')).toHaveCount(0);
    await expect(button(page, 'Compare')).toHaveCount(0);

    await button(page, 'Build Scene').first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading')).toHaveText('Build scene from Concept 1?');
    await expect(dialog.locator('p')).toHaveText([
      '1152 × 672 px · 5 × 3 reels',
      '5 elements · Revision 1',
      'New builds generate the background first, then generate the frame and props as separate layers. '
        + 'The concept sets the visual direction. Final layers may differ.',
    ]);
    await button(page, 'Cancel').click();

    await button(page, 'Edit').click();
    await expect(page.getByText('Drag a region or its corner. Arrow keys adjust one source pixel.')).toBeVisible();
    // Regions are proposed at fixed shares of the 1152 × 672 px picture.
    for (const [role, example, values] of [
      ['Left subject prop', 'prop with a name like “Red enamel kettle”', ['0', '268', '231', '404']],
      ['Right subject prop', 'prop with a name like “Red enamel kettle”', ['921', '268', '231', '404']],
      ['Reel frame frame', 'frame with a name like “Carved oak frame”', ['161', '67', '830', '538']],
      ['Runtime reels reels', '', ['241', '134', '670', '404']],
      ['Background background', 'background with a name like “Harbor at dusk”', ['0', '0', '1152', '672']],
    ] as const) {
      await button(page, role).click();
      const name = page.getByLabel('Element name');
      await expect(name).toHaveAccessibleDescription(example ? 'Keep the default or guide the ' + example + '.' : '');
      for (const [i, label] of ['X', 'Y', 'Width', 'Height'].entries()) {
        await expect(region(page, label)).toHaveValue(values[i]!);
      }
    }
    // The proposed set is fixed: artists move, resize, rename, reorder and group it.
    await expect(inspector.getByRole('button', { name: /add|delete|remove/i })).toHaveCount(0);

    const rows = inspector.locator('.layer-list > li');
    await button(page, 'Right subject prop').click();
    await button(page, 'Move up').click();
    await expect(rows.first()).toHaveText('Right subjectprop');
    await button(page, 'Move down').click();
    await expect(rows.first()).toHaveText('Left subjectprop');

    await page.getByLabel('Group Left subject').check();
    await page.getByLabel('Group Reel frame').check();
    await expect(button(page, 'Group selected')).toBeDisabled();
    await expect(page.getByText('Choose adjacent elements at the same level to preserve layer order.')).toBeVisible();
    await page.getByLabel('Group Reel frame').uncheck();
    await page.getByLabel('Group Right subject').check();
    await button(page, 'Group selected').click();
    await expect(inspector).toContainText('6 elements');
    await expect(button(page, 'Group 1 group')).toBeVisible();
    await button(page, 'Ungroup').click();
    await expect(inspector).toContainText('5 elements');
    await button(page, 'Done').click();

    await button(page, 'Explore variations').click();
    await expect(button(page, 'Concept 2')).toBeVisible({ timeout: 20_000 });
    await expect(button(page, 'Compare')).toBeVisible();
  } finally {
    await page.close();
    await stack.close();
  }
});

test('a build shows saved layers, then a scene with these layers, flags and repairs', async ({ page }) => {
  test.setTimeout(120_000);
  const stack = await journeyPreview();
  const held = Promise.withResolvers<void>();
  // Hold the frame so the first preview stays on screen, then leave a gap in its top rail.
  changeLayer(stack, 'frame', async result => {
    await held.promise;
    const { width } = result.dimensions;
    for (let y = 0; y < 90; y++) {
      for (let x = 200; x < 500; x++) {
        const pixel = y * width + x;
        result.layer!.variant!.alpha[pixel] = result.rgba[pixel * 4 + 3] = 0;
      }
    }
  });
  try {
    await concept(page, stack);
    await confirmBuild(page);
    await expect(page.getByRole('heading', { name: 'Building scene' })).toBeVisible();
    await expect(page.getByText('Scene approved')).toBeVisible();
    await expect(page.getByText('Build approved')).toBeVisible();
    await expect(button(page, 'Cancel job')).toBeVisible();
    await expect(button(page, 'Pause')).toBeVisible();
    await expect(button(page, 'Approved concept')).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'Preview asset 1').click();
    await expect(page.getByRole('img', { name: 'Asset preview' })).toBeVisible();
    held.resolve();

    const chat = page.getByRole('region', { name: 'Chat' });
    const summary = 'Scene ready for editing. Inspect the new background. Compare the assembly with the approved '
      + 'concept. Inspect flagged areas on Right subject, Reel frame before refining or retrying.';
    const rail = 'The top frame rail may have a gap along the approved opening. Inspect this edge or retry the frame.';
    const clipped = 'The crop may clip the glow or shadow.';
    await expect(chat).toContainText(summary, { timeout: 40_000 });
    for (const text of [themes[0].prompt, 'Build approved', 'Reel frame · ' + rail, 'Right subject · ' + clipped]) {
      await expect(chat).toContainText(text);
    }
    await expect(button(page, 'Compare Reel frame · ' + rail)).toBeVisible();
    await expect(button(page, 'Inspect Reel frame')).toHaveAttribute('title', rail);
    await expect(button(page, 'Inspect Right subject')).toHaveAttribute('title', clipped);
    // The app builds a scene once. Nothing offers to plan or build it again.
    await expect(button(page, 'Edit plan')).toHaveCount(0);
    await expect(button(page, 'Build Scene')).toHaveCount(0);
    await expect(button(page, 'Spin')).toHaveCount(0);

    const layers = page.locator('.workbench-layers');
    const rows = layers.locator('.scene-layer > button:first-child');
    expect(await rows.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))).toEqual([
      'Left subject', 'Artwork', 'Glow', 'Shadow', 'Right subject', 'Artwork', 'Glow', 'Shadow',
      'Reel frame', 'Runtime reels', 'Background',
    ]);
    const inspector = page.getByRole('region', { name: 'Inspector' });
    const select = (name: string, nth = 0) => layers.getByRole('button', { name, exact: true }).nth(nth).click();
    const methods = () => page.getByLabel('Retry method').locator('option').allTextContents();
    const none = async (...names: string[]) => {
      for (const name of names) await expect(button(page, name)).toHaveCount(0);
    };
    const offers = async (variant: boolean, effect: boolean) => {
      for (const name of ['Hide', 'Raise', 'Lower']) await expect(button(page, name)).toBeVisible();
      await expect(page.getByLabel('Protection').locator('option')).toHaveText([
        'Unlocked', 'Lock layout', 'Lock artwork', 'Lock all',
      ]);
      for (const name of ['X', 'Y', 'Scale X', 'Scale Y']) await expect(region(page, name)).toBeVisible();
      await expect(page.getByLabel('Artwork variant')).toHaveCount(variant ? 1 : 0);
      await expect(button(page, 'Reset pivot')).toHaveCount(variant ? 1 : 0);
      await expect(inspector.getByLabel('Color')).toHaveCount(effect ? 1 : 0);
      await expect(inspector.getByLabel('Opacity')).toHaveCount(effect ? 1 : 0);
    };

    // An unflagged background has no repair, although Chat asks the artist to inspect it.
    await select('Background');
    await offers(true, false);
    await expect(chat.locator('..')).toContainText('Select a prop to refine it.');
    await none('Retry element', 'Refine cutout', 'Generate variant');

    await select('Runtime reels');
    await offers(false, false);
    await none('Retry element', 'Refine cutout', 'Generate variant');

    await select('Reel frame');
    await offers(true, false);
    await expect(inspector).toContainText(rail);
    expect(await methods()).toEqual(['Saved method', 'Extract again', 'Regenerate frame']);
    await none('Refine cutout', 'Generate variant');

    await select('Left subject');
    await offers(true, false);
    await none('Retry element');
    await expect(button(page, 'Generate variant')).toBeVisible();
    await expect(page.getByLabel('Refinement prompt'))
      .toHaveAttribute('placeholder', 'Describe how the finished prop should look…');
    await button(page, 'Refine cutout').click();
    for (const name of ['Keep', 'Remove', 'Undo mark', 'Refine marked area', 'Done reviewing']) {
      await expect(button(page, name)).toBeVisible();
    }
    await expect(inspector).toContainText('Radius · 4 source px');
    await button(page, 'Done reviewing').click();

    for (const [name, effect] of [['Artwork', false], ['Glow', true], ['Shadow', true]] as const) {
      await select(name);
      await offers(false, effect);
      await none('Retry element', 'Refine cutout', 'Generate variant');
    }

    await select('Right subject');
    await expect(inspector).toContainText(clipped);
    expect(await methods()).toEqual(['Saved method', 'Extract again', 'Regenerate']);
    const original = await page.getByLabel('Artwork variant').inputValue();
    await page.getByLabel('Retry method').selectOption({ label: 'Extract again' });
    await button(page, 'Retry element').click();
    await expect(chat).toContainText('Element retry requested');
    await button(page, 'Compare candidate 1').click();
    await expect(page.getByLabel('Artwork variant')).toHaveCount(0);
    await button(page, 'Apply candidate').click();
    await expect(page.getByLabel('Artwork variant')).not.toHaveValue(original);
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    // Flags stay after a repair. The new result brings its own.
    await expect(button(page, 'Inspect Right subject'))
      .toHaveAttribute('title', 'Tight crop. Inspect the shadow and glow at the edges.');
    await expect(inspector).toContainText(clipped);
    await expect(button(page, 'Retry element')).toHaveCount(2);

    // The synthetic variant is solid, so it can't serve as a frame. Only the job status says so.
    await select('Reel frame');
    await page.getByLabel('Retry method').selectOption({ label: 'Regenerate frame' });
    await button(page, 'Retry element').click();
    await expect(page.getByRole('status').filter({ hasText: /^Failed$/ })).toBeVisible({ timeout: 20_000 });
    await expect(button(page, 'Compare candidate 1')).toHaveCount(0);

    await page.reload();
    await expect(chat).toContainText(summary);
    await expect(rows).toHaveCount(11);
    await expect(button(page, 'Inspect Reel frame')).toBeVisible();
  } finally {
    held.resolve();
    await page.close();
    await stack.close();
  }
});

test('three rejected frames stop the build, and Edit plan starts another', async ({ page }) => {
  test.setTimeout(120_000);
  const stack = await journeyPreview();
  // A frame with no clear pixel has no opening to measure.
  const restore = changeLayer(stack, 'frame', result => {
    result.layer!.variant!.alpha.fill(255);
    for (let i = 3; i < result.rgba.length; i += 4) result.rgba[i] = 255;
  });
  try {
    await concept(page, stack);
    await confirmBuild(page);
    await expect(page.getByRole('heading', { name: 'Build blocked' })).toBeVisible({ timeout: 40_000 });
    await expect(page.getByText('Stopped at Frame · Reel frame')).toBeVisible();
    await expect(page.getByText('Use Edit plan to review the plan, then confirm a new build.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Chat' })).toContainText(
      'Build stopped. Inspect the region and opening, then confirm a corrected plan. Completed previews are saved.');
    await expect(button(page, 'Preview asset 1')).toBeVisible();
    await expect(button(page, 'Preview asset 2')).toHaveCount(0);
    // One background, then the frame and its two retries.
    expect(stack.fixture!.calls.filter(call => call.operation !== 'concept')).toHaveLength(4);

    restore();
    await button(page, 'Edit plan').click();
    await expect(page.getByRole('heading', { name: 'Concept review' })).toBeVisible();
    await confirmBuild(page);
    await expect(page.getByRole('region', { name: 'Chat' }))
      .toContainText('Scene ready for editing.', { timeout: 40_000 });
  } finally {
    await page.close();
    await stack.close();
  }
});
