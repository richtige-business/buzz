# Brain Surface & Cabinet Editor Port — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the sidebar the Cortex vault itself — one navigation, no second tree — and give it Cabinet's editor, ported as-is, as the writing surface for every vault document.

**Architecture:** Every product destination that has a real folder in the vault (Brain, Agents, Library, Projects, Tasks, Capabilities) becomes one sidebar row with two hit targets: the disclosure arrow expands the actual folder, the label opens that destination's app view. Destinations without a folder get no arrow. The Brain screen therefore drops its own Explorer column and becomes pane + context only. Document editing is Cabinet's Tiptap stack ported verbatim — the same markdown roundtrip, the same store semantics — with only the I/O boundary swapped from Next.js HTTP routes to Tauri commands.

**Tech Stack:** Tauri 2, Rust, rusqlite, React 19, TanStack Router, Tailwind + Buzz theme tokens, Tiptap 3, turndown + unified/remark/rehype, lowlight, `@xyflow/react`, `three`, Node test runner (`*.test.mjs`), Playwright.

---

## Global Constraints

From `AGENTS.md` and `CONTRIBUTING.md`. Every task's requirements implicitly include this section.

- Commit with `git commit -s`. The DCO check fails any commit without a `Signed-off-by` trailer.
- Activate the toolchain before any Rust or hook command: `. ./bin/activate-hermit`.
- No `unsafe` code. No new `unwrap()`/`expect()` in production paths — use `?` and proper error types.
- **rem-only text sizes.** Stock Tailwind tokens or the `text-2xs`/`text-3xs` meta tokens. Never `text-[13px]`, never arbitrary rem literals. `pnpm check:px-text` fails the build on violations.
- **1000-line file ceiling**, enforced by the repo's file-size guard. Split files; never raise the limit. *This bites hard in WS-E: Cabinet's `editor.tsx` is 840 lines and its `editor-toolbar.tsx` is 635 — both port close to the limit and must be split on the way in, not after.*
- Desktop TypeScript tests use the Node test runner in `*.test.mjs` beside the module. Run one file with `node --import ./test-loader.mjs --experimental-strip-types --test <path>` from `desktop/`.
- Prefer new Nostr event kinds over new HTTP endpoints. Kind integers go in `crates/buzz-core/src/kind.rs` first.
- Buzz theme tokens only. Lucide icons only — no emoji, no ASCII glyphs, no letter placeholders.
- Desktop E2E must be built with `pnpm build:e2e`, never `pnpm run build`.
- Never reset, clean, or overwrite parallel work. Stage only intentional files.

### Repo-specific hazard: git is pathologically slow here

`git status` **hangs** in this working copy (iCloud-backed, ~25 GB, submodules). Verified 2026-08-06: a plain `git status` timed out after 2 minutes; `git status --porcelain --untracked-files=no` returned in about 3 minutes with an empty result.

- Use `git status --porcelain --untracked-files=no` for state checks, and expect minutes.
- Never run an unscoped `git log`/`git diff` over the whole worktree on a hot path.
- **This directly constrains WS-E6 (version history):** every git invocation must be scoped to a single file path (`git log --follow -- <path>`), never the worktree. A version-history panel that shells out to an unscoped git call will appear to hang the app.

---

## Verified starting state

Established by reading the tree on 2026-08-06. Do not re-derive; do confirm they still hold before editing.

| Fact | Location |
|---|---|
| Target checkout, branch `feat/deins-workspace-shell`, HEAD `aba386e5` ("Merge remote design line (8bf46a7) with Luc's workspace/agent-conversation work") | `/Users/lucrobuste/Desktop/Deins/runtime` |
| The running app **is** this checkout's debug bundle | `desktop/src-tauri/target/debug/bundle/macos/Buzz Dev Merged.app` |
| Working tree clean — no modified tracked files | `git status --porcelain -uno` → empty |
| Scope switch is a 2-column grid over `AREAS` | `desktop/src/features/workspace/ui/WorkspaceScopeSwitch.tsx:14,34` |
| `WorkspaceArea = "home" \| "spaces"`; `setArea` re-defaults `resourceScope` | `desktop/src/features/workspace/model/WorkspaceShellContext.tsx:34,273` |
| Resource nav = Library, Projects (`projects` flag), Tasks→`/workflows` (`workflows` flag), Capabilities→`/plugins` | `desktop/src/features/workspace/model/workspaceNavigation.ts:34` |
| Sidebar renders `[DASHBOARD, ...RESOURCE]` filtered by flag, then a "More" dropdown | `desktop/src/features/workspace/ui/WorkspaceSidebarNav.tsx:41,53` |
| Header icons: Brain, Agents, Inbox, Calendar, Marketplace | `desktop/src/features/workspace/ui/WorkspaceGlobalActions.tsx:60-92` |
| Routes `/brain`, `/agents`, `/library`, `/plugins`, `/projects`, `/marketplace` all exist | `desktop/src/app/routes.ts` |
| Cortex screen = Explorer \| PaneArea \| ContextPanel + QuickSwitcher (Cmd+O) + CommandPalette (Cmd+P) | `desktop/src/features/cortex/ui/CortexScreen.tsx:130-196` |
| `DocumentPane` is read-only; its comment names CodeMirror for "Phase 3" | `desktop/src/features/cortex/ui/DocumentPane.tsx:17` |
| Vault commands: `cortex_open_vault`, `cortex_tree`, `cortex_doc_meta`, `cortex_doc_content`, `cortex_backlinks`, `cortex_resolve_link`, `cortex_close_vault` | `desktop/src-tauri/src/cortex_vault/api.rs` |
| `write_cortex(path, rel_path, content)` — the single vault write chokepoint | `desktop/src-tauri/src/commands/cortex.rs:165` |
| Markdown-only filter — one line, the extension seam | `desktop/src-tauri/src/cortex_vault/scanner.rs:89` |
| Index schema v1; a version mismatch rebuilds rather than migrates | `desktop/src-tauri/src/cortex_vault/schema.rs:11` |
| `useCommunities()` → `{communities, activeCommunity, switchCommunity}` | `desktop/src/features/communities/useCommunities.tsx:148` |
| Switching community remounts the subtree via `resetCommunityState()` | `desktop/src/features/communities/useCommunityInit.ts` |
| Real page designs to preserve: `WorkspacePageShell`, `LibraryScreen`, `PluginsScreen` + fixtures | `desktop/src/features/workspace/ui/resources/`, `model/workspaceResourceData.ts` |

### Dependency delta for the editor port

Already in `desktop/package.json`: `@tiptap/core`, `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-link`, `@tiptap/extension-placeholder`, `tiptap-markdown`, `remark-gfm`, `remark-breaks`, `shiki`, `@xyflow/react`, `three`.

Must be added for the port: `turndown`, `turndown-plugin-gfm`, `unified`, `remark-parse`, `remark-rehype`, `rehype-stringify`, `lowlight`, `highlight.js`, `@tiptap/extension-table`, `@tiptap/extension-table-row`, `@tiptap/extension-table-cell`, `@tiptap/extension-table-header`, `@tiptap/extension-task-list`, `@tiptap/extension-task-item`.

`tiptap-markdown` is **not** used by the ported editor. Cabinet's roundtrip is turndown-out / remark-rehype-in, and that is what carries the thirteen bug-fix rules we are porting for. Leave the existing dependency alone (other code may use it); do not route vault documents through it.

---

## Decisions on record

Settled with Luc across the 2026-08-06 sessions. These are inputs, not open questions.

