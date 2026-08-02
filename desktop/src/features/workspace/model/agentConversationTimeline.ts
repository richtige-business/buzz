export function filterSupersededLiveTools<
  T extends { id: string; type: string },
>(liveItems: readonly T[], durableToolCallIds: ReadonlySet<string>): T[] {
  return liveItems.filter(
    (item) =>
      item.type !== "tool" ||
      !durableToolCallIds.has(item.id.slice(item.id.lastIndexOf(":") + 1)),
  );
}
