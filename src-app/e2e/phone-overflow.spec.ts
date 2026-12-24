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

const WIDTHS = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
];

test('phone routes stay within the viewport', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  const failures: string[] = [];
  for (const size of WIDTHS) {
    await page.setViewportSize(size);
    for (const hash of ROUTES) {
      await page.goto(`/${hash}`);
      await page.locator('.app').waitFor();
      const problem = await page.evaluate(() => {
        const width = window.innerWidth;
        const visible = (el: Element) => {
          const style = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          return style.display !== 'none' && style.visibility !== 'hidden' && box.width > 8 && box.height > 8;
        };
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
        const hashNow = window.location.hash;
        if (hashNow && hashNow !== '#/' && hashNow !== '#') {
          const backs = [...document.querySelectorAll('[data-back]')].filter(visible);
          if (backs.length === 0) return 'no back button';
        }
        for (const dialog of document.querySelectorAll('[role="dialog"]')) {
          if (!visible(dialog)) continue;
          if (![...dialog.querySelectorAll('[data-close]')].some(visible)) return 'sheet has no Close';
          if (![...dialog.querySelectorAll('[data-back]')].some(visible)) return 'sheet has no Back';
        }
        const floaters = [...document.querySelectorAll('body *')].filter((el) => {
          const pos = getComputedStyle(el).position;
          if (pos !== 'fixed' && pos !== 'absolute') return false;
          if (el.closest('.map-frame, .leaflet-container, .site-map, .site-3d, .job-map, svg, canvas')) return false;
          if (el.closest('.modal-back, .setup-screen, .lightbox, .ar-root, details:not([open]), .skip')) return false;
          return visible(el);
        });
        const controls = [...document.querySelectorAll('button, a, input, select, textarea, summary')].filter(visible);
        for (const floater of floaters) {
          const a = floater.getBoundingClientRect();
          if (a.width > window.innerWidth * 0.85 && a.height > window.innerHeight * 0.6) continue;
          for (const control of controls) {
            if (floater.contains(control) || control.contains(floater)) continue;
            if (floater.parentElement && floater.parentElement === control.parentElement) continue;
            const b = control.getBoundingClientRect();
            const overlapW = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const overlapH = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (overlapW > 8 && overlapH > 8) {
              const name = String(floater.className).slice(0, 40) || floater.tagName;
              return `${name} covers a control`;
            }
          }
        }
        return '';
      });
      if (problem) failures.push(`${size.width} ${hash}: ${problem}`);
    }
  }
  expect(failures, failures.join('\n')).toEqual([]);
});

test('diary page shows Add photos on a phone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  for (const width of [360, 390, 412]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/#/logs/diary/today');
    await page.locator('.diary-page').waitFor();
    const add = page.getByText('Add photos', { exact: true });
    await expect(add).toBeVisible();
    const box = await add.boundingBox();
    expect(box, `${width}px Add photos box`).toBeTruthy();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.width).toBeGreaterThan(200);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    const input = page.locator('#photo-diary-site');
    await expect(input).toHaveAttribute('accept', 'image/*');
    await expect(input).toHaveAttribute('multiple', '');
    const exportBox = await page.getByRole('button', { name: 'Export' }).boundingBox();
    const markBox = await page.locator('#work-map').boundingBox();
    expect(exportBox && markBox).toBeTruthy();
    const overlap = Math.min(exportBox!.y + exportBox!.height, markBox!.y + markBox!.height) - Math.max(exportBox!.y, markBox!.y);
    expect(overlap, `${width}px Export covers Mark work`).toBeLessThanOrEqual(1);
  }
});

test('crew and machine fields are not covered while typing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/logs/diary/today');
  await page.locator('.diary-people-block').waitFor();
  for (const [label, typed] of [
    ['Crew name', 'Sam'],
    ['Machine name', 'Roller'],
  ] as const) {
    const input = page.getByRole('textbox', { name: label });
    await input.focus();
    await input.fill(typed);
    const entry = input.locator('xpath=ancestor::div[contains(@class,"name-entry")]');
    const add = entry.getByRole('button', { name: 'Add' });
    await expect(input).toBeVisible();
    await expect(add).toBeVisible();
    const covered = await page.evaluate((name) => {
      const field = document.querySelector(`input[aria-label="${name}"]`);
      if (!(field instanceof HTMLElement)) return 'missing field';
      const button = field.closest('.name-entry')?.querySelector('button');
      if (!(button instanceof HTMLElement)) return 'missing add';
      function hit(target: HTMLElement): string {
        const box = target.getBoundingClientRect();
        if (box.top < -1 || box.bottom > window.innerHeight + 1) return 'off screen';
        for (const el of document.querySelectorAll('body *')) {
          if (!(el instanceof HTMLElement) || el === target || target.contains(el) || el.contains(target)) continue;
          const style = getComputedStyle(el);
          if (style.position !== 'fixed' && style.position !== 'absolute') continue;
          if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
          const other = el.getBoundingClientRect();
          if (other.width < 8 || other.height < 8) continue;
          const overlapW = Math.min(box.right, other.right) - Math.max(box.left, other.left);
          const overlapH = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
          if (overlapW > 4 && overlapH > 4) return String(el.className).slice(0, 48) || el.tagName;
        }
        return '';
      }
      const inputHit = hit(field);
      const addHit = hit(button);
      return [inputHit, addHit].filter(Boolean).join('; ');
    }, label);
    expect(covered, `${label} covered`).toBe('');
  }
});