1. **Brain is a resource, not a third scope.** A third position on the Home/Spaces switch would make "the brain of *this* Space" unsayable, and that is exactly what Cortex-programme Task 4 (scoped project/community/channel Brains) needs.
2. **The sidebar is the vault.** One navigation. Promoted destinations are simultaneously a product page and a real folder.
3. **Arrow only where a folder exists.** Dashboard, Inbox and Marketplace get no arrow — Dashboard and Inbox are derived views, Marketplace is remote. The arrow's presence is information.
4. **Agents moves out of the header into the sidebar**, backed by `cortex/agents/`.
5. **`library/` and `projects/` are created as top-level Cortex folders.** Projects move up from `brains/*/projects/`.
6. **`connections/` folds into Capabilities** — one row, both `capabilities/` and `connections/` beneath it.
7. **Two runtimes, one slot.** Our app views (Library, Capabilities, Chat, Channels, Councils) are real React routes and may reach the relay. Apps authored into the vault run in a no-egress sandboxed iframe. The distinction is a security boundary and must stay visible in the UI.
8. **Chat logs are a read-only projection.** The relay stays the source of truth; the vault mirror exists so agents can grep history without a relay query.
9. **Cabinet's editor is ported as-is**, not reimplemented. Only the I/O boundary changes.
10. **Existing page designs are preserved.** `WorkspacePageShell`, `LibraryScreen` and `PluginsScreen` keep their composition, tabs, grids and fixtures.
11. **Assets resolve through `convertFileSrc()`** from `@tauri-apps/api/core`, against the vault-absolute path. The stricter `cortex-asset://` protocol handler is WS-G's problem; doing it twice is cheaper than blocking WS-E on it.
12. **Media slash-commands are wired to Blossom now**, not deferred. Buzz's existing media upload path is the target — find it before writing a new one.
13. **The mention extension is rehung onto Buzz's own mention source.** Cabinet's `EditorMentionExtension` targets its `@page`/`@agent` API; port the extension shape, drop Cabinet's data source, and feed it whatever the Buzz composer already uses.

---

## Program map

```
WS-A Sidebar = vault ──┬─► WS-D Knowledge surface ──► WS-E Cabinet editor port ──┬─► WS-F Content types
WS-B Space selector ───┤                                                          ├─► WS-G HTML app sandbox
WS-C Cortex folders ───┘                                                          └─► WS-H Connect Knowledge
WS-I Cortex → Agents  (independent of the UI work; needs only the vault)
```

**Sequencing rules.**
- WS-C before WS-A's promoted rows can point at anything real.
- WS-E's write path lands the policy chokepoint that WS-H's read-only mounts hang off. Starting WS-H first scatters the guard across routes — the exact failure Cabinet documents as a standing warning in its own `docs/CLAUDE.md` rule 18.
- WS-G's sandbox contract must exist before any vault-authored HTML is rendered, not after. Shared brains arrive with Cortex-programme Task 4 and there is no retrofit window.

---

## File map

| Area | Files | Responsibility |
|---|---|---|
| Nav model | `features/workspace/model/workspaceNavigation.ts`, `workspaceVaultNav.ts` *(new)* | Promoted destinations and their vault folder bindings |
| Sidebar tree | `features/workspace/ui/WorkspaceVaultTree.tsx` *(new)*, `WorkspaceVaultRow.tsx` *(new)* | Arrow/label two-target rows, expansion state |
| Header | `features/workspace/ui/WorkspaceGlobalActions.tsx` | Loses Brain and Agents |
| Space selector | `features/workspace/ui/WorkspaceSpaceSelector.tsx` *(new)*, `model/spaceOptions.ts` *(new)* | Which Space the Spaces scope shows |
| Knowledge surface | `features/cortex/ui/CortexScreen.tsx`, `PaneViewSwitcher.tsx` *(new)* | Pane + context; Explorer removed |
| Graph source | `features/cortex/lib/vaultToFacetNodes.ts` *(new)*, `cortex_vault/queries.rs` | Graph projected from the index, not re-read files |
| Markdown roundtrip | `features/cortex/markdown/toHtml.ts`, `toMarkdown.ts`, `wikiLinks.ts`, `headingSlug.ts` *(all new, ported)* | Cabinet's pipeline, verbatim |
| Editor store | `features/cortex/store/documentStore.ts` *(new, ported)* | loadStatus/saveStatus, debounce, guards |
| Editor UI | `features/cortex/editor/*` *(new, ported + split)* | Tiptap surface, toolbar, bubble menu, slash menu |
| Vault write | `src-tauri/src/commands/cortex.rs`, `cortex_policy.rs` *(new)* | The single write chokepoint |
| Content types | `cortex_vault/scanner.rs`, `index.rs`, `schema.rs`, `features/cortex/viewers/*` *(new)* | Non-markdown indexing and rendering |
| Sandbox | `features/cortex/lib/htmlSandbox.ts` *(new)`, `viewers/HtmlAppViewer.tsx` *(new)* | No-egress iframe + provenance |

---

## WS-A — The sidebar becomes the vault

**Outcome:** One navigation. Brain first, Agents promoted in, header down to three icons, every promoted row expandable to its real folder.

### Task A1: Declare the promoted destinations and their folders

**Files:**
- Modify: `desktop/src/features/workspace/model/workspaceNavigation.ts`
- Create: `desktop/src/features/workspace/model/workspaceVaultNav.ts`
- Test: `desktop/src/features/workspace/model/workspaceVaultNav.test.mjs`

**Interfaces:**
- Consumes: `WorkspaceNavItem` (already exported).
- Produces: `WORKSPACE_BRAIN_NAV`, `WORKSPACE_AGENTS_NAV`; and
  `type VaultNavItem = WorkspaceNavItem & { vaultPath: string | null }`,
  `VAULT_NAV: readonly VaultNavItem[]`, `vaultNavItems(features): VaultNavItem[]`.
  `vaultPath: null` means "no folder, no arrow".

- [ ] **Step 1: Write the failing test**

```js
// desktop/src/features/workspace/model/workspaceVaultNav.test.mjs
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
  const expandable = VAULT_NAV.filter((item) => item.vaultPath !== null).map((i) => i.vaultPath);
  assert.deepEqual(expandable.sort(), ["", "agents", "capabilities", "library", "projects"].sort());
  const dashboard = VAULT_NAV.find((item) => item.to === "/");
  assert.equal(dashboard.vaultPath, null);
});

test("Brain is the vault root rather than one folder inside it", () => {
  const brain = VAULT_NAV.find((item) => item.to === "/brain");
  assert.equal(brain.vaultPath, "");
});

