import type { ReactNode } from "react";

import type { Node } from "@/features/brain/engine";
import { BrainDocumentPanel } from "./BrainDocumentPanel";

export function BrainGraphPreview({
  node,
  nodes,
  editable,
  onClose,
  onEdit,
  onOpenDocument,
  onWikiLinkSelect,
  renderMarkdown,
}: {
  node: Node;
  nodes: readonly Node[];
  editable: boolean;
  onClose: () => void;
  onEdit: () => void;
  onOpenDocument: () => void;
  onWikiLinkSelect: (nodeId: string) => void;
  renderMarkdown?: (content: string) => ReactNode;
}) {
  return (
    <aside className="h-full w-96 shrink-0 border-border border-l bg-background shadow-xl">
      <BrainDocumentPanel
        node={node}
        nodes={nodes}
        editable={editable}
        onClose={onClose}
        onEdit={onEdit}
        onFocus={onOpenDocument}
        focusLabel="Open document"
        onWikiLinkSelect={onWikiLinkSelect}
        renderMarkdown={renderMarkdown}
      />
    </aside>
  );
}
