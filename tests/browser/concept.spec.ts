import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });

for (const width of [1280, 1440]) {
  test(`compares directions and retains split, focus and plan at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/concept-review');
    await expect(page.getByRole('heading', { name: 'Concept review' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Chat' })).toBeVisible();
    await expect(button(page, 'Compare')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Scene canvas' })).toBeFocused();
    await button(page, 'Explore variations').click();
    await button(page, 'Compare').click();
    const divider = page.getByRole('separator', { name: 'Compare concepts' });
    await divider.press('ArrowRight');
    await button(page, 'First light').click();
    const fold = button(page, 'Hide Build plan');
    await fold.focus();
    await expect(page.getByRole('tooltip', { name: 'Hide Build plan' })).toHaveCSS('opacity', '1');
    await fold.press('Enter');
    await expect(button(page, 'Show Build plan')).toBeFocused();
    await expect(page.getByText('5 elements', { exact: true })).toBeVisible();
    await expect(divider).toHaveAttribute('aria-valuenow', '55');
    await button(page, 'Edit').click();
    await expect(button(page, 'Hide Build plan')).toBeVisible();
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBe(width);
    await expect(page.getByRole('region', { name: 'Inspector' })).toBeInViewport({ ratio: 0.99 });
  });
}

test('only confirmation approves, and both entry points send the same selected draft once', async ({ page }) => {
  const results = [];
  for (const entry of ['toolbar', 'chat']) {
    await page.goto('/concept-review');
    const chat = page.getByRole('textbox', { name: 'Variation request' });
    await chat.fill('Build Scene');
    await button(page, 'Send variation').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByLabel('Confirmed request')).toHaveCount(0);
    await button(page, 'First light').click();
    await button(page, 'Edit').click();
    await field(page, 'Columns').fill('4');
    await page.getByLabel('Group Left lantern').check();
    await page.getByLabel('Group Right lantern').check();
    await button(page, 'Group selected').click();
    await page.getByLabel('Element name').fill('Lanterns');
    await button(page, 'Move down').click();
    await expect(page.getByText('6 elements', { exact: true })).toBeVisible();
    await button(page, 'Done').click();
    await button(page, 'Moonlit Garden').click();
    await expect(page.getByText('5 elements', { exact: true })).toBeVisible();
    await button(page, 'First light').click();
    const build = entry === 'toolbar' ? button(page, 'Build Scene').first() : button(page, 'Build Scene').last();
    await build.click();
    await button(page, 'Cancel').click();
    await expect(build).toBeFocused();
    await expect(page.getByLabel('Confirmed request')).toHaveCount(0);
    await build.click();
    await button(page, 'Confirm build').evaluate(node => {
      (node as HTMLButtonElement).click();
      (node as HTMLButtonElement).click();
    });
    await expect(page.getByText('1 request confirmed')).toBeVisible();
    const request = JSON.parse(await page.getByLabel('Confirmed request').textContent() ?? '');
    expect(request).toMatchObject({ conceptId: 'dawn', source: { width: 320, height: 180 },
      grid: { columns: 4, rows: 3 }, roots: ['frame', 'group-1', 'reels', 'plate'] });
    expect(request.planRevision).toBeGreaterThan(1);
    expect(request.grid.symbols).toHaveLength(12);
    expect(request.elements).toContainEqual({ id: 'group-1', name: 'Lanterns', kind: 'group', children: ['left', 'right'] });
    results.push(request);
  }
  expect(results[1]).toEqual(results[0]);
});

test('corrects an opening and a subject in source pixels at two zoom levels', async ({ page }) => {
  await page.goto('/concept-review');
  await button(page, 'Edit').click();
  await button(page, 'Exact grid').click();
  await field(page, 'Width').fill('300');
  await expect(page.getByRole('alert')).toBeVisible();
  for (const build of await button(page, 'Build Scene').all()) await expect(build).toBeDisabled();
  await field(page, 'Width').fill('200');
  await expect(page.getByRole('alert')).toHaveCount(0);
  const opening = button(page, 'Move Opening');
  await opening.press('ArrowLeft');
  await expect(field(page, 'X')).toHaveValue('59');
  for (const zoom of [100, 150]) {
    if (zoom === 150) await button(page, 'Zoom in').click();
    const art = await page.getByRole('img', { name: 'Moonlit Garden' }).boundingBox();
    const drag = async (name: string, dx: number, dy: number) => {
      await button(page, name).scrollIntoViewIfNeeded();
      const rect = (await button(page, name).boundingBox())!;
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx * art!.width / 320, y + dy * art!.height / 180, { steps: 8 });
      await page.mouse.up();
    };
    await drag('Move Opening', 3, -2);
    await expect(field(page, 'X')).toHaveValue(zoom === 100 ? '62' : '65');
    await expect(field(page, 'Y')).toHaveValue(zoom === 100 ? '28' : '26');
    await drag('Resize Left lantern', 4, 3);
    await expect(field(page, 'Width')).toHaveValue(zoom === 100 ? '44' : '48');
    await expect(field(page, 'Height')).toHaveValue(zoom === 100 ? '83' : '86');
    const grid = (await page.getByRole('group', { name: 'Exact grid' }).boundingBox())!;
    expect(Math.abs(grid.x - (await opening.boundingBox())!.x)).toBeLessThan(1);
  }
});
