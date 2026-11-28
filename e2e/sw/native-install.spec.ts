import { test, expect, type Page } from "@playwright/test";

/**
 * M07-T03 Increment 4 — installation is left to the browser ("chromium-sw"
 * project; developer decision recorded in docs/DECISIONS.md and Specification
 * 6). Replaces e2e/sw/install.spec.ts (the removed M06-T02 4d affordance).
 *
 * REAL: the production application with its service worker allowed: no
 * application-provided installation control or guidance at any width; the
 * application no longer intercepts the browser's `beforeinstallprompt`
 * (its default promotion is left to the browser); the worker still activates
 * and controls the page. Manifest fields and icons — the installability
 * prerequisites — are verified in e2e/pwa-manifest.spec.ts.
 * SYNTHETIC: the `beforeinstallprompt` event below is dispatched by this
 * harness. Automation cannot show the browser's native install UI, so native
 * installation eligibility, prompt presentation, and OS installation are NOT
 * verified here.
 */

async function openApp(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: "Discover Landmarks" })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await navigator.serviceWorker.getRegistration())?.active?.state ?? null,
      ),
    )
    .toBe("activated");
}

const anyInstallUi = (page: Page) =>
  page.locator("[data-install-affordance]").or(page.getByText(/install (this )?app/i));

for (const width of [320, 1280]) {
  test(`no application-provided installation control or guidance at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await openApp(page);
    await expect(page.getByRole("button", { name: /install/i })).toHaveCount(0);
    await expect(anyInstallUi(page)).toHaveCount(0);
    // The header ends with the account area.
    const lastIsAccount = await page
      .getByRole("banner")
      .evaluate(
        (header) =>
          header.lastElementChild?.querySelector("nav[aria-label='Account']") !== null ||
          header.lastElementChild?.getAttribute("aria-label") === "Account",
      );
    expect(lastIsAccount).toBe(true);
  });
}

test("the browser's install event is not intercepted, and no install UI appears after it", async ({
  page,
}) => {
  await openApp(page);
  const prevented = await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.defineProperty(event, "prompt", { value: () => Promise.resolve() });
    Object.defineProperty(event, "userChoice", {
      value: Promise.resolve({ outcome: "dismissed", platform: "web" }),
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(false); // the browser's own promotion is left alone
  await expect(page.getByRole("button", { name: /install/i })).toHaveCount(0);
  await expect(anyInstallUi(page)).toHaveCount(0);
  // The worker still controls the page after a reload (offline support unchanged).
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
});
