/** Max questions shown per phase (inclusive). */
export const PHASE_CAPS = {
  clarify: 3,
  approaches: 3,
  refine: 5,
};

export function emptyPhaseCounts() {
  return { clarify: 0, approaches: 0, refine: 0 };
}

/**
 * Coerce model-requested phase given counts already shown.
 * Counts are questions already displayed in each phase (before this turn's question).
 */
export function resolvePhaseWithCaps({
  requestedPhase,
  phaseCounts,
  seenPhases = [],
}) {
  const counts = {
    clarify: Number(phaseCounts?.clarify) || 0,
    approaches: Number(phaseCounts?.approaches) || 0,
    refine: Number(phaseCounts?.refine) || 0,
  };
  const seen = Array.isArray(seenPhases) ? seenPhases : [];

  let phase = ["clarify", "approaches", "refine"].includes(requestedPhase)
    ? requestedPhase
    : "clarify";

  // Must visit approaches before refine.
  if (
    phase === "refine" &&
    counts.approaches === 0 &&
    !seen.includes("approaches")
  ) {
    phase = "approaches";
  }

  // Cap: advance when current phase already full.
  if (phase === "clarify" && counts.clarify >= PHASE_CAPS.clarify) {
    phase = "approaches";
  }
  if (
    (phase === "clarify" || phase === "approaches") &&
    counts.approaches >= PHASE_CAPS.approaches
  ) {
    phase = "refine";
  }

  const refineFull = counts.refine >= PHASE_CAPS.refine;
  return { phase, refineFull, counts };
}

export function phaseBudgetNote(phaseCounts) {
  const c = {
    clarify: Number(phaseCounts?.clarify) || 0,
    approaches: Number(phaseCounts?.approaches) || 0,
    refine: Number(phaseCounts?.refine) || 0,
  };
  return `PHASE BUDGET (questions already asked / max):
- clarify: ${c.clarify}/${PHASE_CAPS.clarify}
- approaches: ${c.approaches}/${PHASE_CAPS.approaches}
- refine: ${c.refine}/${PHASE_CAPS.refine}
If a phase is at max, advance to the next phase. After refine max, set question to null-ready by using phase "refine" with a final layout question only if under cap — never exceed caps.`;
}
