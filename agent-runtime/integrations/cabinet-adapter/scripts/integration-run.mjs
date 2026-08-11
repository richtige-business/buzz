#!/usr/bin/env node
/**
 * Integration proof for Task 3 (Adapter-Paket für Cabinet).
 *
 * Loads the BUILT adapter package exactly the way Cabinet's plugin-loader
 * would (`createAgentAdapter()` from dist/index.js) and drives two real
 * turns against the real dein agent core + a local Ollama model:
 *
 *   Turn 1: ctx.sessionId = null, ctx.sessionParams = null (matches
 *           Cabinet's documented turn-1 contract).
 *   Turn 2: ctx.sessionParams = sessionCodec.deserialize(codecBlob) from
 *           turn 1's result, proving cross-process session resume against
 *           the real core (a brand-new child process for turn 2 has to
 *           recover turn 1's conversation from disk).
 *
 * Does NOT touch the operator's real ~/.hermes: homeDir is pinned to a
 * scratch directory under this package, freshly configured every run.
 *
 * Usage: npm run integration   (run from integrations/cabinet-adapter/)
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(PKG_ROOT, "..", "..");
const HOME_DIR = path.join(PKG_ROOT, ".integration-home");
const PYTHON_BIN = path.join(REPO_ROOT, ".venv", "bin", "python");
const MODEL = "llama3.2:3b";

function log(msg) {
  console.error(`[integration-run] ${msg}`);
}

function checkOllamaReachable() {
  try {
    execFileSync("curl", ["-s", "-m", "3", "http://127.0.0.1:11434/v1/models"], {
      stdio: ["ignore", "ignore", "ignore"],
    });
  } catch {
    console.error(
      "ERROR: local Ollama endpoint http://127.0.0.1:11434 is not reachable. " +
        `Start Ollama and 'ollama pull ${MODEL}' before running this integration script.`
    );
    process.exit(1);
  }
}

function writeIsolatedConfig() {
  fs.rmSync(HOME_DIR, { recursive: true, force: true });
  fs.mkdirSync(HOME_DIR, { recursive: true });
  const configPath = path.join(HOME_DIR, "config.yaml");
  fs.writeFileSync(
    configPath,
    `# Written by integrations/cabinet-adapter/scripts/integration-run.mjs.
# Repo-local, gitignored scratch home — never touches the real ~/.hermes.
model:
  default: "${MODEL}"
  provider: "custom"
  base_url: "http://127.0.0.1:11434/v1"
  api_key: "ollama"
  max_tokens: 2048
`
  );
  log(`wrote isolated config: ${configPath}`);
}

function makeLogCollector(label) {
  const chunks = [];
  return {
    onLog: async (stream, chunk) => {
      chunks.push(chunk);
      process.stderr.write(`[${label}:${stream}] ${chunk}`);
    },
    text: () => chunks.join(""),
  };
}

async function main() {
  assert.ok(fs.existsSync(PYTHON_BIN), `expected venv python at ${PYTHON_BIN} — run scripts/smoke-headless.sh once first`);
  assert.ok(
    fs.existsSync(path.join(REPO_ROOT, "tui_gateway", "entry.py")),
    "expected tui_gateway/entry.py under REPO_ROOT — wrong REPO_ROOT resolution"
  );

  checkOllamaReachable();
  writeIsolatedConfig();

  const { createAgentAdapter } = await import(path.join(PKG_ROOT, "dist", "index.js"));
  const adapter = await createAgentAdapter();

  log(`adapter.type = ${adapter.type}`);
  log(`adapter.executionEngine = ${adapter.executionEngine}`);
  assert.equal(adapter.executionEngine, "structured_cli");
  assert.equal(typeof adapter.execute, "function");
  assert.equal(typeof adapter.sessionCodec?.serialize, "function");

  const adapterConfig = { repoRoot: REPO_ROOT, pythonBin: PYTHON_BIN, homeDir: HOME_DIR };

  // --- testEnvironment() ----------------------------------------------------
  const envCheck = await adapter.testEnvironment({ adapterType: adapter.type, adapterConfig });
  log(`testEnvironment() -> status=${envCheck.status}`);
  for (const check of envCheck.checks) {
    log(`  [${check.level}] ${check.code}: ${check.message}`);
  }
  assert.notEqual(envCheck.status, "fail", "testEnvironment() should not fail against a real, correctly configured environment");

  // --- Turn 1: fresh conversation -------------------------------------------
  log("--- TURN 1 (sessionId=null, sessionParams=null) ---");
  const turn1Logs = makeLogCollector("turn1");
  let turn1SpawnMeta = null;
  const turn1Result = await adapter.execute({
    runId: "integration-turn-1",
    adapterType: adapter.type,
    config: adapterConfig,
    prompt: "Reply with exactly the single word: PINEAPPLE",
    cwd: PKG_ROOT,
    timeoutMs: 120_000,
    sessionId: null,
    sessionParams: null,
    onLog: turn1Logs.onLog,
    onMeta: async (meta) => log(`onMeta: command=${meta.command} args=${JSON.stringify(meta.commandArgs)}`),
    onSpawn: async (meta) => {
      turn1SpawnMeta = meta;
      log(`onSpawn: pid=${meta.pid} pgid=${meta.processGroupId}`);
    },
  });

  log(`turn 1 result: ${JSON.stringify(turn1Result, null, 2)}`);
  assert.ok(turn1SpawnMeta, "onSpawn should have fired");
  assert.equal(turn1Result.exitCode, 0, `turn 1 should succeed: ${turn1Result.errorMessage}`);
  assert.ok(turn1Result.output && turn1Result.output.trim().length > 0, "turn 1 should produce non-empty output");
  assert.ok(turn1Result.sessionId, "turn 1 should hand back a raw sessionId");
  assert.ok(turn1Result.sessionParams?.resumeId, "turn 1 should hand back sessionParams for the codec");
  assert.ok(
    turn1Logs.text().length > 0 && turn1Logs.text().includes(turn1Result.output.slice(0, 5)),
    "ctx.onLog should have streamed the same text that ended up in the final output"
  );

  // Round-trip the resume handle through the real sessionCodec, exactly as
  // Cabinet's daemon does: serialize() at end of turn 1 -> persist as
  // codecBlob -> deserialize() at start of turn 2.
  const codecBlob = adapter.sessionCodec.serialize(turn1Result.sessionParams);
  assert.ok(codecBlob, "sessionCodec.serialize() should accept turn 1's sessionParams");
  const rehydratedParams = adapter.sessionCodec.deserialize(JSON.parse(JSON.stringify(codecBlob)));
  assert.deepEqual(rehydratedParams, turn1Result.sessionParams, "codec round trip should be lossless");
  const displayId = adapter.sessionCodec.getDisplayId?.(rehydratedParams);
  log(`sessionCodec round trip OK. displayId=${displayId}`);

  // --- Turn 2: resume, in a BRAND NEW child process -------------------------
  log("--- TURN 2 (resume via sessionCodec-deserialized sessionParams, new child process) ---");
  const turn2Logs = makeLogCollector("turn2");
  const turn2Result = await adapter.execute({
    runId: "integration-turn-2",
    adapterType: adapter.type,
    config: adapterConfig,
    prompt: "What was the exact single word you were told to reply with in my previous message? Answer with just that word.",
    cwd: PKG_ROOT,
    timeoutMs: 120_000,
    sessionId: turn1Result.sessionId,
    sessionParams: rehydratedParams,
    onLog: turn2Logs.onLog,
    onMeta: async () => {},
    onSpawn: async (meta) => log(`onSpawn: pid=${meta.pid} pgid=${meta.processGroupId}`),
  });

  log(`turn 2 result: ${JSON.stringify(turn2Result, null, 2)}`);
  assert.equal(turn2Result.exitCode, 0, `turn 2 should succeed: ${turn2Result.errorMessage}`);
  assert.ok(turn2Result.output && turn2Result.output.trim().length > 0, "turn 2 should produce non-empty output");
  assert.equal(
    turn2Result.sessionId,
    turn1Result.sessionId,
    "turn 2 must resume the SAME native session id turn 1 created (proves cross-process resume, not a fresh session)"
  );

  // --- Independent verification: inspect the core's own persisted history --
  // Turn 2's prompt asks llama3.2:3b to recall turn 1's word. A 3B local
  // model under a large agentic system prompt can fail at that recall task
  // even with correct history (small-model quality, not a resume bug). So
  // rather than trust the model's own answer as the resume proof, open a
  // THIRD independent client against the same isolated home and ask the
  // core directly (via session.resume's own transcript readout, without
  // submitting a prompt) whether all four turn-1+turn-2 messages are really
  // sitting in one continuous, persisted conversation.
  log("--- Verifying persisted transcript directly via a third independent client ---");
  const { GatewayClient } = await import(path.join(PKG_ROOT, "dist", "gateway-client.js"));
  const verifyClient = await GatewayClient.spawn({
    pythonBin: PYTHON_BIN,
    repoRoot: REPO_ROOT,
    homeDir: HOME_DIR,
    onStderr: () => {},
  });
  let transcriptCheckPassed = false;
  try {
    const verify = await verifyClient.request(
      "session.resume",
      { session_id: turn2Result.sessionId },
      15_000
    );
    const texts = (verify.messages || []).map((m) => m.text);
    log(`persisted transcript (${texts.length} messages): ${JSON.stringify(texts)}`);
    assert.equal(texts.length, 4, "expected exactly the 2 turn-1 + 2 turn-2 messages, no more, no less");
    assert.ok(texts[0].includes("PINEAPPLE"), "message 1 should be turn 1's prompt");
    assert.equal(texts[1].trim(), "PINEAPPLE", "message 2 should be turn 1's actual model answer");
    assert.ok(texts[2].includes("previous message"), "message 3 should be turn 2's prompt");
    transcriptCheckPassed = true;
  } finally {
    await verifyClient.dispose();
  }

  console.log("INTEGRATION OK");
  console.log(`Turn 1 model reply: ${turn1Result.output.trim()}`);
  console.log(`Turn 2 model reply: ${turn2Result.output.trim()}`);
  console.log(`Resumed native session id across processes: ${turn2Result.sessionId}`);
  console.log(`Persisted-transcript continuity verified independently: ${transcriptCheckPassed}`);
  if (!turn2Result.output.toUpperCase().includes("PINEAPPLE")) {
    console.log(
      "NOTE: turn 2's own model answer did not correctly recall 'PINEAPPLE' — this is a " +
        "small-local-model (llama3.2:3b) recall-quality limitation under a large agentic " +
        "system prompt, NOT a resume failure: the independent transcript check above proves " +
        "the full conversation (including the original PINEAPPLE exchange) really is present " +
        "in the resumed session on disk."
    );
  }
}

main().catch((err) => {
  console.error("INTEGRATION FAILED");
  console.error(err);
  process.exit(1);
});
