import type { AgentOrbIdentity } from "@/features/agents/ui/AgentOrb";

/**
 * Content fixtures for the workspace resource pages, taken verbatim from the
 * design reference (`workspace-pages-v5.html`).
 *
 * These surfaces are UI-complete but not yet bound to relay data: Library maps
 * onto Blossom media, Automations onto Buzz Workflows (kind 30620) and Plugins
 * onto the connector registry. Keeping the fixtures in one module makes that
 * substitution a single change per page.
 */

export type LibraryEntry = {
  name: string;
  kind: "document" | "image" | "data";
  modified: string;
  size: string;
  /**
   * Which agents draw on this file as context.
   *
   * The Library is not a filing cabinet — it is what the agents know. Every
   * reference in the scan lists name/modified/size and stops there, which
   * answers "where is it" on a screen whose real question is "who reads it".
   * Presence is the answer, and it is the one column a file browser cannot
   * have.
   */
  readers: readonly AgentOrbIdentity[];
};

export const LIBRARY_ENTRIES: readonly LibraryEntry[] = [
  {
    name: "workspace-interaction-system.md",
    readers: ["emerald", "azure"],
    kind: "document",
    modified: "Today, 14:31",
    size: "18 KB",
  },
  {
    name: "canvas-flow.png",
    readers: ["azure"],
    kind: "image",
    modified: "Today, 14:18",
    size: "2.4 MB",
  },
  {
    name: "marketplace-research.pdf",
    readers: ["rose", "solar", "iris"],
    kind: "document",
    modified: "Yesterday",
    size: "1.8 MB",
  },
  {
    name: "agent-comparison.csv",
    readers: ["solar"],
    kind: "data",
    modified: "29 July",
    size: "42 KB",
  },
];

export type AutomationEntry = {
  title: string;
  detail: string;
  when: string;
  status: string;
};

export const AUTOMATION_ENTRIES: readonly AutomationEntry[] = [
  {
    title: "Daily workspace briefing",
    detail: "Personal Conductor · summarize active projects and approvals",
    when: "Tomorrow · 08:00",
    status: "Active",
  },
  {
    title: "Agent marketplace scan",
    detail: "Research Agent · find new verified productivity agents",
    when: "Monday · 09:30",
    status: "Active",
  },
  {
    title: "Weekly Cortex reflux",
    detail: "Conductor · review and promote durable knowledge",
    when: "Friday · 18:00",
    status: "Active",
  },
];

export type PluginEntry = {
  name: string;
  description: string;
  capabilities: readonly string[];
};

export const PLUGIN_ENTRIES: readonly PluginEntry[] = [
  {
    name: "Slack",
    description: "Search conversations and coordinate with your teams.",
    capabilities: ["Search", "Actions"],
  },
  {
    name: "Google Drive",
    description: "Find files and use documents as workspace context.",
    capabilities: ["Search", "Sync"],
  },
  {
    name: "GitHub",
    description: "Explore repositories, issues and pull requests.",
    capabilities: ["Search", "Actions"],
  },
  {
    name: "Notion",
    description: "Bring knowledge and project notes into your work.",
    capabilities: ["Search", "Sync"],
  },
];

export type MarketplaceEntry = {
  name: string;
  description: string;
};

export const MARKETPLACE_ENTRIES: readonly MarketplaceEntry[] = [
  {
    name: "Deep Research Agent",
    description: "Multi-source web research with cited reports.",
  },
  {
    name: "Figma",
    description: "Inspect design files and turn frames into context.",
  },
  {
    name: "Calendar Planner",
    description: "Prepare meetings and propose focus blocks.",
  },
];

export type RecentChat = {
  id: string;
  title: string;
};

export const RECENT_CHATS: readonly RecentChat[] = [
  { id: "launch-workspace", title: "Launch workspace architecture" },
  { id: "terminal-ui", title: "Terminal UI design" },
  { id: "marketplace-research", title: "Agent marketplace research" },
];

export type CouncilEntry = {
  id: string;
  name: string;
  unread?: number;
  detail?: string;
};

export const COUNCIL_ENTRIES: readonly CouncilEntry[] = [
  { id: "product-strategy", name: "Product Strategy", unread: 3 },
  { id: "research-council", name: "Research Council", detail: "5 agents" },
];
