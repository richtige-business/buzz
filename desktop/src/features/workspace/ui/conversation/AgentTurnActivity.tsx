import * as React from "react";
import { ChevronRight, Hammer } from "lucide-react";

import { useActiveAgentTurns } from "@/features/agents/activeAgentTurnsStore";
import { TranscriptActivityItem } from "@/features/agents/ui/activityRenderClasses/TranscriptActivityItem";
import type { TranscriptItem } from "@/features/agents/ui/agentSessionTypes";
import { useAgentTranscript } from "@/features/agents/ui/useObserverEvents";
import type { UserProfileLookup } from "@/features/profile/lib/identity";
import { cn } from "@/shared/lib/cn";

/**
 * An agent's work, in the conversation rather than beside it.
 *
 * Buzz already renders the twelve activity classes from `VISION_ACTIVITY.md`,
 * but only inside `AgentSessionThreadPanel` — a drawer next to the chat. That
 * is why agents read like humans typing ordinary replies: the work is there,
 * just somewhere nobody looks. This puts it back under the message it produced,
 * so an agent is recognised by what it shows rather than by a different frame.
 *
 * While the turn runs the work is expanded. Once it finishes it collapses to a
 * result row that still reads as work — the collapsed state is the recognition
 * cue in scrollback, so it must never look like prose.
 *
 * Owner-scoped by construction: observer frames (`KIND_AGENT_OBSERVER_FRAME`)
 * are NIP-44 encrypted to the agent's owner, so another member of the same
 * channel decrypts nothing and simply sees no work rows. That is a product
 * decision recorded in the spec, not a gap here.
 */

/** Prose and raw frames are excluded: the message itself is already the prose. */
const INLINE_TYPES = new Set(["tool", "plan"]);

function isInlineItem(item: TranscriptItem) {
  if (item.type === "lifecycle") {
    // Errors and permission gates are consequential; plain status chatter is
    // the heartbeat and belongs in the panel.
    return item.renderClass === "error" || item.renderClass === "permission";
  }
  return INLINE_TYPES.has(item.type);
}

