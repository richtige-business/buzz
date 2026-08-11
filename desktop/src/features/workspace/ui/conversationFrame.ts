/**
 * The one place the conversation frame's look is defined.
 *
 * The frame exists twice — fixture-driven in `AgentTerminalChat` and real in
 * the channel surface — and the design spec always meant for it to be shared
 * ("a design change is made once"). It never was, and the two drifted. These
 * constants are the cheap version of that: no component boundary to fight,
 * but still a single edit point.
 */

/**
 * The conversation itself: flat on the workspace background.
 *
 * It used to be a card — `rounded-2xl border border-border bg-background
 * shadow-2xl`. That read as a panel floating on a surface, which put a second
 * frame around content that already sits inside Buzz's chrome.
 */
export const CONVERSATION_PANEL_CLASS = "flex min-h-0 flex-1 flex-col";

/**
 * The composer, floating over the conversation rather than parked below it.
 *
 * Width is capped so the bar reads as a control rather than a full-bleed
 * footer — the same `max-w-2xl` the dashboard composer uses at its default
 * (non-`wide`) size, which is what makes the two look like one component.
 */
export const FLOATING_COMPOSER_WIDTH_CLASS = "mx-auto w-full max-w-2xl";

/** Air between the floating bar and the bottom edge of the conversation. */
export const FLOATING_COMPOSER_INSET = 16;
