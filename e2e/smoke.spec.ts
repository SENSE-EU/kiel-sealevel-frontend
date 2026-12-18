import { expect, test, type Page } from '@playwright/test';

/** Console errors and uncaught exceptions on the page, to assert there are none. */
function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Nothing sticks out sideways: a layout bug that only shows on some screen sizes. */
async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Waits until the scene has loaded: the canvas is there and the progress status is gone. */
async function waitForScene(page: Page) {
  const scene = page.getByRole('group', { name: /3D/ });
  await expect(scene.locator('canvas')).toBeVisible();
  await expect(page.getByRole('status')).toBeHidden({ timeout: 120_000 });
}

const LOCALES = [
  {
    locale: 'de',
    heading: 'Tauchen Sie ein in die Kieler Förde',
    pin: 'Öffnen: Was hier unten liegt',
    title: 'Was hier unten liegt',
  },
  {
    locale: 'en',
    heading: "Dive into Kiel's waters",
    pin: "Open: What's down here",
    title: "What's down here",
  },
];

for (const { locale, heading, pin, title } of LOCALES) {
  test.describe(locale, () => {
    test('the landing page lists the scenes', async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto(`/${locale}`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(
        heading,
      );
      await expect(
        page.locator(`a[href="/${locale}/scenes/munitions"]`),
      ).toBeVisible();
      await expectNoSidewaysScroll(page);
      expect(errors).toEqual([]);
    });

    test('a scene loads and a point of interest opens', async ({ page }) => {
      // Software WebGL: the load alone can take a minute on a CI runner.
      test.slow();
      const errors = collectErrors(page);
      await page.goto(`/${locale}`);
      await page.locator(`a[href="/${locale}/scenes/munitions"]`).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/scenes/munitions`));
      await waitForScene(page);

      // Pins follow the drifting camera, so the list is what a test can click reliably.
      await expect(page.getByRole('button', { name: pin })).toBeVisible();
      // On phones a card at the side of the strip first slides to the middle and opens on the next tap, so
      // tap as a person would until it is open.
      const heading = page.getByRole('heading', { name: title, exact: true });
      await expect(async () => {
        await page
          .getByRole('listitem')
          .getByRole('button', { name: title })
          .click();
        await expect(heading).toBeVisible({ timeout: 5_000 });
      }).toPass({ timeout: 60_000 });
      await expectNoSidewaysScroll(page);
      expect(errors).toEqual([]);
    });
  });
}

test('the scene comes back after the GPU drops the WebGL context', async ({
  page,
}, testInfo) => {
  // Two full loads in software WebGL; once is enough to prove the recovery, on the cheaper screen.
  test.skip(testInfo.project.name !== 'phone', 'Runs on the phone project');
  test.slow();
  await page.goto('/en/scenes/munitions');
  await waitForScene(page);
  const pin = page.getByRole('button', { name: "Open: What's down here" });
  await expect(pin).toBeVisible();

  // What a driver reset or a phone reclaiming GPU memory does to the page.
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    const lose = gl!.getExtension('WEBGL_lose_context')!;
    lose.loseContext();
    setTimeout(() => lose.restoreContext(), 300);
  });

  // A new engine replaces the old one: a fresh canvas, loaded, with its pins.
  await expect(page.locator('canvas')).toHaveCount(1);
  await waitForScene(page);
  const restored = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    return gl !== null && !gl.isContextLost();
  });
  expect(restored).toBe(true);
  // The pin moves with the camera; firing its click checks it is wired to the new engine.
  await pin.dispatchEvent('click');
  await expect(
    page.getByRole('heading', { name: "What's down here", exact: true }),
  ).toBeVisible();
});
