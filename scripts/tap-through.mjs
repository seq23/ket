import assert from 'node:assert/strict';
import { access, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { themes } from '../src/theme.ts';

const origin = 'http://127.0.0.1:4173';
const output = 'tap-artifacts';
const timeout = 15_000;
const swipeCaptureHold = 550;

async function tap(locator, input) {
  await locator.tap({ trial: true, timeout });
  const target = await locator.boundingBox();
  assert.ok(target, 'Tap target is visible');
  const x = Math.round(target.x + target.width / 2);
  const y = Math.round(target.y + target.height / 2);
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await delay(45);
  await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function swipe(page, input, direction) {
  const surface = await page.getByTestId('playback-toggle').boundingBox();
  assert.ok(surface, 'Swipe surface is visible');
  const x = Math.round(surface.x + surface.width * 0.46);
  const start = Math.round(surface.y + surface.height * 0.52);
  const distance = direction === 'up' ? -110 : 110;
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: start }] });
  for (let index = 1; index <= 6; index++) {
    await delay(16);
    const y = start + Math.round(distance * index / 6);
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
  // Finish with the finger at rest so the next tap is a separate gesture.
  await delay(50);
  await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const flow = JSON.parse(await readFile(new URL('../tap-through.json', import.meta.url), 'utf8'));

assert.ok(flow.journeys.length, 'Configure at least one tap-through journey');
const configuredSteps = new Set(flow.journeys.flatMap(({ name, steps }) => steps.map(({ id }) => `${name}:${id}`)));
for (const { text, built, code } of flow.promises) {
  assert.ok(configuredSteps.has(built), `Missing tap-through step ${built} for ${text}`);
  await access(new URL(`../${code}`, import.meta.url));
}

const browser = await chromium.launch();
const failures = [];
try {
  for (const width of [320, 390]) {
    for (const colorScheme of ['light', 'dark']) {
      for (const journey of flow.journeys) {
        assert.ok(journey.steps.length, `Journey has no steps: ${journey.name}`);
        const path = join(output, `${width}-${colorScheme}`, journey.name);
        await mkdir(path, { recursive: true });

        const viewport = { width, height: width === 320 ? 640 : 844 };
        const context = await browser.newContext({
          viewport,
          colorScheme,
          locale: journey.locale ?? 'en-US',
          isMobile: true,
          hasTouch: true,
          serviceWorkers: 'block',
          recordVideo: { dir: path, size: viewport },
        });
        const errors = [];
        const page = await context.newPage();
        const input = await context.newCDPSession(page);
        let stepId;
        try {
          await page.addInitScript(() => {
            const recentInput = [];
            for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'touchcancel', 'click']) {
              document.addEventListener(type, (event) => {
                const target = event.target.closest?.('[data-testid], button, [role="button"]');
                recentInput.push(`${event.type} ${target?.getAttribute('data-testid') ?? target?.getAttribute('aria-label') ?? event.target.tagName}`);
                if (recentInput.length > 16) recentInput.shift();
              }, true);
            }
            window.recentReviewInput = recentInput;
          });
          if (journey.steps.some((step) => step.clipboard)) {
            await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
          }
          page.on('pageerror', (error) => errors.push(error.message));
          page.on('console', (message) => {
            if (message.type() === 'error') errors.push(message.text());
          });
          await context.route('**/*', (route) => {
            if (new URL(route.request().url()).origin === origin) return route.continue();
            return route.abort();
          });

          const response = await page.goto(new URL(journey.start, origin).href);
          assert.ok(response?.ok(), `Failed to load ${journey.start}`);
          const hex = themes[colorScheme].color.surface;
          const rgb = `rgb(${[1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)).join(', ')})`;
          await page.waitForFunction((color) => {
            const surface = document.querySelector('[data-testid="app-surface"]');
            return surface && getComputedStyle(surface).backgroundColor === color;
          }, rgb, { timeout });
          for (const step of journey.steps) {
            stepId = step.id;
            const started = performance.now();
            if (step.clipboardDenied) await page.evaluate(() => {
              Object.defineProperty(navigator.clipboard, 'writeText', {
                configurable: true,
                value: () => Promise.reject(new DOMException('Clipboard permission denied', 'NotAllowedError')),
              });
            });
            if (step.clipboard) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
            if (step.tap) await tap(page.getByText(step.tap, { exact: true }), input);
            if (step.tapId) await tap(page.getByTestId(step.tapId), input);
            if (step.tapRole) {
              const { role, name } = step.tapRole;
              await tap(page.getByRole(role, { name, exact: true }), input);
            }
            if (step.reload) await page.reload();
            if (step.swipe) await swipe(page, input, step.swipe);
            if (step.finishClip) await page.locator('[data-testid="active-clip"] video').evaluate((video) => {
              if (video.paused || !Number.isFinite(video.duration) || video.duration <= 0) {
                throw new Error('The active clip must be playing before seeking to its end');
              }
              video.currentTime = Math.max(0, video.duration - 0.25);
            });

            const expected = step.see ?? step.then;
            assert.ok(expected || step.seeId || step.seeRole, `Step ${step.id} must assert what appears on screen`);
            if (expected) await page.getByText(expected, { exact: true }).waitFor({ state: 'visible', timeout });
            if (step.seeId) await page.getByTestId(step.seeId).waitFor({ state: 'visible', timeout });
            if (step.hideId) await page.getByTestId(step.hideId).waitFor({ state: 'hidden', timeout });
            if (step.clipboardDenied) await page.evaluate(() => Reflect.deleteProperty(navigator.clipboard, 'writeText'));
            if (step.clipboard) assert.equal(await page.evaluate(() => navigator.clipboard.readText()), step.clipboard);
            if (step.disabledId) assert.ok(await page.getByTestId(step.disabledId).isDisabled(), `Expected disabled control after ${step.id}`);
            if (step.seeRole) {
              const { role, name } = step.seeRole;
              await page.getByRole(role, { name, exact: true }).waitFor({ state: 'visible', timeout });
            }
            if (step.shelves) assert.equal(await page.getByTestId('lane-shelf').count(), step.shelves);
            if (step.seriesCards) assert.equal(await page.getByTestId(/^series-/).count(), step.seriesCards);
            if (step.media) {
              await page.waitForFunction(({ state, seconds }) => {
                const video = document.querySelector('[data-testid="active-clip"] video');
                if (!video) return false;
                return state === 'paused' ? video.paused && video.currentTime > 0
                  : !video.paused && video.readyState >= 2 && video.currentTime >= seconds;
              }, { state: step.media, seconds: step.resumeSeconds ? 0 : step.seconds ?? 0.05 }, { timeout });
              if (step.resumeSeconds) {
                const position = await page.locator('[data-testid="active-clip"] video').evaluate((video) => video.currentTime);
                assert.ok(position >= step.resumeSeconds, `Resumed at ${position}s, expected at least ${step.resumeSeconds}s`);
              }
              if (step.swipe && step.media === 'playing') {
                const elapsed = Math.round(performance.now() - started);
                console.log(`MEDIA ${step.id} at ${width}px ${colorScheme} in ${elapsed} ms from swipe to playback`);
                assert.ok(elapsed < 1000, `Preloaded swipe exceeded 1 second after ${step.id}`);
              }
            }
            const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
            assert.ok(fits, `Horizontal overflow after ${step.id} at ${width}px`);
            assert.deepEqual(errors, [], `Browser errors after ${step.id}`);
            // Let Chromium finish gesture suppression and leave the new episode visible in the recording.
            // This hold starts after the playback latency assertion.
            if (step.swipe) await delay(swipeCaptureHold);
            await page.evaluate(async () => {
              await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
              const animations = document.getAnimations().filter((animation) =>
                Number.isFinite(animation.effect?.getComputedTiming().endTime),
              );
              await Promise.allSettled(animations.map((animation) => animation.finished));
            });
            for (const sheet of await page.getByTestId('sheet-surface').all()) {
              if (await sheet.isVisible()) assert.equal(await sheet.evaluate((view) => getComputedStyle(view).backgroundColor), rgb);
            }
            await page.screenshot({ path: join(path, `${step.id}.png`) });
          }
          console.log(`PASS ${journey.name} at ${width}px ${colorScheme}`);
        } catch (error) {
          await page.screenshot({ path: join(path, 'failure.png'), animations: 'disabled' }).catch(() => {});
          const location = `${journey.name}/${stepId ?? 'load'} at ${width}px ${colorScheme}`;
          console.error(`FAIL ${location}`, errors, error.message);
          const input = await page.evaluate(() => window.recentReviewInput).catch(() => null);
          if (input?.length) console.error(`Recent input: ${input.join(' | ')}`);
          failures.push(location);
        } finally {
          await context.close();
        }
      }
    }
  }
} finally {
  await browser.close();
}
assert.equal(failures.length, 0, `Failed journeys: ${failures.join(', ')}`);
