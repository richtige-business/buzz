import assert from "node:assert/strict";
import test from "node:test";

import {
  buildBigBrainFlowEdges,
  buildBigBrainFlowNodes,
  resolveBigBrainFocus,
  searchBigBrainCorpus,
} from "./BigBrainGraph.tsx";
import { computeBigBrainLayout } from "./bigBrainLayout.ts";
import { BIG_BRAIN_ROOT_NODE_ID } from "./bigBrainProjection.ts";

const vaultId = "personal-cortex";
const cortexId = `subbrain:${vaultId}:cortex`;
const agentsId = `subbrain:${vaultId}:cortex/agents`;
const projectsId = `subbrain:${vaultId}:cortex/projects`;
const agentFileId = `file:${vaultId}:cortex/agents/memory-keeper.md`;
const projectFileId = `file:${vaultId}:cortex/projects/buzz.md`;

function corpus() {
  return {
    files: [
      {
        id: agentFileId,
        name: "memory-keeper.md",
        path: "cortex/agents/memory-keeper.md",
        content: "# Memory Keeper\n\n[[buzz]]",
        body: "# Memory Keeper\n\n[[buzz]]",
        frontmatter: {},
        wikiLinks: [{ target: "buzz", alias: null }],
        moduleId: vaultId,
        moduleTitle: "Personal Cortex",
        vaultId,
        folderId: `folder:${vaultId}:cortex/agents`,
        source: "local",
        visibility: "private",
      },
      {
        id: projectFileId,
        name: "buzz.md",
        path: "cortex/projects/buzz.md",
        content: "# Buzz",
        body: "# Buzz",
        frontmatter: {},
        wikiLinks: [],
        moduleId: vaultId,
        moduleTitle: "Personal Cortex",
        vaultId,
        folderId: `folder:${vaultId}:cortex/projects`,
        source: "local",
        visibility: "private",
      },
    ],
    folders: [],
    rootFolderIds: [],
    nodes: [
      {
        id: BIG_BRAIN_ROOT_NODE_ID,
        title: "Big Brain",
        path: "brain://root",
        weight: 1,
        vaultId: null,
        moduleId: null,
        brain: true,
      },
      {
        id: cortexId,
        title: "Cortex",
        path: `brain://${vaultId}/cortex`,
        weight: 1,
        vaultId,
        moduleId: vaultId,
        subBrain: true,
      },
      {
        id: agentsId,
        title: "Agents Brain",
        path: `brain://${vaultId}/cortex/agents`,
        weight: 2,
        vaultId,
        moduleId: vaultId,
        subBrain: true,
      },
      {
        id: projectsId,
        title: "Projects Brain",
        path: `brain://${vaultId}/cortex/projects`,
        weight: 2,
        vaultId,
        moduleId: vaultId,
        subBrain: true,
      },
      {
        id: agentFileId,
        title: "memory-keeper",
        path: "cortex/agents/memory-keeper.md",
        weight: 2,
        vaultId,
        moduleId: vaultId,
      },
      {
        id: projectFileId,
        title: "buzz",
        path: "cortex/projects/buzz.md",
        weight: 2,
        vaultId,
        moduleId: vaultId,
      },
    ],
    edges: [
      {
        id: `brain-map:${BIG_BRAIN_ROOT_NODE_ID}->${cortexId}`,
        source: BIG_BRAIN_ROOT_NODE_ID,
        target: cortexId,
        kind: "brain-map",
      },
      {
        id: `brain-map:${cortexId}->${agentsId}`,
        source: cortexId,
        target: agentsId,
        kind: "brain-map",
      },
      {
        id: `brain-map:${cortexId}->${projectsId}`,
        source: cortexId,
        target: projectsId,
        kind: "brain-map",
      },
      {
        id: `brain-anchor:${agentsId}->${agentFileId}`,
        source: agentsId,
        target: agentFileId,
        kind: "brain-map",
        brainAnchor: true,
      },
      {
        id: `brain-anchor:${projectsId}->${projectFileId}`,
        source: projectsId,
        target: projectFileId,
        kind: "brain-map",
        brainAnchor: true,
      },
      {
        id: `wiki:${agentFileId}->${projectFileId}`,
        source: agentFileId,
        target: projectFileId,
        kind: "wiki",
      },
    ],
    scopes: [
      {
        id: `folder:${vaultId}:cortex/agents`,
        type: "folder",
        vaultId,
        moduleId: vaultId,
        folderPath: "cortex/agents",
        nodeIds: [agentFileId],
      },
    ],
  };
}

