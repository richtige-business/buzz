import { expect, test } from "@playwright/test";

import { installMockBridge } from "../helpers/bridge";

const GENERAL_CHANNEL_ID = "9a1657ac-f7aa-5db0-b632-d8bbeb6dfb50";

test.beforeEach(async ({ page }) => {
  await installMockBridge(page);
});

test("01 — sidebar carries the global destinations, chrome the centred agent bar", async ({
  page,
}) => {
  await page.goto("/");

  // The destination icons sit at the very top of the sidebar, above search.
  const sidebarHeader = page.getByTestId("sidebar-pinned-header");
  await expect(
    sidebarHeader.getByTestId("workspace-global-actions"),
  ).toBeVisible();
  for (const testId of [
    "open-brain-view",
    "workspace-open-marketplace",
    "open-agents-view",
    "workspace-open-inbox",
    "workspace-open-calendar",
  ]) {
    await expect(page.getByTestId(testId)).toBeVisible();
  }

  // The agent bar must sit exactly in the middle of the chrome on every page.
  const agentBar = page.getByTestId("workspace-agent-bar");
  await expect(agentBar).toBeVisible();
  await expect(page.getByTestId("workspace-agent")).toHaveCount(5);

  const offset = await page.evaluate(() => {
    const chrome = document
      .querySelector('[data-testid="app-top-chrome"]')
      ?.getBoundingClientRect();
    const bar = document
      .querySelector('[data-testid="workspace-agent-bar"]')
      ?.getBoundingClientRect();
    if (!chrome || !bar) return Number.NaN;
    return Math.abs(chrome.x + chrome.width / 2 - (bar.x + bar.width / 2));
  });
  expect(offset).toBeLessThanOrEqual(1);
});

test("02 — Home shows one recent-chats section and no council list", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByTestId("workspace-scope-switch")).toBeVisible();
  await expect(page.getByTestId("workspace-recent-chats")).toHaveCount(1);
  await expect(page.getByTestId("workspace-councils-section")).toHaveCount(0);
  await expect(page.getByTestId("open-projects-view")).toBeVisible();
  await expect(page.getByTestId("open-workflows-view")).toBeVisible();
});

test("03 — switching to Spaces swaps recent chats for the room sections", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("workspace-scope-spaces").click();

  await expect(page.getByTestId("workspace-councils-section")).toBeVisible();
  await expect(page.getByTestId("workspace-recent-chats")).toHaveCount(0);
  // Buzz's own channel list stays intact inside Spaces.
  await expect(page.getByTestId("channel-list")).toBeVisible();
});

test("04 — both dashboards render the orb stage and large insight cards", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByTestId("workspace-hero-orb")).toBeVisible();
  await expect(page.getByTestId("workspace-insight-card")).toHaveCount(4);
  await expect(page.getByTestId("workspace-add-widget")).toBeVisible();
  // Chat/Canvas is conversation-local and must never appear on a dashboard.
  await expect(page.getByTestId("conversation-mode-toggle")).toHaveCount(0);

  await page.getByTestId("workspace-scope-spaces").click();
  await expect(page.getByTestId("workspace-orbit")).toBeVisible();
  await expect(page.getByTestId("workspace-insight-card")).toHaveCount(4);
  await expect(page.getByTestId("conversation-mode-toggle")).toHaveCount(0);
});

test("05 — the app bar is global, Chat/Canvas stays conversation-local", async ({
  page,
}) => {
  await page.goto("/");
  // The app bar is global chrome and available from the dashboards too.
  await expect(page.getByTestId("workspace-app-bar")).toBeVisible();
  await expect(page.getByTestId("conversation-mode-toggle")).toHaveCount(0);

  await page.goto(`/#/channels/${GENERAL_CHANNEL_ID}`);
  await expect(page.getByTestId("workspace-app-bar")).toBeVisible();
  await expect(page.getByTestId("conversation-mode-toggle")).toBeVisible();

  // Opening a connected app puts it beside the conversation, and closing it
  // returns to the chat.
  await page.getByTestId("workspace-app-notion").click();
  await expect(page.getByTestId("workspace-app-panel")).toBeVisible();
  await page.getByTestId("workspace-app-panel-close").click();
  await expect(page.getByTestId("workspace-app-panel")).toHaveCount(0);
});

test("06 — canvas replaces the chat and can be switched back", async ({
  page,
}) => {
  await page.goto(`/#/channels/${GENERAL_CHANNEL_ID}`);
  await expect(page.getByTestId("chat-header")).toBeVisible();

  await page.getByTestId("conversation-mode-canvas").click();
  await expect(page.getByTestId("workspace-canvas")).toBeVisible();
  await expect(page.getByTestId("chat-header")).toHaveCount(0);

  // The canvas carries its own toggle so the way back is always reachable.
  await page
    .getByTestId("workspace-canvas")
    .getByTestId("conversation-mode-chat")
    .click();
  await expect(page.getByTestId("chat-header")).toBeVisible();
  await expect(page.getByTestId("workspace-canvas")).toHaveCount(0);
});

test("07 — resource pages follow the scope lens", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("workspace-nav-library").click();
  await expect(page).toHaveURL(/#\/library$/);
  await expect(page.getByTestId("workspace-scope-filter")).toHaveText(
    /Home only/,
  );
  await expect(page.getByTestId("workspace-library-row")).toHaveCount(4);

  await page.getByTestId("workspace-scope-spaces").click();
  await expect(page.getByTestId("workspace-scope-filter")).toHaveText(
    /Spaces only/,
  );
});

test("08 — a recent chat opens the agent terminal conversation", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("workspace-recent-chat-launch-workspace").click();

  await expect(page).toHaveURL(/#\/chats\/launch-workspace$/);
  const chat = page.getByTestId("agent-terminal-chat");
  await expect(chat).toBeVisible();

  // Tool calls render as blocks, and only the user's message is bubbled.
  await expect(page.getByTestId("terminal-tool-call")).toHaveCount(2);
  await expect(page.getByTestId("terminal-user-message")).toHaveCount(1);
  await expect(page.getByTestId("terminal-composer")).toBeVisible();

  // The window's Browser button opens the connected-app surface.
  await page.getByTestId("terminal-open-browser").click();
  await expect(page.getByTestId("workspace-app-panel")).toBeVisible();
});

test("09 — Plugins and Marketplace stay separate surfaces", async ({
  page,
}) => {
  await page.goto("/#/plugins");
  await expect(page.getByTestId("workspace-plugin-row")).toHaveCount(4);

  await page.getByRole("button", { name: "Open Marketplace" }).click();
  await expect(page).toHaveURL(/#\/marketplace$/);
  await expect(page.getByTestId("workspace-marketplace-card")).toHaveCount(3);

  await page.getByRole("button", { name: "View installed" }).click();
  await expect(page).toHaveURL(/#\/plugins$/);
});
