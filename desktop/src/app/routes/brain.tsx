import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";

import { getCortexUiEnabled } from "@/features/cortex/lib/cortexSettings";
import { ViewLoadingFallback } from "@/shared/ui/ViewLoadingFallback";

const CortexScreen = React.lazy(async () => {
  const module = await import("@/features/cortex/ui/CortexScreen");
  return { default: module.CortexScreen };
});

const LegacyBrainScreen = React.lazy(async () => {
  const module = await import("@/features/brain/ui/BrainScreen");
  return { default: module.BrainScreen };
});

export const Route = createFileRoute("/brain")({
  component: BrainRouteComponent,
});

function BrainRouteComponent() {
  // Read once per mount: switching implementations is a reload, not live.
  const [useCortex] = React.useState(getCortexUiEnabled);
  const Screen = useCortex ? CortexScreen : LegacyBrainScreen;
  return (
    <React.Suspense fallback={<ViewLoadingFallback kind="brain" />}>
      <Screen />
    </React.Suspense>
  );
}
