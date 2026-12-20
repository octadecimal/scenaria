import { fork } from 'node:child_process';
import { once } from 'node:events';
import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function signIn(page: Page, username: string) {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill('test');
  await button(page, 'Sign in').click();
}

async function withProject(page: Page, check: (server: ReturnType<typeof fork>, url: string) => Promise<void>) {
  const server = fork('tests/live-preview.ts', [], { execArgv: ['--import', 'tsx'] });
  try {
    const [url] = await Promise.race([once(server, 'message'), once(server, 'exit').then(() => { throw new Error('Preview failed'); })]);
    await page.goto(url);
    await signIn(page, 'artist');
    await page.getByRole('button', { name: /Lantern garden/ }).click();
    await expect(button(page, 'Garden')).toBeVisible();
    await check(server, url);
  } finally {
    await page.unrouteAll({ behavior: 'wait' });
    await page.close();
    if (server.connected) {
      const exit = once(server, 'exit');
      server.disconnect();
      await exit;
    }
  }
}

test('private files and SSE survive reopening, pending edits and artwork stay with their owner', async ({ page, context }) => {
  await withProject(page, async (server, url) => {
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
    const prompts: string[] = [];
    page.on('dialog', async dialog => { prompts.push(dialog.type()); await dialog.dismiss(); });
    await button(page, 'Sign out').click();
    expect(prompts).toEqual(['confirm']);
    await expect(page.getByText('Offline · unsaved')).toBeVisible();
    await button(tab, 'Sign out').click();
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(button(page, 'Sign in')).toBeVisible();
    await signIn(page, 'other');
    await expect(page.getByText('Your first project will appear here.')).toBeVisible();
    await expect(page.getByText(/lantern/i)).toHaveCount(0);
    expect(prompts).toEqual(['confirm']);
    expect(writes).toHaveLength(1);
    await tab.close();
  });
});

test('a blocked workflow upgrade requires explicit choice and uses a new request', async ({ page }) => {
  await withProject(page, async () => {
    const job = { id: 'blocked-prompt', state: 'blocked', requestId: 'old', attempt: 1, warning: null,
      progress: 0, result: null, pauseRequested: false };
    await page.route('**/jobs', async route => {
      const response = await route.fetch();
      const snapshot = await response.json();
      snapshot.jobs.push(job);
      snapshot.chat.entries.push({ sequence: snapshot.cursor, jobId: job.id, requestId: 'old', attempt: 1,
        message: { kind: 'prompt', elementId: 'left', prompt: 'Amber' } });
      await route.fulfill({ json: snapshot });
    });
    await page.route('**/refinements/blocked-prompt', route => route.fulfill({ json: {
      job, warning: 'The saved workflow is unavailable.', canUpgrade: true, blockedReason: 'unknown_workflow',
      workflow: { id: 'regenerate', version: 'old' }, elementId: 'left', operation: {
        kind: 'regenerate', prompt: 'Amber', sourceId: 'painting', dimensions: { width: 320, height: 180 },
        region: { x: 6, y: 84, width: 40, height: 80 },
      },
    } }));
    const submissions: { requestId: string }[] = [];
    await page.route('**/refinements', route => {
      submissions.push(route.request().postDataJSON());
      return route.fulfill({ json: { ...job, state: 'queued' } });
    });
    await page.reload();
    await expect(page.getByText('The saved workflow is unavailable.')).toBeVisible();
    page.once('dialog', d => d.dismiss());
    await button(page, 'Use latest workflow').click();
    expect(submissions).toEqual([]);
    page.once('dialog', d => d.accept());
    await button(page, 'Use latest workflow').click();
    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toMatchObject({ workflow: 'latest', payload: {
      kind: 'refine', elementId: 'left', variantId: 'left-1', change: { kind: 'prompt', prompt: 'Amber' },
    } });
    expect(submissions[0]!.requestId).not.toBe('old');
  });
});

