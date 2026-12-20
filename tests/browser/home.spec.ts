import { expect, test, type Page } from '@playwright/test';

import { homePreview } from '../home-preview.ts';

let demo: Awaited<ReturnType<typeof homePreview>>;
let url: string;
test.beforeAll(async () => {
  demo = await homePreview(0);
  url = demo.server.resolvedUrls!.local[0]!;
});
test.afterAll(async () => { await demo?.server.close(); });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function signIn(page: Page, username = 'artist', password = 'test') {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await button(page, 'Sign in').click();
}

test('private Home signs in with the guest token and rotates it before creating a project', async ({ page }) => {
  await page.goto(url);
  await expect(button(page, 'Sign in')).toBeVisible();
  await signIn(page, 'artist', 'wrong');
  await expect(page.getByRole('alert')).toContainText('password');
  await signIn(page);
  await page.getByLabel('Scene prompt').fill('Garden in the mist');
  await button(page, 'Generate concept').click();
  await expect(page.getByRole('heading', { name: 'Concept review' })).toBeVisible();
});

async function create(page: Page, user: string) {
  await page.goto(url);
  await signIn(page, user);
  await page.getByLabel('Scene prompt').fill('Paint the sky for ' + user);
  await button(page, 'Generate concept').click();
  await expect(page.getByRole('heading', { name: 'Concept review' })).toBeVisible();
  const project = demo.examples.get(page.url().split('/').at(-1)!)!;
  await expect.poll(() => project.streams.size).toBe(1);
  return project;
}

test('lost create response reuses its ID, reload and reconnect replay only reads', async ({ page }) => {
  const commands: string[] = [];
  await page.route('**/concepts', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    commands.push(route.request().postDataJSON().requestId);
    if (commands.length > 1) return route.continue();
    await route.fetch();
    await route.abort();
  });
  const submissions: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST') submissions.push(new URL(request.url()).pathname);
  });
  await page.goto(url);
  await signIn(page, 'replay');
  await page.getByLabel('Scene prompt').fill('Blue skies');
  await button(page, 'Generate concept').click();
  await expect(page.getByRole('alert')).toContainText('same prompt');
  await button(page, 'Generate concept').click();
  await expect(page.getByRole('heading', { name: 'Concept review' })).toBeVisible();
  expect(commands).toHaveLength(2);
  expect(commands[0]).toBeTruthy();
  expect(commands[0]).toBe(commands[1]);
  const row = demo.examples.get(page.url().split('/').at(-1)!)!;
  await page.reload();
  await expect(page.getByRole('region', { name: 'Chat' })).toContainText('Blue skies');
  await expect.poll(() => row.streams.size).toBe(1);
  for (const stream of row.streams) stream.destroy();
  const job = row.snapshot.jobs[0]!;
  row.snapshot.chat.entries.push({ sequence: ++row.snapshot.cursor, jobId: job.id, requestId: job.requestId,
    attempt: 1, message: { kind: 'director', text: 'Back online' } });
  await expect(page.getByText('Back online')).toBeVisible();
  await page.getByRole('link', { name: 'Scenerra Home' }).click();
  await page.getByRole('button', { name: /Blue skies/ }).click();
  await expect(page.getByText('Back online')).toBeVisible();
  expect(submissions).toEqual(['/session', '/concepts', '/concepts']);
});

test('alternatives retain the prompt, exact pixels follow the opening and approval freezes the saved revision', async ({ page }) => {
  const row = await create(page, 'painter');
  const operations: string[] = [];
  page.on('request', req => {
    if (req.method() === 'POST') operations.push(req.url().split('/').at(-1)!);
  });
  await button(page, 'Explore variations').click();
  await button(page, 'Concept 2').click();
  expect(row.snapshot.chat.entries[1]?.message).toEqual({ kind: 'prompt', prompt: 'Paint the sky for painter' });
  await button(page, 'Exact grid').click();
  const canvas = page.getByRole('group', { name: 'Exact grid' }).locator('canvas');
  await expect(canvas).toHaveAttribute('width', '320');
  const before = await canvas.screenshot();
  await button(page, 'Edit').click();
  const x = page.getByRole('spinbutton', { name: 'X', exact: true });
  await x.fill('62');
  await button(page, 'Done').click();
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
  await button(page, 'Original').click();
  await expect(canvas).toHaveCount(0);
  await button(page, 'Exact grid').click();
  await expect(canvas).toBeVisible();
  await button(page, 'Build Scene').first().click();
  await button(page, 'Cancel').click();
  expect(row.concepts.current).toBeNull();
  await button(page, 'Build Scene').first().click();
  await button(page, 'Confirm build').evaluate(node => {
    (node as HTMLButtonElement).click();
    (node as HTMLButtonElement).click();
  });
  await expect(button(page, 'Scene approved').first()).toBeDisabled();
  expect(operations).toEqual(['jobs', 'draft', 'confirm']);
  const plan = row.concepts.current!.frozen.approval;
  expect(plan.conceptId).toBe('painting-1');
  expect(plan.grid.opening.x).toBe(62);
  expect(plan.planRevision).toBe(2);
  expect(row.concepts.directions[0]!.plan.grid.opening.x).toBe(60);
  await page.reload();
  await expect(button(page, 'Concept 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Scene approved').first()).toBeDisabled();
});