function itemEpoch(item: TranscriptItem) {
  const parsed = Date.parse(item.timestamp);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export type AgentTurnSummary = {
  steps: number;
  files: string[];
  durationMs: number | null;
};

export function summariseTurn(items: TranscriptItem[]): AgentTurnSummary {
  const files = new Set<string>();
  let first: number | null = null;
  let last: number | null = null;

  for (const item of items) {
    const object =
      item.type === "tool" ? (item.descriptor?.object ?? null) : null;
    if (object) {
      files.add(object);
    }

    const epoch = itemEpoch(item);
    if (!epoch) continue;
    first = first === null ? epoch : Math.min(first, epoch);
    last = last === null ? epoch : Math.max(last, epoch);
  }

  return {
    steps: items.length,
    files: [...files],
    durationMs: first !== null && last !== null ? last - first : null,
  };
}

export function formatTurnDuration(durationMs: number | null) {
  if (durationMs === null || durationMs < 1000) return null;
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

/**
 * Pick the turn that produced this message: the one whose activity sits closest
 * to it without starting after it.
 *
 * The relay message and the observer frames travel on separate streams — a
 * posted message carries no turn id — so the join is temporal rather than
 * explicit. Turns that begin after the message belong to later work.
 */
export function selectTurnForMessage(
  items: TranscriptItem[],
  messageEpochMs: number,
): TranscriptItem[] {
  const byTurn = new Map<string, TranscriptItem[]>();
  for (const item of items) {
    const turnId = item.turnId;
    if (!turnId) continue;
    const bucket = byTurn.get(turnId);
    if (bucket) {
      bucket.push(item);
    } else {
      byTurn.set(turnId, [item]);
    }
  }

  let best: TranscriptItem[] | null = null;
  let bestStart = Number.NEGATIVE_INFINITY;
  // A turn's frames land moments before the message it produces, and clock skew
  // between the agent host and this client can push them slightly past it.
  const tolerance = 5 * 60 * 1000;

  for (const bucket of byTurn.values()) {
    const start = Math.min(...bucket.map(itemEpoch).filter(Boolean));
    if (!Number.isFinite(start)) continue;
    if (start > messageEpochMs + tolerance) continue;
    if (start > bestStart) {
      bestStart = start;
      best = bucket;
    }
  }

  return best ? [...best].sort((a, b) => itemEpoch(a) - itemEpoch(b)) : [];
}

export function AgentTurnActivity({
  agentAvatarUrl,
  agentName,
  agentPubkey,
  channelId,
  messageCreatedAt,
  profiles,
}: {
  agentAvatarUrl?: string | null;
  agentName?: string;
  agentPubkey: string;
  channelId: string | null;
  /** Message timestamp in seconds, as the relay stores it. */
  messageCreatedAt: number;
  profiles?: UserProfileLookup;
}) {
  const transcript = useAgentTranscript(Boolean(agentPubkey), agentPubkey);
  const activeTurns = useActiveAgentTurns(agentPubkey);
  const isLive = React.useMemo(() => {
    if (activeTurns.length === 0) return false;
    if (!channelId) return true;
    return activeTurns.some((turn) => turn.channelId === channelId);
  }, [activeTurns, channelId]);

  const turnItems = React.useMemo(() => {
    const scoped = transcript.filter(
      (item) =>
        isInlineItem(item) &&
        (channelId === null || item.channelId === channelId),
    );
    return selectTurnForMessage(scoped, messageCreatedAt * 1000);
  }, [transcript, channelId, messageCreatedAt]);

  const [isExpandedByUser, setIsExpandedByUser] = React.useState<
    boolean | null
  >(null);
  // Live work is open; once the turn lands it collapses. An explicit click wins
  // over both, so expanding a finished turn is not undone by the next frame.
  const isExpanded = isExpandedByUser ?? isLive;

  if (turnItems.length === 0) {
    return null;
  }

  const summary = summariseTurn(turnItems);
  const duration = formatTurnDuration(summary.durationMs);
  const fileLabel =
    summary.files.length === 1
      ? summary.files[0]
      : summary.files.length > 1
        ? `${summary.files.length} files`
        : null;

  return (
    <div className="mt-2" data-testid="agent-turn-activity">
      <button
        aria-expanded={isExpanded}
        className={cn(
          "flex w-full items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-left transition-colors hover:bg-muted/60",
          isExpanded && "rounded-b-none",
        )}
        data-testid="agent-turn-activity-summary"
        onClick={() => setIsExpandedByUser(!isExpanded)}
        type="button"
      >
        <span className="grid size-5 shrink-0 place-items-center rounded-md bg-background text-muted-foreground">
          <Hammer className="size-3" />
        </span>
        <span className="text-2xs font-semibold text-foreground">
          {isLive
            ? `${agentName ?? "Agent"} is working`
            : `${summary.steps} ${summary.steps === 1 ? "step" : "steps"}`}
        </span>
        {fileLabel ? (
          <span className="truncate font-mono text-2xs text-muted-foreground">
            · {fileLabel}
          </span>
        ) : null}
        {duration ? (
          <span className="ml-auto shrink-0 font-mono text-2xs text-muted-foreground">
            {duration}
          </span>
        ) : null}
        <ChevronRight
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            duration ? "" : "ml-auto",
            isExpanded && "rotate-90",
          )}
        />
      </button>

      {isExpanded ? (
        <div
          className="flex flex-col gap-2 rounded-b-xl border border-t-0 border-border bg-muted/20 p-3"
          data-testid="agent-turn-activity-body"
        >
          {turnItems.map((item) => (
            <TranscriptActivityItem
              agentAvatarUrl={agentAvatarUrl ?? null}
              agentName={agentName ?? "Agent"}
              agentPubkey={agentPubkey}
              item={item}
              key={item.id}
              profiles={profiles}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
