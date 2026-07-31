import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { BrainViewSwitcher } from "./BrainViewSwitcher.tsx";

test("BrainViewSwitcher exposes document, scoped 2D, and 3D views", () => {
  const html = renderToStaticMarkup(
    React.createElement(BrainViewSwitcher, {
      mode: "graph",
      onChange() {},
    }),
  );

  assert.match(html, />Document</);
  assert.match(html, />Graph</);
  assert.match(html, />Brain</);
  assert.match(html, /aria-pressed="true"[^>]*>.*Graph/s);
});
