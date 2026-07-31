# Big Brain Exact Port Design

## Goal

Replace the current simplified Cortex screen in Buzz with a source-faithful port
of the complete Big Brain application. Buzz provides the runtime, local file
access, live updates, and theme; Big Brain provides the information architecture,
interaction model, and visual structure.

## Canonical Sources

- UI behaviour and structure: `/Users/lucrobuste/agent-workspace/src/bigbrain`.
- Current knowledge corpus and anatomical 3D asset:
  `/Users/lucrobuste/Desktop/big-brain/cortex` and
  `/Users/lucrobuste/Desktop/big-brain/assets/3d/Free_Brain.obj`.

`Desktop/big-brain` is newer, but it is a corpus and asset repository rather
than a frontend application. It must not replace the Big Brain UI source.

## Runtime Boundary

A Cortex-to-Wiki adapter will project live `CortexModule` source snapshots into
the original Big Brain document, folder, link, graph, and scope model. It keeps
stable file identities and maps writes back through Buzz's local source API.
The adapter does not copy the vault and does not derive a separate faceted graph.

## UI Port

The port includes the original top-level shell and all user-facing flows:

- Header search, editor/graph/brain view toggle, save state, and source settings.
- Big Brain sidebar with promoted Sub-Brains, expandable folders and files,
  scope hover, node highlighting, and source-faithful actions.
- Original 2D graph data pipeline, D3 layout, neuron nodes, dendrites, curved
  edges, search, preview, scopes, and graph interaction.
- Original anatomical 3D BrainView, including fibres, neuron geometry, hover,
  click, selected-node neighbourhood, and scope highlighting.
- Original document preview and edit flows: frontmatter properties, Markdown,
  wiki links, editor navigation, and vault writes.

No generic checkbox tree, faceted hub graph, ring layout, permanent filesystem
path header, substitute node visual, or placeholder interaction remains.

## Buzz Adaptations

The port uses Buzz semantic theme tokens for colours, typography, borders, and
surfaces so it follows Buzz light/dark themes. This is the only visual adaptation;
layout, component hierarchy, controls, and interactions remain source-faithful.

The local vault path moves into a source-settings affordance and is never shown
as the page title. The existing live watcher remains the single refresh path.

## Relay and Collaboration

The original collaboration and history panels depend on Next API routes that do
not exist in Buzz. They will be represented by a Buzz Relay adapter only when
the corresponding Relay APIs exist. The port must not expose fake collaboration
controls. All non-collaboration Big Brain behaviour is complete independently.

## Acceptance Criteria

1. Side-by-side visual inspection against the original validates each of the
   editor, graph, and 3D Brain views.
2. Hovering a Sub-Brain lights the same scope in 2D and 3D; selecting a document
   highlights its relations and opens the original-style preview.
3. Folder/sub-brain expansion, search, Markdown/wiki links, properties, edit,
   save, and live external file updates work against the newer `big-brain` corpus.
4. The Buzz header never displays the local filesystem path.
5. Tests cover adapter identity/link/scope semantics and rendering interaction
   contracts; typecheck, lint, build, and manual visual comparison pass.
