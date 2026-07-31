import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  BIG_BRAIN_MONACO_OPTIONS,
  BigBrainDocument,
  getBigBrainMonacoTheme,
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

test("property editing preserves hidden signature fields when serializing the document", () => {
  const content = `---
title: Alpha
created_by_name: Luc
last_change_actor_type: agent
priority: 3
---
# Alpha
`;
  const { properties } = parseBigBrainDocument(content);
  const visibleProperties = properties
    .filter(
      (property) =>
        property.key !== "created_by_name" &&
        property.key !== "last_change_actor_type",
    )
    .map((property) =>
      property.key === "priority" ? { ...property, value: 5 } : property,
    );

  const updated = updateBigBrainProperties(content, visibleProperties);

  assert.match(updated, /created_by_name: Luc/);
  assert.match(updated, /last_change_actor_type: agent/);
  assert.match(updated, /priority: 5/);
});

test("Monaco uses the matching Buzz light or dark editor theme", () => {
  assert.equal(getBigBrainMonacoTheme(false), "vs");
  assert.equal(getBigBrainMonacoTheme(true), "vs-dark");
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

test("BigBrainDocument renders original read and edit surfaces without intercepting wiki links", () => {
  const html = renderToStaticMarkup(
    React.createElement(BigBrainDocument, {
      file,
      corpus,
      vaultPath: "/vault",
      mode: "read",
      onModeChange() {},
      onBackToGraph() {},
      documentState: {
        baselineContent: file.content,
        diskContent: file.content,
        draftContent: file.content,
        dirty: false,
        conflict: null,
      },
      saving: false,
      onDraftChange() {},
      onSave() {},
      onUseDisk() {},
      onOverwrite() {},
    }),
  );

  assert.match(html, /Back to Graph/);
  assert.match(html, />Read</);
  assert.match(html, />Edit</);
  assert.match(html, />Properties</);
  assert.match(html, /title/);
  assert.doesNotMatch(html, /Go to: Beta Note/);
  assert.match(html, /\[\[Beta Note\|Beta\]\]/);
  assert.match(html, /Personal Cortex \/ notes\/alpha\.md/);
});

test("Big Brain edit mode uses the original Monaco behavior", () => {
  assert.deepEqual(BIG_BRAIN_MONACO_OPTIONS, {
    readOnly: false,
    minimap: { enabled: false },
    wordWrap: "on",
    fontSize: 14,
    automaticLayout: true,
    scrollBeyondLastLine: false,
    scrollbar: { vertical: "hidden", alwaysConsumeMouseWheel: false },
    lineNumbers: "off",
    renderLineHighlight: "none",
    padding: { top: 16, bottom: 16 },
  });
});

test("Big Brain renders explicit Use disk and Overwrite conflict controls", () => {
  const html = renderToStaticMarkup(
    React.createElement(BigBrainDocument, {
      file,
      corpus,
      vaultPath: "/vault",
      mode: "edit",
      documentState: {
        baselineContent: file.content,
        diskContent: "# Disk changed",
        draftContent: "# Local draft",
        dirty: true,
        conflict: {
          baselineContent: file.content,
          diskContent: "# Disk changed",
          draftContent: "# Local draft",
        },
      },
      saving: false,
      onModeChange() {},
      onDraftChange() {},
      onSave() {},
      onUseDisk() {},
      onOverwrite() {},
    }),
  );

  assert.match(html, /Conflict detected/);
  assert.match(html, />Use disk</);
  assert.match(html, />Overwrite</);
});

test("NodeEditorPanel accepts the projected Big Brain document flow", () => {
  const html = renderToStaticMarkup(
    React.createElement(NodeEditorPanel, {
      document: { file, corpus, vaultPath: "/vault" },
      mode: "edit",
      onModeChange() {},
      onClose() {},
      onWikiLinkPreview() {},
      documentState: {
        baselineContent: file.content,
        diskContent: file.content,
        draftContent: file.content,
        dirty: false,
        conflict: null,
      },
      saving: false,
      onDraftChange() {},
      onSave() {},
      onUseDisk() {},
      onOverwrite() {},
    }),
  );

  assert.match(html, /Markdown document body/);
  assert.match(html, />Properties</);
});
