import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PHASES, buildChecklist, isValidPhase } from "../lib/phases.js";

describe("phases", () => {
  it("exports five phases in order, ending in built", () => {
    assert.deepEqual(
      PHASES.map((p) => p.id),
      ["intake", "clarify", "approaches", "refine", "built"]
    );
  });

  it("marks active phase and prior as done", () => {
    const list = buildChecklist("approaches");
    assert.equal(list.find((x) => x.id === "intake").status, "done");
    assert.equal(list.find((x) => x.id === "clarify").status, "done");
    assert.equal(list.find((x) => x.id === "approaches").status, "active");
    assert.equal(list.find((x) => x.id === "refine").status, "pending");
    assert.equal(list.find((x) => x.id === "built").status, "pending");
  });

  it("when built, all prior done and built active", () => {
    const list = buildChecklist("built");
    assert.ok(list.every((x) => x.status === "done" || x.id === "built"));
    assert.equal(list.find((x) => x.id === "built").status, "active");
  });

  it("isValidPhase accepts new phase list, rejects legacy", () => {
    assert.equal(isValidPhase("built"), true);
    assert.equal(isValidPhase("locked"), false);
  });
});
