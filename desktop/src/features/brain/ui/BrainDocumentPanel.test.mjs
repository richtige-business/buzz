import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  BigBrainDocument,
  BrainDocumentPanel,
  extractWikiLinks,
} from "./BrainDocumentPanel.tsx";

const nodes = [
  {
    id: "notes/alpha",
    kind: "knowledge",
    title: "Alpha",
    body: "## Overview\n\nSee [[Beta Note|Beta]] and [[Missing]].",
    facets: [],
  },
  {
    id: "notes/beta-note",
    kind: "knowledge",
    title: "Beta Note",
    body: "A linked note.",
    facets: [],
  },
];

test("extractWikiLinks resolves safe local targets without synthetic URLs", () => {
  assert.deepEqual(extractWikiLinks(nodes[0].body, nodes), [
    { label: "Beta", target: "Beta Note", nodeId: "notes/beta-note" },
    { label: "Missing", target: "Missing", nodeId: null },
  ]);
});

test("BrainDocumentPanel renders document content and contextual node actions", () => {
  const html = renderToStaticMarkup(
    React.createElement(BrainDocumentPanel, {
      node: nodes[0],
      nodes,
      editable: true,
      onEdit() {},
      onFocus() {},
      onWikiLinkSelect() {},
      renderMarkdown(content) {
        return React.createElement("article", { "data-markdown": "" }, content);
      },
    }),
  );

  assert.match(html, /data-markdown=""/);
  assert.match(html, /Overview/);
  assert.match(html, />Edit</);
  assert.match(html, />Focus in graph</);
  assert.match(html, /Go to Beta Note/);
  assert.match(html, /Unresolved link: Missing/);
});

test("the compatibility panel exposes the source-faithful Big Brain document", () => {
  assert.equal(typeof BigBrainDocument, "function");
});