test("flagged destinations disappear while their flag is off", () => {
  const items = vaultNavItems({ projects: false, workflows: false });
  assert.equal(items.some((i) => i.to === "/projects" || i.to === "/workflows"), false);
  assert.equal(items[0].testId, "workspace-nav-brain");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/workspaceVaultNav.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Add the two nav entries**

In `workspaceNavigation.ts`, add `Brain` and `Bot` to the lucide import, then append:

```ts
/**
 * The Brain is a resource, not a scope: Home shows the personal Cortex, Spaces
 * shows the selected Space's brain. Pinned first because durable knowledge is
 * the workspace's subject, not one destination among five.
 */
export const WORKSPACE_BRAIN_NAV: WorkspaceNavItem = {
  label: "Brain",
  icon: Brain,
  to: "/brain",
  testId: "workspace-nav-brain",
};

/**
 * Agents moved out of the header icon row: it is backed by a real folder
 * (`cortex/agents/`), which is what earns a place in the vault navigation.
 * Keeps the id Buzz's suites already use — the destination moved, not the
 * behaviour.
 */
export const WORKSPACE_AGENTS_NAV: WorkspaceNavItem = {
  label: "Agents",
  icon: Bot,
  to: "/agents",
  testId: "open-agents-view",
};
```

- [ ] **Step 4: Create the vault binding**

```ts
// desktop/src/features/workspace/model/workspaceVaultNav.ts
import {
  WORKSPACE_AGENTS_NAV,
  WORKSPACE_BRAIN_NAV,
  WORKSPACE_DASHBOARD_NAV,
  WORKSPACE_RESOURCE_NAV,
  type WorkspaceNavItem,
} from "./workspaceNavigation";

/**
 * A sidebar destination and the vault folder behind it.
 *
 * `vaultPath: null` means there is no folder, so the row renders without a
 * disclosure arrow. That is the whole contract: the arrow's presence tells the
 * user this destination has files. `""` is the vault root (Brain).
 */
export type VaultNavItem = WorkspaceNavItem & { vaultPath: string | null };

function bind(item: WorkspaceNavItem, vaultPath: string | null): VaultNavItem {
  return { ...item, vaultPath };
}

export const VAULT_NAV: readonly VaultNavItem[] = [
  bind(WORKSPACE_BRAIN_NAV, ""),
  bind(WORKSPACE_DASHBOARD_NAV, null),
  bind(WORKSPACE_AGENTS_NAV, "agents"),
  ...WORKSPACE_RESOURCE_NAV.map((item) => {
    if (item.to === "/library") return bind(item, "library");
    if (item.to === "/projects") return bind(item, "projects");
    // Tasks is Buzz Workflows (kind 30620) — relay-backed, not a vault folder.
    if (item.to === "/workflows") return bind(item, null);
    // Capabilities covers skills and connectors both; the row expands to the
    // two folders rather than splitting into two destinations.
    if (item.to === "/plugins") return bind(item, "capabilities");
    return bind(item, null);
  }),
];

/** Sidebar order for both scopes, minus destinations whose flag is off. */
export function vaultNavItems(
  features: Readonly<Record<string, boolean>>,
): VaultNavItem[] {
  return VAULT_NAV.filter((item) => !item.feature || features[item.feature]);
}
```

- [ ] **Step 5: Run it to verify it passes**

Run: `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/workspaceVaultNav.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add desktop/src/features/workspace/model/workspaceNavigation.ts \
        desktop/src/features/workspace/model/workspaceVaultNav.ts \
        desktop/src/features/workspace/model/workspaceVaultNav.test.mjs
git commit -s -m "feat(workspace): bind sidebar destinations to their vault folders"
```

### Task A2: Expansion state

**Files:**
- Create: `desktop/src/features/workspace/model/vaultTreeState.ts`
- Test: `desktop/src/features/workspace/model/vaultTreeState.test.mjs`

**Interfaces:**
- Produces: `type VaultTreeState = { expanded: ReadonlySet<string>; selected: string | null }`,
  `initialVaultTree(): VaultTreeState`, `toggleNode(state, path)`, `selectNode(state, path)`,
  `revealNode(state, path)` (expands every ancestor).

- [ ] **Step 1: Write the failing test**

```js
import assert from "node:assert/strict";
import test from "node:test";

import {
  initialVaultTree,
  revealNode,
  selectNode,
  toggleNode,
} from "./vaultTreeState.ts";

test("nodes start collapsed", () => {
  assert.equal(initialVaultTree().expanded.size, 0);
});

test("toggling is symmetric", () => {
  const open = toggleNode(initialVaultTree(), "library");
  assert.equal(open.expanded.has("library"), true);
  assert.equal(toggleNode(open, "library").expanded.has("library"), false);
});

test("selecting a node does not expand it", () => {
  // The label opens the destination; only the arrow expands. Conflating the
  // two is what makes a two-target row feel unpredictable.
  const next = selectNode(initialVaultTree(), "library");
  assert.equal(next.selected, "library");
  assert.equal(next.expanded.has("library"), false);
});

test("revealing a deep node expands every ancestor but not the node itself", () => {
  const next = revealNode(initialVaultTree(), "brains/products-brain/agent-workspace-brain/deins-on-buzz.md");
  assert.equal(next.expanded.has("brains"), true);
  assert.equal(next.expanded.has("brains/products-brain"), true);
  assert.equal(next.expanded.has("brains/products-brain/agent-workspace-brain"), true);
  assert.equal(next.expanded.has("brains/products-brain/agent-workspace-brain/deins-on-buzz.md"), false);
  assert.equal(next.selected, "brains/products-brain/agent-workspace-brain/deins-on-buzz.md");
});

test("state updates are immutable", () => {
  const base = initialVaultTree();
  assert.notEqual(toggleNode(base, "agents"), base);
  assert.equal(base.expanded.size, 0);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/workspace/model/vaultTreeState.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Pure functions over an immutable `{ expanded: Set<string>, selected: string | null }`. `revealNode` splits the path on `/` and accumulates ancestor prefixes.

- [ ] **Step 4: Run it to verify it passes**

Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add desktop/src/features/workspace/model/vaultTreeState.ts desktop/src/features/workspace/model/vaultTreeState.test.mjs
git commit -s -m "feat(workspace): add vault tree expansion state"
```

### Task A3: The two-target row

**Files:**
- Create: `desktop/src/features/workspace/ui/WorkspaceVaultRow.tsx`
- Create: `desktop/src/features/workspace/ui/WorkspaceVaultTree.tsx`
- Modify: `desktop/src/features/workspace/ui/WorkspaceSidebarNav.tsx`

**Interfaces:**
- Consumes: `vaultNavItems` (A1), `vaultTreeState` (A2), `cortex_tree` via `vaultClient`.
- Produces: testIds `workspace-vault-row-<path>`, `workspace-vault-arrow-<path>`, `workspace-vault-label-<path>`.

- [ ] **Step 1: Build the row**

Arrow and label are **separate buttons** in one flex container. The arrow is `aria-expanded`, `aria-label="Expand <name>" / "Collapse <name>"`, and calls `event.stopPropagation()`. The label carries the destination. A row without `vaultPath` renders a fixed-width spacer where the arrow would be, so labels stay aligned.

- [ ] **Step 2: Lazy-load children**

A folder's children are fetched from `cortex_tree` on first expand, not upfront. The vault has hundreds of documents; eagerly walking it on mount would stall the sidebar.

- [ ] **Step 3: Indentation**

`padding-left: 4px + depth * 12px`, matching the existing `SidebarMenuButton` inset so promoted rows and Buzz's own Channels/DMs rows share a left edge.

- [ ] **Step 4: Replace the flat nav**

In `WorkspaceSidebarNav.tsx`, swap the `items.map(...)` block for `<WorkspaceVaultTree />`. Keep the "More" dropdown exactly as it is — Pulse, Reminders and Settings must stay reachable.

- [ ] **Step 5: Verify in the running app**

Run `just desktop-dev`. Confirm: Brain leads; the arrow expands without navigating; the label navigates without expanding; a folder with no children shows no arrow; Channels and Direct messages still render below.

- [ ] **Step 6: Commit**

```bash
git add desktop/src/features/workspace/ui/WorkspaceVaultRow.tsx desktop/src/features/workspace/ui/WorkspaceVaultTree.tsx desktop/src/features/workspace/ui/WorkspaceSidebarNav.tsx
git commit -s -m "feat(workspace): render the sidebar as the vault tree"
```

### Task A4: Strip the header

**Files:**
- Modify: `desktop/src/features/workspace/ui/WorkspaceGlobalActions.tsx`
- Modify: `desktop/tests/e2e/deins-workspace.spec.ts`

- [ ] **Step 1: Find every reference to the retired ids**

Run: `cd desktop && rg -n "open-brain-view|onOpenBrain|goBrain" src tests`
Every hit is edited or deleted in step 3.

- [ ] **Step 2: Write the failing E2E assertion**

```ts
test("09 Brain and Agents are sidebar destinations, not header icons", async ({ page }) => {
  await installMockBridge(page);
  await page.goto("/");
  await expect(page.getByTestId("workspace-nav-brain")).toBeVisible();
  await expect(page.getByTestId("open-brain-view")).toHaveCount(0);
  // Agents keeps its id but now lives in the sidebar, inside the vault tree.
  await expect(page.getByTestId("workspace-global-actions").getByTestId("open-agents-view")).toHaveCount(0);
  await page.getByTestId("workspace-scope-spaces").click();
  await expect(page.getByTestId("workspace-nav-brain")).toBeVisible();
});
```

- [ ] **Step 3: Remove both icons**

Delete the `Brain` and `Agents` entries from the `actions` array; drop `onOpenBrain`/`onOpenAgents` from the props type and the parameter list; drop the now-unused `useAppNavigation()` destructure and the `Brain`/`Bot` lucide imports. Leave `goBrain`/`goAgents` in `useAppNavigation` and both routes intact — the sidebar rows and deep links use them.

- [ ] **Step 4: Run the assertion, then the full smoke suite**

Run: `cd desktop && pnpm test:e2e:smoke`
Expected: all pass. A failure is a spec still asserting a retired id — fix the spec, not the component.

- [ ] **Step 5: Commit**

```bash
git add desktop/src/features/workspace/ui/WorkspaceGlobalActions.tsx desktop/tests/e2e/deins-workspace.spec.ts
git commit -s -m "feat(workspace): retire the Brain and Agents header icons"
```

---

## WS-B — Space selector

**Outcome:** In Spaces, a dropdown under the scope switch lists every joined Space and switches to it.

**Design note.** A Space maps to a Buzz **Community** — its own relay, members and channels. `switchCommunity(id)` is not a filter: it remounts the community-scoped subtree and runs `resetCommunityState()`. The selector shows a pending state and never assumes the switch is synchronous.

### Task B1: Options model

**Files:**
- Create: `desktop/src/features/workspace/model/spaceOptions.ts`
- Test: `desktop/src/features/workspace/model/spaceOptions.test.mjs`

**Interfaces:**
- Consumes: `Community = { id: string; name: string; relayUrl: string }`.
- Produces: `SpaceOption = { id: string; label: string; detail: string; isActive: boolean }`, `spaceOptions(communities, activeId)`.

- [ ] **Step 1: Write the failing test**

```js
import assert from "node:assert/strict";
import test from "node:test";

import { spaceOptions } from "./spaceOptions.ts";

const communities = [
  { id: "a", name: "hmrl", relayUrl: "wss://relay.hmrl.dev" },
  { id: "b", name: "", relayUrl: "wss://relay.example.org" },
];

test("an unnamed Space falls back to its relay host", () => {
  const options = spaceOptions(communities, "a");
  assert.equal(options[0].label, "hmrl");
  assert.equal(options[1].label, "relay.example.org");
});

test("exactly one option is active", () => {
  assert.deepEqual(spaceOptions(communities, "a").map((o) => o.isActive), [true, false]);
});

test("an unknown active id marks nothing active rather than throwing", () => {
  assert.equal(spaceOptions(communities, "missing").some((o) => o.isActive), false);
});

test("a malformed relay url degrades to the raw string", () => {
  const options = spaceOptions([{ id: "c", name: "", relayUrl: "not a url" }], "c");
  assert.equal(options[0].label, "not a url");
});

test("no communities yields no options", () => {
  assert.deepEqual(spaceOptions([], null), []);
});
```

- [ ] **Step 2: Run it to verify it fails.** Expected: module not found.
- [ ] **Step 3: Implement** — `new URL(relayUrl).host` in a try/catch, falling back to the raw string.
- [ ] **Step 4: Run it to verify it passes.** Expected: PASS (5 tests).
- [ ] **Step 5: Commit**

```bash
git add desktop/src/features/workspace/model/spaceOptions.ts desktop/src/features/workspace/model/spaceOptions.test.mjs
git commit -s -m "feat(workspace): model the Space selector options"
```

### Task B2: The selector

**Files:**
- Create: `desktop/src/features/workspace/ui/WorkspaceSpaceSelector.tsx`
- Modify: `desktop/src/features/workspace/ui/WorkspaceScopeSwitch.tsx`
- Modify: `desktop/tests/e2e/deins-workspace.spec.ts`

- [ ] **Step 1: Build it** — a `DropdownMenu` whose trigger shows the active Space's label and a `ChevronsUpDown`; items show name over relay host with a `Check` on the active one. testIds `workspace-space-selector` and `workspace-space-option-<id>`. Returns `null` when `shell.area !== "spaces"` or there are no communities.
- [ ] **Step 2: Mount it** directly beneath the scope grid, above the search field.
- [ ] **Step 3: Add the E2E assertion**

```ts
test("10 the Space selector appears only in Spaces", async ({ page }) => {
  await installMockBridge(page);
  await page.goto("/");
  await expect(page.getByTestId("workspace-space-selector")).toHaveCount(0);
  await page.getByTestId("workspace-scope-spaces").click();
  await expect(page.getByTestId("workspace-space-selector")).toBeVisible();
});
```

If the mock bridge seeds no communities, seed one via `page.addInitScript` **before** `installMockBridge(page)` — the bridge triggers mount and React reads storage on mount.

- [ ] **Step 4: Run `pnpm test:e2e:smoke`.**
- [ ] **Step 5: Commit**

```bash
git add desktop/src/features/workspace/ui/WorkspaceSpaceSelector.tsx desktop/src/features/workspace/ui/WorkspaceScopeSwitch.tsx desktop/tests/e2e/deins-workspace.spec.ts
git commit -s -m "feat(workspace): add a Space selector to the Spaces scope"
```

---

## WS-C — Cortex folder restructure

**Outcome:** `library/` and `projects/` exist as top-level Cortex folders; Capabilities covers `capabilities/` and `connections/`.

This workstream touches the **Deins repo** (`/Users/lucrobuste/Desktop/Deins`), not `runtime/`. Commit it there.

### Task C1: Create the folders

**Files:**
- Create: `cortex/library/library.md`, `cortex/projects/projects.md`
- Modify: `cortex/AGENT_START.md`, `cortex/cortex.md`

- [ ] **Step 1: Read the conventions first**

Read `cortex/AGENTS.md` and `cortex/templates/`. Every Cortex folder has an anchor page whose name matches the folder, with frontmatter, and the folder map in `AGENT_START.md` is authoritative. **Do not invent a shape** — copy an existing anchor page's frontmatter keys exactly.

- [ ] **Step 2: Create both anchor pages** following that template, with `type`, `created`, `last_updated`, `tags`, and a `related` block linking back to `[[cortex]]`.

- [ ] **Step 3: Register them in the folder map** in `AGENT_START.md` and the navigation index `cortex.md`.

- [ ] **Step 4: Run the post-ingest checklist** from `cortex/AGENTS.md`. Indexes lie unless updated.

- [ ] **Step 5: Commit in the Deins repo**

```bash
cd /Users/lucrobuste/Desktop/Deins
git add cortex/library cortex/projects cortex/AGENT_START.md cortex/cortex.md
git commit -s -m "feat(cortex): add top-level library and projects folders"
```

### Task C2: Move the scattered projects

- [ ] **Step 1: Inventory** — `rg -l "^type: project" cortex/brains --glob '*/projects/*.md'`. Record every path before moving anything.
- [ ] **Step 2: Decide per file, do not bulk-move.** A project page that is genuinely *about* one brain's subject may belong where it is. Present the list to Luc with a recommendation per file; move only what he confirms.
- [ ] **Step 3: `git mv` the confirmed set**, then fix every inbound `[[wikilink]]`: `rg -l "\[\[.*<old-name>" cortex/`.
- [ ] **Step 4: Verify no dangling links** — re-run the brain-lint capability if available, else grep for each moved basename.
- [ ] **Step 5: Commit** with the moved files and the link fixes in one commit so no intermediate state has broken links.

### Task C3: Capabilities covers connections

**Files:**
- Modify: `desktop/src/features/workspace/model/workspaceVaultNav.ts`
- Modify: `desktop/src/features/workspace/ui/resources/PluginsScreen.tsx`
- Test: `desktop/src/features/workspace/model/workspaceVaultNav.test.mjs`

- [ ] **Step 1: Extend the binding** so Capabilities carries two folders rather than one. Change `vaultPath: string | null` to also allow a folder list, or bind `capabilities` with an extra `alsoShows: ["connections"]` field — pick one and update the A1 test accordingly.
- [ ] **Step 2: Add a Connectors tab** to `PluginsScreen`'s existing `WorkspaceTabs` row, beside `Enabled n`. Keep the page's composition, grid and info box exactly as they are.
- [ ] **Step 3: Run tests + `pnpm check`.**
- [ ] **Step 4: Commit.**

---

## WS-D — The knowledge surface

**Outcome:** `/brain` renders pane + context. The Explorer column is gone — the sidebar is the tree. The graph is a pane view, projected from the index rather than from re-read files.

### Task D1: Per-pane view mode

**Files:**
- Modify: `desktop/src/features/cortex/store/workspaceStore.ts`
- Create: `desktop/src/features/cortex/ui/PaneViewSwitcher.tsx`
- Test: `desktop/src/features/cortex/store/workspaceStore.test.mjs`

**Interfaces:** `PaneView = "document" | "graph2d" | "graph3d"`; `setPaneView(workspace, paneId, view)`; each pane gains `view`, defaulting to `"document"`.

- [ ] **Step 1: Write the failing test** — panes open on `document`; `setPaneView` changes one pane and returns a new object; an unknown pane id returns the workspace unchanged.
- [ ] **Step 2: Run it to verify it fails.**
- [ ] **Step 3: Implement** the field, the factory default and the pure setter.
- [ ] **Step 4: Run it to verify it passes.**
- [ ] **Step 5: Build `PaneViewSwitcher`** — three icon buttons (`FileText`, `Network`, `Orbit`), `aria-pressed`, testIds `cortex-view-<mode>`.
- [ ] **Step 6: Commit.**

### Task D2: Project the graph from the index

**Files:**
- Modify: `desktop/src-tauri/src/cortex_vault/queries.rs`, `api.rs`, `desktop/src-tauri/src/lib.rs`
- Test: `desktop/src-tauri/src/cortex_vault/queries_tests.rs`
- Create: `desktop/src/features/cortex/lib/vaultToFacetNodes.ts` + `.test.mjs`

**Why:** the index already holds `doc`, `tag` and `link`. Re-reading every file through `read_cortex` to rebuild what the index knows is the duplication this removes.

- [ ] **Step 1: Write the failing Rust test** — `graph_nodes(&conn)` returns one row per doc carrying its tags and its resolved outbound links.
- [ ] **Step 2: Run it to verify it fails.** `. ./bin/activate-hermit && cargo test --manifest-path desktop/src-tauri/Cargo.toml graph_nodes`
- [ ] **Step 3: Implement** the query (join `doc` × `tag` × `link` where `link.to_doc IS NOT NULL`) and the `cortex_graph_nodes` command, following `cortex_tree`'s handle-locking pattern. Register it in `lib.rs`. Return identities, tags and links only — **never document bodies**.
- [ ] **Step 4: Run it to verify it passes.**
- [ ] **Step 5: Write the failing TS test** — rows become nodes keyed by vault-relative path; shared tags become a `topic` facet; a resolved link becomes an `entity` facet naming the target.
- [ ] **Step 6: Implement** `vaultToFacetNodes`, reusing `normalise()` from `features/brain/engine/normalise.ts`. Do not fork its semantics.
- [ ] **Step 7: Run it to verify it passes.**
- [ ] **Step 8: Commit.**

### Task D3: Two columns, and the route

**Files:**
- Modify: `desktop/src/features/cortex/ui/CortexScreen.tsx`, `PaneArea.tsx`
- Modify: `desktop/src/app/routes/brain.tsx`

- [ ] **Step 1: Remove the Explorer aside** from `CortexScreen`. The grid becomes pane + optional context.
- [ ] **Step 2: Render the switcher** in the pane header, wired to `setPaneView`.
- [ ] **Step 3: Branch the pane body** on the view: `document` keeps `DocumentPane`; `graph2d` renders `BrainGraphFlow`; `graph3d` renders `BrainGraph3D`. Both graphs consume `vaultToFacetNodes(await cortexGraphNodes())` through the existing `derive` + `layout`.
- [ ] **Step 4: Wire node clicks** back to the sidebar: opening a node calls `revealNode` (A2) so the tree expands to it.
- [ ] **Step 5: Repoint `/brain`** at `CortexScreen`.
- [ ] **Step 6: Verify in the app** — tree on the left, document in the pane, switcher moves between the three views, a graph click reveals the file in the sidebar, both themes read correctly.
- [ ] **Step 7: Run `pnpm typecheck && pnpm test && pnpm check`.**
- [ ] **Step 8: Commit.**

### Task D4: Retire the orphaned Brain shell

- [ ] **Step 1: Prove they are orphaned** — `rg -n "BrainScreen|BigBrainShell" src tests`. Hits only inside the files being deleted and their own tests. **If anything else imports them, stop and report.**
- [ ] **Step 2: Delete, re-run the gates, commit.**

---

## WS-E — Cabinet editor port

**Outcome:** A vault document is edited with Cabinet's Tiptap stack, saved through `write_cortex`, with Cabinet's store semantics intact.

**Porting stance.** This is a port, not an adaptation. Every custom turndown rule and every store guard in Cabinet exists because someone hit the bug: task items degrading to plain bullets on save, colors and image sizes lost on roundtrip, YouTube URLs collapsing into unplayable `<video>` tags, an autosave firing mid-navigation and wiping a real page with a blank loading state. **Port them all, including the comments explaining why.** A rule that looks unnecessary is a bug you have not hit yet.

**Source of truth** (`~/cabinet`, MIT):

| Port | From | Lines |
|---|---|---|
| Roundtrip out | `src/lib/markdown/to-markdown.ts` | 269 |
| Roundtrip in | `src/lib/markdown/to-html.ts` | 218 |
| Wiki links | `src/lib/markdown/wiki-links.ts` | 78 |
| Heading slugs | `src/lib/markdown/heading-slug.ts` | — |
| Store | `src/stores/editor-store.ts` | 244 |
| Extensions | `src/components/editor/extensions.ts` + `extensions/*` | ~1,500 |
| Editor | `src/components/editor/editor.tsx` | 840 |
| Toolbar | `src/components/editor/editor-toolbar.tsx` | 635 |
| Bubble menu | `src/components/editor/bubble-menu.tsx` | 331 |
| Slash menu | `src/components/editor/slash-commands.tsx` | 338 |
| Version history | `src/components/editor/version-history.tsx` | 104 |

**The one adaptation point:** Cabinet resolves page assets to `/api/assets/{pagePath}/{file}`. Tauri has no such route. Everything else ports unchanged.

### Task E1: Dependencies and the pure roundtrip

**Files:**
- Modify: `desktop/package.json`
- Create: `desktop/src/features/cortex/markdown/{toHtml,toMarkdown,wikiLinks,headingSlug}.ts`
- Test: `desktop/src/features/cortex/markdown/roundtrip.test.mjs`

**Interfaces:** `markdownToHtml(markdown, assetBase?): Promise<string>`, `htmlToMarkdown(html): string`, `slugifyPageName(name): string`.

- [ ] **Step 1: Add the dependencies**

```bash
cd desktop && pnpm add turndown turndown-plugin-gfm unified remark-parse remark-rehype rehype-stringify lowlight highlight.js \
  @tiptap/extension-table @tiptap/extension-table-row @tiptap/extension-table-cell @tiptap/extension-table-header \
  @tiptap/extension-task-list @tiptap/extension-task-item
pnpm add -D @types/turndown
```

- [ ] **Step 2: Write the failing roundtrip test**

Port Cabinet's `src/lib/markdown/task-list-roundtrip.test.ts` first, then add one case per turndown rule. Every one of these is a regression Cabinet already hit:

```js
import assert from "node:assert/strict";
import test from "node:test";

import { htmlToMarkdown } from "./toMarkdown.ts";
import { markdownToHtml } from "./toHtml.ts";

test("a checked task item survives the roundtrip", async () => {
  const html = await markdownToHtml("- [x] done\n- [ ] open\n");
  const back = htmlToMarkdown(html);
  assert.match(back, /- \[x\] done/);
  assert.match(back, /- \[ \] open/);
});

test("a wiki link survives the roundtrip", async () => {
  const html = await markdownToHtml("See [[deins-on-buzz]].\n");
  assert.match(html, /data-wiki-link="true"/);
  assert.match(htmlToMarkdown(html), /\[\[deins-on-buzz\]\]/);
});

test("a fenced code block keeps its language and line breaks", async () => {
  const html = await markdownToHtml("```rust\nfn main() {}\n```\n");
  const back = htmlToMarkdown(html);
  assert.match(back, /```rust/);
  assert.match(back, /fn main\(\) \{\}/);
});

