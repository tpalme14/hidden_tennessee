import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

/**
 * M07-T05 Increment 1b — the registration-closed state in the real browser.
 *
 * The e2e server runs with registration ENABLED (playwright.config.ts) so the
 * other journeys can register. Here the sign-up response is intercepted and
 * answered with the exact body the backend sends when `REGISTRATION_ENABLED`
 * is off (Better Auth 1.7.18 `disableSignUp`; asserted against the real
 * server in backend/tests/registration-gate.integration.test.ts). Server-side
 * enforcement is NOT verified here; this covers presentation, accessibility,
 * and that the rest of the app is unaffected.
 */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const CLOSED_BODY = {
  code: "EMAIL_PASSWORD_SIGN_UP_DISABLED",
  message: "Email and password sign up is not enabled",
};

test("a closed-registration answer shows an accessible notice, refuses retries, and leaves sign-in reachable", async ({
  page,
}, testInfo) => {
  let signUpRequests = 0;
  await page.route("**/api/auth/sign-up/email", (route) => {
    signUpRequests += 1;
    return route.fulfill({ status: 400, json: CLOSED_BODY });
  });

  await page.goto("/register");
  await page.getByLabel("Email address").fill("closed-registration@example.test");
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByLabel("Confirm password").fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();

  const alert = page.getByRole("alert");
  await expect(alert).toContainText(
    "Registration is closed right now, so new accounts can't be created.",
  );
  await expect(page.getByText(CLOSED_BODY.message)).toHaveCount(0);
  const submit = page.getByRole("button", { name: "Create account" });
  await expect(submit).toHaveAttribute("aria-disabled", "true");
  // Still focusable (aria-disabled, not disabled); a keyboard retry sends nothing.
  await submit.focus();
  await expect(submit).toBeFocused();
  await page.keyboard.press("Enter");
  expect(signUpRequests).toBe(1);
  await expect(page).toHaveURL(/\/register$/);

  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  await testInfo.attach("axe-registration-closed.json", {
    contentType: "application/json",
    body: JSON.stringify({ violations: results.violations }, null, 2),
  });
  expect(results.violations.map((v) => v.id)).toEqual([]);

  // Sign-in is still one link away (the page's own link, after the header's).
  await page.getByRole("link", { name: "Sign in" }).last().click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByLabel("Email address")).toBeVisible();
});
