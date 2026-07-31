import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { BrainGraphPreview } from "./BrainGraphPreview.tsx";

const node = {
  id: "notes/alpha",
  kind: "knowledge",
  title: "Alpha",
  body: "Rendered graph document",
  facets: [],
};

test("BrainGraphPreview turns a selected graph node into a rendered document", () => {
  const html = renderToStaticMarkup(
    React.createElement(BrainGraphPreview, {
      node,
      nodes: [node],
      editable: true,
      onClose() {},
      onEdit() {},
      onOpenDocument() {},
      onWikiLinkSelect() {},
      renderMarkdown(content) {
        return React.createElement("article", { "data-preview": "" }, content);
      },
    }),
  );

  assert.match(html, /data-preview=""/);
  assert.match(html, /Rendered graph document/);
  assert.match(html, />Open document</);
});
