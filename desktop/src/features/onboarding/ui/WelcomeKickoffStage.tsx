import * as React from "react";

import {
  isWelcomeKickoffStageExiting,
  type WelcomeKickoffStagePhase,
} from "@/features/onboarding/useWelcomeKickoffStage";
import { AgentOrb, type AgentOrbIdentity } from "@/features/agents/ui/AgentOrb";
import { cn } from "@/shared/lib/cn";

type StageCharacter = {
  name: string;
  identity: AgentOrbIdentity;
};

/**
 * The starter team, now rendered as agent orbs.
 *
 * The names stay. What changes is that an agent looks like an agent
 * everywhere in the app instead of like a claymation mascot in onboarding and
 * something else afterwards - which is the inconsistency this replaces.
 *
 * Identities are assigned by the characters' own colours rather than by
 * feeling: Fizz was yellow-green, Honey rust-red, Bumble blue. Emerald and
 * iris stay unassigned so later agents have somewhere to go.
 */
const STAGE_CHARACTERS: readonly StageCharacter[] = [
  { name: "Fizz", identity: "solar" },
  { name: "Honey", identity: "rose" },
  { name: "Bumble", identity: "azure" },
];

const STAGE_EXIT_ANIMATION = "motion-kickoff-stage-exit";

/**
 * The welcome team characters standing on top of the Welcome composer banner
 * while the team is being set up. Positioned relative to the banner wrapper
 * (`bottom-full` = feet on the banner's top edge) and purely decorative —
 * the banner's own copy carries the setup status for screen readers.
 *
 * Placeholder choreography: staggered rise-from-below entrance per character
 * (CSS `motion-kickoff-character-enter`, delay via `--stagger-index`), whole
 * row crossfades out on either resolution — the first agent message landing,
 * or the wait timing out. The characters must not linger after a timeout: a
 * stage that stays up implies a team is still coming when none is.
 */
export function WelcomeKickoffStage({
  onExitComplete,
  phase,
}: {
  onExitComplete: () => void;
  phase: WelcomeKickoffStagePhase;
}) {
  const handleAnimationEnd = React.useCallback(
    (event: React.AnimationEvent<HTMLDivElement>) => {
      if (event.animationName === STAGE_EXIT_ANIMATION) {
        onExitComplete();
      }
    },
    [onExitComplete],
  );

  if (phase === "hidden" || phase === "done") return null;

  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute bottom-full left-10 z-10 flex items-end gap-4",
        isWelcomeKickoffStageExiting(phase) && "motion-kickoff-stage-exit",
      )}
      data-phase={phase}
      data-testid="welcome-kickoff-stage"
      onAnimationEnd={handleAnimationEnd}
    >
      {STAGE_CHARACTERS.map((character, index) => (
        <span
          className="motion-kickoff-character-enter"
          data-testid={`welcome-kickoff-stage-${character.name.toLowerCase()}`}
          key={character.name}
          style={{ "--stagger-index": index } as React.CSSProperties}
        >
          {/* Dreaming: the team is present and holding something, but has not
              been asked anything yet. Idle would say nothing is happening. */}
          <AgentOrb identity={character.identity} size={64} state="dreaming" />
        </span>
      ))}
    </div>
  );
}
