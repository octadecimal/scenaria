import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';
import sharp from 'sharp';

let script: string;
let css: string;
let thumbnail: Buffer;
test.beforeAll(async () => {
  thumbnail = await sharp({ create: { width: 58, height: 58, channels: 4, background: '#a74b36' } }).png().toBuffer();
  const bundle = await build({
    logLevel: 'error',
    build: { write: false, cssCodeSplit: false, rolldownOptions: { input: 'tests/browser/workbench-chat.tsx', output: { codeSplitting: false } } },
  });
  if (!('output' in bundle)) throw new Error('Expected one Workbench browser bundle');
  script = bundle.output.filter(file => file.type === 'chunk').map(file => file.code).join('\n');
  css = bundle.output.flatMap(file => file.type === 'asset' && file.fileName.endsWith('.css') ? [file.source] : []).join('\n');
});

async function open(page: Page, width = 1524, height = 840, fixtures = true, job = '') {
  await page.setViewportSize({ width, height });
  if (fixtures) await page.route('**/files/*', route => route.fulfill({
    contentType: 'image/png', body: thumbnail,
  }));
  // Keep only the test adapter, without mounting the normal application.
  await page.route('**/workbench-chat-fixture*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('/workbench-chat-fixture' + (job ? '?job=' + job : ''));
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ type: 'module', content: script });
}

test('selecting a saved comparison keeps a lower layer visible when the list contracts', async ({ page }) => {
  await open(page);
  const inspector = page.getByRole('region', { name: 'Inspector', exact: true });
  const layers = inspector.locator('.workbench-layers');
  const urn = layers.getByRole('button', { name: 'Stone urn', exact: true });
  await expect(urn).toHaveAttribute('aria-pressed', 'false');
  await urn.press('Enter');
  await expect(urn).toHaveAttribute('aria-pressed', 'true');
  await expect(urn).toBeInViewport({ ratio: 1 });
  await expect(urn).toBeFocused();
  await expect(inspector.locator('.workbench-scroll')).toHaveJSProperty('scrollTop', 0);
});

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
  await expect(group.getByRole('button', { name: 'Compare Structure Control' })).not.toHaveAccessibleDescription(/Tight crop/);
  await expect(group.getByRole('button', { name: 'Compare Structure Control' })).toBeVisible();
  await expect(group.locator('img[alt="Structure Control"]')).toBeVisible();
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

