import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeTurnResult } from "../lib/normalize.js";

describe("normalizeTurnResult", () => {
  it("caps wireframes at 4 and fills defaults for layout", () => {
    const out = normalizeTurnResult({
      phase: "refine",
      questionKind: "layout",
      question: {
        text: "Q?",
        choices: [
          { id: "a", label: "Yes" },
          { id: "b", label: "No" },
          { id: "c", label: "Maybe" },
          { id: "d", label: "Later" },
          { id: "e", label: "Extra" },
        ],
      },
      wireframes: [
        { id: "a", title: "A", html: "<div>a</div>" },
        { id: "b", title: "B", html: "<div>b</div>" },
        { id: "c", title: "C", html: "<div>c</div>" },
        { id: "d", title: "D", html: "<div>d</div>" },
        { id: "e", title: "E", html: "<div>e</div>" },
      ],
    });
    assert.equal(out.phase, "refine");
    assert.equal(out.questionKind, "layout");
    assert.equal(out.wireframes.length, 4);
    assert.equal(out.question.choices.length, 4);
  });

  it("rejects legacy 'locked' phase (maps to refine)", () => {
    const out = normalizeTurnResult({
      phase: "locked",
      questionKind: "layout",
      question: { text: "x", choices: [{ id: "a", label: "a" }] },
      wireframes: [{ id: "a", title: "T", html: "<div/>" }],
    });
    assert.equal(out.phase, "refine");
  });

  it("rejects legacy 'built' phase from model (maps to refine)", () => {
    const out = normalizeTurnResult({
      phase: "built",
      questionKind: "layout",
      question: { text: "x", choices: [{ id: "a", label: "a" }] },
      wireframes: [{ id: "a", title: "T", html: "<div/>" }],
    });
    assert.equal(out.phase, "refine");
  });

  it("assigns matching ids across choices and wireframes when both missing", () => {
    const out = normalizeTurnResult({
      phase: "clarify",
      questionKind: "layout",
      question: {
        text: "Q",
        choices: [{ label: "First" }, { label: "Second" }],
      },
      wireframes: [
        { title: "First", html: "<div>1</div>" },
        { title: "Second", html: "<div>2</div>" },
      ],
    });
    assert.deepEqual(
      out.question.choices.map((c) => c.id),
      ["a", "b"]
    );
    assert.deepEqual(
      out.wireframes.map((w) => w.id),
      ["a", "b"]
    );
  });

  it("forces pairing when model ids diverge", () => {
    const out = normalizeTurnResult({
      phase: "clarify",
      questionKind: "layout",
      question: {
        text: "Q",
        choices: [
          { id: "x", label: "First" },
          { id: "y", label: "Second" },
        ],
      },
      wireframes: [
        { id: "a", title: "First", html: "<div>1</div>" },
        { id: "b", title: "Second", html: "<div>2</div>" },
      ],
    });
    for (let i = 0; i < out.question.choices.length; i++) {
      assert.equal(out.question.choices[i].id, out.wireframes[i].id);
    }
  });

  it("scope: choices only, empty wireframes", () => {
    const out = normalizeTurnResult({
      phase: "clarify",
      questionKind: "scope",
      question: {
        text: "Who is this for?",
        choices: [
          { id: "x", label: "Researchers" },
          { id: "y", label: "Clinicians" },
        ],
      },
      wireframes: [
        { id: "a", title: "Should ignore", html: "<div/>" },
        { id: "b", title: "Also ignore", html: "<div/>" },
      ],
    });
    assert.equal(out.questionKind, "scope");
    assert.equal(out.wireframes.length, 0);
    assert.equal(out.question.choices.length, 2);
    assert.deepEqual(
      out.question.choices.map((c) => c.id),
      ["a", "b"]
    );
  });

  it("infers scope when no wireframes and kind omitted", () => {
    const out = normalizeTurnResult({
      phase: "clarify",
      question: {
        text: "Goal?",
        choices: [{ label: "Search" }, { label: "Browse" }],
      },
      wireframes: [],
    });
    assert.equal(out.questionKind, "scope");
    assert.equal(out.wireframes.length, 0);
    assert.equal(out.question.choices.length, 2);
  });

  it("infers layout when 2+ wireframes and kind omitted", () => {
    const out = normalizeTurnResult({
      phase: "approaches",
      question: {
        text: "Layout?",
        choices: [{ label: "Hero" }, { label: "Sidebar" }],
      },
      wireframes: [
        { title: "Hero", html: "<div>1</div>" },
        { title: "Sidebar", html: "<div>2</div>" },
      ],
    });
    assert.equal(out.questionKind, "layout");
    assert.equal(out.wireframes.length, 2);
  });
});
