import * as React from "react";

import { cn } from "@/shared/lib/cn";
import { registerOrb } from "@/features/workspace/orb/orbStage";

type GalaxyOrbProps = {
  /** Agent tint as a CSS hex string. */
  color: string;
  className?: string;
  /** Show the orb's glasses accessory, as on the agent-workspace dashboard. */
  glasses?: boolean;
  /** Follow the cursor and shrink slightly on hover. */
  interactive?: boolean;
};

/**
 * The canonical deins galaxy orb.
 *
 * Renders as a plain square canvas that fills its box completely — the orb's
 * silhouette is inscribed in the frame, so the element must be sized by its
 * parent and must not sit on a coloured background (that is what produced the
 * "dark ring around a small orb" in earlier attempts).
 */
export function GalaxyOrb({
  color,
  className,
  glasses = false,
  interactive = false,
}: GalaxyOrbProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const handleRef = React.useRef<ReturnType<typeof registerOrb> | null>(null);
  // Held in a ref so a tint change never tears down and re-registers the orb;
  // the colour is pushed through the handle by the effect below instead.
  const colorRef = React.useRef(color);
  colorRef.current = color;

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const handle = registerOrb(canvas, colorRef.current, {
      glasses,
      interactive,
    });
    handleRef.current = handle;
    return () => {
      handleRef.current = null;
      handle.dispose();
    };
  }, [glasses, interactive]);

  React.useEffect(() => {
    handleRef.current?.setColor(color);
  }, [color]);

  return (
    <canvas
      aria-hidden
      className={cn("block h-full w-full rounded-full", className)}
      ref={canvasRef}
    />
  );
}
