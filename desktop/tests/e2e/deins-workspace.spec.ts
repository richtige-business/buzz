import { expect, type Page, test } from "@playwright/test";

import { installMockBridge } from "../helpers/bridge";

const GENERAL_CHANNEL_ID = "9a1657ac-f7aa-5db0-b632-d8bbeb6dfb50";
const WORKSPACE_AGENT_SEEDS = [
  {
    pubkey: "a".repeat(64),
    name: "Conductor",
    personaId: "builtin:fizz",
    status: "running" as const,
  },
  {
    pubkey: "b".repeat(64),
    name: "Research",
    personaId: "builtin:bumble",
    status: "running" as const,
  },
  {
    pubkey: "c".repeat(64),
    name: "Builder",
    personaId: "builtin:honey",
    status: "running" as const,
  },
  {
    pubkey: "d".repeat(64),
    name: "Reviewer",
    personaId: null,
    status: "running" as const,
  },
  {
    pubkey: "e".repeat(64),
    name: "Planner",
    personaId: null,
    status: "running" as const,
  },
];

/** Buzz's preview-flag overrides. Versioned with the manifest. */
const FEATURE_OVERRIDES_KEY = "buzz-feature-overrides-v1";

test.beforeEach(async ({ page }, testInfo) => {
  // Cold boot costs ~20s here: every test gets a fresh context, so the full
  // bundle is parsed from scratch off an uncompressed static server. The
  // suite-wide 30s budget leaves almost nothing for the assertions themselves,
  // which is why this file went red without a single real regression. Raised
  // per-file rather than in playwright.config.ts so the other specs keep
  // failing fast.
  test.setTimeout(480_000);
  page.setDefaultTimeout(30_000);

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
  await installMockBridge(page, {
    managedAgents: WORKSPACE_AGENT_SEEDS,
    searchProfiles: WORKSPACE_AGENT_SEEDS.map((agent) => ({
      pubkey: agent.pubkey,
      displayName: agent.name,
      isAgent: true,
    })),
    globalAgentConfig: {
      env_vars: { ANTHROPIC_API_KEY: "mock-e2e-key" },
      provider: "anthropic",
      model: "goose-claude-4-6-sonnet",
      preferred_runtime: "goose",
    },
    ...(testInfo.title.startsWith("08b")
      ? { addChannelMembersErrors: ["members unavailable", null] }
      : {}),
    ...(testInfo.title.startsWith("08c")
      ? { stagePersonalAgentTurn: true }
      : {}),
  });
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
  // Brain and Agents are no longer header icons — they are vault-tree rows
  // in the sidebar below (see test 09), so only Inbox/Calendar/Marketplace
  // remain in this header strip.
  const sidebarHeader = page.getByTestId("sidebar-pinned-header");
  const globalActions = sidebarHeader.getByTestId("workspace-global-actions");
  await expect(globalActions).toBeVisible();
  for (const testId of [
    "workspace-open-marketplace",
    "workspace-open-inbox",
    "workspace-open-calendar",
  ]) {
    await expect(globalActions.getByTestId(testId)).toBeVisible();
  }
  await expect(page.getByTestId("workspace-nav-brain")).toBeVisible();
  await expect(page.getByTestId("open-agents-view")).toBeVisible();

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

test("03c — a Spaces conversation floats its composer over the panel", async ({
  page,
}) => {
  await gotoChannel(page, GENERAL_CHANNEL_ID);
  await expect(page.getByTestId("message-composer")).toBeVisible();

  // As on Home: the conversation is flat on the background and the bar rides
  // over it — narrower than the panel and centred, so it reads as a control
  // rather than a footer. This replaces the earlier "detached below the
  // window" arrangement, where the bar sat under a bordered card.
  const layout = await page.evaluate(() => {
    const rect = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect() ?? null;
    const panel = rect('[data-testid="workspace-conversation-window"]');
    const composer = rect('[data-testid="message-composer"]');
    if (!panel || !composer) return null;
    return {
      // Positive means the bar's top edge is above the panel's bottom edge,
      // i.e. it overlaps the conversation rather than sitting below it.
      overlap: Math.round(panel.bottom - composer.top),
      panelWidth: Math.round(panel.width),
      composerWidth: Math.round(composer.width),
      leftInset: Math.round(composer.left - panel.left),
      rightInset: Math.round(panel.right - composer.right),
    };
  });
  expect(layout).not.toBeNull();
  // Floating over, not parked below.
  expect(layout?.overlap).toBeGreaterThan(8);
  // Narrower than the panel it rides on.
  expect(layout?.composerWidth).toBeLessThan(layout?.panelWidth ?? 0);
  // Centred: the two insets match, allowing a rounding pixel either way.
  expect(
    Math.abs((layout?.leftInset ?? 0) - (layout?.rightInset ?? 0)),
  ).toBeLessThanOrEqual(2);
});

test("03d — the conversation panel is flat, not a card", async ({ page }) => {
  await gotoChannel(page, GENERAL_CHANNEL_ID);
  const panel = page.getByTestId("workspace-conversation-window");
  await expect(panel).toBeVisible();

  // The card chrome (border + drop shadow) is what made the conversation read
  // as a second frame inside Buzz's own. It must stay gone.
  const chrome = await panel.evaluate((el) => {
    const style = getComputedStyle(el);
    return { borderWidth: style.borderTopWidth, boxShadow: style.boxShadow };
  });
  expect(chrome.borderWidth).toBe("0px");
  expect(chrome.boxShadow === "none" || chrome.boxShadow === "").toBe(true);
});

test("04 — both dashboards add insight cards through the widget picker", async ({
  page,
}) => {
  await gotoApp(page, "/");

  await expect(page.getByTestId("workspace-hero-orb")).toBeVisible();
  await expect(page.getByTestId("workspace-insight-card")).toHaveCount(0);
  await expect(page.getByTestId("workspace-add-widget")).toBeVisible();
  await page.getByTestId("workspace-add-widget").click();
  await page.getByTestId("workspace-widget-toggle-needs-attention").click();
  await expect(page.getByTestId("workspace-insight-card")).toHaveCount(1);
  await page.keyboard.press("Escape");
  // The dashboards carry the switch too (restored in 2c3c0a38) — but exactly
  // once, from the surface bar.
  await expect(page.getByTestId("conversation-mode-toggle")).toHaveCount(1);

  await page.getByTestId("workspace-scope-spaces").click();
  await expect(page.getByTestId("workspace-orbit")).toBeVisible();
  await expect(page.getByTestId("workspace-insight-card")).toHaveCount(0);
  await page.getByTestId("workspace-add-widget").click();
  await page.getByTestId("workspace-widget-toggle-council-insight").click();
  await expect(page.getByTestId("workspace-insight-card")).toHaveCount(1);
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

test("08 — create, chat, reopen, and promote a real agent conversation", async ({
  page,
}) => {
  await gotoApp(page, "/");
  const existingAgentNames = await page
    .getByTestId("workspace-agent")
    .evaluateAll((buttons) =>
      buttons
        .map((button) => button.getAttribute("aria-label"))
        .filter((name): name is string => Boolean(name)),
    );

  // Create and start a genuinely new managed agent from the workspace chrome.
  await page.getByTestId("workspace-agent-add").click();
  await expect(page.getByRole("heading", { name: "Agents" })).toBeVisible();
  await page.getByTestId("new-agent-card").click();
  await page.getByRole("menuitem", { name: "Create agent" }).click();
  const createDialog = page.getByTestId("persona-dialog");
  await expect(createDialog).toBeVisible();
  await createDialog.getByLabel("Agent name").fill("Workspace E2E Agent");
  const createButton = createDialog.getByRole("button", {
    name: "Create agent",
  });
  await expect(createButton).toBeEnabled({ timeout: 30_000 });
  await createButton.click();
  await expect(
    page.getByRole("heading", { name: "Agent created" }),
  ).toBeVisible();
  await expect(
    page.getByText("Workspace E2E Agent is ready and running."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByTestId("workspace-nav-dashboard").click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(
    page.locator(
      '[data-testid="workspace-agent"][aria-label="Workspace E2E Agent"]',
    ),
  ).toBeVisible();
  await expect(page.getByTestId("workspace-agent")).toHaveCount(6);

  // The dashboard composer creates a private classified channel, attaches the
  // selected agent, sends the real kind-9 prompt, and renders relay-backed
  // prose plus the durable terminal tool summary produced by the mock ACP turn.
  const prompt = "Audit the workspace conversation flow";
  await page.getByTestId("workspace-composer-input").fill(prompt);
  await page.getByTestId("workspace-composer-send").click();
  const panel = page.getByTestId("workspace-chat-panel");
  await expect(panel).toBeVisible();
  await expect(
    panel.getByRole("heading", { name: "Workspace E2E Agent" }),
  ).toBeVisible();
  await expect(panel.getByTestId("terminal-user-message")).toHaveText(prompt);
  const windowKinds = await page.evaluate(async () => {
    const runtime = window as unknown as {
      __BUZZ_E2E_COMMAND_PAYLOADS__?: Array<{
        command: string;
        payload: { channelId?: string } | null;
      }>;
      __TAURI_INTERNALS__: {
        invoke: (
          command: string,
          payload: Record<string, unknown>,
        ) => Promise<Array<{ kind: number }>>;
      };
    };
    const send = runtime.__BUZZ_E2E_COMMAND_PAYLOADS__
      ?.toReversed()
      .find((entry) => entry.command === "send_channel_message");
    const channelId = send?.payload?.channelId;
    if (!channelId) return [];
    const events = await runtime.__TAURI_INTERNALS__.invoke(
      "get_channel_window",
      { channelId, limitRows: 50, cursor: null },
    );
    return events.map((event) => event.kind);
  });
  expect(windowKinds).toContain(44201);
  await expect(panel.getByTestId("terminal-durable-tool-call")).toHaveCount(1);
  await expect(panel).toContainText(
    "I inspected the workspace and I’m ready to continue.",
  );

  // Closing only closes the view. Recent Chats is driven by the classified
  // channel and reopens the persisted message/tool timeline by channel id.
  await panel.getByTestId("terminal-open-close").click();
  const recentChat = page
    .locator('[data-testid^="workspace-recent-chat-"]')
    .filter({ hasText: prompt });
  await expect(recentChat).toHaveCount(1);
  await recentChat.click();
  await expect(page).toHaveURL(/#\/chats\/[0-9a-f-]+$/);
  await expect(page.getByTestId("terminal-user-message")).toHaveText(prompt);
  await expect(page.getByTestId("terminal-durable-tool-call")).toHaveCount(1);

  // Adding any third equal participant promotes the same channel into Spaces:
  // history is retained, the personal classification clears, and Recent Chats
  // stops listing it.
  const additionalAgent = existingAgentNames[0];
  if (!additionalAgent) {
    throw new Error("Expected at least one existing agent for promotion");
  }
  await page.getByTestId("terminal-open-members").click();
  const memberSearch = page.getByTestId("channel-management-search-users");
  await memberSearch.fill(additionalAgent);
  const directoryState = await page.evaluate(async (query) => {
    const invoke = (
      window as unknown as {
        __TAURI_INTERNALS__: {
          invoke: (
            command: string,
            payload: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__TAURI_INTERNALS__.invoke;
    return {
      agents: await invoke("list_managed_agents", {}),
      search: await invoke("search_users", { query, limit: 8, cursor: null }),
    };
  }, additionalAgent);
  expect(directoryState).toEqual(
    expect.objectContaining({
      agents: expect.arrayContaining([
        expect.objectContaining({ name: additionalAgent }),
      ]),
      search: expect.objectContaining({
        users: expect.arrayContaining([
          expect.objectContaining({ display_name: additionalAgent }),
        ]),
      }),
    }),
  );
  const additionalAgentOption = page.getByRole("button", {
    name: `Select ${additionalAgent}`,
  });
  await expect(additionalAgentOption).toBeVisible({ timeout: 30_000 });
  await additionalAgentOption.click();
  await expect(recentChat).toHaveCount(0, { timeout: 30_000 });
  await expect(page).toHaveURL(/#\/channels\/[0-9a-f-]+$/);
  await expect(page.getByTestId("workspace-scope-spaces")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.locator('[data-testid^="channel-"]').filter({ hasText: prompt }),
  ).toHaveCount(1);
  const promotedTimeline = page.getByTestId("message-row");
  await expect(promotedTimeline.filter({ hasText: prompt })).toHaveCount(1);
  await expect(
    promotedTimeline.filter({ hasText: "Inspect workspace" }),
  ).toHaveCount(1);
  await expect(
    promotedTimeline.filter({
      hasText: "I inspected the workspace and I’m ready to continue.",
    }),
  ).toHaveCount(1);
});

test("08b — failed setup retains the draft and retry reuses its channel", async ({
  page,
}) => {
  await gotoApp(page, "/");
  const prompt = "Keep this exact draft through setup failure";
  const composer = page.getByTestId("workspace-composer-input");
  await composer.fill(prompt);
  await page.getByTestId("workspace-composer-send").click();

  await expect(page.getByTestId("workspace-chat-panel")).toContainText(
    "members unavailable",
  );
  await expect(composer).toHaveValue(prompt);
  await page.getByTestId("workspace-chat-retry").click();
  await expect(page.getByTestId("workspace-chat-retry")).toHaveCount(0);
  await expect(page.getByTestId("terminal-user-message")).toHaveText(prompt);
  await expect(page.getByTestId("terminal-durable-tool-call")).toHaveCount(1);

  const createCalls = await page.evaluate(
    () =>
      (
        window as Window & {
          __BUZZ_E2E_COMMANDS__?: string[];
        }
      ).__BUZZ_E2E_COMMANDS__?.filter((command) => command === "create_channel")
        .length ?? 0,
  );
  expect(createCalls).toBe(1);
});

test("08c — the live token stream and tool call render, then reconcile", async ({
  page,
}) => {
  await gotoApp(page, "/");

  // The staged turn holds each step until the spec releases it, so these
  // assertions describe the intermediate live states rather than racing a
  // timer against the completed turn.
  const prompt = "Stream the workspace audit";
  await page.getByTestId("workspace-composer-input").fill(prompt);
  await page.getByTestId("workspace-composer-send").click();
  const panel = page.getByTestId("workspace-chat-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("terminal-user-message")).toHaveText(prompt);

  // Stage 1: the tool is running and the first delta has arrived. Neither the
  // durable summary nor the completed prose exists yet.
  const tokenStream = panel.getByTestId("terminal-token-stream");
  await expect(tokenStream).toHaveText("I inspected the workspace");
  await expect(panel.getByTestId("terminal-live-tool-call")).toHaveCount(1);
  await expect(panel.getByTestId("terminal-live-tool-call")).toContainText(
    "Running…",
  );
  await expect(panel.getByTestId("terminal-durable-tool-call")).toHaveCount(0);

  // Stage 2: a second delta grows the same stream in place — proving tokens
  // arrive incrementally rather than as one block at the end.
  await advanceAgentTurn(page);
  await expect(tokenStream).toHaveText(
    "I inspected the workspace and I’m ready to continue.",
  );
  await expect(panel.getByTestId("terminal-durable-tool-call")).toHaveCount(0);

  // Stage 3: the turn completes. The durable tool summary appears exactly
  // once, and the live representations reconcile away instead of doubling.
  await advanceAgentTurn(page);
  await expect(panel.getByTestId("terminal-durable-tool-call")).toHaveCount(1);
  await expect(panel.getByTestId("terminal-live-tool-call")).toHaveCount(0);
  await expect(panel.getByTestId("terminal-token-stream")).toHaveCount(0);
  await expect(
    panel.getByText("I inspected the workspace and I’m ready to continue.", {
      exact: true,
    }),
  ).toHaveCount(1);

  // Closing is a view operation: reopening the same channel replays the
  // durable timeline and must not resurrect any live state.
  await panel.getByTestId("terminal-open-close").click();
  const recentChat = page
    .locator('[data-testid^="workspace-recent-chat-"]')
    .filter({ hasText: prompt });
  await expect(recentChat).toHaveCount(1);
  await recentChat.click();
  await expect(page).toHaveURL(/#\/chats\/[0-9a-f-]+$/);
  await expect(page.getByTestId("terminal-user-message")).toHaveText(prompt);
  await expect(page.getByTestId("terminal-durable-tool-call")).toHaveCount(1);
  await expect(page.getByTestId("terminal-live-tool-call")).toHaveCount(0);
  await expect(page.getByTestId("terminal-token-stream")).toHaveCount(0);
  await expect(
    page.getByText("I inspected the workspace and I’m ready to continue.", {
      exact: true,
    }),
  ).toHaveCount(1);
});

/** Release the next stage of the staged personal-agent turn. */
async function advanceAgentTurn(page: Page) {
  await page.waitForFunction(
    () => typeof window.__BUZZ_E2E_ADVANCE_AGENT_TURN__ === "function",
  );
  await page.evaluate(() => window.__BUZZ_E2E_ADVANCE_AGENT_TURN__?.());
}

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

test("09 Brain and Agents are sidebar destinations, not header icons", async ({
  page,
}) => {
  await installMockBridge(page);
  await gotoApp(page, "/");
  await expect(page.getByTestId("workspace-nav-brain")).toBeVisible();
  await expect(page.getByTestId("open-brain-view")).toHaveCount(0);
  // Agents keeps its id but now lives in the sidebar, inside the vault tree.
  await expect(
    page
      .getByTestId("workspace-global-actions")
      .getByTestId("open-agents-view"),
  ).toHaveCount(0);
  await page.getByTestId("workspace-scope-spaces").click();
  await expect(page.getByTestId("workspace-nav-brain")).toBeVisible();
});

test("10 the Space selector appears only in Spaces", async ({ page }) => {
  await installMockBridge(page);
  await gotoApp(page, "/");
  await expect(page.getByTestId("workspace-space-selector")).toHaveCount(0);
  await page.getByTestId("workspace-scope-spaces").click();
  await expect(page.getByTestId("workspace-space-selector")).toBeVisible();
});
