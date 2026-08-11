import * as React from "react";

import { cn } from "@/shared/lib/cn";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { WorkspaceAppPanel } from "@/features/workspace/ui/WorkspaceAppPanel";
import { WorkspaceCanvas } from "@/features/workspace/ui/WorkspaceCanvas";
import { WorkspaceSurfaceBars } from "@/features/workspace/ui/WorkspaceSurfaceBars";
import {
  CONVERSATION_PANEL_CLASS,
  FLOATING_COMPOSER_INSET,
} from "@/features/workspace/ui/conversationFrame";

/**
 * Wraps a conversation with its workspace surfaces.
 *
 * Chat stays the real Buzz conversation; Canvas is its paired collaboration
 * surface; a connected app opens beside whichever of the two is showing, as a
 * sibling column rather than an overlay. Buzz's own chat is untouched — it is
 * simply not mounted while the canvas is selected.
 */
export function WorkspaceConversationSurface({
  children,
}: {
  children: React.ReactNode;
}) {
  const shell = useOptionalWorkspaceShell();

  if (!shell) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <WorkspaceSurfaceBars showConversationToggle />
      <div className="flex min-h-0 min-w-0 flex-1 gap-3 pb-4 pl-3 pr-3">
        {/* flex-grow below 1 only makes sense against the panel; on its own the
            column must fill the surface, not 85% of it. */}
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-col",
            shell.activeApp ? "flex-[0.85]" : "flex-1",
          )}
        >
          {shell.conversationMode === "canvas" ? (
            <WorkspaceCanvas />
          ) : (
            <ConversationWindow>{children}</ConversationWindow>
          )}
        </div>
        {shell.activeApp ? (
          <div className="flex min-h-0 min-w-0 flex-[1.35] flex-col pb-3">
            <WorkspaceAppPanel
              app={shell.activeApp}
              onClose={() => shell.setActiveApp(null)}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Buzz's conversation, flat on the workspace background, with its composer
 * floating over it.
 *
 * Buzz's conversation renders inside unchanged — its own header becomes the
 * frame header, because `ChannelScreen` renders that header within these
 * children.
 *
 * `ChannelPane`'s composer overlay is already `absolute inset-x-0 bottom-0`
 * with its own gradient and solid masks, so it floats over the message list on
 * its own. This wrapper used to work against that: it pushed the bar out below
 * the window with a negative `bottom`, added a spacer to land on, and switched
 * off `overflow` on every wrapper in between so it could escape. That is all
 * gone. What remains is to narrow the bar and centre it, so it reads as a
 * control rather than a full-bleed footer.
 *
 * The composer's height is still measured — the message list needs that much
 * clear space beneath its last row, or the bar covers it. Measured rather than
 * fixed because the composer grows with attachments, edit banners and
 * multi-line drafts, and disappears entirely on read-only channels.
 */
function ConversationWindow({ children }: { children: React.ReactNode }) {
  const columnRef = React.useRef<HTMLDivElement | null>(null);
  const [composerHeight, setComposerHeight] = React.useState(0);

  React.useEffect(() => {
    const column = columnRef.current;
    if (!column) {
      return;
    }

    // Watched through the DOM rather than keyed off a render: the composer
    // mounts well after this component does — the channel and its subscription
    // resolve first — and it disappears again on read-only and unjoined
    // channels, which render a banner in its place.
    let observed: HTMLElement | null = null;
    let size: ResizeObserver | null = null;

    const sync = () => {
      const composer = column.querySelector<HTMLElement>(
        '[data-testid="channel-composer-overlay"]',
      );
      if (composer === observed) {
        return;
      }
      size?.disconnect();
      observed = composer;
      if (!composer) {
        setComposerHeight(0);
        return;
      }
      size = new ResizeObserver(() =>
        setComposerHeight(composer.getBoundingClientRect().height),
      );
      size.observe(composer);
      setComposerHeight(composer.getBoundingClientRect().height);
    };

    sync();
    const tree = new MutationObserver(sync);
    tree.observe(column, { childList: true, subtree: true });
    return () => {
      tree.disconnect();
      size?.disconnect();
    };
  }, []);

  return (
    <div
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 flex-col",
        // Narrow and centre the bar. The overlay's own `inset-x-0` would run
        // it edge to edge; `max-w-2xl` plus auto margins is what the dashboard
        // composer does at its default width, and matching it is the point.
        //
        // Spelled out rather than composed from the shared constant: Tailwind
        // scans for literal class strings, so a name assembled at runtime is
        // never generated. `FLOATING_COMPOSER_WIDTH_CLASS` carries the same
        // three utilities for the callers that can apply them directly.
        "[&_[data-testid=channel-composer-overlay]]:bottom-4",
        "[&_[data-testid=channel-composer-overlay]]:mx-auto",
        "[&_[data-testid=channel-composer-overlay]]:w-full",
        "[&_[data-testid=channel-composer-overlay]]:max-w-2xl",
        // The last message needs room to clear the floating bar.
        "[&_[data-testid=channel-drop-zone]]:pb-(--workspace-composer-clearance)",
      )}
      ref={columnRef}
      style={
        {
          "--workspace-composer-clearance": `${
            composerHeight > 0 ? composerHeight + FLOATING_COMPOSER_INSET : 0
          }px`,
        } as React.CSSProperties
      }
    >
      <section
        className={cn(CONVERSATION_PANEL_CLASS, "overflow-hidden")}
        data-testid="workspace-conversation-window"
      >
        {children}
      </section>
    </div>
  );
}
