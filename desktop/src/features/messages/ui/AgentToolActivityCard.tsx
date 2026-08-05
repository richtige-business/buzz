export function AgentToolActivityCard({ content }: { content: string }) {
  const activity = parseAgentToolActivity(content);
  if (!activity) return null;
  return (
    <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs">
      <p className="font-medium text-foreground">{activity.title}</p>
      <p className="mt-1 text-muted-foreground">{activity.status}</p>
      {activity.result ? (
        <p className="mt-2 whitespace-pre-wrap text-muted-foreground">
          {activity.result}
        </p>
      ) : null}
    </div>
  );
}

export function parseAgentToolActivity(content: string): {
  title: string;
  status: string;
  result: string;
} | null {
  try {
    const value = JSON.parse(content) as Record<string, unknown>;
    return typeof value.title === "string" &&
      (value.status === "completed" || value.status === "failed") &&
      typeof value.result === "string"
      ? { title: value.title, status: value.status, result: value.result }
      : null;
  } catch {
    return null;
  }
}
