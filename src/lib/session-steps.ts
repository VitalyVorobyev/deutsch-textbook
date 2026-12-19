/**
 * The daily session's steps and the pattern step's queue (`SessionFlow`).
 *
 * The session runs: delayed probes → vocabulary cards → pattern cards ("Formen & Muster") →
 * mixed training → next topic. The probe and pattern steps exist only on days they have something
 * to serve; every other step always shows. Kept pure so the composition is tested without
 * mounting the flow.
 */
import type { CardRef } from './srs';
import { planReview, type ReviewContext, type ReviewGate, type ReviewPlanResult } from './decks';

/**
 * A step's id. The ids are stored in the per-day resume point, so they never change meaning:
 * 0 probes, 1 vocabulary cards, 2 training, 3 next topic, and 4 the pattern step (Formen and
 * Muster cards), which runs between 1 and 2. Order comes from `STEP_ORDER`, never from comparing ids.
 */
export type SessionStep = 0 | 1 | 2 | 3 | 4;

export const STEP_ORDER: readonly SessionStep[] = [0, 1, 4, 2, 3];

/**
 * Cards in the pattern step: due ones first, then fresh ones under the pattern family's own daily
 * ration (`PATTERN_DAILY_NEW_CARDS`), in the order the weak focuses set (`orderPatternFresh`,
 * src/lib/pattern-pacing.ts) — the same order the Karten run deals. A Formen card asks up to three forms, so ten cards is about as long as the
 * vocabulary step. A heuristic, not a measured optimum.
 */
export const PATTERN_STEP_CARDS = 10;

/**
 * The pattern step's queue: the pattern family (Formen and Muster cards) through the one queue
 * rule, gated as the session's vocabulary step is, never spending the vocabulary ration (ADR 0029).
 */
export function planPatternStep<C extends CardRef>(
  cards: readonly C[],
  gate: ReviewGate,
  ctx: ReviewContext,
  now?: Date,
): ReviewPlanResult<C> {
  return planReview(cards, gate, ctx, {
    family: 'pattern',
    maxDue: PATTERN_STEP_CARDS,
    maxTotal: PATTERN_STEP_CARDS,
    now,
  });
}

/** Which steps today's session shows, in order. An empty pattern queue has no step at all. */
export function sessionSteps({
  probes,
  patternCards,
}: {
  probes: boolean;
  patternCards: number;
}): SessionStep[] {
  return STEP_ORDER.filter(
    (s) => (s !== 0 || probes) && (s !== 4 || patternCards > 0),
  ) as SessionStep[];
}

/** Whether `a` comes before `b` in the session. */
export function stepBefore(a: SessionStep, b: SessionStep): boolean {
  return STEP_ORDER.indexOf(a) < STEP_ORDER.indexOf(b);
}

/**
 * The first of `steps` after `step` — whether or not `step` itself is among them, so a resume
 * point at a step that no longer exists today moves on rather than back. The last step is its
 * own successor.
 */
export function nextStep(steps: readonly SessionStep[], step: SessionStep): SessionStep {
  return steps.find((s) => stepBefore(step, s)) ?? 3;
}
