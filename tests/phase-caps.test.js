import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PHASE_CAPS,
  resolvePhaseWithCaps,
  emptyPhaseCounts,
  phaseBudgetNote,
} from "../lib/phase-caps.js";

describe("phase caps", () => {
  it("exports caps clarify 3, approaches 3, refine 5", () => {
    assert.equal(PHASE_CAPS.clarify, 3);
    assert.equal(PHASE_CAPS.approaches, 3);
    assert.equal(PHASE_CAPS.refine, 5);
  });

  it("keeps clarify while under cap", () => {
    const out = resolvePhaseWithCaps({
      requestedPhase: "clarify",
      phaseCounts: { clarify: 2, approaches: 0, refine: 0 },
    });
    assert.equal(out.phase, "clarify");
    assert.equal(out.refineFull, false);
  });

  it("forces approaches when clarify at cap", () => {
    const out = resolvePhaseWithCaps({
      requestedPhase: "clarify",
      phaseCounts: { clarify: 3, approaches: 0, refine: 0 },
    });
    assert.equal(out.phase, "approaches");
  });

  it("forces refine when approaches at cap", () => {
    const out = resolvePhaseWithCaps({
      requestedPhase: "approaches",
      phaseCounts: { clarify: 3, approaches: 3, refine: 0 },
      seenPhases: ["clarify", "approaches"],
    });
    assert.equal(out.phase, "refine");
  });

  it("blocks refine until approaches started", () => {
    const out = resolvePhaseWithCaps({
      requestedPhase: "refine",
      phaseCounts: { clarify: 2, approaches: 0, refine: 0 },
      seenPhases: ["clarify"],
    });
    assert.equal(out.phase, "approaches");
  });

  it("marks refineFull when refine at cap", () => {
    const out = resolvePhaseWithCaps({
      requestedPhase: "refine",
      phaseCounts: { clarify: 3, approaches: 2, refine: 5 },
      seenPhases: ["clarify", "approaches", "refine"],
    });
    assert.equal(out.phase, "refine");
    assert.equal(out.refineFull, true);
  });

  it("phaseBudgetNote lists counts", () => {
    const note = phaseBudgetNote(emptyPhaseCounts());
    assert.match(note, /clarify: 0\/3/);
    assert.match(note, /approaches: 0\/3/);
    assert.match(note, /refine: 0\/5/);
  });
});
