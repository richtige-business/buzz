import { expect, test } from "@playwright/test";

import { installMockBridge } from "../helpers/bridge";

test.beforeEach(async ({ page }) => {
  // These tests cover the legacy Big Brain screen. The /brain route now
  // defaults to the rebuilt Cortex workspace, so pin the setting back.
  // addInitScript must run before installMockBridge — the bridge triggers mount.
  await page.addInitScript(() => {
    window.localStorage.setItem("cortex.newUi", "0");
  });
  await installMockBridge(page);
});

test("Big Brain route loads the canonical Cortex fixture through the mock bridge", async ({
  page,
}) => {
  await page.goto("/#/brain");

  await expect(page.locator("[data-big-brain-shell='true']")).toBeVisible();
  await expect(
    page.getByText("Explore and manage your Cortex knowledge."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Graph" })).toBeVisible();
  await expect(page.getByLabel("Big Brain navigation")).toBeVisible();
  await expect(page.getByText("Unsupported mocked Tauri command")).toHaveCount(
    0,
  );
});

test("mock Cortex writes are readable and notify the live watcher", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("app-sidebar").waitFor({ state: "visible" });

  const result = await page.evaluate(async () => {
    type Invoke = (
      command: string,
      payload: Record<string, unknown>,
    ) => Promise<unknown>;
    type TauriInternals = {
      listen: (event: string, callback: () => void) => Promise<() => void>;
    };
    const browserWindow = window as typeof window & {
      __BUZZ_E2E_INVOKE_MOCK_COMMAND__?: Invoke;
      __TAURI_INTERNALS__?: TauriInternals;
    };
    const invoke = browserWindow.__BUZZ_E2E_INVOKE_MOCK_COMMAND__;
    const internals = browserWindow.__TAURI_INTERNALS__;
    if (!invoke || !internals) throw new Error("mock bridge is unavailable");

    const path = "/Users/e2e/Cortex";
    const relPath = "Cortex/projects-brain/release-brain/release-plan.md";
    const imported = (await invoke("import_cortex", { path })) as {
      fileCount: number;
    };
    await invoke("watch_cortex", { path });
    let changes = 0;
    const unlisten = await internals.listen("cortex-changed", () => {
      changes += 1;
    });
    const before = (await invoke("read_cortex_file", {
      path,
      relPath,
    })) as string;
    const content = `${before}\n\n## Verified in E2E`;
    await invoke("write_cortex", { path, relPath, content });
    const after = (await invoke("read_cortex_file", {
      path,
      relPath,
    })) as string;
    unlisten();
    return { after, changes, fileCount: imported.fileCount };
  });

  expect(result.fileCount).toBeGreaterThan(4);
  expect(result.after).toContain("## Verified in E2E");
  expect(result.changes).toBe(1);
});
