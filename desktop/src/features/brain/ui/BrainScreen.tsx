import { useCallback, useEffect, useState } from "react";

import {
  type BrainGraph,
  loadBrainGraph,
} from "@/features/brain/lib/buildBrainGraph";
import { getCortexPath, setCortexPath } from "@/features/brain/lib/cortexPath";
import { subscribeRelayBrain } from "@/features/brain/lib/subscribeRelayBrain";
import {
  onCortexChanged,
  startCortexWatch,
} from "@/features/brain/lib/watchCortex";
import { BrainGraphFlow } from "./BrainGraphFlow";
import { NodeEditorPanel } from "./NodeEditorPanel";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: BrainGraph };

/**
 * The Brain view: the Cortex vault rendered as a facet graph. Local source for
 * now (dual-source with the relay is a later increment).
 */
export function BrainScreen() {
  const [path, setPath] = useState(getCortexPath);
  const [state, setState] = useState<State>({ status: "loading" });
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);

  const load = useCallback((vaultPath: string) => {
    setState({ status: "loading" });
    loadBrainGraph(vaultPath)
      .then((data) => setState({ status: "ready", data }))
      .catch((error: unknown) =>
        setState({
          status: "error",
          message: error instanceof Error ? error.message : String(error),
        }),
      );
  }, []);

  // Live: load once, then reload on change from BOTH sources — the local vault
  // (Rust filesystem watch) and the relay (live subscription). A shared debounce
  // collapses bursts (and the two sources firing together) into one reload.
  useEffect(() => {
    const vaultPath = getCortexPath();
    load(vaultPath);
    void startCortexWatch(vaultPath).catch(() => {});

    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleReload = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => load(vaultPath), 300);
    };
    const unlistenFs = onCortexChanged(scheduleReload);
    const unsubRelay = subscribeRelayBrain(scheduleReload);
    return () => {
      if (timer) clearTimeout(timer);
      void unlistenFs.then((off) => off()).catch(() => {});
      void unsubRelay.then((off) => off()).catch(() => {});
    };
  }, [load]);

  const onReload = () => {
    setCortexPath(path);
    load(path);
  };

  return (
    <div className="flex h-full flex-col bg-neutral-950 text-neutral-100">
      <header className="flex items-center gap-3 border-neutral-800 border-b px-4 py-2">
        <h1 className="font-semibold text-base">Brain</h1>
        <input
          className="flex-1 rounded bg-neutral-900 px-2 py-1 text-neutral-200 text-sm outline-none ring-1 ring-neutral-800 focus:ring-neutral-600"
          value={path}
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onReload()}
          placeholder="Cortex vault path"
          spellCheck={false}
        />
        <button
          type="button"
          className="rounded bg-neutral-800 px-3 py-1 text-neutral-100 text-sm hover:bg-neutral-700"
          onClick={onReload}
        >
          Reload
        </button>
        {state.status === "ready" && (
          <span className="text-neutral-400 text-xs">
            {state.data.graph.nodes.length} nodes ·{" "}
            {state.data.graph.edges.length} edges ·{" "}
            {state.data.graph.hubs.length} hubs
          </span>
        )}
      </header>

      <div className="relative min-h-0 flex-1">
        {state.status === "loading" && (
          <div className="absolute inset-0 grid place-items-center text-neutral-400 text-sm">
            Reading the Cortex vault…
          </div>
        )}
        {state.status === "error" && (
          <div className="absolute inset-0 grid place-items-center px-6 text-center">
            <div>
              <p className="text-rose-400 text-sm">Could not read the vault.</p>
              <p className="mt-1 text-neutral-500 text-xs">{state.message}</p>
            </div>
          </div>
        )}
        {state.status === "ready" &&
          (state.data.graph.nodes.length === 0 ? (
            <div className="absolute inset-0 grid place-items-center text-neutral-400 text-sm">
              No cortex notes found at this path.
            </div>
          ) : (
            <div className="flex h-full w-full">
              <div className="min-w-0 flex-1">
                <BrainGraphFlow
                  data={state.data}
                  onNodeSelect={setEditingNodeId}
                />
              </div>
              {editingNodeId && (
                <NodeEditorPanel
                  vaultPath={getCortexPath()}
                  nodeId={editingNodeId}
                  onClose={() => setEditingNodeId(null)}
                />
              )}
            </div>
          ))}
      </div>
    </div>
  );
}
