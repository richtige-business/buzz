import { expect, type Page, test } from "@playwright/test";

import { installMockBridge } from "../helpers/bridge";

const GENERAL_CHANNEL_ID = "9a1657ac-f7aa-5db0-b632-d8bbeb6dfb50";

/** Buzz's preview-flag overrides. Versioned with the manifest. */
const FEATURE_OVERRIDES_KEY = "buzz-feature-overrides-v1";

test.beforeEach(async ({ page }) => {
  // Cold boot costs ~20s here: every test gets a fresh context, so the full
  // bundle is parsed from scratch off an uncompressed static server. The
  // suite-wide 30s budget leaves almost nothing for the assertions themselves,
  // which is why this file went red without a single real regression. Raised
  // per-file rather than in playwright.config.ts so the other specs keep
  // failing fast.
  test.setTimeout(120_000);

  // Projects and Tasks are Buzz preview features and ship disabled, and the
  // workspace nav hides a destination whose flag is off. Most assertions here
  // are about the full navigation, so turn them on. `addInitScript` has to run
  // before the bridge: React reads this on mount, and the bridge triggers it.
  await page.addInitScript(
    ([key]) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({ projects: true, workflows: true, pulse: true }),
      );
    },
    [FEATURE_OVERRIDES_KEY],
  );
  await installMockBridge(page);
});

/**
 * Navigate and wait for the app shell to be up before asserting anything.
 *
 * Every test runs in a fresh context, so every `goto` pays a cold cache and
 * parses the full bundle off a plain static server. That routinely takes longer
 * than Playwright's 5s default expect timeout, which made the first assertion
 * after each navigation fail against the boot splash — the whole file went red
 * for a reason that had nothing to do with what it was testing. Once the chrome
 * is painted the rest of the assertions resolve immediately, so the wait is
 * paid once per navigation rather than raised across the suite.
 */
async function gotoApp(page: Page, url: string) {
  await page.goto(url);
  await expect(page.getByTestId("app-top-chrome")).toBeVisible({
    timeout: 90_000,
  });
}

/**
 * Open a Buzz conversation and wait for it to actually be there.
 *
 * The chrome paints well before the channel does — it still has to resolve the
 * channel and its subscription through the mock bridge — so the first
 * assertion after the navigation would otherwise race the 5s default and fail
 * on a conversation that simply had not arrived yet.
 */
async function gotoChannel(page: Page, channelId: string) {
  await gotoApp(page, `/#/channels/${channelId}`);
  await expect(page.getByTestId("chat-header")).toBeVisible({
    timeout: 30_000,
  });
}

test("01 — sidebar carries the global destinations, the surface a centred agent bar", async ({
  page,
}) => {
  await gotoApp(page, "/");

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

  // The agent bar and the app bar are centred on the surface as one group.
  // Measured against the surface bar rather than the window chrome: the bars
  // moved out of the chrome, and the chrome spans the sidebar too, so centring
  // against it would be off by half the sidebar.
  const agentBar = page.getByTestId("workspace-agent-bar");
  await expect(agentBar).toBeVisible();
  await expect(page.getByTestId("workspace-agent")).toHaveCount(5);

  const offset = await page.evaluate(() => {
    const surface = document
      .querySelector('[data-testid="workspace-surface-bars"]')
      ?.getBoundingClientRect();
    const agent = document
      .querySelector('[data-testid="workspace-agent-bar"]')
      ?.getBoundingClientRect();
    const apps = document
      .querySelector('[data-testid="workspace-app-bar"]')
      ?.getBoundingClientRect();
    if (!surface || !agent || !apps) return Number.NaN;
    const groupCentre =
      (Math.min(agent.left, apps.left) + Math.max(agent.right, apps.right)) / 2;
    return Math.abs(surface.x + surface.width / 2 - groupCentre);
  });
  expect(offset).toBeLessThanOrEqual(1);
});

test("02 — Home shows one recent-chats section and no council list", async ({
  page,
}) => {
  await gotoApp(page, "/");

  await expect(page.getByTestId("workspace-scope-switch")).toBeVisible();
  await expect(page.getByTestId("workspace-recent-chats")).toHaveCount(1);
  await expect(page.getByTestId("workspace-councils-section")).toHaveCount(0);
  await expect(page.getByTestId("open-projects-view")).toBeVisible();
  await expect(page.getByTestId("open-workflows-view")).toBeVisible();
});

test("02b — destinations behind a disabled preview flag are not listed", async ({
  page,
}) => {
  // Clear the overrides the suite sets, putting Projects and Tasks back to
  // their shipped default of off.
  await page.addInitScript(
    ([key]) => window.localStorage.removeItem(key),
    [FEATURE_OVERRIDES_KEY],
  );
  await gotoApp(page, "/");

  // Gone rather than linking to a page that only reports it is disabled.
  await expect(page.getByTestId("open-projects-view")).toHaveCount(0);
  await expect(page.getByTestId("open-workflows-view")).toHaveCount(0);

  // The workspace's own destinations are unaffected.
  await expect(page.getByTestId("workspace-nav-library")).toBeVisible();
  await expect(page.getByTestId("workspace-nav-plugins")).toBeVisible();
});

