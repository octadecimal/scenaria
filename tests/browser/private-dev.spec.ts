import { randomBytes } from 'node:crypto';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hash } from '@node-rs/argon2';
import { expect, test } from '@playwright/test';
import type { createApi as CreateApi } from '../../apps/api/http.ts';
import { openDatabase } from '../../libs/persistence/src/index.ts';
import { createProject, insertAccount } from '../../libs/projects/index.ts';
import { initialize } from '../../libs/revisions/index.ts';
import { freePort } from '../journey-preview.ts';
import { seedArtwork } from '../revision-fixture.ts';

test('packaged private dev shows generation disabled and saves existing scenes on one origin', async ({ page }) => {
  const apiModule = new URL('../../dist/node/apps/api/http.js', import.meta.url);
  const { createApi } = await import(apiModule.href) as { createApi: typeof CreateApi };
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  const root = await mkdtemp(join(tmpdir(), 'scenerra-dev-browser-'));
  const db = openDatabase(join(root, 'test.sqlite'));
  let app: Awaited<ReturnType<typeof createApi>> | undefined;
  try {
    await cp('dist/harness', join(root, 'dist/harness'), { recursive: true });
    await writeFile(join(root, 'REVISION'), 'a'.repeat(40));
    app = await createApi({ db, origin, key: randomBytes(32), privateDevRoot: root, artworkRoot: join(root, 'art') });
    const digest = await hash('test');
    const ownerId = db.write(tx => insertAccount(tx, 'artist', digest));
    const { projectId, sceneId } = db.write(tx => createProject(tx, ownerId, {
      requestId: 'test', name: 'Saved garden',
    }).project);
    const { plan, command } = await seedArtwork(db, root, projectId, sceneId);
    db.write(tx => initialize(tx, { ownerId, projectId }, plan, command, 'Build'));
    await app.listen(port, '127.0.0.1');
    await page.goto(origin);
    await expect(page.getByText(/generation is disabled/i)).toBeVisible();
    await page.getByLabel('Username').fill('artist');
    await page.getByLabel('Password').fill('test');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Sign in').click();
    await expect(page.getByText(/generation is disabled/i)).toBeVisible();
    await expect(page.getByLabel('Scene prompt')).toHaveCount(0);
    await page.getByRole('button', { name: /Saved garden/ }).click();
    await button('Left lantern').click();
    await expect(page.locator('canvas')).toHaveAttribute('width', String(plan.source.width));
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.getByText(/generation is disabled/i)).toBeVisible();
    await expect(page.getByLabel('Refinement prompt')).toHaveCount(0);
    const [saved] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/scene/commands')),
      button('Hide').click(),
    ]);
    expect(saved.ok()).toBe(true);
    await page.reload();
    await button('Left lantern').click();
    await expect(button('Show')).toBeVisible();
  } finally {
    await page.close();
    await app?.close();
    db.close();
    await rm(root, { recursive: true, force: true });
  }
});
