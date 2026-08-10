import assert from "node:assert/strict";
import test from "node:test";

import { VAULT_NAV, vaultNavItems } from "./workspaceVaultNav.ts";

test("Dashboard leads, Agents follows", () => {
  const items = vaultNavItems({ projects: true, workflows: true });
  assert.equal(items[0].testId, "workspace-nav-dashboard");
  assert.equal(items[1].testId, "open-agents-view");
});

test("Agents is promoted into the sidebar and keeps its existing id", () => {
  const agents = VAULT_NAV.find((item) => item.to === "/agents");
  assert.ok(agents, "Agents is a sidebar destination");
  assert.equal(agents.testId, "open-agents-view");
  assert.equal(agents.vaultPath, "agents");
});

test("only destinations with a real folder are expandable", () => {
  // `null` means no arrow. Every remaining expandable entry is a named
  // top-level folder: the vault root ("") left the list with Brain.
  const expandable = VAULT_NAV.filter((item) => item.vaultPath !== null).map(
    (i) => i.vaultPath,
  );
  assert.deepEqual(
    expandable.sort(),
    ["agents", "capabilities", "library", "projects"].sort(),
  );
  const dashboard = VAULT_NAV.find((item) => item.to === "/");
  assert.equal(dashboard.vaultPath, null);
});

test("Brain is not a list row — it lives in the global icon strip", () => {
  assert.equal(
    VAULT_NAV.some((item) => item.to === "/brain"),
    false,
  );
});

test("flagged destinations disappear while their flag is off", () => {
  const items = vaultNavItems({ projects: false, workflows: false });
  assert.equal(
    items.some((i) => i.to === "/projects" || i.to === "/workflows"),
    false,
  );
  assert.equal(items[0].testId, "workspace-nav-dashboard");
});