test('Find anchors the expanded heading below the scroller edge and uses opaque phase and dashed fold styling', async ({ page }) => {
  for (const width of [1524, 1000, 700]) {
    await open(page, width);
    await page.getByRole('searchbox', { name: 'Find in Chat' }).fill('oxblood');
    await page.getByRole('region', { name: 'Find results' }).getByRole('button', { name: /oxblood/ }).click();
    const heading = page.getByRole('button', { name: /Left lantern.*Local comparison #1/ });
    await expect(heading).toBeFocused();
    await expect.poll(async () => (await heading.boundingBox())!.y - (await page.locator('.conversation-timeline').locator('..').boundingBox())!.y).toBeGreaterThanOrEqual(30);
    await expect(page.locator('.conversation-phase-heading').last()).toHaveCSS('background-color', 'rgb(42, 38, 36)');
    await expect(page.locator('.conversation-fold').last()).toHaveCSS('border-top-style', 'dashed');
  }
});

test('earlier request keeps keyboard focus while pending and moves it after the last page', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Hold history' }).click();
  const earlier = page.getByRole('button', { name: 'Earlier messages' });
  await earlier.focus();
  await earlier.press('Enter');
  await expect(earlier).toHaveAttribute('aria-disabled', 'true');
  await expect(earlier).toBeFocused();
  await page.getByRole('button', { name: 'Release history' }).dispatchEvent('click');
  await expect(page.getByRole('searchbox', { name: 'Find in Chat' })).toBeFocused();
});

for (const [state, action] of [['interrupted', 'Retry anyway'], ['paused', 'Resume'], ['running', 'Cancel job'],
  ['failed', 'No usable image returned'], ['cancelled', 'Stopped without a result']] as const) {
  test('saved ' + state + ' comparison remains discoverable without selecting a prop', async ({ page }) => {
    await open(page, 1524, 840, true, state);
    const group = page.getByRole('region', { name: 'Local comparison 4', exact: true });
    const recovery = action.endsWith('result') || state === 'failed'
      ? group.getByText(new RegExp(action)) : group.getByRole('button', { name: action });
    await expect(recovery).toHaveCount(1);
    await expect(recovery).toBeVisible();
  });
}

test('expanding the last card and collapsing a sticky phase keep the interaction in view', async ({ page }) => {
  await open(page);
  const scroller = page.locator('.conversation-timeline').locator('..');
  const sign = page.getByRole('button', { name: /Title sign.*Local comparison #4/ });
  await sign.scrollIntoViewIfNeeded();
  await sign.click();
  await expect(sign).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(async () => (await sign.boundingBox())!.y >= (await scroller.boundingBox())!.y).toBe(true);
  await page.getByRole('button', { name: 'Earlier messages' }).click();
  const build = page.getByRole('button', { name: /^Build .*entries$/ }).first();
  await build.scrollIntoViewIfNeeded();
  const before = (await build.boundingBox())!.y;
  await build.click();
  await expect(build).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(async () => Math.abs((await build.boundingBox())!.y - before)).toBeLessThanOrEqual(2);
});

test('an incoming comparison opens without transferring the old phase collapse', async ({ page }) => {
  await open(page);
  const last = page.getByRole('button', { name: /^Redesign .*entries$/ }).last();
  await last.click();
  const collapsed = page.getByRole('button', { name: /^Redesign .*entries$/ }).and(page.locator('[aria-expanded=false]'));
  await expect(collapsed).toHaveCount(1);
  await page.getByRole('button', { name: 'Append a comparison' }).dispatchEvent('click');
  const incoming = page.getByRole('region', { name: 'Local comparison 5', exact: true });
  await expect(incoming.getByText('Incoming comparison prompt')).toBeVisible();
  await expect(incoming.getByRole('button', { name: /Local comparison #5/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(collapsed).toHaveCount(1);
});

test('a failed thumbnail has a fallback and access loss clears the active Chat', async ({ page }) => {
  await page.route('**/files/*', route => route.fulfill({ status: 500 }));
  await open(page, 1524, 840, false);
  await expect(page.getByRole('img', { name: /Kontext unavailable/ }).first()).toBeVisible();
  await page.unroute('**/files/*');
  await page.route('**/files/*', route => route.fulfill({ status: 403 }));
  await page.reload();
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ type: 'module', content: script });
  await expect(page.getByText('Account changed · paused')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Chat', exact: true })).toHaveCount(0);
});

test('phase split keeps both refinements unique through collapse and paging', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Queue two refinements' }).dispatchEvent('click');
  const first = page.getByText('First ordinary refinement', { exact: true });
  const second = page.getByText('Second ordinary refinement', { exact: true });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await page.getByRole('button', { name: 'Finish two refinements' }).dispatchEvent('click');
  const phase = page.getByRole('button', { name: /^Redesign 1 entries$/ }).last();
  await phase.click();
  await expect(first).toBeVisible();
  await expect(second).toBeHidden();
  await phase.click();
  await page.getByRole('button', { name: 'Earlier messages' }).click();
  await expect(first).toHaveCount(1);
  await expect(second).toHaveCount(1);
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
});

test('layout growth retains follow intent but scrolling away preserves the reading position', async ({ page }) => {
  await open(page);
  const scroll = page.locator('.conversation-timeline').locator('..');
  const gap = () => scroll.evaluate(node => node.scrollHeight - node.scrollTop - node.clientHeight);
  await expect.poll(gap).toBeLessThan(24);
  await page.getByRole('button', { name: 'Stone urn', exact: true }).click();
  await page.getByRole('button', { name: 'Queue two refinements' }).dispatchEvent('click');
  await expect(page.getByText('Second ordinary refinement', { exact: true })).toBeInViewport();
  await expect.poll(gap).toBeLessThan(24);
  await scroll.hover();
  await page.mouse.wheel(0, -350);
  await expect.poll(gap).toBeGreaterThan(100);
  const position = await scroll.evaluate(node => node.scrollTop);
  await page.getByRole('button', { name: 'Reconnect with 55 updates' }).dispatchEvent('click');
  await expect(page.getByText(/loaded entries · 4 comparisons/)).toHaveText(/10[0-9] loaded entries/);
  await expect.poll(() => scroll.evaluate(node => node.scrollTop)).toBe(position);
});


test('a background arrival leaves an explicitly expanded comparison heading in place', async ({ page }) => {
  await page.route('**/projects/demo/refinements/*', route => route.fulfill({ status: 404 }));
  await page.route('**/projects/demo', route => route.fulfill({ json: { projectId: 'demo', sceneId: 'garden', name: 'Harbor dusk' } }));
  await open(page);
  const scroll = page.locator('.conversation-timeline').locator('..');
  await expect.poll(() => scroll.evaluate(node => node.scrollHeight - node.scrollTop - node.clientHeight)).toBeLessThan(24);
  const heading = page.getByRole('button', { name: /Right lantern.*Local comparison #3/ });
  await heading.click();
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
  const top = (await heading.boundingBox())!.y;
  await page.getByRole('button', { name: 'Append background issue' }).dispatchEvent('click');
  await expect(page.getByText(/Background worker found/)).toHaveCount(1);
  await expect.poll(async () => Math.abs((await heading.boundingBox())!.y - top)).toBeLessThanOrEqual(2);
});

test('revealing the newest Find result still follows the next arrival', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Queue two refinements' }).dispatchEvent('click');
  await page.getByRole('searchbox', { name: 'Find in Chat' }).fill('Second ordinary refinement');
  await page.getByRole('region', { name: 'Find results' }).getByRole('button', { name: 'Second ordinary refinement' }).click();
  await expect(page.getByRole('button', { name: /You Second ordinary refinement/ })).toBeFocused();
  const scroll = page.locator('.conversation-timeline').locator('..');
  const gap = () => scroll.evaluate(node => node.scrollHeight - node.scrollTop - node.clientHeight);
  await expect.poll(gap).toBeLessThan(24);
  await page.getByRole('button', { name: 'Append background issue' }).dispatchEvent('click');
  await expect(page.getByText(/Background worker found/)).toBeInViewport();
  await expect.poll(gap).toBeLessThan(24);
});
