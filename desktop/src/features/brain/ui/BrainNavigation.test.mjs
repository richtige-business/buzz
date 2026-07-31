import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { projectCortexModules } from "../port/bigBrainProjection.ts";
import { BrainNavigation } from "./BrainNavigation.tsx";

const modules = [
  {
    id: "personal-cortex",
    title: "Cortex",
    parentId: null,
    source: "local",
    visibility: "private",
    files: [
      { path: "cortex/index.md", content: "# Cortex" },
      {
        path: "cortex/agents/agents-brain.md",
        content: "# Agents Brain",
      },
      {
        path: "cortex/agents/memory-keeper.md",
        content: "# Memory Keeper",
      },
    ],
  },
];

test("BrainNavigation is the Big Brain dropdown sidebar, never the mount checkbox tree", () => {
  const html = renderToStaticMarkup(
    React.createElement(BrainNavigation, {
      corpus: projectCortexModules(modules),
      selectedDocumentId: "file:personal-cortex:cortex/agents/memory-keeper.md",
      defaultExpandedIds: [
        "brain:root",
        "folder:personal-cortex:cortex/agents",
      ],
      onDocumentSelect() {},
      onScopeSelect() {},
      onHoverScope() {},
    }),
  );

  assert.match(html, /aria-label="Big Brain navigation"/);
  assert.match(html, />Big Brain</);
  assert.match(html, />Agents</);
  assert.match(html, />memory-keeper</);
  assert.match(html, /aria-current="page"/);
  assert.doesNotMatch(html, /type="checkbox"/);
  assert.doesNotMatch(html, /Mount|Unmount|composition/i);
});
