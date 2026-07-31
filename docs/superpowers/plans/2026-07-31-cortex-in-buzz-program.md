# Cortex in Buzz Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Cortex the editable, composable knowledge system inside Buzz while preserving Big Brain behaviour and using Buzz-native presentation and runtime boundaries.

**Architecture:** Cortex modules are Markdown-first documents with stable IDs. The desktop composes available local and relay-backed modules, then derives graph edges from that active composition. Buzz contributes scoped access, managed-agent assignments, real-time relay delivery, and theme-aware UI; it must not introduce a parallel knowledge service.

**Tech Stack:** Tauri 2, React 19, TanStack Router, Tailwind/Buzz ThemeProvider, React Flow, three.js, TypeScript, Rust, Nostr relay, Postgres.

## Global Constraints

- Use the existing vendored facet-graph engine; do not fork its semantics.
- Follow Buzz's Nostr-first, Tauri command registration, Rust error, Biome, rem-only text, 1000-line file, and signed-commit rules.
- Use Node's test runner for desktop TypeScript tests and write a failing test first.
- Cortex is canonical knowledge; Buzz is its runtime and collaboration layer.
- Decompose work into the six deliverables below; do not combine them into one unreviewable change.

---

## File map

| Area | Primary files | Responsibility |
| --- | --- | --- |
| Cortex composition | `desktop/src/features/brain/lib/cortexModule.ts`, `cortexComposition.ts` | Stable module identities, mounts, source-agnostic active corpus. |
| Cortex sources | `readCortex.ts`, `mergeCortexFiles.ts`, new relay adapter | Local import and scoped relay document loading. |
| Graph | `buildBrainGraph.ts`, engine extraction and new composition tests | Derive contextual rather than copied edges. |
| Big Brain UI | new focused components under `desktop/src/features/brain/ui/` | Buzz-themed navigation, document panel, graph, 3D mode, search. |
| Relay | `buzz-core` kinds, `buzz-sdk` builders, relay handlers/tests | Scoped Cortex documents and mount events. |
| Agent runtime | managed-agent types, persona events, `runtime.rs`, `buzz-acp` | Assigned Brain references, bounded retrieval, agent memory. |
| Migration | Tauri Cortex commands and desktop import flow | Bring the current vault into the Cortex module registry safely. |

## Deliverable 1: Cortex composition foundation

**Files:**
- Create: `desktop/src/features/brain/lib/cortexModule.ts`
- Create: `desktop/src/features/brain/lib/cortexComposition.ts`
- Test: `desktop/src/features/brain/lib/cortexComposition.test.mjs`
- Modify: `desktop/src/features/brain/lib/buildBrainGraph.ts`
- Modify: `desktop/src/features/brain/lib/mergeCortexFiles.ts`

**Interfaces:**

```ts
export type CortexModuleId = string;
export type CortexModule = {
  id: CortexModuleId;
  title: string;
  parentId: CortexModuleId | null;
  source: "local" | "relay";
  visibility: "private" | "shared" | "public";
  files: CortexFile[];
};
export function composeCortex(modules: readonly CortexModule[], mountedIds: readonly CortexModuleId[]): CortexFile[];
```

- [ ] Write failing tests proving that nested mounted modules retain document IDs, duplicate IDs resolve deterministically, and an unmounted module contributes no nodes or edges.
- [ ] Run the focused Node test and verify it fails because the composition module does not exist.
- [ ] Implement the module and composition types with no UI state or relay knowledge.
- [ ] Refactor `loadBrainGraph` to accept the composed corpus, then retain its current local+relay behaviour through adapters.
- [ ] Run focused composition, extraction, pipeline, and merge tests; then run `pnpm typecheck` and `pnpm check`.
- [ ] Commit the independently working composition foundation with `git commit -s`.

## Deliverable 2: Native Cortex source and migration adapters

**Files:**
- Create: `desktop/src/features/brain/lib/cortexSources.ts`
- Create: `desktop/src/features/brain/lib/cortexImport.ts`
- Modify: `desktop/src/features/brain/lib/readCortex.ts`
- Modify: `desktop/src-tauri/src/commands/cortex.rs`
- Test: `desktop/src/features/brain/lib/cortexSources.test.mjs`
- Test: `desktop/src-tauri/src/commands/cortex_tests.rs`

- [ ] Write failing tests for importing the existing vault as one stable personal module, preserving Markdown and frontmatter byte-for-byte.
- [ ] Implement source adapters that convert existing filesystem and relay records into `CortexModule`, without changing source content.
- [ ] Add a Tauri import command with path validation and structured import results; register it in the commands module and Tauri handler.
- [ ] Keep filesystem watch and relay subscription behind the adapter contract and verify an update reloads only the affected module.
- [ ] Run the Rust Cortex command tests plus desktop focused tests and quality gates.
- [ ] Commit the importable personal Cortex module.

## Deliverable 3: Buzz-themed Big Brain parity

