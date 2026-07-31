/**
 * The agent roster shown in the global agent bar.
 *
 * Tints are the canonical per-agent colours from the workspace design
 * reference (`workspace-pages-v5.html`). The conductor is always first and is
 * the default selection; selecting it restores the all-agent view in Spaces.
 */

export type WorkspaceAgent = {
  id: string;
  name: string;
  /** Galaxy-orb tint, CSS hex. */
  tone: string;
  online: boolean;
  conductor?: boolean;
};

export const WORKSPACE_AGENTS: readonly WorkspaceAgent[] = [
  {
    id: "conductor",
    name: "Personal Conductor",
    tone: "#9270b7",
    online: true,
    conductor: true,
  },
  { id: "research", name: "Research", tone: "#5d9eb5", online: true },
  { id: "ui-designer", name: "UI Designer", tone: "#b27692", online: true },
  { id: "builder", name: "Builder", tone: "#7aa276", online: true },
  { id: "analyst", name: "Analyst", tone: "#ba8c58", online: false },
];

export const CONDUCTOR_AGENT_ID = WORKSPACE_AGENTS[0].id;

export function findWorkspaceAgent(id: string): WorkspaceAgent | undefined {
  return WORKSPACE_AGENTS.find((agent) => agent.id === id);
}
