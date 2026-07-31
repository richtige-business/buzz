import { createFileRoute } from "@tanstack/react-router";

import { PluginsScreen } from "@/features/workspace/ui/resources/PluginsScreen";

export const Route = createFileRoute("/plugins")({
  component: PluginsScreen,
});
