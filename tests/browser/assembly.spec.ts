import { expect, test, type Page } from '@playwright/test';
import { homePreview } from '../home-preview.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
test('return to a waiting build, ignore late events and recover a blocked assembly', async ({ page }) => {
  const demo = await homePreview(0);
  try {
    await page.goto(demo.server.resolvedUrls!.local[0]!);
    await page.getByLabel('Username').fill('studio');
    await page.getByLabel('Password').fill('test');
    await button(page, 'Sign in').click();
    await page.getByLabel('Scene prompt').fill('Bright garden');
    await button(page, 'Generate concept').click();
    await button(page, 'Build Scene').first().click();
    await button(page, 'Confirm build').click();
    await expect(page.getByText(/Build unavailable/)).toBeVisible();
    const row = demo.examples.get(page.url().split('/').at(-1)!)!;
    const current = row.concepts.current!;
    const job = { ...row.snapshot.jobs[0]!, id: 'assembly', requestId: 'build', state: 'waiting' as const,
      progress: 0.3, result: { kind: 'buildPreview' as const, previews: ['painting-1'] } };
    row.snapshot.jobs.push(job);
    current.job = job;
    const project = row.project;
    const posts: string[] = [];
    page.on('request', r => { if (r.method() === 'POST') posts.push(r.postDataJSON().kind); });
    await page.reload();
    await expect(page.getByText('Waiting for ComfyUI')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Approved concept' })).toBeVisible();
    await button(page, 'Preview asset 1').click();
    await expect(page.getByRole('img', { name: 'Asset preview' })).toBeVisible();
    await expect.poll(() => row.streams.size).toBe(1);
    const prior = [...row.streams][0]!;
    for (const stream of row.streams) {
      const old = { projectId: project.projectId, sequence: row.snapshot.cursor - 1,
        event: { type: 'job', jobId: job.id, state: 'completed', progress: 1 } };
      stream.write('data: ' + JSON.stringify(old) + '\n\n');
      stream.write('data: ' + JSON.stringify({ ...old, sequence: row.snapshot.cursor + 2 }) + '\n\n');
    }
    await expect.poll(() => row.streams.has(prior)).toBe(false);
    await button(page, 'Pause').click();
    await button(page, 'Resume').click();
    await expect(page.getByText('Waiting for ComfyUI')).toBeVisible();
    await button(page, 'Cancel job').click();
    await expect(page.getByText('Cancelled')).toBeVisible();
    Object.assign(job, { state: 'blocked' });
    current.canEdit = true;
    demo.publish(row, job);
    await expect(button(page, 'Edit plan')).toBeEnabled();
    expect(posts).toEqual(['pause', 'resume', 'cancel']);
    await button(page, 'Edit plan').click();
    await expect(button(page, 'Build Scene').first()).toBeEnabled();
  } finally { await page.close(); await demo.server.close(); }
});
