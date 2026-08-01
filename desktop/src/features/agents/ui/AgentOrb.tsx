import { cn } from "@/shared/lib/cn";

/**
 * The five agent identities. Colour is identity and nothing else — an orb's
 * colour names which agent this is, permanently, and is never picked for
 * decoration. See DIRECTION > Palette.
 *
 * The glow RGB and the asset hue are the same measurement: the hue in
 * tokens.css was derived from these very PNGs (design/measure-orb-hues.py), so
 * the aura around an orb cannot drift away from the orb itself the way the
 * hand-set constants in the previous system did.
 */
export const AGENT_ORB_IDENTITIES = {
  emerald: { src: "/agent-orbs/orb-emerald.png", glow: "69, 204, 153" },
  solar: { src: "/agent-orbs/orb-solar.png", glow: "217, 185, 55" },
  azure: { src: "/agent-orbs/orb-azure.png", glow: "69, 153, 204" },
  rose: { src: "/agent-orbs/orb-rose.png", glow: "204, 69, 175" },
  iris: { src: "/agent-orbs/orb-iris.png", glow: "155, 69, 204" },
} as const;

export type AgentOrbIdentity = keyof typeof AGENT_ORB_IDENTITIES;

/**
 * State reads as breathing rate, not as a badge.
 *
 * This is the part of the system a non-technical person can read without being
 * taught: faster breath means more work. No status word is required, and none
 * is offered — a label would make the motion decorative.
 *
 * `dreaming` is the slowest of the five and is new here. It is the state the
 * greeting orb holds while it has something prepared but has not been asked
 * yet, which is neither idle (nothing happening) nor thinking (working now).
 */
export type AgentOrbState =
  | "idle"
  | "dreaming"
  | "listening"
  | "thinking"
  | "talking";

const STATE_CLASS: Record<AgentOrbState, string> = {
  idle: "buzz-orb--idle",
  dreaming: "buzz-orb--dreaming",
  listening: "buzz-orb--listening",
  thinking: "buzz-orb--thinking",
  talking: "buzz-orb--talking",
};

/** Glow radius in px. Widens with effort, so the aura carries state too. */
const STATE_GLOW: Record<AgentOrbState, number> = {
  idle: 32,
  dreaming: 26,
  listening: 36,
  thinking: 40,
  talking: 48,
};

/**
 * Per-identity float offset so a row of orbs never bobs in lockstep. The
 * values are spread rather than evenly spaced — even spacing produces its own
 * visible rhythm.
 */
const FLOAT_DELAY: Record<AgentOrbIdentity, string> = {
  emerald: "0s",
  solar: "0.15s",
  azure: "0.35s",
  rose: "0.5s",
  iris: "0.65s",
};

export type AgentOrbProps = {
  identity: AgentOrbIdentity;
  state?: AgentOrbState;
  /** Rendered size in px. The asset is 1000x1000, so any size is safe. */
  size?: number;
  /** Accessible name. Omit for orbs that sit beside their own label. */
  label?: string;
  className?: string;
};

export function AgentOrb({
  identity,
  state = "idle",
  size = 96,
  label,
  className,
}: AgentOrbProps) {
  const { src, glow } = AGENT_ORB_IDENTITIES[identity];

  return (
    <span
      className={cn("buzz-orb-float grid place-items-center", className)}
      style={{
        animationDelay: FLOAT_DELAY[identity],
        height: size,
        width: size,
      }}
    >
      <img
        alt={label ?? ""}
        aria-hidden={label ? undefined : "true"}
        className={cn(
          "buzz-orb-body h-full w-full object-contain",
          STATE_CLASS[state],
        )}
        // The aura is drawn from the identity colour rather than baked into
        // the asset, so state can widen it. A baked glow would freeze it.
        style={{
          filter: `drop-shadow(0 0 ${STATE_GLOW[state]}px rgba(${glow}, 0.55))`,
        }}
        draggable={false}
        src={src}
      />
    </span>
  );
}
