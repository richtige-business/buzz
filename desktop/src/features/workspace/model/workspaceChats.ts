/**
 * Personal agent conversations — the Home-scope chats reached from "Recent
 * chats" and from the dashboard composer.
 *
 * Content mirrors the terminal node-view design bundle
 * (`design/terminal-nocturne`). These are fixtures: the surface is UI-complete
 * and the next step is binding it to relay run/activity events.
 */

export type ChatToolCall =
  | {
      kind: "search";
      title: string;
      meta: string;
      duration: string;
      sources: readonly string[];
      extraSources?: number;
    }
  | {
      kind: "edit";
      title: string;
      added: number;
      removed: number;
      diff: readonly { sign: "+" | "-"; code: string }[];
    }
  | { kind: "document"; title: string; meta: string };

export type ChatTurn =
  | { role: "user"; text: string }
  | {
      role: "agent";
      /** Rendered blocks, in order, between the paragraphs. */
      blocks: readonly (ChatToolCall | { kind: "text"; text: string })[];
    };

export type WorkspaceChat = {
  id: string;
  title: string;
  /** Agent id from `workspaceAgents`. */
  agentId: string;
  status: string;
  turns: readonly ChatTurn[];
};

export const WORKSPACE_CHATS: readonly WorkspaceChat[] = [
  {
    id: "launch-workspace",
    title: "Launch workspace architecture",
    agentId: "research",
    status: "working · step 3 of 5 · research",
    turns: [
      {
        role: "user",
        text: "Compare our three competitors' pricing pages — what does that mean for our own pricing?",
      },
      {
        role: "agent",
        blocks: [
          {
            kind: "search",
            title: "Searched the web",
            meta: "5 sources",
            duration: "1.8s",
            sources: [
              "notion.so/pricing",
              "linear.app/pricing",
              "figma.com/pricing",
            ],
            extraSources: 2,
          },
          {
            kind: "text",
            text: "All three use three tiers with a free entry point. The real lever is not the price but the anchor: the middle tier is marked as the visual default and sits between €12 and €16 per seat everywhere.",
          },
          {
            kind: "edit",
            title: "pricing-table.tsx edited",
            added: 3,
            removed: 1,
            diff: [
              { sign: "-", code: '<Tier name="Team" price={9} />' },
              { sign: "+", code: '<Tier name="Team" price={14} highlight />' },
              { sign: "+", code: "<Badge>Most popular</Badge>" },
            ],
          },
          {
            kind: "text",
            text: "For us that means the middle tier should sit at €14 — I am still checking how the three of them cap their free tier.",
          },
        ],
      },
    ],
  },
  {
    id: "terminal-ui",
    title: "Terminal UI design",
    agentId: "ui-designer",
    status: "working · step 2 of 4 · design",
    turns: [
      {
        role: "user",
        text: "Take the terminal node-view and map it onto the workspace shell.",
      },
      {
        role: "agent",
        blocks: [
          {
            kind: "document",
            title: "Document created",
            meta: "workspace-interaction-system.md",
          },
          {
            kind: "text",
            text: "The floating identity, the window chrome and the detached chat bar all carry over. The chat history stays unboxed so the agent's voice reads as the surface itself rather than as a card.",
          },
        ],
      },
    ],
  },
  {
    id: "marketplace-research",
    title: "Agent marketplace research",
    agentId: "analyst",
    status: "idle · last run 2h ago",
    turns: [
      {
        role: "user",
        text: "Which verified agents are worth installing for a small team?",
      },
      {
        role: "agent",
        blocks: [
          {
            kind: "search",
            title: "Searched the marketplace",
            meta: "18 listings",
            duration: "2.4s",
            sources: ["deep-research", "calendar-planner", "figma"],
            extraSources: 15,
          },
          {
            kind: "text",
            text: "Three cover most of the ground: research with citations, calendar preparation, and design-file inspection. The rest overlap heavily with what the conductor already delegates.",
          },
        ],
      },
    ],
  },
];

export function findWorkspaceChat(id: string): WorkspaceChat | undefined {
  return WORKSPACE_CHATS.find((chat) => chat.id === id);
}

/**
 * A conversation opened straight from a composer: the typed prompt becomes the
 * opening message and the conductor acknowledges it.
 *
 * Mock reply for now — the real one arrives with the run/activity binding.
 */
/**
 * A conversation started from a dashboard composer. Takes every prompt sent so
 * far, not just the opening one: the composer stays mounted below the panel, so
 * the draft has to grow with each send rather than being rebuilt from one line.
 */
export function buildDraftChat(
  id: string,
  prompts: readonly string[],
): WorkspaceChat {
  const opening = prompts[0] ?? "";
  const turns: ChatTurn[] = [];

  for (const prompt of prompts) {
    turns.push({ role: "user", text: prompt });
    turns.push({
      role: "agent",
      blocks: [
        {
          kind: "text",
          text: "Working on it — I am pulling the context together and will delegate what the specialists should pick up.",
        },
      ],
    });
  }

  return {
    id,
    title: opening.length > 48 ? `${opening.slice(0, 48)}…` : opening,
    agentId: "conductor",
    status: "working",
    turns,
  };
}
