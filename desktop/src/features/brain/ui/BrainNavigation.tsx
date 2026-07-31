/**
 * Compatibility export for callers that still use the route-level name.
 * The former module mount/checkbox tree has been replaced by the original
 * expandable Big Brain navigation model.
 */
export {
  BigBrainSidebar as BrainNavigation,
  buildBigBrainSidebarModel,
} from "../port/BigBrainSidebar";
export type { BigBrainSidebarProps as BrainNavigationProps } from "../port/BigBrainSidebar";
