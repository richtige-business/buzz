import { useEffect, useState } from "react";

import {
  isEditableNode,
  readCortexFile,
  writeCortex,
} from "@/features/brain/lib/editCortex";
import {
  BigBrainDocument,
  type BigBrainDocumentMode,
} from "@/features/brain/port/BigBrainDocument";
import type {
  BigBrainCorpus,
  BigBrainFile,
} from "@/features/brain/port/bigBrainProjection";
import type { BigBrainDocumentFileState } from "@/features/brain/port/bigBrainDocumentState";
import { Button } from "@/shared/ui/button";
import { Textarea } from "@/shared/ui/textarea";

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; content: string };

/**
 * Side panel to edit one Cortex node's file (frontmatter + body) and write it
 * back to disk. Saving triggers the filesystem watch, which reloads the graph.
 * Relay-sourced and hub nodes are read-only for now.
 */
type LegacyNodeEditorPanelProps = {
  vaultPath: string;
  nodeId: string;
  onClose: () => void;
};

type ExactNodeEditorPanelProps = {
  document: {
    file: BigBrainFile;
    corpus: BigBrainCorpus;
    vaultPath: string;
  };
  mode: BigBrainDocumentMode;
  onModeChange: (mode: BigBrainDocumentMode) => void;
  onClose: () => void;
  onWikiLinkPreview: (documentId: string) => void;
  documentState: BigBrainDocumentFileState;
  saving: boolean;
  saveError?: string | null;
  onDraftChange: (content: string) => void;
  onSave: () => void;
  onUseDisk: () => void;
  onOverwrite: () => void;
};

export type NodeEditorPanelProps =
  | LegacyNodeEditorPanelProps
  | ExactNodeEditorPanelProps;

/**
 * Compatibility boundary for the old side editor. The exact Big Brain shell
 * supplies a projected document and gets the full source-faithful surface;
 * the legacy node-id form remains until Task 6 removes the old route.
 */
export function NodeEditorPanel(props: NodeEditorPanelProps) {
  if ("document" in props) {
    const { file } = props.document;
    return (
      <aside className="h-full w-[48rem] max-w-[calc(100vw-4rem)] border-border border-l bg-background shadow-xl">
        <BigBrainDocument
          file={file}
          mode={props.mode}
          documentState={props.documentState}
          saving={props.saving}
          saveError={props.saveError}
          onModeChange={props.onModeChange}
          onBackToGraph={props.onClose}
          onDraftChange={props.onDraftChange}
          onSave={props.onSave}
          onUseDisk={props.onUseDisk}
          onOverwrite={props.onOverwrite}
        />
      </aside>
    );
  }
  return <LegacyNodeEditorPanel {...props} />;
}

function LegacyNodeEditorPanel({
  vaultPath,
  nodeId,
  onClose,
}: LegacyNodeEditorPanelProps) {
  const relPath = `${nodeId}.md`;
  const editable = isEditableNode(nodeId);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editable) {
      setLoad({
        status: "error",
        message:
          "This node comes from the relay — edit lands as a relay event later.",
      });
      return;
    }
    let cancelled = false;
    setLoad({ status: "loading" });
    readCortexFile(vaultPath, relPath)
      .then((content) => {
        if (cancelled) return;
        setDraft(content);
        setLoad({ status: "ready", content });
      })
      .catch((e: unknown) =>
        cancelled
          ? undefined
          : setLoad({
              status: "error",
              message: e instanceof Error ? e.message : String(e),
            }),
      );
    return () => {
      cancelled = true;
    };
  }, [vaultPath, relPath, editable]);

  const onSave = () => {
    setSaving(true);
    writeCortex(vaultPath, relPath, draft)
      .then(() => onClose())
      .catch((e: unknown) => {
        setLoad({
          status: "error",
          message: e instanceof Error ? e.message : String(e),
        });
        setSaving(false);
      });
  };

  return (
    <aside className="flex h-full w-96 flex-col border-border border-l bg-background text-foreground">
      <header className="flex items-center gap-2 border-border border-b px-3 py-2">
        <span className="flex-1 truncate font-medium text-sm" title={relPath}>
          {nodeId}
        </span>
        <Button type="button" variant="ghost" size="xs" onClick={onClose}>
          Close
        </Button>
      </header>

      {load.status === "loading" && (
        <div className="grid flex-1 place-items-center text-muted-foreground text-sm">
          Loading…
        </div>
      )}
      {load.status === "error" && (
        <div className="flex-1 px-3 py-3 text-muted-foreground text-sm">
          {load.message}
        </div>
      )}
      {load.status === "ready" && (
        <>
          <Textarea
            className="min-h-0 flex-1 resize-none rounded-none border-0 px-3 py-3 font-mono text-sm focus-visible:ring-0"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
          />
          <footer className="flex items-center justify-end gap-2 border-border border-t px-3 py-2">
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={onSave}
              disabled={saving || draft === load.content}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </footer>
        </>
      )}
    </aside>
  );
}
