export function filterSupersededLiveTools<
  T extends { id: string; type: string },
>(liveItems: readonly T[], durableToolCallIds: ReadonlySet<string>): T[] {
  return liveItems.filter(
    (item) =>
      item.type !== "tool" ||
      !durableToolCallIds.has(item.id.slice(item.id.lastIndexOf(":") + 1)),
  );
}

/** Stable empty reference so a finished turn does not churn React state. */
const NO_LIVE_ITEMS: never[] = [];

/**
 * The live half of a personal agent conversation.
 *
 * Observer frames exist to show a turn happening: the tokens arriving and the
 * tool running. The durable record of that same turn is the assistant's
 * completed message plus the sanitized tool summary, and both land on the
 * channel. So the live copies are only ever right *while the turn runs* —
 * afterwards they render the same prose and the same tool a second time, and
 * are still sitting there when the conversation is reopened later.
 *
 * Two rules, in order:
 * 1. no running turn — nothing live to show; the channel history is the record;
 * 2. running turn — show live work, minus any tool whose durable summary has
 *    already arrived, so a tool completing mid-turn is not drawn twice.
 */
export function selectVisibleLiveItems<T extends { id: string; type: string }>(
  liveItems: readonly T[],
  durableToolCallIds: ReadonlySet<string>,
  isTurnRunning: boolean,
): T[] {
  if (!isTurnRunning) return NO_LIVE_ITEMS;
  return filterSupersededLiveTools(liveItems, durableToolCallIds);
}
