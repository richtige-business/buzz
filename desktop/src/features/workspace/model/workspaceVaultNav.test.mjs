import assert from "node:assert/strict";
import test from "node:test";

import { VAULT_NAV, vaultNavItems } from "./workspaceVaultNav.ts";

test("Brain leads, Dashboard follows", () => {
  const items = vaultNavItems({ projects: true, workflows: true });
  assert.equal(items[0].testId, "workspace-nav-brain");
  assert.equal(items[1].testId, "workspace-nav-dashboard");
});

test("Agents is promoted into the sidebar and keeps its existing id", () => {
  const agents = VAULT_NAV.find((item) => item.to === "/agents");
  assert.ok(agents, "Agents is a sidebar destination");
  assert.equal(agents.testId, "open-agents-view");
  assert.equal(agents.vaultPath, "agents");
});

test("only destinations with a real folder are expandable", () => {
  // `null` means no arrow. `""` is the vault root, which does expand — Brain's
  // arrow reveals the folders that did not get their own promoted row. Do not
  // "simplify" this to a truthy filter: that would assert Brain has no arrow.
  const expandable = VAULT_NAV.filter((item) => item.vaultPath !== null).map(
    (i) => i.vaultPath,
  );
  assert.deepEqual(
    expandable.sort(),
    ["", "agents", "capabilities", "library", "projects"].sort(),
  );
  const dashboard = VAULT_NAV.find((item) => item.to === "/");
  assert.equal(dashboard.vaultPath, null);
});

test("Brain is the vault root rather than one folder inside it", () => {
  const brain = VAULT_NAV.find((item) => item.to === "/brain");
  assert.equal(brain.vaultPath, "");
});

test("flagged destinations disappear while their flag is off", () => {
  const items = vaultNavItems({ projects: false, workflows: false });
  assert.equal(
    items.some((i) => i.to === "/projects" || i.to === "/workflows"),
    false,
  );
  assert.equal(items[0].testId, "workspace-nav-brain");
});
