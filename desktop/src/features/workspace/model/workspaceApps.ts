import { Globe, PenTool, Terminal } from "lucide-react";
import type { LucideIcon } from "lucide-react";

/**
 * The apps pinned to the conversation app bar.
 *
 * Browser, Studio and Terminal are first-party surfaces and use Lucide glyphs.
 * The rest are connected third-party apps and render their real brand mark via
 * `BrandIcon`.
 */

export type WorkspaceApp = {
  id: string;
  /** Matches a `BrandIcon` entry when `icon` is absent. */
  name: string;
  icon?: LucideIcon;
  /** Placeholder address shown in the embedded browser chrome. */
  address: string;
};

export const WORKSPACE_APPS: readonly WorkspaceApp[] = [
  { id: "browser", name: "Browser", icon: Globe, address: "app.deins.local" },
  { id: "notion", name: "Notion", address: "notion.so" },
  { id: "canva", name: "Canva", address: "canva.com" },
  { id: "hubspot", name: "HubSpot", address: "app.hubspot.com" },
  { id: "salesforce", name: "Salesforce", address: "login.salesforce.com" },
  {
    id: "studio",
    name: "Studio",
    icon: PenTool,
    address: "studio.deins.local",
  },
  {
    id: "terminal",
    name: "Terminal",
    icon: Terminal,
    address: "terminal.deins.local",
  },
];

export function findWorkspaceApp(id: string): WorkspaceApp | undefined {
  return WORKSPACE_APPS.find((app) => app.id === id);
}
