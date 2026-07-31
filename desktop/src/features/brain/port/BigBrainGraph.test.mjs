import assert from "node:assert/strict";
import test from "node:test";

import {
  buildBigBrainPreview,
  buildBigBrainFlowEdges,
  buildBigBrainFlowNodes,
  BIG_BRAIN_MARKDOWN_CLASS,
  getBigBrainNodeScopeId,
  resolveBigBrainFocus,
  resolveGraphWikiLink,
  searchBigBrainCorpus,
  wikiLinksToMarkdown,
} from "./BigBrainGraph.tsx";
import { computeBigBrainLayout } from "./bigBrainLayout.ts";
import { BIG_BRAIN_ROOT_NODE_ID } from "./bigBrainProjection.ts";

const vaultId = "personal-cortex";
const cortexVaultNodeId = `brain:vault:${vaultId}`;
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
        id: cortexVaultNodeId,
        title: "Cortex Brain",
        path: `brain://${vaultId}`,
        weight: 1,
        vaultId,
        moduleId: vaultId,
        subBrain: true,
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
        id: `brain-map:${BIG_BRAIN_ROOT_NODE_ID}->${cortexVaultNodeId}`,
        source: BIG_BRAIN_ROOT_NODE_ID,
        target: cortexVaultNodeId,
        kind: "brain-map",
      },
      {
        id: `brain-map:${cortexVaultNodeId}->${cortexId}`,
        source: cortexVaultNodeId,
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

test("pins Big Brain and the Cortex vault together and pins its Sub-Brain on the original first ring", () => {
  const layout = computeBigBrainLayout(corpus());
  assert.deepEqual(layout.nodes.get(BIG_BRAIN_ROOT_NODE_ID), {
    ...layout.nodes.get(BIG_BRAIN_ROOT_NODE_ID),
    x: 0,
    y: 0,
  });

  const cortexVault = layout.nodes.get(cortexVaultNodeId);
  const cortex = layout.nodes.get(cortexId);
  const agents = layout.nodes.get(agentsId);
  const projects = layout.nodes.get(projectsId);
  assert.ok(cortexVault && cortex && agents && projects);
  assert.deepEqual({ x: cortexVault.x, y: cortexVault.y }, { x: 0, y: 0 });
  assert.equal(Math.round(Math.hypot(cortex.x, cortex.y)), 620);
  assert.equal(
    Math.round(Math.hypot(agents.x - cortex.x, agents.y - cortex.y)),
    341,
  );
  assert.equal(
    Math.round(Math.hypot(projects.x - cortex.x, projects.y - cortex.y)),
    341,
  );
});

test("pins nested Sub-Brains around their parent with the original recursive radial placement", () => {
  const value = corpus();
  const nestedId = `subbrain:${vaultId}:cortex/agents/runtime`;
  const layout = computeBigBrainLayout({
    ...value,
    nodes: [
      ...value.nodes,
      {
        id: nestedId,
        title: "Runtime Brain",
        path: `brain://${vaultId}/cortex/agents/runtime`,
        weight: 1,
        vaultId,
        moduleId: vaultId,
        subBrain: true,
      },
    ],
    edges: [
      ...value.edges,
      {
        id: `brain-map:${agentsId}->${nestedId}`,
        source: agentsId,
        target: nestedId,
        kind: "brain-map",
      },
    ],
  });
  const agents = layout.nodes.get(agentsId);
  const nested = layout.nodes.get(nestedId);
  assert.ok(agents && nested);
  assert.equal(
    Math.round(Math.hypot(nested.x - agents.x, nested.y - agents.y)),
    240,
  );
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
  assert.equal(agentNode?.data.labelVisible, true);
  assert.equal(
    nodes.every((node) => node.data.labelVisible === true),
    true,
  );

  const edges = buildBigBrainFlowEdges(value, layout, focus);
  const synapse = edges.find(
    (edge) => edge.source === agentFileId && edge.target === projectFileId,
  );
  assert.equal(synapse?.type, "bigBrainWiki");
  assert.match(synapse?.data?.path ?? "", /^M.+Q.+$/);
  assert.equal(synapse?.data?.highlighted, true);
});

test("search highlights incident edges and dims only unrelated edges", () => {
  const value = corpus();
  const layout = computeBigBrainLayout(value);
  const edges = buildBigBrainFlowEdges(
    value,
    layout,
    resolveBigBrainFocus(value),
    {
      searchMatchIds: new Set([agentFileId]),
    },
  );
  const wikiEdge = edges.find(
    (edge) => edge.source === agentFileId && edge.target === projectFileId,
  );
  const unrelated = edges.find(
    (edge) => edge.source === projectsId && edge.target === projectFileId,
  );
  assert.equal(wikiEdge?.data?.searchMatch, true);
  assert.equal(wikiEdge?.data?.dimmed, false);
  assert.equal(unrelated?.data?.searchMatch, false);
  assert.equal(unrelated?.data?.dimmed, true);
});

test("maps graph hover nodes to projection scope ids shared with the sidebar", () => {
  const value = corpus();
  value.scopes.push(
    {
      id: `folder:${vaultId}:cortex/projects`,
      type: "folder",
      vaultId,
      moduleId: vaultId,
      folderPath: "cortex/projects",
      nodeIds: [projectFileId],
    },
    {
      id: `file:${agentFileId}`,
      type: "file",
      vaultId,
      moduleId: vaultId,
      folderPath: "cortex/agents",
      nodeIds: [agentFileId],
    },
  );
  assert.equal(
    getBigBrainNodeScopeId(value, agentsId),
    `folder:${vaultId}:cortex/agents`,
  );
  assert.equal(
    getBigBrainNodeScopeId(value, agentFileId),
    `file:${agentFileId}`,
  );
  assert.equal(getBigBrainNodeScopeId(value, BIG_BRAIN_ROOT_NODE_ID), null);
});

test("ports GraphPreviewPanel frontmatter, Markdown/GFM, and wiki navigation", () => {
  const value = corpus();
  value.files[0] = {
    ...value.files[0],
    content:
      "---\nstatus: active\ntags: [memory, agent]\nupdated_by_name: Bot\n---\n# Memory Keeper\n\n- [x] Ready\n\n[[buzz|Buzz project]]",
    body: "# Memory Keeper\n\n- [x] Ready\n\n[[buzz|Buzz project]]",
    frontmatter: {
      status: "active",
      tags: ["memory", "agent"],
      updated_by_name: "Bot",
    },
  };
  const preview = buildBigBrainPreview(value, agentFileId);
  assert.equal(preview?.kind, "document");
  assert.deepEqual(preview?.properties, [
    { key: "status", value: "active" },
    { key: "tags", value: "memory, agent" },
  ]);
  assert.match(preview?.markdown ?? "", /\[Buzz project\]\(wiki:buzz\)/);
  assert.equal(resolveGraphWikiLink("buzz", value.files), projectFileId);
  assert.equal(
    wikiLinksToMarkdown("See [[buzz#status|the project]]."),
    "See [the project](wiki:buzz).",
  );
});

test("Big Brain and Sub-Brain nodes resolve to their original panel equivalents", () => {
  const value = corpus();
  value.folders = [
    {
      id: `folder:${vaultId}:cortex/agents`,
      name: "agents",
      path: "cortex/agents",
      vaultId,
      parentId: `folder:${vaultId}:cortex`,
      fileIds: [agentFileId],
      folderIds: [],
      moduleIds: [vaultId],
      isSubBrain: true,
      anchorFileId: agentFileId,
    },
  ];
  const map = buildBigBrainPreview(value, BIG_BRAIN_ROOT_NODE_ID);
  assert.equal(map?.kind, "brain-map");
  assert.equal(map?.title, "Big Brain");
  assert.equal(
    map?.brains.some((brain) => brain.nodeId === cortexVaultNodeId),
    true,
  );

  const subBrain = buildBigBrainPreview(value, agentsId);
  assert.equal(subBrain?.kind, "sub-brain");
  assert.equal(subBrain?.title, "Agents Brain");
  assert.equal(subBrain?.homeFileId, agentFileId);
});

test("Big Brain map keeps the complete original navigation contract and home-file link semantics", () => {
  const value = corpus();
  value.files.unshift({
    id: `file:${vaultId}:personal-cortex-brain.md`,
    name: "personal-cortex-brain.md",
    path: "personal-cortex-brain.md",
    content: "# Personal Cortex Brain",
    body: "# Personal Cortex Brain",
    frontmatter: {},
    wikiLinks: [],
    moduleId: vaultId,
    moduleTitle: "Personal Cortex",
    vaultId,
    folderId: null,
    source: "local",
    visibility: "private",
  });
  const map = buildBigBrainPreview(value, BIG_BRAIN_ROOT_NODE_ID);
  assert.equal(map?.kind, "brain-map");
  assert.match(map?.markdown ?? "", /## Role In The System/);
  assert.match(map?.markdown ?? "", /## Knowledge Layers/);
  assert.match(map?.markdown ?? "", /### Cross-Brain Map/);
  assert.match(map?.markdown ?? "", /## Graph Rules/);
  assert.match(
    map?.markdown ?? "",
    /- Personal Cortex: \[\[personal-cortex-brain\]\]/,
  );
});

test("uses explicit Buzz theme-token Markdown styles instead of an unavailable prose plugin", () => {
  assert.doesNotMatch(BIG_BRAIN_MARKDOWN_CLASS, /\bprose\b/);
  for (const selector of [
    "[&_h1]",
    "[&_h2]",
    "[&_h3]",
    "[&_a]",
    "[&_code]",
    "[&_pre]",
    "[&_table]",
    "[&_th]",
    "[&_td]",
  ]) {
    const escapedSelector = selector
      .replaceAll("[", String.raw`\[`)
      .replaceAll("]", String.raw`\]`);
    assert.match(BIG_BRAIN_MARKDOWN_CLASS, new RegExp(escapedSelector));
  }
  assert.match(BIG_BRAIN_MARKDOWN_CLASS, /text-foreground/);
  assert.match(BIG_BRAIN_MARKDOWN_CLASS, /border-border/);
  assert.match(BIG_BRAIN_MARKDOWN_CLASS, /text-primary/);
});

test("search returns original-style snippets, match reasons, and graph neighbour counts", () => {
  const value = corpus();
  value.files[0] = {
    ...value.files[0],
    name: "memory-keeper.md",
    body: "# Memory Keeper\n\n## Runtime Notes\n\nThe keeper coordinates durable memory for Buzz agents.",
    content:
      "---\ntags: [memory, agent]\ntype: concept\n---\n# Memory Keeper\n\n## Runtime Notes\n\nThe keeper coordinates durable memory for Buzz agents.",
    frontmatter: { tags: ["memory", "agent"], type: "concept" },
  };
  const [result] = searchBigBrainCorpus(value, "keeper");
  assert.equal(result?.id, agentFileId);
  // `useWikiSearch` keeps the first highest-scoring heading chunk on a tie.
  assert.match(result?.snippet ?? "", /Memory Keeper: # Memory Keeper/i);
  assert.equal(result?.neighborCount, 1);
  assert.ok(result?.whyMatched.includes("title"));
  assert.ok(result?.whyMatched.includes("chunk"));
});
