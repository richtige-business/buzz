import { expect, test } from "@playwright/test";

import { installMockBridge } from "../helpers/bridge";

// The budgets from the spec. A regression here is a failing build, not a
// judgement call.
//
// Each budget is measured from an already-mounted shell, never from a cold
// page load: the first spec after a build pays for fonts, chunks and assets,
// which has nothing to do with the tree and makes the gate order-dependent.
const BUDGET_MS = {
  /** App shell mounted -> first vault-tree row painted. */
  treeInteractive: 1500,
  /** The 600-document brain expanded -> its rows flattened and painted. */
  expandBrain: 1500,
  /** Document clicked -> content painted. */
  openDocument: 1000,
};

/** No more DOM rows than a virtualized window plus overscan should produce. */
const MAX_DOM_ROWS = 80;

// Two trees, two budgets.
//
// `ROW` is Buzz's sidebar list (`WorkspaceVaultRow`) — the promoted top-level
// folders (Agents, Library, …). It no longer carries the vault root: Brain
// moved up to the global icon strip, so the root tree went back to the Cortex
// screen's own Explorer column, which is what `EXPLORER_ROW` addresses.
const ROW = "[data-testid^='workspace-vault-row-']";
const EXPLORER_ROW = "[data-testid^='cortex-row-']";

/** Opens the Cortex screen, where the vault-root Explorer lives. */
async function gotoBrain(page: import("@playwright/test").Page) {
  await page.goto("/#/brain");
  await expect(page.getByTestId("cortex-explorer")).toBeVisible({
    timeout: 90_000,
  });
}

test.beforeEach(async ({ page }) => {
  await installMockBridge(page);
});

test("the sidebar vault tree is interactive within budget", async ({
  page,
}) => {
  await page.goto("/");
  // The app shell is up; everything after this is the tree's own cost.
  await expect(page.getByTestId("app-top-chrome")).toBeVisible({
    timeout: 90_000,
  });

  const started = Date.now();
  await expect(page.locator(ROW).first()).toBeVisible();
  expect(Date.now() - started).toBeLessThan(BUDGET_MS.treeInteractive);

  // The Brain destination is always present, regardless of vault state.
  await expect(page.getByTestId("workspace-nav-brain")).toBeVisible();
});

test("expanding a 600-document brain keeps the DOM small", async ({ page }) => {
  await gotoBrain(page);

  // The Explorer lists the vault root's children directly — the three
  // top-level brains (Products/Vision/Sales), not the 600 documents. There is
  // no "Expand Brain" step any more: that row was the sidebar's stand-in for
  // the root, and the root is this column now. The budget below is about the
  // flatten-and-paint cost of the big brain, "Products".
  //
  // "Products" is unambiguous before expansion: only the three brains are on
  // screen, so no "Products Note NNN" row exists yet to make it ambiguous.
  const products = page.locator(EXPLORER_ROW).filter({ hasText: "Products" });
  await expect(products).toBeVisible();

  const started = Date.now();
  await products.click();
  await expect(
    page.locator(EXPLORER_ROW).filter({ hasText: "Products Note 001" }),
  ).toBeVisible();
  expect(Date.now() - started).toBeLessThan(BUDGET_MS.expandBrain);

  expect(await page.locator(EXPLORER_ROW).count()).toBeLessThan(MAX_DOM_ROWS);

  // Scroll within the tree itself — wherever it actually renders — rather
  // than a hardcoded viewport coordinate.
  const box = await page.locator(EXPLORER_ROW).first().boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  }
  await page.mouse.wheel(0, 4000);
  await page.waitForTimeout(200);
  expect(await page.locator(EXPLORER_ROW).count()).toBeLessThan(MAX_DOM_ROWS);
});

// Budget #3, "document clicked -> content painted". Clicking a document
// row's label used to only update the sidebar's own local `selected` state
// (see `handleSelect` in `WorkspaceVaultTree.tsx`) — there was no route or
// shared store connecting the sidebar tree to `CortexScreen`'s pane
// (`useVaultSession`), which is what renders `<article header h1>`. That
// channel is `WorkspaceShellContext`'s `pendingDocOpen`: the sidebar queues
// the clicked `DocId` and navigates to `/brain`; `CortexScreen` consumes the
// queue once mounted. See `WorkspaceShellContext.tsx`'s doc comment.
test("opening a document is within budget and shows its brain, not its path", async ({
  page,
}) => {
  await gotoBrain(page);
  await page.locator(EXPLORER_ROW).filter({ hasText: "Products" }).click();

  // `ExplorerRow` is a single button per row: clicking a document row opens
  // it, clicking a folder row toggles it. No separate label hit target.
  const document = page
    .locator(EXPLORER_ROW)
    .filter({ hasText: "Products Note 001" });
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
