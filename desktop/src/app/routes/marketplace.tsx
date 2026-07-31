import { createFileRoute } from "@tanstack/react-router";

import { MarketplaceScreen } from "@/features/workspace/ui/resources/MarketplaceScreen";

export const Route = createFileRoute("/marketplace")({
  component: MarketplaceScreen,
});
