import { Brain } from "lucide-react";
import { useEffect, useState } from "react";

import { getCortexPath, setCortexPath } from "@/features/brain/lib/cortexPath";
import { createBigBrainCortexRuntime } from "@/features/brain/lib/cortexSources";
import { BigBrainShell } from "@/features/brain/port/BigBrainShell";
import type { BigBrainCorpus } from "@/features/brain/port/bigBrainProjection";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; corpus: BigBrainCorpus };

type ActiveCortexSource = {
  path: string;
  revision: number;
};

function BrainEmpty({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="grid h-full place-items-center bg-background px-6 text-center text-foreground">
      <div>
        <Brain className="mx-auto size-8 text-muted-foreground/60" />
        <h2 className="mt-3 font-medium text-sm">{title}</h2>
        {detail ? (
          <p className="mt-1 text-muted-foreground text-xs">{detail}</p>
        ) : null}
      </div>
    </div>
  );
}

/** Live source boundary for the source-faithful Big Brain application. */
export function BrainScreen() {
  const [activeSource, setActiveSource] = useState<ActiveCortexSource>(() => ({
    path: getCortexPath(),
    revision: 0,
  }));
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const runtime = createBigBrainCortexRuntime(activeSource.path);
    let disposed = false;
    let unsubscribe: (() => void) | undefined;

    const showError = (error: unknown) => {
      if (disposed) return;
      setState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    };
    const publish = (corpus: BigBrainCorpus) => {
      if (!disposed) setState({ status: "ready", corpus });
    };

    setState({ status: "loading" });
    void (async () => {
      const corpus = await runtime.load();
      if (disposed) return;
      publish(corpus);
      const stop = await runtime.subscribe(publish, showError);
      if (disposed) stop();
      else unsubscribe = stop;
    })().catch(showError);

    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [activeSource]);

  const reload = (nextPath: string) => {
    const path = nextPath.trim();
    if (!path) return;
    setCortexPath(path);
    setActiveSource((source) => ({
      path,
      revision: source.revision + 1,
    }));
  };

  if (state.status === "loading") {
    return <BrainEmpty title="Reading the Cortex vault…" />;
  }
  if (state.status === "error") {
    return (
      <BrainEmpty title="Could not read the vault" detail={state.message} />
    );
  }
  if (state.corpus.files.length === 0) {
    return (
      <BrainEmpty
        title="No Cortex documents found"
        detail="Configure the Cortex source from Big Brain settings."
      />
    );
  }

  return (
    <BigBrainShell
      corpus={state.corpus}
      sourcePath={activeSource.path}
      onSourceReload={reload}
    />
  );
}
