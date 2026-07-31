import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { BrainNavigation } from "./BrainNavigation.tsx";

const modules = [
  {
    id: "personal",
    title: "Personal Brain",
    parentId: null,
    source: "local",
    visibility: "private",
    files: [
      {
        path: "notes/home.md",
        content: "---\ntags: [home]\n---\n# Home",
      },
    ],
  },
  {
    id: "research",
    title: "Research Sub-Brain",
    parentId: "personal",
    source: "relay",
    visibility: "shared",
    files: [
      {
        path: "research/alpha.md",
        content: "---\ntags: [alpha]\n---\n# Alpha",
      },
    ],
  },
];

test("BrainNavigation renders Brain/Sub-Brain hierarchy and selected document", () => {
  const html = renderToStaticMarkup(
    React.createElement(BrainNavigation, {
      modules,
      mountedIds: new Set(["personal", "research"]),
      selectedDocumentId: "research/alpha",
      onDocumentSelect() {},
      onModuleSelect() {},
      onMountToggle() {},
    }),
  );

  assert.match(html, /Personal Brain/);
  assert.match(html, /Research Sub-Brain/);
  assert.match(html, /data-depth="1"/);
  assert.match(html, /Alpha/);
  assert.match(html, /aria-current="page"/);
  assert.match(html, /aria-label="Unmount Research Sub-Brain"/);
});

test("BrainNavigation disables documents outside the active composition", () => {
  const html = renderToStaticMarkup(
    React.createElement(BrainNavigation, {
      modules,
      mountedIds: new Set(),
      selectedDocumentId: null,
      onDocumentSelect() {},
      onModuleSelect() {},
      onMountToggle() {},
    }),
  );

  assert.match(html, /title="Mount this Brain to open notes\/home\.md"/);
  assert.match(html, /disabled=""/);
});
