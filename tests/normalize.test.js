import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeTurnResult } from "../lib/normalize.js";

describe("normalizeTurnResult", () => {
  it("caps wireframes at 3 and fills defaults", () => {
    const out = normalizeTurnResult({
      phase: "refine",
      question: { text: "Q?", choices: [{ id: "a", label: "Yes" }] },
      wireframes: [
        { id: "a", title: "A", html: "<div>a</div>" },
        { id: "b", title: "B", html: "<div>b</div>" },
        { id: "c", title: "C", html: "<div>c</div>" },
        { id: "d", title: "D", html: "<div>d</div>" },
      ],
    });
    assert.equal(out.phase, "refine");
    assert.equal(out.wireframes.length, 3);
    assert.equal(out.question.choices[0].label, "Yes");
  });

  it("rejects locked phase from model (maps to refine)", () => {
    const out = normalizeTurnResult({
      phase: "locked",
      question: { text: "x", choices: [{ id: "a", label: "a" }] },
      wireframes: [{ title: "T", html: "<div/>" }],
    });
    assert.equal(out.phase, "refine");
  });

  it("assigns missing wireframe ids", () => {
    const out = normalizeTurnResult({
      phase: "clarify",
      question: { text: "Q", choices: [{ label: "Only" }] },
      wireframes: [{ title: "One", html: "<div>1</div>" }],
    });
    assert.ok(out.wireframes[0].id);
    assert.ok(out.question.choices[0].id);
  });
});
