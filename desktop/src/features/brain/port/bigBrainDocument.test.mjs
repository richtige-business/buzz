import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  BigBrainDocument,
  openBigBrainEditorFromPreview,
  parseBigBrainDocument,
  serializeBigBrainDocument,
  updateBigBrainProperties,
} from "./BigBrainDocument.tsx";
import { isEditableBigBrainFile, saveBigBrainFile } from "../lib/editCortex.ts";
import { NodeEditorPanel } from "../ui/NodeEditorPanel.tsx";

const originalContent = `---
title: Alpha
tags: [memory, cortex]
published: false
priority: 3
---
# Alpha

Keep [[Beta Note|Beta]] and [[Gamma#Details]].
`;

const file = {
  id: "file:personal-cortex:notes/alpha.md",
  name: "alpha.md",
  path: "notes/alpha.md",
  content: originalContent,
  body: "# Alpha\n\nKeep [[Beta Note|Beta]] and [[Gamma#Details]].\n",
  frontmatter: {
    title: "Alpha",
    tags: ["memory", "cortex"],
    published: false,
    priority: 3,
  },
  wikiLinks: [
    { target: "Beta Note", alias: "Beta" },
    { target: "Gamma", alias: null },
  ],
  moduleId: "personal-cortex",
  moduleTitle: "Personal Cortex",
  vaultId: "personal-cortex",
  folderId: "folder:personal-cortex:notes",
  source: "local",
  visibility: "private",
};

const beta = {
  ...file,
  id: "file:personal-cortex:notes/beta-note.md",
  name: "beta-note.md",
  path: "notes/beta-note.md",
  content: "# Beta",
  body: "# Beta",
  frontmatter: {},
  wikiLinks: [],
};

const corpus = {
  files: [file, beta],
  folders: [],
  rootFolderIds: [],
  nodes: [],
  edges: [],
  scopes: [],
};

test("frontmatter property edits retain typed values, body, and wiki links", () => {
  const parsed = parseBigBrainDocument(originalContent);
  const nextProperties = parsed.properties.map((property) =>
    property.key === "priority" ? { ...property, value: 5 } : property,
  );
  const updated = updateBigBrainProperties(originalContent, nextProperties);
  const reparsed = parseBigBrainDocument(updated);

  assert.equal(
    updated.includes("Keep [[Beta Note|Beta]] and [[Gamma#Details]]."),
    true,
  );
  assert.equal(reparsed.body, parsed.body);
  assert.deepEqual(
    reparsed.properties.find((property) => property.key === "priority"),
    { key: "priority", type: "number", value: 5 },
  );
  assert.equal(
    serializeBigBrainDocument(reparsed.properties, reparsed.body),
    updated,
  );
});

test("opening an editor from the graph records preview before editor navigation", () => {
  const events = [];
  openBigBrainEditorFromPreview(file.id, {
    preview(documentId) {
      events.push(`preview:${documentId}`);
    },
    openEditor(documentId) {
      events.push(`editor:${documentId}`);
    },
  });

  assert.deepEqual(events, [`preview:${file.id}`, `editor:${file.id}`]);
});

test("Buzz writes the projected file path and leaves refresh to the live source", async () => {
  const calls = [];
  await saveBigBrainFile("/vault", file, "next content", async (...args) => {
    calls.push(args);
  });

  assert.equal(isEditableBigBrainFile(file), true);
  assert.equal(
    isEditableBigBrainFile({ ...file, source: "relay", path: "relay/note.md" }),
    false,
  );
  assert.deepEqual(calls, [["/vault", "notes/alpha.md", "next content"]]);
});

test("BigBrainDocument renders original read, edit, properties, graph return and wiki-link surfaces", () => {
  const html = renderToStaticMarkup(
    React.createElement(BigBrainDocument, {
      file,
      corpus,
      vaultPath: "/vault",
      mode: "read",
      onModeChange() {},
      onBackToGraph() {},
      onWikiLinkPreview() {},
    }),
  );

  assert.match(html, /Back to Graph/);
  assert.match(html, />Read</);
  assert.match(html, />Edit</);
  assert.match(html, />Properties</);
  assert.match(html, /title/);
  assert.match(html, /Go to: Beta Note/);
  assert.match(html, /Personal Cortex \/ notes\/alpha\.md/);
});

test("NodeEditorPanel accepts the projected Big Brain document flow", () => {
  const html = renderToStaticMarkup(
    React.createElement(NodeEditorPanel, {
      document: { file, corpus, vaultPath: "/vault" },
      mode: "edit",
      onModeChange() {},
      onClose() {},
      onWikiLinkPreview() {},
    }),
  );

  assert.match(html, /Markdown document body/);
  assert.match(html, />Properties</);
});
