import { fork } from 'node:child_process';
import { once } from 'node:events';
import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function signIn(page: Page, username: string) {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill('test');
  await button(page, 'Sign in').click();
}

test('private files and SSE survive reopening, pending edits and artwork stay with their owner', async ({ page, context }) => {
  const server = fork('tests/live-preview.ts', [], { execArgv: ['--import', 'tsx'] });
  try {
    const [url] = await Promise.race([once(server, 'message'), once(server, 'exit').then(() => { throw new Error('Preview failed'); })]);
    await page.goto(url);
    await signIn(page, 'artist');
    await page.getByRole('button', { name: /Lantern garden/ }).click();
    await expect(button(page, 'Garden')).toBeVisible();
    const plate = page.waitForResponse(r => r.url().endsWith('/files/plate-1'));
    await page.reload();
    expect((await plate).ok()).toBe(true);
    await button(page, 'Garden').click();
    await button(page, 'Solo').click();
    await expect(page.locator('canvas')).toHaveAttribute('width', '320');
    await button(page, 'Solo').click();
    await button(page, 'Left lantern').click();
    await expect(page.getByLabel('Artwork variant')).toHaveValue('left-1');
    await button(page, 'Inspect Left lantern').click();
    await expect(page.getByRole('separator', { name: 'Compare scenes' })).toBeVisible();
    await button(page, 'Refine cutout').click();
    await expect(button(page, 'Keep')).toBeVisible();
    await button(page, 'Done reviewing').click();
    server.send('automatic');
    await expect(page.getByLabel('Artwork variant')).toHaveValue('left-2');
    const tab = await context.newPage();
    await tab.goto(url);
    const writes: string[] = [];
    await page.route('**/scene/commands', route => {
      writes.push(route.request().postData()!);
      return route.abort();
    });
    await button(page, 'Hide').click();
    await expect(page.getByText('Offline · unsaved')).toBeVisible();
    await button(tab, 'Sign out').click();
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(button(page, 'Sign in')).toBeVisible();
    await signIn(page, 'other');
    await expect(page.getByText('Your first project will appear here.')).toBeVisible();
    await expect(page.getByText(/lantern/i)).toHaveCount(0);
    expect(writes).toHaveLength(1);
    await tab.close();
  } finally {
    if (server.connected) {
      const exit = once(server, 'exit');
      server.disconnect();
      await exit;
    }
  }
});
