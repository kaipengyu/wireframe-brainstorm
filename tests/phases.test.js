import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PHASES, buildChecklist } from "../lib/phases.js";

describe("phases", () => {
  it("exports five phases in order", () => {
    assert.deepEqual(
      PHASES.map((p) => p.id),
      ["intake", "clarify", "approaches", "refine", "locked"]
    );
  });

  it("marks active phase and prior as done", () => {
    const list = buildChecklist("approaches");
    assert.equal(list.find((x) => x.id === "intake").status, "done");
    assert.equal(list.find((x) => x.id === "clarify").status, "done");
    assert.equal(list.find((x) => x.id === "approaches").status, "active");
    assert.equal(list.find((x) => x.id === "refine").status, "pending");
    assert.equal(list.find((x) => x.id === "locked").status, "pending");
  });

  it("when locked, all prior done and locked active", () => {
    const list = buildChecklist("locked");
    assert.ok(list.every((x) => x.status === "done" || x.id === "locked"));
    assert.equal(list.find((x) => x.id === "locked").status, "active");
  });
});