test('diary export is a full sheet and back returns home', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('/#/');
  await page.goto('/#/logs/diary/today');
  await page.getByRole('button', { name: 'Export' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export' });
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Back' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Send' })).toBeVisible();
  await expect(dialog.locator('input').first()).toHaveAttribute('placeholder', 'DD/MM/YYYY');
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Export' })).toHaveCount(0);
  await page.locator('header [data-back]').click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/');
  await page.getByRole('link', { name: 'Diary' }).click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/logs/diary/today');
  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/');
});

test('a first-week bookmark opens home', async ({ page }) => {
  await page.goto('/#/first-week');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('On site');
  await expect(page.getByText('First week as foreman')).toHaveCount(0);
  await page.goto('/#/more');
  await expect(page.getByRole('link', { name: 'First week' })).toHaveCount(0);
});

test('work map fills the phone and keeps find plus tools on screen', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/logs/diary/work');
  await expect(page.getByPlaceholder('2/1A or 1/1B')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Whole site' })).toBeVisible();
  const map = await page.locator('#work-map .site-map').boundingBox();
  const frame = await page.locator('#work-map .map-frame').boundingBox();
  const tools = await page.locator('.map-tools').boundingBox();
  expect(map && frame && tools).toBeTruthy();
  expect(map!.height).toBeGreaterThan(360);
  expect(map!.height).toBeGreaterThan(frame!.height - 70);
  expect(tools!.y + tools!.height).toBeLessThanOrEqual(844 - 56);
});

test('line long section fills the phone card', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/project/line/1A');
  const profile = page.locator('.long-section-card');
  await expect(profile).toBeVisible();
  const card = await profile.boundingBox();
  const lineCard = await page.locator('main .card').first().boundingBox();
  expect(card && lineCard).toBeTruthy();
  expect(Math.abs(card!.x - lineCard!.x)).toBeLessThan(2);
  expect(Math.abs(card!.width - lineCard!.width)).toBeLessThan(4);
  expect(card!.x + card!.width).toBeLessThanOrEqual(391);
});

test('job picker keeps the Home tab and a header back arrow', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/projects');
  await expect(page.locator('header [data-back]')).toBeVisible();
  await expect(page.locator('main a.back')).toBeHidden();
  await expect(page.locator('.tabbar a[aria-current="page"]')).toContainText('Home');
  await expect(page.getByRole('link', { name: 'Add project' })).toBeVisible();
  await page.locator('header [data-back]').click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/');
});

test('map tools and view sheets keep every action on screen', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/project');
  await page.getByRole('button', { name: 'Tools' }).click();
  const tools = page.getByRole('dialog', { name: 'Tools' });
  await expect(tools).toBeVisible();
  const searchBox = await tools.getByRole('button', { name: 'Search', exact: true }).boundingBox();
  const headingBox = await tools.getByRole('button', { name: 'Heading', exact: true }).boundingBox();
  expect(searchBox && headingBox).toBeTruthy();
  expect(Math.abs(searchBox!.y - headingBox!.y)).toBeLessThan(4);
  expect(headingBox!.x).toBeGreaterThan(searchBox!.x + searchBox!.width - 2);
  for (const name of ['Search', 'Calibrate', 'Locate', 'Zoom out', 'Heading', 'AR', 'Zoom in', 'Reset view', 'Details', 'Credit']) {
    const button = tools.getByRole('button', { name, exact: true });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeLessThan(90);
    expect(box!.x + box!.width).toBeLessThanOrEqual(391);
  }
  await tools.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: '2D View' }).click();
  const view = page.getByRole('dialog', { name: 'View' });
  await expect(view.getByRole('button', { name: '2D', exact: true })).toBeVisible();
  await expect(view.getByRole('button', { name: '3D', exact: true })).toBeVisible();
  await expect(view.getByRole('button', { name: '3D map', exact: true })).toBeVisible();
  const twoD = await view.getByRole('button', { name: '2D', exact: true }).boundingBox();
  expect(twoD!.height).toBeGreaterThanOrEqual(44);
  expect(twoD!.width).toBeGreaterThan(200);
  await expect(view.getByRole('button', { name: '2D', exact: true })).toHaveCSS('color', 'rgb(255, 247, 237)');
});

test('3D layers panel stays on the phone screen', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/project/3d-map');
  await page.getByText('Layers', { exact: true }).click();
  const last = page.getByLabel('See through finished project');
  await expect(last).toBeVisible();
  const box = await last.boundingBox();
  expect(box!.y).toBeGreaterThan(80);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
});

test('work finder keeps the map usable', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ffh-setup-v1', 'done'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/logs/diary/work');
  await page.getByPlaceholder('2/1A or 1/1B').fill('2/1A');
  await expect(page.getByRole('button', { name: 'Pit 2/1A' })).toBeVisible();
  const map = await page.locator('#work-map .site-map').boundingBox();
  expect(map!.height).toBeGreaterThan(220);
  await expect(page.getByRole('button', { name: 'Whole site' })).toBeVisible();
});
