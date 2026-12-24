import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
});

test('desktop home, menu, diary and work stay usable', async ({ page }) => {
  await page.goto('/#/');
  await page.locator('.home-tiles').waitFor();
  const tiles = page.locator('.home-tile');
  await expect(tiles).toHaveCount(4);
  const job = await tiles.nth(0).boundingBox();
  const calibrate = await tiles.nth(1).boundingBox();
  expect(job && calibrate).toBeTruthy();
  expect(job!.width).toBeGreaterThan(180);
  expect(job!.height).toBeGreaterThan(120);
  expect(calibrate!.x).toBeGreaterThan(job!.x + job!.width - 2);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('On site');

  await page.goto('/#/more');
  const setup = page.getByRole('button', { name: 'Setup' });
  await expect(setup).toBeVisible();
  const setupBox = await setup.boundingBox();
  expect(setupBox!.width).toBeGreaterThan(80);
  expect(setupBox!.height).toBeGreaterThan(40);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  await page.goto('/#/logs/diary/today');
  await expect(page.getByText('Add photos', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Crew name' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Machine name' })).toBeVisible();
  await expect(page.locator('header [data-back]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to the list' })).toHaveCount(0);

  await page.goto('/#/logs/diary/work');
  await expect(page.locator('#work-map')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Crew name' })).toHaveCount(0);
  await expect(page.getByPlaceholder('2/1A or 1/1B')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Whole site' })).toBeVisible();
  const map = await page.locator('#work-map .site-map').boundingBox();
  const tools = await page.locator('.map-tools').boundingBox();
  expect(map!.height).toBeGreaterThan(280);
  expect(map!.y).toBeGreaterThan(70);
  expect(tools!.y + tools!.height).toBeLessThanOrEqual(800);
  const finder = await page.getByPlaceholder('2/1A or 1/1B').boundingBox();
  expect(finder!.y).toBeGreaterThan(56);

  await page.goto('/#/project/line/1A');
  const profile = page.locator('.long-section-card');
  await expect(profile).toBeVisible();
  const card = await profile.boundingBox();
  const lineCard = await page.locator('main .card').first().boundingBox();
  expect(card && lineCard).toBeTruthy();
  expect(Math.abs(card!.width - lineCard!.width)).toBeLessThan(4);
  await expect(page.locator('.profile-label')).not.toHaveCount(0);
});

test('desktop map tools stay compact and 3D layers open downward', async ({ page }) => {
  await page.goto('/#/project');
  await page.getByRole('button', { name: 'Tools' }).click();
  const search = page.getByRole('dialog', { name: 'Tools' }).getByRole('button', { name: 'Search' });
  await expect(search).toBeVisible();
  const box = await search.boundingBox();
  expect(box!.height).toBeLessThan(90);
  await page.getByRole('dialog', { name: 'Tools' }).getByRole('button', { name: 'Close' }).click();

  await page.goto('/#/project/3d-map');
  await page.getByText('Layers', { exact: true }).click();
  const ground = page.getByLabel('Existing ground');
  await expect(ground).toBeVisible();
  const layer = await ground.boundingBox();
  expect(layer!.y).toBeGreaterThan(80);
  const seeThrough = page.getByLabel('See through finished project');
  await expect(seeThrough).toBeVisible();
  const last = await seeThrough.boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(800);
});

test('desktop setup covers the page as a sheet', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('ffh-setup-v1'));
  await page.goto('/#/');
  const dialog = page.getByRole('dialog', { name: 'Setup' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Back' })).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box!.width).toBeGreaterThan(1200);
  expect(box!.height).toBeGreaterThan(740);
});
