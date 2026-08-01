import * as React from "react";

import { GalaxyOrb } from "@/features/workspace/ui/GalaxyOrb";
import { useOptionalWorkspaceShell } from "@/features/workspace/model/WorkspaceShellContext";

/**
 * One orb that travels between layouts.
 *
 * The dashboard's hero orb and the chat window's identity are the same object:
 * when a conversation pops over the workspace, the orb flies from the centre of
 * the dashboard into the window header instead of one fading out and another
 * appearing.
 *
 * Slots (`WorkspaceOrbSlot`) are ordinary layout boxes that reserve space and
 * report their geometry. The layer renders the single real orb absolutely over
 * the surface and animates it to whichever slot is currently claiming it, so
 * neither layout needs to know the other's coordinates — and only one WebGL
 * instance is ever alive.
 */

type Rect = { left: number; top: number; size: number };

type OrbLayerValue = {
  claim: (id: string, element: HTMLElement | null) => void;
  release: (id: string) => void;
};

const OrbLayerContext = React.createContext<OrbLayerValue | null>(null);

export function WorkspaceHeroOrbLayer({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: string;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  // Later claims win, so the overlay's slot takes over from the dashboard's
  // while it is open and hands it back on close.
  const slotsRef = React.useRef<{ id: string; element: HTMLElement }[]>([]);
  const observersRef = React.useRef<ResizeObserver | null>(null);
  const [rect, setRect] = React.useState<Rect | null>(null);

  const measure = React.useCallback(() => {
    const container = containerRef.current;
    const active = slotsRef.current.at(-1)?.element;
    if (!container || !active) {
      return;
    }
    const base = container.getBoundingClientRect();
    const target = active.getBoundingClientRect();
    const next = {
      left: target.left - base.left,
      top: target.top - base.top,
      size: Math.min(target.width, target.height),
    };
    setRect(next);
  }, []);

  // A slot's geometry is not final on the frame it mounts (the overlay is
  // still being laid out), so measure again on the next frame.
  const measureSoon = React.useCallback(() => {
    measure();
    requestAnimationFrame(measure);
  }, [measure]);

  const value = React.useMemo<OrbLayerValue>(
    () => ({
      claim: (id, element) => {
        slotsRef.current = slotsRef.current.filter((slot) => slot.id !== id);
        if (element) {
          slotsRef.current.push({ id, element });
          observersRef.current?.observe(element);
        }
        measureSoon();
      },
      release: (id) => {
        const going = slotsRef.current.find((slot) => slot.id === id);
        if (going) {
          observersRef.current?.unobserve(going.element);
        }
        slotsRef.current = slotsRef.current.filter((slot) => slot.id !== id);
        measureSoon();
      },
    }),
    [measureSoon],
  );

  // Opening a connected app narrows the chat column, which *moves* the header
  // slot without resizing it — and a ResizeObserver never fires on a move. So
  // the app is an explicit re-measure trigger rather than something the
  // observers below can catch.
  const activeApp = useOptionalWorkspaceShell()?.activeApp ?? null;
  React.useEffect(() => {
    // The value is not an input — naming it here is what makes the changed app
    // a dependency, and re-measuring on that change is the whole point.
    void activeApp;
    measureSoon();
  }, [activeApp, measureSoon]);

  // Re-measure whenever the surface or a claimed slot changes size.
  React.useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (containerRef.current) {
      observer.observe(containerRef.current);
    }
    observersRef.current = observer;
    for (const slot of slotsRef.current) {
      observer.observe(slot.element);
    }
    window.addEventListener("resize", measure);
    // A slot can sit inside a scrollable region (the dashboard's middle area
    // scrolls internally on a short window) — scrolling moves the slot without
    // resizing it, and scroll events don't bubble, so a capturing window
    // listener is the only way to catch scrolling on any descendant.
    window.addEventListener("scroll", measure, true);
    return () => {
      observer.disconnect();
      observersRef.current = null;
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure]);

  return (
    <OrbLayerContext.Provider value={value}>
      {children}
      {/* Covers the surface exactly, so slot geometry can be expressed
          relative to it. `display: contents` would not work here — such an
          element has no box of its own to measure against. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-50 overflow-hidden"
        ref={containerRef}
      >
        {rect ? (
          // Positioned by transform rather than left/top: it composites on the
          // GPU, and keeps the animated property independent of layout.
          <div
            className="absolute left-0 top-0 transition-transform duration-500 ease-[cubic-bezier(0.4,0,0.2,1)]"
            data-testid="workspace-hero-orb-layer"
            style={{
              transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
              width: rect.size,
              height: rect.size,
              transitionProperty: "transform, width, height",
            }}
          >
            <GalaxyOrb color={tone} glasses interactive />
          </div>
        ) : null}
      </div>
    </OrbLayerContext.Provider>
  );
}

/**
 * Reserves space for the travelling orb and claims it while mounted. Renders
 * nothing itself — the layer draws the orb over this box.
 */
export function WorkspaceOrbSlot({
  className,
  id,
  testId,
}: {
  className?: string;
  id: string;
  testId?: string;
}) {
  const layer = React.useContext(OrbLayerContext);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!layer) {
      return;
    }
    layer.claim(id, ref.current);
    return () => layer.release(id);
  }, [layer, id]);

  return <div className={className} data-testid={testId} ref={ref} />;
}
