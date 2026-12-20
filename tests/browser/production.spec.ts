import { expect, test, type Page } from '@playwright/test';

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/production-review');
  await expect(button(page, 'Refine cutout')).toBeVisible();
});

test('show the concept through assembly, then edit through the last stage', async ({ page }) => {
  await button(page, 'Replay build').click();
  const canvas = page.locator('.workspace-canvas canvas');
  await expect(canvas).toHaveAccessibleName('Approved concept');
  await button(page, 'Next stage').click();
  await expect(page.getByRole('img', { name: 'Gilded frame preview' })).toBeVisible();
  await expect(canvas).toHaveAccessibleName('Approved concept');
  await button(page, 'Next stage').click();
  await page.getByLabel('Position X').fill('44');
  await button(page, 'Next stage').click();
  await expect(page.getByLabel('Position X')).toHaveValue('44');
  await expect(page.getByText(/roof is clipped/).first()).toBeVisible();
});

test('refine in place and inspect both environments before applying', async ({ page }) => {
  const canvas = page.locator('.workspace-canvas canvas');
  const original = await canvas.elementHandle();
  await button(page, 'Refine cutout').click();
  await button(page, 'Keep').click();
  await canvas.click({ position: { x: 200, y: 150 } });
  await button(page, 'Undo').click();
  await expect(button(page, 'Apply cutout')).toBeDisabled();
  await button(page, 'Remove').click();
  await canvas.click({ position: { x: 200, y: 150 } });
  await button(page, 'Clear').click();
  await expect(button(page, 'Apply cutout')).toBeDisabled();
  await button(page, 'Try sample marks').click();
  await button(page, 'Preview cutout').click();
  await button(page, 'Isolated').click();
  await expect(canvas).toHaveAccessibleName('Isolated cutout');
  await button(page, 'In scene').click();
  await expect(canvas).toHaveAccessibleName('Cutout in scene');
  await button(page, 'Apply cutout').click();
  await expect(button(page, 'Correction 1')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Original').click();
  await expect(button(page, 'Original')).toHaveAttribute('aria-pressed', 'true');
  expect(await original!.evaluate(node => node.isConnected)).toBe(true);
});

test('paint past the crop after moving, scaling and zooming, then cancel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByLabel('Position X').fill('78');
  await page.getByLabel('Position Y').fill('140');
  await page.getByRole('slider', { name: 'Size' }).fill('80');
  const canvas = page.locator('.workspace-canvas canvas');
  const before = await canvas.evaluate(node => (node as HTMLCanvasElement).toDataURL());
  await button(page, 'Refine cutout').click();
  await page.getByRole('slider', { name: 'Zoom' }).fill('1.5');
  await page.getByRole('slider', { name: 'Brush size' }).fill('36');
  const box = (await canvas.boundingBox())!;
  // Focus is at (26,130) in the source. The clipped roof pixel (26,90)
  // lies 32 scene units above center in an 80-unit view. It should be
  // absent, restored with Keep, then absent again with Remove.
  const tip = { x: box.width / 2, y: box.height / 10 };
  const alpha = (x: number) => canvas.evaluate((node, column) =>
    (node as HTMLCanvasElement).getContext('2d')!.getImageData(column, 72, 1, 1).data[3], x);
  await button(page, 'Isolated').click();
  expect(await alpha(360)).toBe(0);
  await button(page, 'Keep').click();
  await canvas.click({ position: tip });
  await button(page, 'Isolated').click();
  expect(await alpha(360)).toBe(255);
  expect(await alpha(396)).toBe(0);
  await button(page, 'Remove').click();
  await canvas.click({ position: tip });
  await button(page, 'Isolated').click();
  expect(await alpha(360)).toBe(0);
  await button(page, 'Cancel').click();
  expect(await canvas.evaluate(node => (node as HTMLCanvasElement).toDataURL())).toBe(before);
});

test('discard late results, keep the comparison split and preserve the canvas', async ({ page }) => {
  const canvas = await page.locator('.workspace-canvas canvas').elementHandle();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 10000));
  await button(page, 'Retry').click();
  await button(page, 'Cancel').click();
  await button(page, 'Compare clipped roof').click();
  const divider = page.getByRole('separator', { name: 'Comparison divider' });
  await divider.press('Home');
  await page.clock.fastForward(3000);
  await expect(button(page, 'Apply variant')).toHaveCount(0);
  await button(page, 'Scene').click();
  await expect(divider).toHaveAttribute('aria-valuenow', '0');
  await divider.press('End');
  await expect(divider).toHaveAttribute('aria-valuenow', '100');
  expect(await canvas!.evaluate(node => node.isConnected)).toBe(true);
});

test('a pending prompt stays with its target through selection, compare and restore', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await button(page, 'Remove Left lantern target').click();
  await page.getByLabel('Variant prompt').fill('Blue glass');
  await expect(button(page, 'Generate variant')).toBeDisabled();
  await button(page, 'Left lantern').click();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 10000));
  await button(page, 'Generate variant').click();
  await button(page, 'Right lantern').click();
  await page.clock.fastForward(3000);
  await expect(page.getByRole('heading', { name: 'Compare Left lantern' })).toBeVisible();
  const divider = page.getByRole('separator', { name: 'Comparison divider' });
  await divider.press('ArrowLeft');
  await button(page, 'Scene').click();
  await expect(divider).toHaveAttribute('aria-valuenow', '45');
  await button(page, 'Apply variant').click();
  await expect(button(page, 'Right lantern')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Original')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Left lantern').click();
  await expect(button(page, 'Variant 1')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Original').click();
  await button(page, 'Retry').click();
  await page.clock.fastForward(3000);
  await button(page, 'Cancel').click();
  await expect(button(page, 'Original')).toHaveAttribute('aria-pressed', 'true');
});
