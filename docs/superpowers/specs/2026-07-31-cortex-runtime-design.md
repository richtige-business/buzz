# Cortex in Buzz — design

## Intent

Cortex is the canonical, editable knowledge system. A Brain is one composable
knowledge module inside Cortex; a Sub-Brain is a nested module. Buzz is the
runtime around Cortex: it supplies identity, permissions, agents, relay events,
collaboration, auditability, and desktop presentation. The feature must preserve
the functional behaviour of the existing Big Brain app while using Buzz's native,
switchable theme rather than importing its CSS.

## Product model

- Cortex is the system name.
- Brains and Sub-Brains are stable knowledge modules with documents, frontmatter,
  wikilinks, tags, and derived graph facets.
- A Brain has a visibility setting: private, shared with named Buzz scopes, or
  instance-public.
- Project and community scopes can own Brains. Personal Brains remain available
  as local Cortex modules.
- A mounted Sub-Brain retains its identity. Its graph is derived from the active
  composition, so it can acquire contextual edges to compatible nodes in its
  host without copying documents or permanently moving relationships.

## Data and relay boundaries

1. Cortex documents remain Markdown plus frontmatter and stable document IDs.
2. Existing local Cortex is imported without changing paths or content.
3. Buzz stores collaborative Cortex documents as scoped long-form relay events.
   Scope tags bind a document to a project, community, group, or channel; local
   modules remain available through the desktop bridge.
4. The desktop client merges the active local and relay modules into one Cortex
   composition before deriving the graph. A source adapter is the only layer that
   knows whether a document is local or relay-backed.
5. Visibility governs source selection and write permissions. Cross-module links
   remain unresolved unless their target is available in the active composition.

## Agent runtime

- A managed Buzz agent has explicit Brain assignments, using the old runtime's
  `brainRefs` idea rather than a global unrestricted Cortex prompt.
- Every agent has a private memory Brain. It can additionally read or write only
  the assigned personal, project, community, or channel Brains permitted by Buzz
  membership and role rules.
- Per turn, retrieval ranks the agent memory, shared general context, and assigned
  Brain modules. The runtime passes bounded, cited context to the agent instead
  of a whole vault dump.
- Agent memory uses the existing engram mechanism initially; the Brain adapter
  exposes it beside Markdown documents so the UI can show one coherent Cortex.

## User experience

- Replace the current reduced Brain route with the original application's
  behaviour: Brain/Sub-Brain navigation, file selection, document preview and
  editing, search, 2D graph, 3D graph, graph scopes, and contextual node actions.
- Rebuild UI pieces with Buzz components, semantic theme tokens, and the active
  ThemeProvider. Do not carry over fixed Big Brain CSS values.
- A mounted-module control shows which Brains compose the current view. It is the
  only operation needed to add or remove a temporary Sub-Brain context.
- Agent configuration exposes Brain assignments as an explicit picker of
  accessible modules.

## Delivery slices

1. Cortex domain adapter and imported personal Cortex parity.
2. Buzz-themed Big Brain UI port and compositional graph.
3. Scoped project/community/channel Brains through the relay.
4. Managed-agent assignment, retrieval, and memory integration.
5. Migration tooling, end-to-end tests, and release build.

## Constraints

- Keep the vendored facet-graph engine as the shared derivation engine.
- Follow Buzz's Tauri, TanStack Router, Biome, rem-only text, file-size, DCO,
  Rust error-handling, and Nostr-first conventions.
- Use TDD; no new production `unwrap` or `expect` in Rust.
- Do not build a parallel Supabase or Next.js knowledge service.
