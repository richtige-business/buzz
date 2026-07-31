import { createFileRoute } from "@tanstack/react-router";

import { InboxScreenRoute } from "@/features/home/ui/InboxScreenRoute";

export const Route = createFileRoute("/inbox")({
  component: InboxScreenRoute,
});
