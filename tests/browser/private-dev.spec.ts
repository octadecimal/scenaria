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

async function privateDevFixture(privateDevGenerationUser?: string) {
  const apiModule = new URL('../../dist/node/apps/api/http.js', import.meta.url);
  const { createApi } = await import(apiModule.href) as { createApi: typeof CreateApi };
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  const root = await mkdtemp(join(tmpdir(), 'scenaria-dev-browser-'));
  const db = openDatabase(join(root, 'test.sqlite'));
  let app: Awaited<ReturnType<typeof createApi>> | undefined;
  try {
    await cp('dist/harness', join(root, 'dist/harness'), { recursive: true });
    await writeFile(join(root, 'REVISION'), 'a'.repeat(40));
    app = await createApi({ db, origin, key: randomBytes(32), privateDevRoot: root, privateDevGenerationUser,
      artworkRoot: join(root, 'art') });
    const digest = await hash('test');
    const ownerId = db.write(tx => insertAccount(tx, 'artist', digest));
    await app.listen(port, '127.0.0.1');
    return { root, origin, db, ownerId, async close() {
      await app?.close();
      db.close();
      await rm(root, { recursive: true, force: true });
    } };
  } catch (error) {
    await app?.close();
    db.close();
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}

test('packaged private dev shows generation disabled and saves existing scenes on one origin', async ({ page }) => {
  const fixture = await privateDevFixture();
  try {
    const { root, origin, db, ownerId } = fixture;
    const { projectId, sceneId } = db.write(tx => createProject(tx, ownerId, {
      requestId: 'test', name: 'Saved garden',
    }).project);
    const { plan, command } = await seedArtwork(db, root, projectId, sceneId);
    db.write(tx => initialize(tx, { ownerId, projectId }, plan, command, 'Build'));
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
    await fixture.close();
  }
});

test('packaged private dev serves Scenaria icons under its content security policy', async ({ page }) => {
  const fixture = await privateDevFixture();
  try {
    const document = await page.goto(fixture.origin);
    const csp = document?.headers()['content-security-policy'];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("img-src 'self'");

    const brandMark = page.locator('.brand img');
    await expect(brandMark).toHaveAttribute('aria-hidden', 'true');
    await expect(brandMark).toHaveJSProperty('width', 19);
    await expect(brandMark).toHaveJSProperty('height', 19);
    await brandMark.evaluate((image: HTMLImageElement) => image.decode());

    const manifest = await page.locator('link[rel="manifest"]').evaluate(async (link: HTMLLinkElement) => {
      const response = await fetch(link.href);
      return {
        type: response.headers.get('content-type'),
        url: response.url,
        data: await response.json() as { icons: { src: string }[] },
      };
    });
    expect(manifest.type).toContain('application/manifest+json');
    expect(manifest.data).toMatchObject({
      name: 'Scenaria', short_name: 'Scenaria', start_url: '/', display: 'standalone',
    });
    const iconLinks = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]')
      .evaluateAll(links => links.map(link => (link as HTMLLinkElement).href));
    expect(iconLinks).toHaveLength(3);
    expect(manifest.data.icons).toHaveLength(3);
    const iconUrls = [...iconLinks, ...manifest.data.icons.map(icon => new URL(icon.src, manifest.url).href)];
    for (const url of iconUrls) {
      expect(new URL(url).origin).toBe(fixture.origin);
      const response = await page.request.get(url);
      expect(response.ok()).toBe(true);
      expect(response.headers()['content-type']).toBe(url.endsWith('.svg') ? 'image/svg+xml' : 'image/png');
      await page.evaluate(async src => {
        const image = new Image();
        image.src = src;
        await image.decode();
      }, url);
    }
  } finally {
    await page.close();
    await fixture.close();
  }
});

test('packaged private dev renders saved scenes for the configured artist and keeps a submitted concept across reloads', async ({ page }) => {
  const fixture = await privateDevFixture('artist');
  try {
    const { root, origin, db, ownerId } = fixture;
    const { projectId, sceneId } = db.write(tx => createProject(tx, ownerId, {
      requestId: 'test', name: 'Saved garden',
    }).project);
    const { plan, command } = await seedArtwork(db, root, projectId, sceneId);
    db.write(tx => initialize(tx, { ownerId, projectId }, plan, command, 'Build'));
    await page.goto(origin);
    await expect(page.getByRole('heading', { name: 'Sign in to Scenaria' })).toBeVisible();
    await expect(page.getByText(/generation is disabled/i)).toHaveCount(0);
    await page.getByLabel('Username').fill('artist');
    await page.getByLabel('Password').fill('test');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const [projectPage] = await Promise.all([
      page.waitForResponse(r => r.url() === origin + '/project/' + projectId),
      page.getByRole('button', { name: /Saved garden/ }).click(),
    ]);
    const csp = projectPage.headers()['content-security-policy'];
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("'unsafe-eval'");
    const canvas = page.locator('.scene-board canvas');
    await expect(canvas).toHaveAttribute('width', String(plan.source.width));
    await expect(canvas).toBeVisible();
    await page.getByRole('link', { name: 'Scenaria Home' }).click();
    await page.getByLabel('Scene prompt').fill('A garden under moonlight');
    const [submitted] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && r.url() === origin + '/concepts'),
      page.getByRole('button', { name: 'Generate concept', exact: true }).click(),
    ]);
    expect(submitted.status()).toBe(201);
    await expect(page).toHaveURL(/\/project\/[a-f0-9-]+$/);
    await expect(page.getByRole('status').filter({ hasText: 'Pending' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: 'Pending' })).toBeVisible();
    await expect(page.getByText(/generation is disabled/i)).toHaveCount(0);
  } finally {
    await page.close();
    await fixture.close();
  }
});
