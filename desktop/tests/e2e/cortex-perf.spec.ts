import { expect, test } from "@playwright/test";

import { installMockBridge } from "../helpers/bridge";

// The budgets from the spec. A regression here is a failing build, not a
// judgement call.
//
// Each budget is measured from an already-mounted screen, never from a cold
// page load: the first spec after a build pays for fonts, chunks and assets,
// which has nothing to do with the tree and makes the gate order-dependent.
const BUDGET_MS = {
  /** Screen mounted -> first row painted. */
  treeInteractive: 1500,
  /** Brain clicked -> its 600 documents flattened and painted. */
  expandBrain: 1500,
  /** Document clicked -> content painted. */
  openDocument: 1000,
};

/** No more DOM rows than a virtualized window plus overscan should produce. */
const MAX_DOM_ROWS = 80;

const ROW = "[data-testid^='cortex-row-']";

test.beforeEach(async ({ page }) => {
  // addInitScript must run before installMockBridge — React reads settings on
  // mount and the bridge is what triggers mount.
  await page.addInitScript(() => {
    window.localStorage.setItem("cortex.newUi", "1");
    window.localStorage.setItem("cortex.vaultPath", "/mock/cortex");
  });
  await installMockBridge(page);
});

test("the Cortex tree is interactive within budget", async ({ page }) => {
  await page.goto("/#/brain");
  // The screen shell is up; everything after this is the tree's own cost.
  await expect(page.getByTestId("cortex-screen")).toBeVisible();

  const started = Date.now();
  await expect(page.locator(ROW).first()).toBeVisible();
  expect(Date.now() - started).toBeLessThan(BUDGET_MS.treeInteractive);

  // Brains are titles, never paths.
  await expect(page.getByText("Products", { exact: true })).toBeVisible();
  await expect(page.getByText("/mock/cortex")).toHaveCount(0);
});

test("expanding a 600-document brain keeps the DOM small", async ({ page }) => {
  await page.goto("/#/brain");
  await expect(page.getByTestId("cortex-screen")).toBeVisible();

  // The first brain holds 600 documents; expanding it flattens them all into
  // the row list. Only the visible window may reach the DOM.
  const started = Date.now();
  await page.locator(ROW).first().click();
  await expect(page.getByText("Products Note 001")).toBeVisible();
  expect(Date.now() - started).toBeLessThan(BUDGET_MS.expandBrain);

  expect(await page.locator(ROW).count()).toBeLessThan(MAX_DOM_ROWS);

  await page.mouse.move(120, 400);
  await page.mouse.wheel(0, 4000);
  await page.waitForTimeout(200);
  expect(await page.locator(ROW).count()).toBeLessThan(MAX_DOM_ROWS);
});

test("opening a document is within budget and shows its brain, not its path", async ({
  page,
}) => {
  await page.goto("/#/brain");
  await expect(page.getByTestId("cortex-screen")).toBeVisible();
  await page.locator(ROW).first().click();

  const document = page.getByText("Products Note 001");
  await expect(document).toBeVisible();

  const started = Date.now();
  await document.click();
  // Scoped to the header: the rendered markdown body has its own h1.
  await expect(page.locator("article header h1")).toHaveText(
    "Products Note 001",
  );
  expect(Date.now() - started).toBeLessThan(BUDGET_MS.openDocument);

  // The breadcrumb carries the brain title, never a filesystem path.
  await expect(page.locator("article header p").first()).toHaveText("Products");
});