**Files:**
- Create focused navigation, document, search, graph-preview, and view-switcher components under `desktop/src/features/brain/ui/`
- Modify: `desktop/src/features/brain/ui/BrainScreen.tsx`
- Modify: `desktop/src/features/brain/ui/BrainGraphFlow.tsx`
- Reuse behavior from: `/Users/lucrobuste/agent-workspace/src/bigbrain/BigBrainApp.tsx`
- Test: component tests beside each new focused UI module

- [ ] Write failing UI tests for Brain/Sub-Brain tree navigation, node click opening a rendered document, a mount toggle changing graph nodes, and the view switcher retaining selection.
- [ ] Port behaviour from the original Big Brain app in focused components; do not copy its stylesheet or its Next.js API calls.
- [ ] Render Markdown, GFM, and safe wiki links with Buzz's existing markdown surface and its active theme.
- [ ] Use shared UI components and semantic Tailwind tokens so every view follows the active Buzz theme, including light/dark switches.
- [ ] Restore graph search, scoped 2D graph, 3D graph, document preview/editor, and contextual node actions incrementally with a test after each component.
- [ ] Verify keyboard navigation, selection persistence, and both light and dark themes manually in the desktop app; run desktop quality gates.
- [ ] Commit the complete themed interaction parity as reviewable slices, never a monolithic port.

## Deliverable 4: Scoped project, community, group, and channel Brains

**Files:**
- Modify: `crates/buzz-core/src/kind.rs`
- Modify: `crates/buzz-sdk/src/builders.rs`
- Modify: `crates/buzz-relay/src/handlers/`
- Create: relay request/authorization tests for the Cortex kinds
- Modify: desktop relay source adapter and module picker

- [ ] Write relay tests that reject a scoped Cortex document for non-members and allow the same document for an authorized member.
- [ ] Define documented Nostr event kinds and tags for Cortex modules, documents, mounts, scope, and visibility; use parameterized replaceable events for editable records.
- [ ] Add SDK builders and relay authorization using existing community/channel membership patterns.
- [ ] Teach the desktop source adapter to list and subscribe to only the current user's authorized scoped modules.
- [ ] Add UI flows to create a project/community/channel Brain, mount a Sub-Brain, and change visibility.
- [ ] Run Rust unit tests, relay integration tests, desktop tests, typecheck, and Biome checks.
- [ ] Commit relay/domain work separately from UI work.

## Deliverable 5: Agent assignments, retrieval, and memory

**Files:**
- Modify: `desktop/src-tauri/src/managed_agents/types.rs`
- Modify: `desktop/src-tauri/src/managed_agents/persona_events.rs`
- Modify: `desktop/src-tauri/src/managed_agents/runtime.rs`
- Modify: `crates/buzz-acp/src/pool.rs`
- Create: Cortex retrieval/assignment module and tests
- Modify: agent configuration UI under `desktop/src/features/agents/`

- [ ] Write failing tests proving an agent receives its private memory plus only explicitly assigned, authorized Cortex modules.
- [ ] Add stable Brain-reference fields to agent definitions and persona serialization, preserving backward compatibility for old personas.
- [ ] Add an assignment picker to agent configuration that filters inaccessible modules out before save.
- [ ] Implement bounded, cited retrieval over the active agent composition; never inject a whole Cortex vault into a system prompt.
- [ ] Bridge existing 30174 engrams as the agent's private memory module in the same retrieval model.
- [ ] Verify assignment edits, relay sync, and agent runtime restart behavior; run relevant Rust, desktop, and ACP tests.
- [ ] Commit the agent-runtime integration separately.

## Deliverable 6: Migration, end-to-end proof, and release

**Files:**
- Create: migration report UI and test fixtures under `desktop/src/features/brain/`
- Modify: Tauri Cortex commands and documentation
- Test: Cortex-to-agent end-to-end desktop scenario

- [ ] Write a fixture representing the current Cortex hierarchy, wikilinks, frontmatter, and an agent assignment.
- [ ] Import it, mount a Sub-Brain into another Brain, verify contextual graph edges, edit a document, and verify the source adapter observes the update.
- [ ] Verify a scoped module appears only for authorized members and that an assigned agent retrieves cited knowledge from it.
- [ ] Build the standalone desktop app and smoke-test the Brain route outside the reaped development process.
- [ ] Run `just ci` and the targeted integration suite; fix only regressions introduced by this program.
- [ ] Commit release-readiness documentation and the final migration report.

## Self-review

- Coverage: all agreed behaviours map to a deliverable: canonical Cortex, original UI parity, composed graph, Buzz theme, scoped modules, and agent assignments.
- Scope: migration, relay model, UI port, and runtime are isolated so each can be reviewed and shipped without waiting for the entire program.
- Ambiguity resolved: local Cortex remains a first-class personal source; collaborative Brains are relay-backed Cortex modules, not a second database.