test("an image with a width is preserved as HTML rather than collapsed", () => {
  const back = htmlToMarkdown('<img src="a.png" width="320" />');
  assert.match(back, /width="320"/);
});

test("a styled span keeps its style", () => {
  assert.match(htmlToMarkdown('<span style="color: red">hi</span>'), /style="color: red"/);
});

test("a GFM table survives the roundtrip", async () => {
  const html = await markdownToHtml("| a | b |\n| --- | --- |\n| 1 | 2 |\n");
  assert.match(htmlToMarkdown(html), /\| a \| b \|/);
});

test("frontmatter is never part of the body pipeline", async () => {
  // The editor edits the body only; frontmatter is split off upstream and
  // re-attached byte-identically. If it ever reached remark, the facets the
  // graph derives from would be reformatted on every save.
  const html = await markdownToHtml("# Title\n");
  assert.equal(html.includes("---"), false);
});
```

- [ ] **Step 3: Run it to verify it fails.** Expected: modules not found.

- [ ] **Step 4: Port the four modules**

Copy Cabinet's files verbatim, then make exactly these changes:
- Drop the `@/lib/embeds/detect` import and the two rules that depend on it (`video` provider upgrade, `embedBlock`) **only if** embeds are out of scope for the first landing; otherwise port `detect.ts` too. Record which you chose in the module header.
- Replace `resolveRelativeUrls`'s `/api/assets/${dirPath}/${file}` with the Tauri asset scheme from Step 5.
- Keep every comment.

- [ ] **Step 5: Resolve assets through `convertFileSrc`** (decision 11 — settled, do not re-open)

Replace Cabinet's `/api/assets/${dirPath}/${file}` with `convertFileSrc()` from `@tauri-apps/api/core`, applied to the vault-absolute path (`<vaultRoot>/<dirOfCurrentDoc>/<file>`). Write the reason into the module header: the stricter `cortex-asset://` protocol handler belongs to WS-G, and doing it twice is cheaper than blocking this task on it.

