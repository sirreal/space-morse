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
    const footer = page.locator('footer');
    await expect(footer.getByRole('link', { name: 'sirre.al' })).toBeVisible();
    await expect(footer.getByRole('link', { name: 'sirre.al' })).toHaveAttribute('href', 'https://sirre.al/');
    const github = footer.getByRole('link', { name: 'GitHub', exact: true });
    await expect(github).toBeVisible();
    await expect(github).toHaveAttribute('href', 'https://github.com/sirreal/space-morse');
    await expect(github.locator('svg[aria-hidden=true]')).toBeVisible();
    await expect(footer.getByRole('link', { name: 'Made with Spacefast' })).toHaveAttribute('href', 'https://spacefast.com/');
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
    await expect(page.locator('#rec-keys button:enabled')).toHaveText(['K', 'M']);
  });

  for (const auto of [true, false]) {
    test(`keeps U in place when R joins ${auto ? 'automatically' : 'manually'}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      const progress = JSON.parse(SEEN);
      progress.set.level = 3;
      progress.set.auto = auto;
      progress.chars.U = progress.chars.K;
      progress.recent = Array(39).fill(1);
      await page.addInitScript(data => localStorage.setItem('morse-trainer-v1', JSON.stringify(data)), progress);
      await page.reload();
      await page.click('#rec-go');

      const u = page.locator('#rec-keys [data-c="U"]');
      const r = page.locator('#rec-keys [data-c="R"]');
      await expect(page.locator('#rec-show')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('#rec-keys')).toBeInViewport({ ratio: 1 });
      await expect(u).toBeEnabled();
      await expect(r).toBeDisabled();
      const before = await u.boundingBox();
      await page.keyboard.press('r');
      await expect(page.locator('#rec-sess')).toHaveText('0');
      await page.click('#rec-keys [data-c="K"]');
      if (!auto) {
        expect(await u.boundingBox()).toEqual(before);
        await page.click('#rec-add');
      }
      await expect(r).toBeEnabled();
      await expect(page.locator('#rec-set')).toHaveText('K M U R');
      expect(await u.boundingBox()).toEqual(before);
    });
  }

  test('Visual uses the same light for a dah and a dit with sound muted', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.click('nav a[href="#settings"]');
    await page.locator('#s-vol').fill('0');
    await page.click('nav a[href="#recognize"]');
    const visual = page.getByLabel('Visual');
    const stage = page.locator('#recognize .stage');
    await expect(stage).toBeVisible();
    const before = await page.locator('#rec-go').boundingBox();
    await visual.check();
    await expect(page.locator('#recognize').getByRole('checkbox')).toHaveCount(1);
    expect(await page.locator('#rec-go').boundingBox()).toEqual(before);
    await page.reload();
    await expect(visual).toBeChecked();
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
    const light = page.locator('#rec-signal');
    const off = await light.evaluate(el => getComputedStyle(el).backgroundColor);
    await page.click('#rec-go');
    await page.clock.runFor(340);
    await expect(light).toBeVisible();
    await expect(light).not.toHaveCSS('background-color', off);
    const lit = await light.evaluate(el => getComputedStyle(el).backgroundColor);
    const position = await light.boundingBox();
    const box = await stage.boundingBox();
    if (!position || !box) throw new Error('Expected the signal and stage to be visible');
    expect(position.x).toBeGreaterThan(box.x + box.width * 0.7);
    expect(position.y).toBeLessThan(box.y + box.height / 2);
    await expect(page.locator('#lamp')).toHaveCSS('background-color', lit);
    await page.clock.runFor(120);
    await expect(light).toHaveCSS('background-color', off);
    await page.clock.runFor(60);
    await expect(light).toHaveCSS('background-color', lit);
    expect(await light.boundingBox()).toEqual(position);
    await page.clock.runFor(60);
    await expect(light).toHaveCSS('background-color', off);
    await page.keyboard.press('Space');
    await page.clock.runFor(190);
    await expect(light).toHaveCSS('background-color', lit);
    await page.keyboard.press('Escape');
    await expect(light).toHaveCSS('background-color', off);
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

    await page.getByLabel('Visual').press('Space');
    await expect(signal).toBeVisible();
    await page.click('#rec-go');
    // K at 20 WPM starts after 250 ms. Each dit and gap lasts 60 ms, each dah 180 ms.
    await page.clock.runFor(340);
    await expect(lamp).not.toHaveCSS('background-color', off);
    const lit = await lamp.evaluate(el => getComputedStyle(el).backgroundColor);
    await expect(signal).toHaveCSS('background-color', lit);
    await page.clock.runFor(120);
    await expect(lamp).toHaveCSS('background-color', off);
    await expect(signal).not.toHaveCSS('background-color', lit);
    await page.clock.runFor(60);
    await expect(signal).toHaveCSS('background-color', lit);
    await page.clock.runFor(180);
    await expect(signal).toHaveCSS('background-color', lit);
    await page.clock.runFor(200);
    await page.keyboard.press('Space');
    await page.clock.runFor(190);
    await expect(signal).toHaveCSS('background-color', lit);
    await page.keyboard.press('Escape');
    await expect(signal).not.toHaveCSS('background-color', lit);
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
    const keyTop = () => page.locator('#rec-keys').evaluate(el => el.getBoundingClientRect().top);
    const before = await keyTop();
    await page.click('#rec-keys button[data-c="M"]');
    await expect(page.locator('#rec-show')).toHaveText('K');
    await expect(page.locator('#rec-show')).toHaveClass(/\bbad\b/);
    await expect(page.locator('#rec-msg')).toHaveRole('status');
    await expect(page.locator('#rec-msg')).toHaveText('Incorrect. You pressed M. Replaying K');
    expect(await keyTop()).toBe(before);
    await page.keyboard.press('k');
    await expect(page.locator('#rec-sess')).toHaveText('1');
    await expect(page.locator('#rec-acc')).toHaveText('0%');
    await expect(page.locator('#rec-show')).toHaveText('?');
    await expect(page.locator('#rec-msg')).toBeEmpty();
    expect(await keyTop()).toBe(before);
  });

  test('Escape stops the drill', async ({ page }) => {
    await page.click('#rec-go');
    await expect(page.locator('#rec-go')).toHaveText('Stop');
    await page.keyboard.press('Escape');
    await expect(page.locator('#rec-go')).toHaveText('Start');
    await expect(page.locator('#rec-msg')).toHaveText('Press Start to hear a character.');
  });
});

for (const drill of ['recognize', 'words', 'calls']) {
  test(`${drill} plays a falling tone after a mistake`, async ({ page }) => {
    await page.addInitScript((seen) => {
      localStorage.setItem('morse-trainer-v1', seen);
      Math.random = () => 0;
    }, SEEN);
    const recognize = drill === 'recognize';
    await page.goto(recognize ? '/#recognize' : '/#copy');
    // Render the first 300 ms after the answer without playing through the speakers.
    const audio = await page.evaluateHandle(() => {
      const ctx = new OfflineAudioContext(1, 2400, 8000);
      ctx.resume = async () => {};
      Object.defineProperty(window, 'AudioContext', { value: function () { return ctx; } });
      return ctx;
    });
    if (!recognize) await page.check(`input[name=src][value=${drill}]`);
    await page.click(recognize ? '#rec-go' : '#copy-go');
    if (recognize) await page.keyboard.press('m');
    else {
      await page.fill('#copy-in', 'X');
      await page.keyboard.press('Enter');
    }
    const [first, second, gap] = await audio.evaluate(async ctx => {
      const samples = (await ctx.startRendering()).getChannelData(0);
      // Count rising zero crossings in equal windows at 25, 125 and 225 ms.
      return [200, 1000, 1800].map(start => {
        const window = samples.slice(start, start + 600);
        return window.filter((v, i) => v > 0 && window[i - 1] <= 0).length;
      });
    });
    expect(first).toBeGreaterThan(second);
    expect(second).toBeGreaterThan(0);
    expect(gap).toBe(0);
  });
}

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
      await expect(page.locator('#rec-keys button')).toHaveCount(41);
      await expect(page.locator('#rec-keys button:enabled')).toHaveText(['K', 'M']);
      // The service worker answers a cache miss with the page itself, so check the stylesheet applied.
      await expect(page.locator('header.panel')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(10, 17, 22)' : 'rgb(17, 48, 63)');
      expect(await page.locator('footer .made img').evaluate((img) => img.currentSrc && img.naturalWidth)).toBeGreaterThan(0);
      expect(errors).toEqual([]);
    });
  }
});
