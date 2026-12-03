import { test, expect } from "@playwright/test";

// xuexi staging gate: the staging preview must load, show the STAGING
// banner, and render the exercise session from the data API.
// Note: until xuexi-gas-staging exists, the staging preview reads the
// production (read-only) API, so this check does not assert which GAS
// deployment was called. Switch to the shared registry check
// (e2e/apps.js) once the staging backend exists.
// The first question's format rotates daily (ordering questions have no
// .zh element before answering), so assert the session header instead of
// a specific question format.
test("xuexi staging page loads with banner and exercises", async ({ page }) => {
  const resp = await page.goto("/xuexi/staging/");
  expect(resp.status()).toBe(200);
  await expect(page.getByText("STAGING")).toBeVisible();
  await expect(page.getByRole("link", { name: "レッスンの復習" })).toBeVisible();
  await expect(page.getByText(/進み具合/).first()).toBeVisible();
  await expect(page.getByText(/レッスン議事録から作ったカード/)).toBeVisible();
});

// New-version banner (reader's versionCheck, ported): on load the app
// fetches its own root HTML with fetch() and compares the entry bundle
// name with the one currently running. Intercepting only the fetch
// (resourceType "fetch", not the document navigation) and answering
// with HTML that names a different bundle simulates a newer deployment
// without touching the real staging build.
test("xuexi staging new version banner appears when deployed bundle differs", async ({ page }) => {
  const fakeHtml =
    "<!DOCTYPE html><html><head>" +
    '<script type="module" crossorigin src="/xuexi/staging/assets/main-NewVersion9.js"></script>' +
    "</head><body></body></html>";
  await page.route(/\/xuexi\/staging\/?$/, async (route) => {
    if (route.request().resourceType() === "fetch") {
      await route.fulfill({ status: 200, contentType: "text/html", body: fakeHtml });
    } else {
      await route.continue();
    }
  });

  const resp = await page.goto("/xuexi/staging/");
  expect(resp.status()).toBe(200);
  const bar = page.locator(".update-bar");
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("新しい版があります");
  await expect(bar.getByRole("button", { name: "更新" })).toBeVisible();
});
