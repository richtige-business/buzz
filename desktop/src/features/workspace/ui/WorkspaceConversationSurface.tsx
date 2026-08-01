import * as React from "react";

import { cn } from "@/shared/lib/cn";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";
import { WorkspaceAppPanel } from "@/features/workspace/ui/WorkspaceAppPanel";
import { WorkspaceCanvas } from "@/features/workspace/ui/WorkspaceCanvas";
import { WorkspaceSurfaceBars } from "@/features/workspace/ui/WorkspaceSurfaceBars";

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

/** Air between the window's bottom edge and the composer, as on Home. */
const COMPOSER_GAP = 22;

/**
 * Buzz's conversation in a workspace window, with its composer floating free
 * below that window rather than sitting inside it.
 *
 * Buzz's conversation renders inside the window unchanged — its own header
 * becomes the window header, because `ChannelScreen` renders that header within
 * these children.
 *
 * On Home the conversation and the composer are two separate floating objects.
 * In Spaces the composer is rendered by `ChannelPane` *inside* the message
 * section, so wrapping that section in a window boxed the two together and the
 * bar read as part of the panel rather than as its own control.
 *
 * Rather than restructure `ChannelPane` — which owns drafts, editing, media and
 * agent wiring, and is shared by every Buzz conversation — the composer is let
 * out of the window where it stands:
 *
 * - the window sits above a spacer as tall as the composer plus the gap, so
 *   there is somewhere below it for the composer to land;
 * - the composer overlay's `bottom: 0` becomes `bottom: -(height + gap)`, which
 *   puts its bottom edge on the column's bottom edge and its top edge one gap
 *   below the window;
 * - every wrapper between the two stops clipping, so it can actually get there.
 *
 * The overlay keeps `position: absolute` against `channel-drop-zone`. Making
 * the drop zone `static` instead — so the overlay resolved against this column
 * directly — looked equivalent but broke the sticky day dividers and the shared
 * header backdrop, which are positioned against the drop zone as well.
 *
 * Only the overlay escapes: the message list scrolls in its own container, so
 * nothing else leaks into the gap. The overlay's own gradient and solid masks
 * paint `bg-background` — the same fill as the surface below the window — so
 * they stay invisible out there.
 *
 * The gap is measured rather than fixed because the composer grows with
 * attachments, edit banners and multi-line drafts.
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

  const detached = composerHeight > 0;

  return (
    <div
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 flex-col",
        detached && [
          // Every wrapper that contains the drop zone clips its overflow; the
          // `:has()` selector reaches all of them at once, whatever depth
          // ChannelScreen nests them at, without naming a fragile chain.
          "[&_[data-testid=channel-drop-zone]]:overflow-visible",
          "[&_div:has([data-testid=channel-drop-zone])]:overflow-visible",
          "[&_[data-testid=channel-composer-overlay]]:bottom-(--workspace-composer-drop)",
          // The overlay carries a 20px gutter that used to inset the bar from
          // the window's inner edge. Now that it stands on its own below the
          // window, that gutter would leave it narrower than the panel above
          // it, so it is cancelled and the two line up.
          "[&_[data-testid=channel-composer-overlay]]:-inset-x-5",
        ],
      )}
      ref={columnRef}
      style={
        {
          "--workspace-composer-drop": `-${composerHeight + COMPOSER_GAP}px`,
        } as React.CSSProperties
      }
    >
      {/* The window keeps clipping its own children so the rounded corners hold;
          the composer is out of it by the time it needs to clear this edge. */}
      <section
        className={cn(
          "flex min-h-0 flex-1 flex-col rounded-2xl border border-border bg-background shadow-2xl",
          detached ? "overflow-visible" : "overflow-hidden",
        )}
        data-testid="workspace-conversation-window"
      >
        {children}
      </section>
      {detached ? (
        <div
          aria-hidden
          className="shrink-0"
          style={{ height: composerHeight + COMPOSER_GAP }}
        />
      ) : null}
    </div>
  );
}