test('source corrections and prompted candidates follow the selected instance at both zoom levels', async ({ page }) => {
  test.setTimeout(75000);
  await withProject(page, async server => {
    await button(page, 'Left lantern').click();
    const canvas = page.locator('canvas');
    const original = await canvas.elementHandle();
    const submitted = page.waitForRequest(r => r.url().endsWith('/refinements'));
    await button(page, 'Refine cutout').click();
    const marks = page.getByRole('img', { name: 'Mark source' });
    const zoom = page.getByRole('slider', { name: 'Zoom' });
    for (const [factor, tool] of [[1, 'Keep'], [2, 'Remove']] as const) {
      await zoom.fill(String(factor));
      await button(page, tool).click();
      const box = (await marks.boundingBox())!;
      // Source (26,104) maps to (26,104) at 1x and (26,25) at 2x.
      await marks.click({ position: {
        x: box.width * 26 * factor / 320,
        y: box.height * (factor === 1 ? 104 : 25) * factor / 180,
      } });
    }
    await button(page, 'Refine marked area').click();
    const request = (await submitted).postDataJSON();
    expect(request).toMatchObject({ sourceId: 'painting', maskId: 'left-cutout',
      payload: { kind: 'refine', variantId: 'left-1', elementId: 'left', change: { kind: 'mask' } } });
    expect(request.payload.change.marks.map((m: { mode: string }) => m.mode)).toEqual(['keep', 'remove']);
    for (const mark of request.payload.change.marks) {
      expect(Math.abs(mark.points[0].x - 26)).toBeLessThan(1);
      expect(Math.abs(mark.points[0].y - 104)).toBeLessThan(1);
    }
    await expect(page.getByLabel('Artwork variant')).toHaveValue('left-1');
    server.send('finish');
    await expect(button(page, 'Compare candidate 1')).toBeVisible({ timeout: 8000 });
    await button(page, 'Compare candidate 1').click();
    const divider = page.getByRole('separator', { name: 'Compare scenes' });
    await divider.press('ArrowRight');
    await button(page, 'Isolated').click();
    await zoom.fill('1');
    await expect(canvas).toHaveAttribute('width', '320');
    await button(page, 'In scene').click();
    await zoom.fill('2');
    await expect(canvas).toHaveAttribute('width', '160');
    await expect(divider).toHaveAttribute('aria-valuenow', '55');
    expect(await original!.evaluate(c => c.isConnected)).toBe(true);
    await button(page, 'Apply candidate').click();
    const variant = page.getByLabel('Artwork variant');
    await expect(variant).not.toHaveValue('left-1');
    await button(page, 'Undo').click();
    await expect(variant).toHaveValue('left-1');
    await page.getByLabel('Refinement prompt').fill('Blue glass');
    await button(page, 'Generate variant').click();
    await expect(page.getByLabel('Refinement prompt')).toHaveValue('');
    const x = page.getByLabel('X', { exact: true });
    await x.fill('48');
    await x.press('Enter');
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    server.send('finish');
    await expect(button(page, 'Compare candidate 2')).toBeVisible({ timeout: 8000 });
    await expect(x).toHaveValue('48');
    await expect(variant).toHaveValue('left-1');
    await button(page, 'Compare candidate 2').click();
    await button(page, 'Apply candidate').click();
    await expect(variant).not.toHaveValue('left-1');
    await expect(x).toHaveValue('48');
    await variant.selectOption('left-1');
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await page.reload();
    await button(page, 'Left lantern').click();
    await expect(variant).toHaveValue('left-1');
    await expect(variant.locator('option')).toHaveCount(3);
    await expect(x).toHaveValue('48');
    await button(page, 'Right lantern').click();
    await expect(variant).toHaveValue('right-1');
    await expect(variant.locator('option')).toHaveCount(1);
  });
});

