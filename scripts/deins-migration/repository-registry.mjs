import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const records = [
  ["repo-agentforge-onboarding", "AgentForge onboarding", "/Users/lucrobuste/Code", "agentforge-onboarding", "active"],
  ["repo-agents-connect", "Agents Connect", "/Users/lucrobuste/Code", "agents-connect", "active"],
  ["repo-awp-connect-frontend-move", "AWP Connect frontend move", "/Users/lucrobuste/Code", "awp-connect-frontend-move", "active"],
  ["repo-awp-connect-registry-trust", "AWP Connect registry trust", "/Users/lucrobuste/Code", "awp-connect-registry-trust", "active"],
  ["repo-awp-connect", "AWP Connect", "/Users/lucrobuste/Code", "awp-connect", "active"],
  ["repo-awp-connect-managed-mcp-deployment", "AWP Connect managed MCP deployment", "/Users/lucrobuste/Code", "awp-connect-managed-mcp-deployment", "active"],
  ["repo-bewerbungsagent", "Bewerbungsagent", "/Users/lucrobuste/Code", "bewerbungsagent", "active"],
  ["repo-big-brain-db", "Big Brain DB", "/Users/lucrobuste/Code", "big-brain-db", "active"],
  ["repo-bonafide-pitch", "Bonafide Pitch", "/Users/lucrobuste/Code", "bonafide-pitch", "active"],
  ["repo-connect-crm", "Connect CRM", "/Users/lucrobuste/Code", "connect-crm", "active"],
  ["repo-council-of-the-eldest", "Council of the Eldest", "/Users/lucrobuste/Code", "council-of-the-eldest", "active"],
  ["repo-hmrl-deck", "HMRL deck", "/Users/lucrobuste/Code", "hmrl-deck", "active"],
  ["repo-leadgen", "Leadgen", "/Users/lucrobuste/Code", "leadgen", "active"],
  ["repo-private-inference-gpu-clusters", "Private inference GPU clusters", "/Users/lucrobuste/Code", "private-inference-network/gpu-clusters", "active"],
  ["repo-yt-to-skill", "YouTube to Skill", "/Users/lucrobuste/Code", "yt-to-skill", "active"],
  ["repo-website", "Website", "/Users/lucrobuste/Code", "website", "active"],
  ["repo-buzz-runtime", "Deins runtime (Buzz)", "/Users/lucrobuste/Desktop/Deins", "runtime", "active"],
  ["repo-agent-workspace-legacy", "Agent Workspace legacy", "/Users/lucrobuste/Code", "legacy/agent-workspace", "legacy", "reference-only"],
].map(([id, name, codeRoot, relativePath, status, usage]) => ({
  id,
  name,
  codeRoot,
  relativePath,
  status,
  usage,
  remote: null,
}));

export function validateRecords(input) {
  const ids = new Set();
  for (const record of input) {
    if (ids.has(record.id)) throw new Error(`duplicate repository id: ${record.id}`);
    ids.add(record.id);
    if (path.isAbsolute(record.relativePath)) {
      throw new Error(`relative_path must be relative: ${record.id}`);
    }
    if (
      !record.relativePath ||
      record.relativePath.split(/[\\/]/).includes("..")
    ) {
      throw new Error(`unsafe relative_path: ${record.id}`);
    }
    const resolved = path.resolve(record.codeRoot, record.relativePath);
    if (!resolved.startsWith(`${path.resolve(record.codeRoot)}${path.sep}`)) {
      throw new Error(`relative_path escapes code_root: ${record.id}`);
    }
  }
  return input;
}

function renderRecord(record) {
  const usage = record.usage ? `usage: ${record.usage}\n` : "";
  return `---
type: repository
id: ${record.id}
status: ${record.status}
${usage}code_root: ${record.codeRoot}
relative_path: ${record.relativePath}
remote: null
brain: "[[../products-brain]]"
---

# ${record.name}

Physical repository path: \`${record.codeRoot}/${record.relativePath}\`.
`;
}

export async function writeRegistry(outputDirectory, input = records) {
  validateRecords(input);
  await mkdir(outputDirectory, { recursive: false });
  const links = [];
  for (const record of input) {
    const slug = record.id.replace(/^repo-/, "");
    await writeFile(path.join(outputDirectory, `${slug}.md`), renderRecord(record), {
      flag: "wx",
    });
    links.push(`- [[${slug}]] — ${record.name}`);
  }
  await writeFile(
    path.join(outputDirectory, "index.md"),
    `---\ntype: index\nid: repository-registry\n---\n\n# Repository registry\n\nCanonical index of physical code working trees. Knowledge remains in the Cortex; these records point to code without duplicating it.\n\n${links.join("\n")}\n`,
    { flag: "wx" },
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [outputDirectory] = process.argv.slice(2);
  if (!outputDirectory) throw new Error("usage: repository-registry.mjs <output-directory>");
  await writeRegistry(outputDirectory);
  process.stdout.write(`${records.length} repository records created\n`);
}