test("fixes Big Brain at the origin and clusters nested Sub-Brains around their parent", () => {
  const layout = computeBigBrainLayout(corpus());
  assert.deepEqual(layout.nodes.get(BIG_BRAIN_ROOT_NODE_ID), {
    ...layout.nodes.get(BIG_BRAIN_ROOT_NODE_ID),
    x: 0,
    y: 0,
  });

  const cortex = layout.nodes.get(cortexId);
  const agents = layout.nodes.get(agentsId);
  const projects = layout.nodes.get(projectsId);
  assert.ok(cortex && agents && projects);
  const distance = (left, right) =>
    Math.hypot(left.x - right.x, left.y - right.y);
  const root = layout.nodes.get(BIG_BRAIN_ROOT_NODE_ID);
  assert.ok(root);
  assert.ok(
    distance(agents, cortex) < distance(agents, root),
    JSON.stringify({ root, cortex, agents, projects }),
  );
  assert.ok(
    distance(projects, cortex) < distance(projects, root),
    JSON.stringify({ root, cortex, agents, projects }),
  );
});

test("uses an organic hierarchy instead of a concentric ring", () => {
  const value = corpus();
  const extraNodes = ["archive", "research"].map((name) => ({
    id: `subbrain:${vaultId}:${name}`,
    title: `${name} Brain`,
    path: `brain://${vaultId}/${name}`,
    weight: 1,
    vaultId,
    moduleId: vaultId,
    subBrain: true,
  }));
  const extraEdges = extraNodes.map((node) => ({
    id: `brain-map:${BIG_BRAIN_ROOT_NODE_ID}->${node.id}`,
    source: BIG_BRAIN_ROOT_NODE_ID,
    target: node.id,
    kind: "brain-map",
  }));
  const layout = computeBigBrainLayout({
    ...value,
    nodes: [...value.nodes, ...extraNodes],
    edges: [...value.edges, ...extraEdges],
  });
  const rootChildren = [cortexId, ...extraNodes.map((node) => node.id)];
  const radii = rootChildren.map((id) => {
    const node = layout.nodes.get(id);
    assert.ok(node);
    return Math.round(Math.hypot(node.x, node.y));
  });
  assert.ok(new Set(radii).size > 1);
});

test("scope focus retains its Sub-Brain and dims unrelated nodes", () => {
  const focus = resolveBigBrainFocus(corpus(), {
    hoverScopeId: `folder:${vaultId}:cortex/agents`,
  });
  assert.equal(focus.focusedIds.has(agentFileId), true);
  assert.equal(focus.focusedIds.has(agentsId), true);
  assert.equal(focus.dimmedIds.has(projectFileId), true);
  assert.equal(focus.dimmedIds.has(projectsId), true);
});

test("node hover highlights direct relations and graph presentation stays neuronal", () => {
  const value = corpus();
  const layout = computeBigBrainLayout(value);
  const focus = resolveBigBrainFocus(value, { hoveredNodeId: agentFileId });
  assert.deepEqual(
    focus.focusedIds,
    new Set([agentFileId, agentsId, projectFileId]),
  );

  const nodes = buildBigBrainFlowNodes(value, layout, focus);
  const agentNode = nodes.find((node) => node.id === agentFileId);
  assert.equal(agentNode?.type, "bigBrainWiki");
  assert.equal(agentNode?.data.showDendrites, true);
  assert.equal(agentNode?.data.dimmed, false);

  const edges = buildBigBrainFlowEdges(value, layout, focus);
  const synapse = edges.find(
    (edge) => edge.source === agentFileId && edge.target === projectFileId,
  );
  assert.equal(synapse?.type, "bigBrainWiki");
  assert.match(synapse?.data?.path ?? "", /^M.+Q.+$/);
  assert.equal(synapse?.data?.highlighted, true);
});

test("search matches titles, paths, and content for preview selection", () => {
  assert.deepEqual(
    searchBigBrainCorpus(corpus(), "keeper").map((result) => result.id),
    [agentFileId],
  );
  assert.deepEqual(
    searchBigBrainCorpus(corpus(), "projects").map((result) => result.id),
    [projectFileId],
  );
});
