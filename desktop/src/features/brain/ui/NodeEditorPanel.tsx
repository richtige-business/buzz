import { useEffect, useState } from "react";

import {
  isEditableNode,
  readCortexFile,
  writeCortex,
} from "@/features/brain/lib/editCortex";

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; content: string };

/**
 * Side panel to edit one Cortex node's file (frontmatter + body) and write it
 * back to disk. Saving triggers the filesystem watch, which reloads the graph.
 * Relay-sourced and hub nodes are read-only for now.
 */
export function NodeEditorPanel({
  vaultPath,
  nodeId,
  onClose,
}: {
  vaultPath: string;
  nodeId: string;
  onClose: () => void;
}) {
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
    <aside className="flex h-full w-96 flex-col border-neutral-800 border-l bg-neutral-950">
      <header className="flex items-center gap-2 border-neutral-800 border-b px-3 py-2">
        <span
          className="flex-1 truncate font-medium text-neutral-200 text-sm"
          title={relPath}
        >
          {nodeId}
        </span>
        <button
          type="button"
          className="rounded px-2 py-1 text-neutral-400 text-sm hover:bg-neutral-800 hover:text-neutral-100"
          onClick={onClose}
        >
          Close
        </button>
      </header>

      {load.status === "loading" && (
        <div className="grid flex-1 place-items-center text-neutral-400 text-sm">
          Loading…
        </div>
      )}
      {load.status === "error" && (
        <div className="flex-1 px-3 py-3 text-neutral-400 text-sm">
          {load.message}
        </div>
      )}
      {load.status === "ready" && (
        <>
          <textarea
            className="min-h-0 flex-1 resize-none bg-neutral-950 px-3 py-3 font-mono text-neutral-100 text-sm outline-none"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
          />
          <footer className="flex items-center justify-end gap-2 border-neutral-800 border-t px-3 py-2">
            <button
              type="button"
              className="rounded px-3 py-1 text-neutral-400 text-sm hover:bg-neutral-800 hover:text-neutral-100"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded bg-indigo-600 px-3 py-1 text-sm text-white hover:bg-indigo-500 disabled:opacity-50"
              onClick={onSave}
              disabled={saving || draft === load.content}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </footer>
        </>
      )}
    </aside>
  );
}