test('a lock applied while retrying stays in force through inspection and rejected Apply', async ({ page }) => {
  await withProject(page, async server => {
    await button(page, 'Left lantern').click();
    const submitted = page.waitForResponse(r => r.url().endsWith('/control'));
    await button(page, 'Retry element').click();
    expect((await submitted).ok()).toBe(true);
    await button(page, 'Lock Left lantern').click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    server.send('finish');
    await expect(button(page, 'Compare candidate 1')).toBeVisible({ timeout: 8000 });
    await button(page, 'Compare candidate 1').click();
    page.once('dialog', dialog => dialog.dismiss());
    await button(page, 'Apply candidate').click();
    await expect(page.getByText(/Replacement not applied/)).toBeVisible();
    await expect(button(page, 'Lock Left lantern')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Artwork variant')).toHaveValue('left-1');
  });
});

test('a late comparison cannot steal selection or apply over a newer placement', async ({ page }) => {
  await withProject(page, async () => {
    const job = { id: 'variant', state: 'completed', requestId: 'prompt', attempt: 1, warning: null,
      progress: 1, result: { kind: 'candidate', elementId: 'left', variantId: 'left-2' }, pauseRequested: false };
    await page.route('**/jobs', async route => {
      const response = await route.fetch();
      const snapshot = await response.json();
      snapshot.jobs.push(job);
      await route.fulfill({ json: snapshot });
    });
    const release = Promise.withResolvers<void>();
    const requested = Promise.withResolvers<void>();
    let attempts = 0;
    await page.route('**/candidates/left-2', async route => {
      const response = await page.request.get(route.request().url().replace('/candidates/left-2', '/scene'));
      const { scene } = await response.json();
      const variant = { ...scene.variants[0], id: 'left-2' };
      if (++attempts === 1) {
        requested.resolve();
        await release.promise;
      }
      await route.fulfill({ json: { jobId: 'variant', elementId: 'left', variantId: 'left-1',
        currentRevision: scene.revisionId, current: 'left-1', superseded: false, pivot: variant.pivot,
        artwork: { variant } } });
    });
    await page.reload();
    await button(page, 'Left lantern').click();
    await button(page, 'Compare candidate 1').click();
    await requested.promise;
    try {
      await button(page, 'Right lantern').click();
    } finally { release.resolve(); }
    await expect(page.getByLabel('Artwork variant')).toHaveValue('right-1');
    await button(page, 'Left lantern').click();
    await button(page, 'Compare candidate 1').click();
    await expect(button(page, 'Apply candidate')).toBeEnabled();
    const tab = await page.context().newPage();
    await tab.goto(page.url());
    await button(tab, 'Left lantern').click();
    const x = tab.getByLabel('X', { exact: true });
    await x.fill('66');
    await x.press('Enter');
    await expect(button(page, 'Compare latest placement')).toBeVisible();
    await expect(button(page, 'Apply candidate')).toHaveCount(0);
    await button(page, 'Compare latest placement').click();
    await expect(button(page, 'Apply candidate')).toBeEnabled();
    await button(page, 'Done reviewing').click();
    await expect(page.getByLabel('X', { exact: true })).toHaveValue('66');
    await tab.close();
  });
});

test('automatic replacement during masking suspends the old marks and keeps review actions available', async ({ page }) => {
  await withProject(page, async server => {
    await button(page, 'Left lantern').click();
    await button(page, 'Refine cutout').click();
    await page.getByRole('img', { name: 'Mark source' }).click();
    await expect(button(page, 'Undo mark')).toBeEnabled();
    server.send('automatic');
    await expect(page.getByText(/Artwork changed/)).toBeVisible();
    await expect(button(page, 'Retry element')).toBeEnabled();
    await expect(button(page, 'Refine cutout')).toBeEnabled();
    await page.getByLabel('Artwork variant').selectOption('left-1');
    await expect(button(page, 'Undo mark')).toBeEnabled();
  });
});

test('a hierarchy flag uses the latest report and exits History comparison', async ({ page }) => {
  await withProject(page, async () => {
    await page.route('**/jobs', async route => {
      const snapshot = await (await route.fetch()).json();
      const prior = snapshot.chat.entries.find((e: { message: { kind: string } }) => e.message.kind === 'issue');
      snapshot.chat.entries.push({ ...prior, sequence: snapshot.cursor, message: { ...prior.message,
        issueId: 'new', text: 'Inspect the new glow.', region: { x: 12, y: 80, width: 25, height: 26 } } });
      snapshot.jobs.push({ ...snapshot.jobs[0], id: 'refine', requestId: 'refine', result: null,
        state: 'waiting', progress: 0 });
      await route.fulfill({ json: snapshot });
    });
    await page.reload();
    await expect(page.getByText('Waiting for ComfyUI')).toBeVisible();
    await expect(button(page, 'Pause')).toBeEnabled();
    await button(page, 'Left lantern').click();
    await button(page, 'Hide').click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await button(page, 'History').click();
    await page.getByText('Prompt · Build').click();
    await expect(page.getByText('Snapshot / Current')).toBeVisible();
    const flag = button(page, 'Inspect Left lantern');
    await expect(flag).toHaveAttribute('title', 'Inspect the new glow.');
    await flag.click();
    await expect(page.getByText('Concept / Scene')).toBeVisible();
    await expect(button(page, 'History')).toHaveAttribute('aria-pressed', 'false');
  });
});

test('a saved build alternative compares its own registered lighting without changing selection', async ({ page }) => {
  await withProject(page, async () => {
    const url = page.url().replace('/project/', '/projects/');
    const { scene } = await (await page.request.get(url + '/scene')).json();
    const variant = { ...scene.variants[0], id: 'left-2', effects: { shadow: 'right-shadow-1', glow: 'right-glow-1' } };
    const files: string[] = [];
    variant.effects = { shadow: 'other-shadow', glow: 'other-glow' };
    await page.route('**/files/other-*', async route => {
      const file = route.request().url();
      files.push(file.split('/').at(-1)!);
      const response = await page.request.get(file.replace(/other-(\w+)/, 'right-$1-1'));
      await route.fulfill({ response });
    });
    await page.route('**/jobs', async route => {
      const snapshot = await (await route.fetch()).json();
      snapshot.jobs[0].result.alternatives = [{ elementId: 'left', variant }];
      snapshot.jobs[0].result.previews.push('left-2');
      await route.fulfill({ json: snapshot });
    });
    await page.reload();
    await button(page, 'Left lantern').click();
    await expect(button(page, 'Compare alternative 1')).toBeVisible();
    await button(page, 'Compare alternative 1').click();
    await expect(page.getByRole('separator', { name: 'Compare scenes' })).toBeVisible();
    expect(files.sort()).toEqual(['other-glow', 'other-shadow']);
    await expect(button(page, 'Apply candidate')).toHaveCount(0);
    await button(page, 'Done reviewing').click();
    await expect(page.getByLabel('Artwork variant')).toHaveValue('left-1');
    await button(page, 'Right lantern').click();
    await expect(button(page, 'Compare alternative 1')).toHaveCount(0);
  });
});
