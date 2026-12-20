import { expect, test } from '@playwright/test';

for (const width of [1280, 1440]) {
  test(`opens and arranges the Ember workspace at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'What scene should we build?' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Scenerra Home' })).toBeFocused();
    const launch = page.getByRole('button', { name: 'Open Moonlit Garden' });
    await launch.focus();
    await page.keyboard.press('Enter');
    const canvas = page.getByRole('region', { name: 'Scene canvas' });
    await expect(canvas).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Project' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Chat' })).toBeVisible();

    const panels = page.getByRole('separator', { name: 'Resize left panel' });
    await panels.focus();
    await page.keyboard.press('ArrowRight');
    await expect(panels).toHaveAttribute('aria-valuenow', '312');
    const center = (await canvas.boundingBox())!.width;
    const inspector = page.getByRole('button', { name: 'Hide Inspector' });
    await inspector.focus();
    await expect(page.getByRole('tooltip', { name: 'Hide Inspector' })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Show Inspector' })).toBeFocused();
    await expect(page.getByRole('region', { name: 'Inspector' })).toBeHidden();
    expect((await canvas.boundingBox())!.width).toBeGreaterThan(center);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'Inspector' })).toBeVisible();

    await page.getByRole('button', { name: 'Hide left panel' }).click();
    await expect(page.getByRole('heading', { name: 'Chat' })).toBeHidden();
    await page.getByRole('button', { name: 'Show left panel' }).click();
    await expect(page.getByRole('heading', { name: 'Chat' })).toBeVisible();
    await expect(panels).toHaveAttribute('aria-valuenow', '312');
    const chatDivider = page.getByRole('separator', { name: 'Resize Chat' });
    await chatDivider.focus();
    await page.keyboard.press('ArrowDown');
    await expect(chatDivider).toHaveAttribute('aria-valuenow', '336');

    const compare = page.getByRole('button', { name: 'Compare artwork' });
    await compare.click();
    const divider = page.getByRole('separator', { name: 'Artwork comparison' });
    await divider.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(divider).toHaveAttribute('aria-valuenow', '45');
    const rect = (await divider.boundingBox())!;
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 45, y);
    await page.mouse.up();
    const split = await divider.getAttribute('aria-valuenow');
    expect(Number(split)).toBeGreaterThan(45);
    await compare.click();
    await compare.click();
    await expect(divider).toHaveAttribute('aria-valuenow', split!);
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBe(width);
  });
}

test('validates a prompt before opening a synthetic concept', async ({ page }) => {
  await page.goto('/');
  const submit = page.getByRole('button', { name: 'Preview concept' });
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('Describe your scene to continue.');
  const prompt = page.getByRole('textbox', { name: 'Scene prompt' });
  await expect(prompt).toBeFocused();
  await prompt.fill('A landscape with two gold lanterns');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await submit.click();
  await expect(page.getByRole('heading', { name: 'Concept preview' })).toBeVisible();
  await expect(page.getByText('A landscape with two gold lanterns')).toBeVisible();
});
