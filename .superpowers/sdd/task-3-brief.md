## Task 3: Buzz-themed Big Brain parity

**Files:**
- Create focused navigation, document, search, graph-preview, and view-switcher components under `desktop/src/features/brain/ui/`
- Modify: `desktop/src/features/brain/ui/BrainScreen.tsx`
- Modify: `desktop/src/features/brain/ui/BrainGraphFlow.tsx`
- Reuse behavior from: `/Users/lucrobuste/agent-workspace/src/bigbrain/BigBrainApp.tsx`
- Test: component tests beside each new focused UI module

- [ ] Write failing UI tests for Brain/Sub-Brain tree navigation, node click opening a rendered document, a mount toggle changing graph nodes, and the view switcher retaining selection.
- [ ] Port behaviour from the original Big Brain app in focused components; do not copy its stylesheet or its Next.js API calls.
- [ ] Render Markdown, GFM, and safe wiki links with Buzz's existing markdown surface and its active theme.
- [ ] Use shared UI components and semantic Tailwind tokens so every view follows the active Buzz theme, including light/dark switches.
- [ ] Restore graph search, scoped 2D graph, 3D graph, document preview/editor, and contextual node actions incrementally with a test after each component.
- [ ] Verify keyboard navigation, selection persistence, and both light and dark themes manually in the desktop app; run desktop quality gates.
- [ ] Commit the complete themed interaction parity as reviewable slices, never a monolithic port.