Keep Cabinet's four rewrite passes exactly as they are — `href="./…"`, `src="./…"`, `data-src="./…"`, and the bare-relative `src`/`data-src` pass. That last one exists because agents routinely write `![x](image.jpg)` with no `./`; its negative lookaheads (schemes, absolute paths, protocol-relative, anchors, queries) are load-bearing. Note that `href` is deliberately excluded from it: a bare relative `href` is a page link, not an asset.

- [ ] **Step 6: Run the tests to verify they pass.** Expected: PASS (7 tests).

- [ ] **Step 7: Commit**

```bash
git add desktop/package.json desktop/pnpm-lock.yaml desktop/src/features/cortex/markdown/
git commit -s -m "feat(cortex): port Cabinet's markdown roundtrip"
```

### Task E2: The document store

**Files:**
- Create: `desktop/src/features/cortex/store/documentStore.ts`
- Test: `desktop/src/features/cortex/store/documentStore.test.mjs`

**Interfaces:** ported from Cabinet's `editor-store.ts` —
`LoadStatus = "idle" | "loading" | "ok" | "missing" | "error"`, `SaveStatus`,
`{ currentPath, content, frontmatter, saveStatus, loadStatus, isDirty, lastSavedAt }`,
`loadDocument(relPath)`, `updateContent(content)`, `save()`, `clear()`.

