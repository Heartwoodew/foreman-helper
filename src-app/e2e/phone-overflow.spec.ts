import { expect, test } from '@playwright/test';

const ROUTES = [
  '#/',
  '#/guide',
  '#/guide/dewatering',
  '#/guide/ass',
  '#/guide/pipes',
  '#/guide/qa',
  '#/guide/traffic',
  '#/calcs',
  '#/calcs/grade',
  '#/calcs/trench',
  '#/calcs/pad',
  '#/calcs/lime',
  '#/calcs/dewater',
  '#/calcs/compaction',
  '#/calcs/trucks',
  '#/calcs/concrete',
  '#/logs',
  '#/logs/prestart',
  '#/logs/dewatering',
  '#/logs/ass',
  '#/logs/pipe',
  '#/logs/compaction',
  '#/logs/traffic',
  '#/logs/diary',
  '#/logs/diary/today',
  '#/logs/diary/work',
  '#/project',
  '#/project/3d',
  '#/project/3d-map',
  '#/project/photos',
  '#/project/levels',
  '#/project/line/1A',
  '#/more',
  '#/quiz',
  '#/hold-points',
  '#/toolbox',
  '#/units',
  '#/hours',
  '#/backup',
  '#/examples',
  '#/about',
  '#/account',
  '#/contractors',
  '#/contractors/jobs',
  '#/contractors/job/new',
  '#/crew',
  '#/crew/new',
  '#/projects',
  '#/projects/new',
];

test('phone routes stay within the viewport', async ({ page }) => {
  const failures: string[] = [];
  for (const hash of ROUTES) {
    await page.goto(`/${hash}`);
    await page.locator('.app').waitFor();
    const problem = await page.evaluate(() => {
      const width = window.innerWidth;
      if (document.documentElement.scrollWidth > width + 1) {
        return `page is ${document.documentElement.scrollWidth}px wide`;
      }
      const nodes = document.querySelectorAll('body *');
      for (const el of nodes) {
        const box = el.getBoundingClientRect();
        if (box.width < 8 || box.height < 8 || box.right <= width + 1) continue;
        let clipped = false;
        let node: Element | null = el;
        while (node && node !== document.body) {
          const overflow = getComputedStyle(node).overflowX;
          if (overflow === 'hidden' || overflow === 'clip' || overflow === 'auto' || overflow === 'scroll') {
            const parent = node.getBoundingClientRect();
            if (parent.right <= width + 1) clipped = true;
          }
          node = node.parentElement;
        }
        if (!clipped) {
          const name = String(el.className).slice(0, 40) || el.tagName;
          return `${name} ends at ${Math.round(box.right)}px`;
        }
      }
      const fit = document.querySelector('.plan-fit');
      const frame = document.querySelector('.map-frame');
      if (fit && frame) {
        const card = fit.getBoundingClientRect();
        const map = frame.getBoundingClientRect();
        const overlap = Math.min(card.bottom, map.bottom) - Math.max(card.top, map.top);
        if (overlap > 1) return `plan fit covers ${Math.round(overlap)}px of the map`;
      }
      return '';
    });
    if (problem) failures.push(`${hash}: ${problem}`);
  }
  expect(failures, failures.join('\n')).toEqual([]);
});

test('a first-week bookmark opens home', async ({ page }) => {
  await page.goto('/#/first-week');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('On site');
  await expect(page.getByText('First week as foreman')).toHaveCount(0);
  await page.goto('/#/more');
  await expect(page.getByRole('link', { name: 'First week' })).toHaveCount(0);
});
