import { describe, it, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runTurn } from "../lib/openai-turn.js";

describe("runTurn", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("parses model JSON and returns normalized fields", async () => {
    globalThis.fetch = mock.fn(async () => ({
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          model: "gpt-4.1-mini",
          usage: { total_tokens: 10 },
          choices: [
            {
              message: {
                content: JSON.stringify({
                  phase: "clarify",
                  question: {
                    text: "Sidebar?",
                    choices: [
                      { id: "a", label: "Yes" },
                      { id: "b", label: "No" },
                    ],
                  },
                  wireframes: [
                    { id: "a", title: "With", summary: "", html: "<div>1</div>" },
                    { id: "b", title: "Without", summary: "", html: "<div>2</div>" },
                  ],
                }),
              },
            },
          ],
        });
      },
    }));

    const result = await runTurn({
      apiKey: "sk-test",
      request: "dashboard",
      history: [],
      userMessage: "dashboard",
    });

    assert.equal(result.phase, "clarify");
    assert.equal(result.wireframes.length, 2);
    assert.equal(result.question.text, "Sidebar?");
    assert.equal(result.model, "gpt-4.1-mini");
  });

  it("throws on OpenAI error", async () => {
    globalThis.fetch = mock.fn(async () => ({
      ok: false,
      status: 401,
      async text() {
        return JSON.stringify({ error: { message: "bad key" } });
      },
    }));

    await assert.rejects(
      () =>
        runTurn({
          apiKey: "x",
          request: "x",
          history: [],
          userMessage: "x",
        }),
      /bad key/
    );
  });
});
