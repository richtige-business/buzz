import { createFileRoute } from "@tanstack/react-router";

import { LibraryScreen } from "@/features/workspace/ui/resources/LibraryScreen";

export const Route = createFileRoute("/library")({
  component: LibraryScreen,
});
