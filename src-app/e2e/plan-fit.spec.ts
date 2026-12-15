import { expect, test } from '@playwright/test';

test('Accept saves the plan fit and Reset clears it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  await page.goto('/#/project');
  await expect(page.getByRole('button', { name: 'Accept' })).toBeVisible();
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.locator('.fit-toast')).toHaveText('Fit saved');
  await expect(page.locator('.plan-fit-chip')).toContainText('Fit saved');

  await page.reload();
  await expect(page.locator('.plan-fit-chip')).toContainText('Fit saved');
  const saved = await page.evaluate(async () => {
    const open = indexedDB.open('foreman-field-helper');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('kv', 'readonly');
    const state = await new Promise<{ planFits?: Record<string, Record<string, { rotation: number }>> } | undefined>((resolve, reject) => {
      const request = tx.objectStore('kv').get('state');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return state?.planFits?.['civcorp-greenbank']?.['stormwater-layout']?.rotation ?? null;
  });
  expect(saved).not.toBeNull();

  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('.fit-toast')).toHaveText('Fit cleared');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Accept' })).toBeVisible();
  const cleared = await page.evaluate(async () => {
    const open = indexedDB.open('foreman-field-helper');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('kv', 'readonly');
    const state = await new Promise<{ planFits?: Record<string, Record<string, unknown>> } | undefined>((resolve, reject) => {
      const request = tx.objectStore('kv').get('state');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return state?.planFits?.['civcorp-greenbank']?.['stormwater-layout'] ?? null;
  });
  expect(cleared).toBeNull();
});
