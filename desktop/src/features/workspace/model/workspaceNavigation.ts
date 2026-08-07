import {
  Brain,
  Blocks,
  Bot,
  FolderKanban,
  LayoutDashboard,
  Library,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/**
 * The shared resource routes.
 *
 * Home and Spaces expose the same five destinations — they are one system seen
 * through a scope lens, not duplicated products. Only the Dashboard differs:
 * Home's is the personal command centre, Spaces' is the multi-agent one.
 *
 * "Automations" is the product area (Buzz Workflows); scheduled runs are a
 * view inside it, never a second page.
 */

export type WorkspaceNavItem = {
  label: string;
  icon: LucideIcon;
  to: string;
  testId: string;
  /**
   * Buzz preview flag this destination belongs to. The entry is hidden while
   * the flag is off, so it never points at a page that only tells the user the
   * feature is disabled.
   */
  feature?: string;
};

export const WORKSPACE_RESOURCE_NAV: readonly WorkspaceNavItem[] = [
  {
    label: "Library",
    icon: Library,
    to: "/library",
    testId: "workspace-nav-library",
  },
  {
    // Reuses Buzz's existing ids so the current e2e suites keep working: these
    // destinations moved within the sidebar, they were not removed.
    label: "Projects",
    icon: FolderKanban,
    to: "/projects",
    testId: "open-projects-view",
    feature: "projects",
  },
  {
    // Points at Buzz's real Workflows feature (kind 30620) rather than a
    // second page: Tasks is the user-facing name for it, and scheduled runs
    // are a view inside it. A separate "Scheduled" page would be exactly the
    // duplicate the workspace design rules out.
    label: "Tasks",
    icon: Zap,
    to: "/workflows",
    testId: "open-workflows-view",
    feature: "workflows",
  },
  {
    label: "Capabilities",
    icon: Blocks,
    to: "/plugins",
    testId: "workspace-nav-plugins",
  },
];

export const WORKSPACE_DASHBOARD_NAV: WorkspaceNavItem = {
  label: "Dashboard",
  icon: LayoutDashboard,
  to: "/",
  testId: "workspace-nav-dashboard",
};

/**
 * The Brain is a resource, not a scope: Home shows the personal Cortex, Spaces
 * shows the selected Space's brain. Pinned first because durable knowledge is
 * the workspace's subject, not one destination among five.
 */
export const WORKSPACE_BRAIN_NAV: WorkspaceNavItem = {
  label: "Brain",
  icon: Brain,
  to: "/brain",
  testId: "workspace-nav-brain",
};

/**
 * Agents moved out of the header icon row: it is backed by a real folder
 * (`cortex/agents/`), which is what earns a place in the vault navigation.
 * Keeps the id Buzz's suites already use — the destination moved, not the
 * behaviour.
 */
export const WORKSPACE_AGENTS_NAV: WorkspaceNavItem = {
  label: "Agents",
  icon: Bot,
  to: "/agents",
  testId: "open-agents-view",
};
