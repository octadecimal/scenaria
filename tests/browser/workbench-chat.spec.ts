import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';

let script: string;
let css: string;
test.beforeAll(async () => {
  const bundle = await build({
    logLevel: 'error',
    build: { write: false, cssCodeSplit: false, rolldownOptions: { input: 'tests/browser/workbench-chat.tsx', output: { codeSplitting: false } } },
  });
  if (!('output' in bundle)) throw new Error('Expected one Workbench browser bundle');
  script = bundle.output.filter(file => file.type === 'chunk').map(file => file.code).join('\n');
  css = bundle.output.flatMap(file => file.type === 'asset' && file.fileName.endsWith('.css') ? [file.source] : []).join('\n');
});

async function open(page: Page, width = 1524, height = 840, fixtures = true) {
  await page.setViewportSize({ width, height });
  if (fixtures) await page.route('**/files/*', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="58" height="58"><rect width="58" height="58" fill="#a74b36"/></svg>',
  }));
  // Keep only the test adapter, without mounting the normal application.
  await page.route('**/workbench-chat-fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/workbench-chat-fixture');
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ type: 'module', content: script });
}

test('Find opens saved methods, then finds older prompts after retrying history', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: '2 need attention' })).toBeVisible();
  await page.keyboard.press('/');
  const find = page.getByRole('searchbox', { name: 'Find in Chat' });
  await expect(find).toBeFocused();
  await find.fill('oxblood');
  const results = page.getByRole('region', { name: 'Find results' });
  await results.getByRole('button', { name: /oxblood/ }).click();
  const group = page.getByRole('region', { name: 'Local comparison 1', exact: true });
  await expect(group.getByRole('button', { name: 'Compare Struktur Control' })).toHaveCount(0);
  await expect(group.getByRole('button', { name: 'Compare Structure Control' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'Compare Kontext' })).toHaveAccessibleDescription(
    'Tight crop. Inspect the shadow and glow at the edges.');
  await find.fill('moodier');
  await expect(results.getByText('No loaded matches')).toBeVisible();
  await page.getByRole('button', { name: 'Interrupt history' }).click();
  await find.focus();
  await results.getByRole('button', { name: 'Earlier messages' }).click();
  await expect(results.getByRole('alert')).toContainText('Could not load');
  await results.getByRole('button', { name: 'Earlier messages' }).click();
  await results.getByRole('button', { name: /moodier/ }).click();
  await expect(page.getByRole('button', { name: /Make the sky moodier/ })).toBeFocused();
  await expect(page.getByRole('button', { name: '2 need attention' })).toBeVisible();
  await page.getByRole('button', { name: 'Issues', exact: true }).click();
  await expect(page.getByText(/tassel/i).first()).toBeVisible();
  await expect(page.getByText(/lettering/i).first()).toBeVisible();
});

test('reconnect bridges the gap and a narrow pane keeps its composer draft', async ({ page }) => {
  await open(page, 700, 720);
  const openChat = page.getByRole('button', { name: 'Open Chat', exact: true });
  if (await openChat.isVisible()) await openChat.click();
  await page.getByRole('searchbox', { name: 'Find in Chat' }).fill('oxblood');
  await page.getByRole('region', { name: 'Find results' }).getByRole('button', { name: /oxblood/ }).click();
  const prompt = page.getByLabel('Refinement prompt');
  await prompt.fill('Keep this draft');
  await page.getByRole('button', { name: 'Collapse Chat' }).click();
  await expect(openChat).toBeFocused();
  await openChat.click();
  await expect(prompt).toHaveValue('Keep this draft');
  // Reconnect from the narrow view without using a toolbar that may be overflowed.
  await page.setViewportSize({ width: 1524, height: 840 });
  await page.getByRole('button', { name: 'Reconnect with 55 updates' }).click();
  await page.getByRole('searchbox', { name: 'Find in Chat' }).fill('Reconnected update 1');
  await expect(page.getByRole('region', { name: 'Find results' }).getByRole('button',
    { name: 'Reconnected update 1', exact: true })).toBeVisible();
});

test('comparison thumbnails bound requests and release work when Chat closes', async ({ page }) => {
  const requests = new Set<string>();
  let inFlight = 0;
  let peak = 0;
  let cancelled = 0;
  const release = Promise.withResolvers<void>();
  await page.route('**/files/*', async route => {
    const url = route.request().url();
    requests.add(url);
    inFlight++;
    peak = Math.max(peak, inFlight);
    await release.promise;
    await route.abort().catch(() => {});
    inFlight--;
  });
  page.on('requestfailed', request => {
    if (requests.has(request.url()) && request.failure()?.errorText === 'net::ERR_ABORTED') cancelled++;
  });
  try {
    await open(page, 1524, 840, false);
    await expect.poll(() => requests.size).toBe(2);
    await page.getByRole('button', { name: 'Collapse Chat' }).click();
    await expect.poll(() => cancelled).toBe(2);
    expect(peak).toBe(2);
  } finally {
    release.resolve();
  }
});