**I/O swap:** `fetchPage` → `readCortexFile(vaultPath, relPath)`; `savePage` → `writeCortex(vaultPath, relPath, content)`. Both already exist in `features/brain/lib/editCortex.ts`.

- [ ] **Step 1: Write the failing test**

These four cases are Cabinet's hard-won guards. Port the tests, not just the code.

```js
import assert from "node:assert/strict";
import test from "node:test";

import { createDocumentStore } from "./documentStore.ts";

test("a save is refused while the document has not loaded", async () => {
  // Cabinet's comment: without this, a stray editor update fired during
  // navigation could autosave the blank loading state over a real page.
  const writes = [];
  const store = createDocumentStore({
    read: async () => { await new Promise((r) => setTimeout(r, 20)); return "# Real\n"; },
    write: async (_p, _r, c) => { writes.push(c); },
  });
  store.getState().updateContent("");
  await store.getState().save();
  assert.deepEqual(writes, []);
});

test("a stale read never overwrites a newer document", async () => {
  const store = createDocumentStore({
    read: async (_v, rel) => {
      await new Promise((r) => setTimeout(r, rel === "slow.md" ? 40 : 5));
      return rel === "slow.md" ? "SLOW" : "FAST";
    },
    write: async () => {},
  });
  const slow = store.getState().loadDocument("slow.md");
  const fast = store.getState().loadDocument("fast.md");
  await Promise.all([slow, fast]);
  assert.equal(store.getState().content, "FAST");
});

test("a load failure is not reported as a save failure", async () => {
  const store = createDocumentStore({
    read: async () => { throw Object.assign(new Error("gone"), { status: 404 }); },
    write: async () => {},
  });
  await store.getState().loadDocument("missing.md");
  assert.equal(store.getState().loadStatus, "missing");
  assert.equal(store.getState().saveStatus, "idle");
});

test("a successful save clears the dirty flag and stamps the time", async () => {
  const store = createDocumentStore({ read: async () => "# A\n", write: async () => {} });
  await store.getState().loadDocument("a.md");
  store.getState().updateContent("# B\n");
  assert.equal(store.getState().isDirty, true);
  await store.getState().save();
  assert.equal(store.getState().isDirty, false);
  assert.equal(typeof store.getState().lastSavedAt, "number");
});
```

- [ ] **Step 2: Run it to verify it fails.**

- [ ] **Step 3: Port the store**

Cabinet's module reads its own singleton; make the port a **factory** (`createDocumentStore({ read, write })`) so the guards are testable without mocking a network layer. That is the only structural change — every guard, timer and comment carries over.

Keep: the 500 ms debounce, the 2 s "saved" flash, the `localStorage` instant-paint cache, the stale-response bail, the `loadStatus !== "ok"` save guard.

- [ ] **Step 4: Do not apply watcher deltas to a dirty pane**

The vault watcher reloads on disk change. A delta arriving while the store is `dirty` or `saving` must not replace the buffer — that overwrites the user mid-sentence. Surface a "changed on disk" affordance instead. Add a test for it.

- [ ] **Step 5: Run the tests to verify they pass.** Expected: PASS (5 tests).

- [ ] **Step 6: Commit.**

### Task E3: The extension bundle

**Files:**
- Create: `desktop/src/features/cortex/editor/extensions/index.ts` and one file per ported extension
- Test: `desktop/src/features/cortex/editor/extensions/extensions.test.mjs`

- [ ] **Step 1: Port the curated lowlight set** — Cabinet's 13 languages, not `common`. Their comment records why: `common` bundles 35+ parsers (~70 kB gzipped) users rarely touch.

- [ ] **Step 2: Port the extension list** from `extensions.ts`, including:
  - `StarterKit` with `heading: { levels: [1,2,3,4] }`, `codeBlock: false`, `link: false`, `underline: false`
  - The custom `Link.extend` that excludes `a[data-wiki-link]` and moves the shortcut to **Mod-e** — Cabinet's comment says Mod-K belongs to the global search palette. **The same is true in Buzz**; verify against `useWebviewZoomShortcuts.ts` and the command palette before choosing the key.
  - `WikiLink`, `CalloutExtension`, `ResizableImage`, `DragHandle`, `HeadingAnchors`, `AutoDirection`, `FindExtension`, table + task list.

- [ ] **Step 3: Rehang the mention extension onto Buzz** (decision 13 — settled, do not re-open)