test('job warnings, explicit retry, dismissal and cancellation reconcile conflicts without resubmission', async ({ page }) => {
  const row = await create(page, 'director');
  const job = row.snapshot.jobs[0]!;
  const controls: unknown[] = [];
  await page.route('**/control', async route => {
    controls.push(route.request().postDataJSON());
    await route.fetch();
    await route.fulfill({ status: 409, json: {} });
  });
  for (const state of ['queued', 'waiting', 'failed', 'interrupted'] as const) {
    job.state = state;
    job.warning = state === 'interrupted' ? demo.retryWarning : null;
    demo.publish(row, job);
    await expect(page.getByRole('status').filter({ hasText: state === 'queued' ? 'Pending' : new RegExp(state, 'i') })).toBeVisible();
  }
  await expect(page.getByText(demo.retryWarning)).toBeVisible();
  expect(controls).toEqual([]);
  await button(page, 'Retry anyway').click();
  await expect(page.getByText('Waiting', { exact: true })).toBeVisible();
  await button(page, 'Cancel job').click();
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
  job.state = 'interrupted';
  job.warning = demo.retryWarning;
  demo.publish(row, job);
  await button(page, 'Dismiss').click();
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(controls).toEqual([{ kind: 'retry', attempt: 1, acknowledged: true }, { kind: 'cancel' },
    { kind: 'dismiss', attempt: 2 }]);
});

test('sign-out in a second tab clears private Chat, artwork and streams, even after Back', async ({ page, context }) => {
  const row = await create(page, 'alice');
  const cookies = await context.cookies();
  expect(cookies.filter(cookie => cookie.name.startsWith('preview15-') && cookie.httpOnly)).toHaveLength(2);
  const tab = await context.newPage();
  await tab.goto(url);
  await expect(tab.getByText('Paint the sky for alice')).toBeVisible();
  await button(tab, 'Sign out').click();
  await expect(button(page, 'Sign in')).toBeVisible();
  await expect.poll(() => row.streams.size).toBe(0);
  await signIn(tab, 'bob');
  await expect(page.getByText('Your first project will appear here.')).toBeVisible();
  await expect(page.getByText(/for alice/)).toHaveCount(0);
  await page.goBack();
  await expect(page.getByText('Your first project will appear here.')).toBeVisible();
  await expect(page.locator('img, canvas')).toHaveCount(0);
  await tab.close();
});

test('expired session on reconnect removes private project and allows fresh sign-in', async ({ page, context }) => {
  const row = await create(page, 'expires');
  await context.clearCookies({ name: 'preview15-session' });
  for (const stream of row.streams) stream.destroy();
  await expect(button(page, 'Sign in')).toBeVisible();
  await expect(page.getByText(/for expires/)).toHaveCount(0);
  await signIn(page, 'different');
  await expect(page.getByText('Your first project will appear here.')).toBeVisible();
});

test('a concurrent draft update dismisses confirmation and preserves local corrections', async ({ page }) => {
  const row = await create(page, 'colliding');
  await button(page, 'Edit').click();
  const x = page.getByRole('spinbutton', { name: 'X', exact: true });
  await x.fill('62');
  await button(page, 'Build Scene').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const { plan } = row.concepts.directions[0]!;
  plan.grid = { ...plan.grid, opening: { ...plan.grid.opening, x: 64 } };
  plan.planRevision++;
  const message = { projectId: row.project.projectId, sequence: ++row.snapshot.cursor,
    event: { type: 'concept', conceptId: plan.conceptId, planRevision: plan.planRevision } };
  for (const stream of row.streams) stream.write('data: ' + JSON.stringify(message) + '\n\n');
  await expect(page.getByText(/plan changed elsewhere/)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(x).toHaveValue('62');
  await button(page, 'Use saved plan').click();
  await expect(x).toHaveValue('64');
  expect(row.concepts.current).toBeNull();
});

test('lost variation reply keeps the text and retries the same request only on explicit send', async ({ page }) => {
  const row = await create(page, 'variations');
  const requests: string[] = [];
  await page.route('**/jobs', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    requests.push(route.request().postDataJSON().requestId);
    if (requests.length > 1) return route.continue();
    await route.fetch();
    await route.abort();
  });
  const text = page.getByLabel('Variation request');
  await text.fill('  Bright blue sky  ');
  await button(page, 'Send variation').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(text).toHaveValue('  Bright blue sky  ');
  await button(page, 'Send variation').click();
  await expect(text).toHaveValue('');
  expect(requests).toEqual([requests[0], requests[0]]);
  expect(row.snapshot.jobs).toHaveLength(2);
});
