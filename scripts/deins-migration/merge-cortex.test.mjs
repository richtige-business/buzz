import assert from "node:assert/strict";
import test from "node:test";

import { mergeCandidate } from "./merge-cortex.mjs";

const bytes = (value) => Buffer.from(value, "utf8");

test("keeps the Big Brain candidate when only it changed from the base", async () => {
  const result = await mergeCandidate({
    primary: bytes("primary change\n"),
    base: bytes("common\n"),
    secondary: bytes("common\n"),
    markdown: true,
  });

  assert.equal(result.classification, "primary-only-change");
  assert.equal(result.content.toString("utf8"), "primary change\n");
});

test("uses the Agent Workspace candidate when only it changed from the base", async () => {
  const result = await mergeCandidate({
    primary: bytes("common\n"),
    base: bytes("common\n"),
    secondary: bytes("secondary change\n"),
    markdown: true,
  });

  assert.equal(result.classification, "secondary-only-change");
  assert.equal(result.content.toString("utf8"), "secondary change\n");
});

test("combines independent Markdown changes from both candidates", async () => {
  const result = await mergeCandidate({
    primary: bytes("# Document\nprimary opening\nmiddle\nclosing\n"),
    base: bytes("# Document\nopening\nmiddle\nclosing\n"),
    secondary: bytes("# Document\nopening\nmiddle\nsecondary closing\n"),
    markdown: true,
  });

  assert.equal(result.classification, "independent-additive-changes");
  assert.match(result.content.toString("utf8"), /primary opening/);
  assert.match(result.content.toString("utf8"), /secondary closing/);
});

test("blocks publication when both candidates change the same Markdown lines", async () => {
  const result = await mergeCandidate({
    primary: bytes("# Document\nprimary claim\n"),
    base: bytes("# Document\ncommon claim\n"),
    secondary: bytes("# Document\nsecondary claim\n"),
    markdown: true,
  });

  assert.equal(result.classification, "semantic-conflict");
  assert.equal(result.content, null);
  assert.match(result.conflict.toString("utf8"), /<<<<<<< current/);
  assert.match(result.conflict.toString("utf8"), /primary claim/);
  assert.match(result.conflict.toString("utf8"), /secondary claim/);
});

test("treats multiple conflict regions as a semantic conflict", async () => {
  const result = await mergeCandidate({
    primary: bytes("primary one\na\nb\nc\nd\ne\nprimary two\n"),
    base: bytes("common one\na\nb\nc\nd\ne\ncommon two\n"),
    secondary: bytes("secondary one\na\nb\nc\nd\ne\nsecondary two\n"),
    markdown: true,
  });

  assert.equal(result.classification, "semantic-conflict");
  assert.equal(result.content, null);
  assert.match(result.conflict.toString("utf8"), /primary one/);
  assert.match(result.conflict.toString("utf8"), /secondary two/);
});
