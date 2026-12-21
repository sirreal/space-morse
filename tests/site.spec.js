// @ts-check
const { test, expect } = require('@playwright/test');

const VIEWS = ['recognize', 'copy', 'send', 'reference', 'progress', 'settings'];

// Stored progress in which K and M, the first two Koch characters, have been heard,
// so Recognize skips the slow introduction of new characters.
const SEEN = JSON.stringify({
  set: { cwpm: 20, ewpm: 10, swpm: 15, tone: 600, vol: 60, level: 2, auto: true, mycall: '', keyer: 'straight', swap: false, hint: true },
  chars: { K: { n: 10, k: 10, acc: 0.9, rt: 1 }, M: { n: 10, k: 10, acc: 0.9, rt: 1 } },
  recent: [], hist: [], days: {}, send: { n: 0, ok: 0 },
});

/** @param {import('@playwright/test').Page} page */
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

for (const view of VIEWS) {
  test(`#${view} loads without errors`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(`/#${view}`);
    await expect(page.locator(`#${view}`)).toBeVisible();
    await expect(page.locator(`nav a[href="#${view}"]`)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('footer .made img')).toBeVisible();
    expect(await page.locator('footer .made img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}

test.describe('Recognize', () => {
  test.beforeEach(async ({ page }) => {
    // Math.random() returning 0 makes the first character in play, K, come up every time.
    await page.addInitScript((seen) => {
      if (!localStorage.getItem('morse-trainer-v1')) localStorage.setItem('morse-trainer-v1', seen);
      Math.random = () => 0;
    }, SEEN);
    await page.goto('/#recognize');
    await expect(page.locator('#rec-keys button')).toHaveText(['K', 'M']);
  });

  test('flashes K and its replay only on request with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
    const lamp = page.locator('#lamp');
    const signal = page.locator('#rec-signal');
    const off = await lamp.evaluate(el => getComputedStyle(el).backgroundColor);
    await expect(signal).toBeHidden();
    await page.click('#rec-go');
    await page.clock.runFor(340);
    await expect(lamp).toHaveCSS('background-color', off);
    await page.keyboard.press('Escape');

    await page.getByLabel('Flash dits and dahs').check();
    await expect(signal).toBeVisible();
    await page.click('#rec-go');
    // K at 20 WPM starts after 250 ms. Each dit and gap lasts 60 ms, each dah 180 ms.
    await page.clock.runFor(340);
    await expect(lamp).not.toHaveCSS('background-color', off);
    const lit = await lamp.evaluate(el => getComputedStyle(el).backgroundColor);
    await expect(signal.locator('.da')).toHaveCSS('background-color', lit);
    await page.clock.runFor(120);
    await expect(lamp).toHaveCSS('background-color', off);
    await expect(signal.locator('.da')).not.toHaveCSS('background-color', lit);
    await page.clock.runFor(60);
    await expect(signal.locator('.di')).toHaveCSS('background-color', lit);
    await page.clock.runFor(180);
    await expect(signal.locator('.da')).toHaveCSS('background-color', lit);
    await page.clock.runFor(200);
    await page.keyboard.press('Space');
    await page.clock.runFor(190);
    await expect(signal.locator('.da')).toHaveCSS('background-color', lit);
    await page.keyboard.press('Escape');
    await expect(signal.locator('.da')).not.toHaveCSS('background-color', lit);
    await expect(lamp).toHaveCSS('background-color', off);

    await page.click('nav a[href="#reference"]');
    await page.locator('.ref').first().click();
    await page.clock.runFor(130);
    await expect(lamp).toHaveCSS('background-color', off);
  });

  test('accepts the right key', async ({ page }) => {
    await page.click('#rec-go');
    await expect(page.locator('#rec-show')).toHaveText('?');
    await page.keyboard.press('k');
    await expect(page.locator('#rec-show')).toHaveText('K');
    await expect(page.locator('#rec-show')).toHaveClass(/\bok\b/);
    await expect(page.locator('#rec-sess')).toHaveText('1');
    await expect(page.locator('#rec-acc')).toHaveText('100%');
    // The next character follows.
    await expect(page.locator('#rec-show')).toHaveText('?');
  });

  test('names the character after a wrong key', async ({ page }) => {
    await page.click('#rec-go');
    await expect(page.locator('#rec-show')).toHaveText('?');
    await page.click('#rec-keys button[data-c="M"]');
    await expect(page.locator('#rec-show')).toHaveText('K');
    await expect(page.locator('#rec-show')).toHaveClass(/\bbad\b/);
    await expect(page.locator('#rec-msg')).toContainText('You pressed M. This is K');
    await expect(page.locator('#rec-acc')).toHaveText('0%');
  });

  test('Escape stops the drill', async ({ page }) => {
    await page.click('#rec-go');
    await expect(page.locator('#rec-go')).toHaveText('Stop');
    await page.keyboard.press('Escape');
    await expect(page.locator('#rec-go')).toHaveText('Start');
    await expect(page.locator('#rec-msg')).toHaveText('Press Start to hear a character.');
  });
});

test('Copy scores typed text against what was sent', async ({ page }) => {
  await page.goto('/#copy');
  await page.check('input[name=src][value=custom]');
  await page.fill('#copy-custom', 'TEST');
  await page.click('#copy-go');
  await expect(page.locator('#copy-status')).toHaveText('Sending. Type as you hear it.');
  await page.fill('#copy-in', 'TEXT');
  await expect(page.locator('#copy-status')).toHaveText('Finished. Press Check to score your copy.', { timeout: 15000 });
  await page.click('#copy-check');
  await expect(page.locator('#copy-result')).toContainText('75% right. 1 error in 4 characters at 20/10 WPM.');
  await expect(page.locator('#copy-result mark')).toHaveText(['S', 'X']);
});

test('Send decodes a straight key', async ({ page }) => {
  await page.goto('/#send');
  await page.click('#send-go');
  // At the default 15 WPM a dit is 80 ms. A short press is a dit and a long one a dah.
  await page.keyboard.down('Space');
  await page.waitForTimeout(50);
  await page.keyboard.up('Space');
  await expect(page.locator('#send-out')).toHaveText('E');
  await page.keyboard.down('Space');
  await page.waitForTimeout(300);
  await page.keyboard.up('Space');
  await expect(page.locator('#send-out')).toHaveText(/^E ?T$/);
});

test('Settings change the speed readout and persist', async ({ page }) => {
  await page.goto('/#settings');
  await page.locator('#s-cwpm').fill('25');
  await expect(page.locator('#speed')).toHaveText('25/10 WPM');
  await page.reload();
  await expect(page.locator('#speed')).toHaveText('25/10 WPM');
});

test('the service worker precaches files that exist', async ({ request }) => {
  const sw = await (await request.get('/sw.js')).text();
  const list = sw.slice(sw.indexOf('const FILES = ['), sw.indexOf('];'));
  const files = [...list.matchAll(/'([^']*)'/g)].map((m) => m[1]);
  expect(files).toContain('./');
  for (const file of files) {
    expect((await request.get(file)).status(), file).toBe(200);
  }
});

test.describe('offline', () => {
  test.use({ serviceWorkers: 'allow' });

  for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
    test(`reloads with no network once loaded (${colorScheme})`, async ({ page, context }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await page.evaluate(() => navigator.serviceWorker.ready);
      // Only the service worker's cache may answer, not the browser's HTTP cache.
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.clearBrowserCache');
      await context.setOffline(true);
      const errors = collectErrors(page);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Morse trainer');
      await expect(page.locator('#rec-keys button')).toHaveCount(2);
      // The service worker answers a cache miss with the page itself, so check the stylesheet applied.
      await expect(page.locator('header.panel')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(10, 17, 22)' : 'rgb(17, 48, 63)');
      expect(await page.locator('footer .made img').evaluate((img) => img.currentSrc && img.naturalWidth)).toBeGreaterThan(0);
      expect(errors).toEqual([]);
    });
  }
});