Port `mention-extension.ts` and `mention-picker.tsx` for their *shape* — the suggestion plugin, the node, the keyboard handling — and cut Cabinet's data source entirely. Feed it whatever the Buzz composer already uses for mentions. **Find that first:** `rg -n "Mention|suggestion" desktop/src/features/messages desktop/src/shared/ui/markdown` and follow the composer's existing mention path rather than inventing a second one. If the composer's source is not reusable as-is, report that as a NEEDS_CONTEXT rather than building a parallel mention system.

- [ ] **Step 4: Test that the bundle constructs** and that no two extensions register the same name (the duplicate-extension warning Cabinet's comment guards against).

- [ ] **Step 5: Commit.**

### Task E4: The editor surface

**Files:**
- Create: `desktop/src/features/cortex/editor/DocumentEditor.tsx` and its split-out parts
- Modify: `desktop/src/features/cortex/ui/DocumentPane.tsx`

- [ ] **Step 1: Split before porting.** Cabinet's `editor.tsx` is 840 lines and `editor-toolbar.tsx` is 635 — both would sit near the 1000-line ceiling with nothing to spare. Split into `DocumentEditor.tsx` (mount, content sync, save wiring), `useDocumentEditor.ts` (the `useEditor` config), `EditorToolbar.tsx`, `EditorBubbleMenu.tsx`. No file over ~400 lines.

- [ ] **Step 2: Split frontmatter off before the editor sees it.** Reuse the split/join from Cabinet's page-io equivalent, or write `splitFrontmatter`/`joinFrontmatter` with a test proving `split → join` is byte-identical. The graph derives its facets from frontmatter; a rich-text editor must never reformat it.

- [ ] **Step 3: Wire content sync** — `markdownToHtml` on load, `htmlToMarkdown` on change into `updateContent`, which debounces into `save`.

- [ ] **Step 4: Replace the read-only body** in `DocumentPane.tsx` and delete the stale "Phase 3 replaces the body with CodeMirror" comment — this plan supersedes it.

- [ ] **Step 5: Verify the roundtrip on real content.** Open a real Cortex document, edit a paragraph, wait for the saved state, then check the vault: `git diff --stat -- <that file>` shows only the body changed and the frontmatter block byte-identical. **Scope the git call to the file** — an unscoped diff hangs this repo.

- [ ] **Step 6: Run `pnpm typecheck && pnpm test && pnpm check`** (including `check:file-sizes` and `check:px-text`).

- [ ] **Step 7: Commit.**

### Task E5: Slash menu and toolbar

**Files:**
- Create: `desktop/src/features/cortex/editor/SlashCommands.tsx`, `EditorToolbar.tsx`, `EditorBubbleMenu.tsx`

- [ ] **Step 1: Port the command list** from Cabinet's three categories — basic (text, H1–H3, lists, checklist, code, quote, divider, table), media (image, video, embed, file), advanced (callout, warning, math, emoji).
- [ ] **Step 2: Wire media commands to Blossom** (decision 12 — settled, do not re-open)

Cabinet uploads through `/api/upload`; Buzz stores media in Blossom via `crates/buzz-media`. **Do not write a new upload path** — find Buzz's existing one first (`rg -n "blossom|upload" desktop/src/features/messages desktop/src/shared/api --ignore-case`) and reuse whatever the message composer already calls. The uploaded URL is what the editor inserts. If no reusable client-side upload exists, report NEEDS_CONTEXT rather than building a second uploader.
- [ ] **Step 3: Replace `next/dynamic`** with `React.lazy` for the emoji picker. Cabinet defers ~1 MB of emoji data; keep that deferral.
- [ ] **Step 4: Test the command list** — every entry has a distinct label, an icon and either a direct action or a popover kind.
- [ ] **Step 5: Commit.**

### Task E6: Version history

**Files:**
- Create: `desktop/src-tauri/src/commands/cortex_history.rs`, `desktop/src/features/cortex/ui/VersionHistory.tsx`
- Test: `desktop/src-tauri/src/commands/cortex_history_tests.rs`

**Hard constraint, discovered 2026-08-06:** git in this working copy hangs on unscoped commands. **Every invocation must be path-scoped** — `git log --follow --format=%H%x00%at%x00%s -- <relPath>` and `git show <sha>:<relPath>`. Never `git log` without `--`, never `git status`.

- [ ] **Step 1: Write the failing Rust test** — a fixture repo with three commits to one file returns three revisions newest-first; a path outside the vault root is refused.
- [ ] **Step 2: Run it to verify it fails.**
- [ ] **Step 3: Implement** `cortex_file_history(vault, rel_path)` and `cortex_file_at(vault, rel_path, sha)`, both path-scoped, both routed through `assert_writable`'s sibling path check so a traversal cannot read outside the vault.
- [ ] **Step 4: Add a timeout.** If git does not answer within a few seconds, return an error the panel can render as "history unavailable" rather than hanging the app. This repo will hit that path.
- [ ] **Step 5: Port the panel UI** from Cabinet's `version-history.tsx` — commit list, diff view, Restore.
- [ ] **Step 6: Restore writes through `write_cortex`**, never directly, so it passes the policy guard.
- [ ] **Step 7: Commit.**

### Task E7: The write chokepoint

**Files:**
- Modify: `desktop/src-tauri/src/commands/cortex.rs`
- Create: `desktop/src-tauri/src/commands/cortex_policy.rs`
- Test: `desktop/src-tauri/src/commands/cortex_tests.rs`

**Why now:** `write_cortex` is currently the *only* write path into the vault. Adding the guard while that is true costs one call site. Cabinet had to spread the equivalent across three route families and now carries a standing warning in `docs/CLAUDE.md` to remember it on every new route. We get this window once.

- [ ] **Step 1: Write the failing test**

```rust
#[test]
fn a_write_inside_the_vault_is_allowed() {
    let vault = fixture_vault();
    assert!(assert_writable(vault.path(), "brains/alpha.md").is_ok());
}

#[test]
fn a_write_escaping_the_vault_root_is_refused() {
    let vault = fixture_vault();
    assert!(assert_writable(vault.path(), "../escape.md").is_err());
}

#[test]
fn every_vault_mutation_routes_through_the_guard() {
    // Guards against the guard being added to write_cortex and forgotten on
    // the create/trash commands — the exact drift Cabinet documents.
    let source = include_str!("cortex.rs");
    for command in [
        "pub async fn write_cortex",
        "pub async fn create_cortex_brain",
        "pub async fn create_cortex_markdown",
        "pub async fn create_cortex_folder",
        "pub async fn create_cortex_sub_brain",
        "pub async fn trash_cortex_folder",
    ] {
        let start = source.find(command).unwrap_or_else(|| panic!("{command} present"));
        let body = &source[start..(start + 900).min(source.len())];
        assert!(body.contains("assert_writable"), "{command} skips the policy guard");
    }
}
```

- [ ] **Step 2: Run it to verify it fails.**
- [ ] **Step 3: Implement** `assert_writable(vault_root, rel_path)` — canonicalise `vault_root.join(rel_path)` and refuse anything not under `vault_root`. Leave a documented extension point for WS-H's per-mount read-only policy: a named `TODO(WS-H)`, not a stub implementation.
- [ ] **Step 4: Call it from all six mutation commands.**
- [ ] **Step 5: Run it to verify it passes.**
- [ ] **Step 6: Commit.**

---

## WS-F — Heterogeneous content *(work-package level)*

**Outcome:** PDFs, CSVs, images, notebooks and Office documents live in the vault and render in the pane.

Cabinet has all of these viewers already (`pdf-viewer.tsx`, `csv-viewer.tsx` 326 lines, `notebook-viewer.tsx` 339, `office/{docx,xlsx,pptx}-viewer.tsx`, `image-viewer.tsx`, `media-viewer.tsx`, `file-fallback-viewer.tsx`). They port on the same terms as WS-E.

| WP | Deliverable | Files |
|---|---|---|
| F1 | `content_kind` column + classifier at the scanner's extension seam; **bump `SCHEMA_VERSION` to 2** (the index rebuilds rather than migrates — that is its documented contract) | `cortex_vault/{scanner,index,schema}.rs`, `features/cortex/ipc/types.ts` |
| F2 | Only markdown is parsed for links and tags; every other kind records identity, mtime, size and stops | `cortex_vault/scanner.rs` |
| F3 | `viewerForKind(kind)` — total over `ContentKind`, falling back to an Opaque viewer that shows name, size and "Reveal in Finder" rather than a broken render | `features/cortex/viewers/` |
| F4 | Port Cabinet's PDF, CSV, image, notebook and Office viewers | `features/cortex/viewers/*` |

**Acceptance:** a PDF and a CSV dropped into the vault appear in the sidebar with the right icon, render in the pane, and do not appear as nodes in the graph.

## WS-G — HTML apps, sandboxed *(work-package level)*

**Outcome:** a folder containing `index.html` renders as an embedded app that cannot reach the network, the Tauri IPC, or the parent document — and says where it came from.

**The threat Cabinet does not have.** Cabinet's knowledge base is single-user and local, so an `index.html` can only be one the user placed there. In deins, brains become shared (Cortex-programme Task 4). Third-party HTML rendering inside the Tauri webview is third-party code in our process. Cabinet offers no guidance here; this must be right at first landing.

| WP | Deliverable |
|---|---|
| G1 | `SANDBOX_ATTRS = "allow-scripts"` — **never** with `allow-same-origin`; together they defeat the sandbox. A test must assert the pair is never both present. |
| G2 | `CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:"` — no `connect-src`, so no network egress. Injected as a `<meta>` into the served document. |
| G3 | `prepareHtmlApp(raw)` returns `{ srcdoc, externalRefs }`. v1 supports **single-file HTML only**: with an opaque origin, relative `<script src>` cannot resolve, so the viewer reports them rather than half-rendering. |
| G4 | Non-dismissible provenance banner naming the brain and, for relay-sourced brains, the author npub. Provenance *is* the security affordance. |
| G5 | E2E asserting the iframe's `sandbox` attribute and the banner's presence. |

**Deferred with reason:** multi-file apps need a `cortex-app://` protocol handler scoped to the app's own folder. If E1 Step 5 chose the protocol-handler route, this becomes cheap; if it chose `convertFileSrc`, this is where the handler gets built.

## WS-H — Connect Knowledge *(work-package level — needs a design pass)*

**Outcome:** a Cortex folder can mount an external folder — local or a cloud provider's desktop-sync mount — read-only by default.

**The insight to keep** (`~/cabinet/docs/CONNECT_KNOWLEDGE_PRD.md` §4): cloud sources are local mounts. `~/Library/CloudStorage/GoogleDrive-<email>/My Drive`, `~/Library/Mobile Documents/com~apple~CloudDocs`, `~/Library/CloudStorage/OneDrive-<org>`, `~/Library/CloudStorage/Dropbox`. Scanning `~/Library/CloudStorage/*` detects every installed provider and account. **No OAuth, no API.**

**The open decision that blocks step-level detail:** Cabinet stores sources in a per-room JSON file, which is machine-local. Ours should be a signed, scoped relay event so a knowledge source is shareable and auditable like everything else in Buzz — but that needs a kind integer in `crates/buzz-core/src/kind.rs` and an authorization rule, which is the same work as Cortex-programme Task 4. **Decide whether WS-H rides on Task 4's kinds or ships local-only first.**

| WP | Deliverable |
|---|---|
| H1 | `detect_providers()` scanning CloudStorage plus the iCloud/Dropbox special paths |
| H2 | Source record + the storage decision above |
| H3 | Mount as a symlink at the chosen tree node; scanner follows it; the sidebar marks the node with provider and policy |
| H4 | Fill WS-E7's `TODO(WS-H)` extension point: writes strictly *under* a read-only mount are refused; the mount node itself stays disconnectable |
| H5 | Connect Knowledge menu on tree nodes, provider picker, per-connection policy |

## WS-I — Cortex → Agents *(work-package level — execute from the existing programme)*

**Verified gap:** a case-insensitive search for "cortex" across `desktop/src-tauri/src/managed_agents/`, `crates/buzz-acp/src/` and `crates/buzz-persona/src/` returns **zero hits**. No agent in deins reads the Cortex today, and `crates/buzz-acp/src/base_prompt.md` does not mention it.

**Already present, do not rebuild:** private agent memory exists as kind 30174 engrams — `commands/engrams.rs:171` filters them per agent, `commands/team_snapshot.rs:495` publishes them, `commands/personas/snapshot/import.rs:344` builds them on persona import.

This is Task 5 of `docs/superpowers/plans/2026-07-31-cortex-in-buzz-program.md` and depends on that plan's Task 4. **Execute it from there rather than forking a second description of the same work.** The work packages: Brain-reference fields on managed-agent types and persona serialization; an assignment picker filtering inaccessible modules; bounded cited retrieval that never injects a whole vault into a system prompt; Cortex rules in `base_prompt.md` shaped like Cabinet's scope instruction at `conversation-runner.ts:259`; bridging 30174 engrams as the private memory module.

---

## Deferred, with reasons

- **Multi-file HTML apps** — needs the `cortex-app://` handler (WS-G).
- **Semantic retrieval (pgvector / embeddings)** — `deins-on-buzz.md` fixes the design: hybrid, never embeddings alone, pluggable API/local provider. Lands with WS-I, not with the view.
- **Relay-native brain sync** — open question 5 in `deins-on-buzz.md`. WS-D keeps the dual-source merge.
- **Per-document chat** — wanted, but a design step: in deins a chat is a relay channel with signed events, so a document chat is a channel bound to a Cortex node. Better than Cabinet's local panel, not a port of it.
- **Two markdown pipelines.** Buzz already has a mature read-only renderer for chat (`src/shared/ui/markdown.tsx` + `src/shared/ui/markdown/`). This plan adds Cabinet's pipeline for vault documents. **Stated boundary:** Buzz's renderer owns *messages*, Cabinet's owns *vault documents*. They serve different content — chat has FileCards, imeta and spoilers; the vault has wikilinks, callouts, LaTeX and mermaid. Revisit only if a document and a message ever need to render identically.

---

## Self-review

**Coverage.** Sidebar is the vault → WS-A. Arrow only where a folder exists → A1, A3. Agents into the sidebar → A1, A4. Space dropdown → WS-B. `library/`+`projects/` created, projects top-level, connections under Capabilities → WS-C. Graph preserved as a pane view → D1, D2, D3. Cabinet editor 1:1 → WS-E (roundtrip, store, extensions, surface, slash menu, history, chokepoint). Existing page designs preserved → C3 explicitly keeps `PluginsScreen`'s composition. Docs and HTML in the KB → WS-F, WS-G. HTML secure from the start → G1–G5, landing with the first render. Connect Knowledge → WS-H. Cortex→agents → WS-I. Nothing discussed is unmapped.

**Placeholder scan.** Every code step carries real code or a named decision. WS-F through WS-I are explicitly marked work-package level with the blocking decision named, rather than faking step detail they cannot honestly have.

**Type consistency.** `VaultNavItem`/`VAULT_NAV`/`vaultNavItems` (A1) feed `WorkspaceVaultTree` (A3). `vaultTreeState`'s `revealNode` (A2) is called by D3's graph-click wiring. `SpaceOption`/`spaceOptions` (B1) feed B2. `PaneView`/`setPaneView` (D1) feed D3. `cortex_graph_nodes` → `vaultToFacetNodes` (D2). `markdownToHtml`/`htmlToMarkdown` (E1) are consumed by E4. `createDocumentStore({read, write})` (E2) wraps `readCortexFile`/`writeCortex`. `assert_writable` (E7) is the extension point H4 fills. `ContentKind` (F1) is total over `viewerForKind` (F3).

**Risks called out.** D3 touches a working screen and a working route at once — split it if the diff stops being reviewable. E4 ports two files that are already near the size ceiling; the split is a step, not an afterthought. E6 will hit this repo's git pathology and needs its timeout path exercised, not assumed.