test("03 — switching to Spaces swaps recent chats for the room sections", async ({
  page,
}) => {
  await gotoApp(page, "/");
  await page.getByTestId("workspace-scope-spaces").click();

  await expect(page.getByTestId("workspace-councils-section")).toBeVisible();
  await expect(page.getByTestId("workspace-recent-chats")).toHaveCount(0);
  // Buzz's own channels stay intact inside Spaces. `channel-<name>` is the id
  // Buzz actually emits per row; there is no wrapper list id.
  await expect(page.getByTestId("channel-general")).toBeVisible();
});

test("03b — the workspace sidebar sits on Buzz's own row edges", async ({
  page,
}) => {
  await gotoApp(page, "/");
  await page.getByTestId("workspace-scope-spaces").click();
  await expect(page.getByTestId("channel-general")).toBeVisible();

  // The workspace destinations and Councils are listed directly above Buzz's
  // Channels and Direct messages. They regressed to 8px wider on both sides,
  // which read as a second, larger list pinned to the sidebar edge.
  const edges = await page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect ? [Math.round(rect.left), Math.round(rect.right)] : null;
    };
    return {
      nav: box('[data-testid="workspace-nav-library"]'),
      council: box(
        '[data-testid="workspace-councils-section"] button[data-sidebar="menu-button"]',
      ),
      channel: box('[data-testid="channel-general"]'),
    };
  });
  expect(edges.nav).toEqual(edges.channel);
  expect(edges.council).toEqual(edges.channel);

  // Section headings use Buzz's own group label, so Councils cannot drift back
  // to a bold small-caps caption beside Buzz's sentence-case one.
  const labels = await page.evaluate(() =>
    [...document.querySelectorAll('[data-sidebar="group-label"]')].map((el) => {
      const style = getComputedStyle(el);
      return [style.fontSize, style.fontWeight, style.textTransform].join(" ");
    }),
  );
  expect(labels.length).toBeGreaterThan(1);
  expect(new Set(labels).size).toBe(1);
});

test("03c — a Spaces conversation floats its composer below the window", async ({
  page,
}) => {
  await gotoChannel(page, GENERAL_CHANNEL_ID);
  await expect(page.getByTestId("message-composer")).toBeVisible();

  // As on Home: two separate floating objects, the bar clear of the window's
  // bottom border and exactly as wide as it.
  const layout = await page.evaluate(() => {
    const rect = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect() ?? null;
    const windowRect = rect('[data-testid="workspace-conversation-window"]');
    const composer = rect('[data-testid="message-composer"]');
    if (!windowRect || !composer) return null;
    return {
      gap: Math.round(composer.top - windowRect.bottom),
      leftDelta: Math.abs(composer.left - windowRect.left),
      rightDelta: Math.abs(composer.right - windowRect.right),
    };
  });
  expect(layout).not.toBeNull();
  // Detached, not merely inset: a composer still inside the window reports a
  // negative gap.
  expect(layout?.gap).toBeGreaterThan(8);
  // Flush with the window on both sides, allowing for its 1px border.
  expect(layout?.leftDelta).toBeLessThanOrEqual(2);
  expect(layout?.rightDelta).toBeLessThanOrEqual(2);
});

test("04 — both dashboards render the orb stage and large insight cards", async ({
  page,
}) => {
  await gotoApp(page, "/");

  await expect(page.getByTestId("workspace-hero-orb")).toBeVisible();
  await expect(page.getByTestId("workspace-insight-card")).toHaveCount(4);
  await expect(page.getByTestId("workspace-add-widget")).toBeVisible();
  // The dashboards carry the switch too (restored in 2c3c0a38) — but exactly
  // once, from the surface bar.
  await expect(page.getByTestId("conversation-mode-toggle")).toHaveCount(1);

  await page.getByTestId("workspace-scope-spaces").click();
  await expect(page.getByTestId("workspace-orbit")).toBeVisible();
  await expect(page.getByTestId("workspace-insight-card")).toHaveCount(4);
  await expect(page.getByTestId("conversation-mode-toggle")).toHaveCount(1);
});

test("05 — the app bar is global, Chat/Canvas is mounted exactly once", async ({
  page,
}) => {
  await gotoApp(page, "/");
  // The app bar is global chrome and available from the dashboards too.
  await expect(page.getByTestId("workspace-app-bar")).toBeVisible();
  await expect(page.getByTestId("conversation-mode-toggle")).toHaveCount(1);

  await gotoChannel(page, GENERAL_CHANNEL_ID);
  await expect(page.getByTestId("workspace-app-bar")).toBeVisible();

  // Regression: the switch lives on the surface bar only. Buzz's ChatHeader
  // carried a second copy, so every channel and DM rendered it twice.
  await expect(page.getByTestId("conversation-mode-toggle")).toHaveCount(1);
  await expect(
    page.getByTestId("chat-header").getByTestId("conversation-mode-toggle"),
  ).toHaveCount(0);
  await expect(
    page
      .getByTestId("workspace-surface-bars")
      .getByTestId("conversation-mode-toggle"),
  ).toHaveCount(1);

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
  await gotoChannel(page, GENERAL_CHANNEL_ID);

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
  await gotoApp(page, "/");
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
  await gotoApp(page, "/");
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
  await gotoApp(page, "/#/plugins");
  await expect(page.getByTestId("workspace-plugin-row")).toHaveCount(4);

  await page.getByRole("button", { name: "Open Marketplace" }).click();
  await expect(page).toHaveURL(/#\/marketplace$/);
  await expect(page.getByTestId("workspace-marketplace-card")).toHaveCount(3);

  await page.getByRole("button", { name: "View installed" }).click();
  await expect(page).toHaveURL(/#\/plugins$/);
});
