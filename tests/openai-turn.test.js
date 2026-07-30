import { describe, it, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runTurn, SYSTEM_PROMPT, QUESTION_ONLY_PROMPT } from "../lib/openai-turn.js";

describe("openai-turn prompts", () => {
  it("SYSTEM_PROMPT embeds NCBI cheatsheet and questionKind rule", () => {
    assert.ok(SYSTEM_PROMPT.includes("USWDS"), "no USWDS mention");
    assert.ok(SYSTEM_PROMPT.includes("ncbi-header"), "cheatsheet not injected");
    assert.ok(SYSTEM_PROMPT.includes("questionKind"));
    assert.match(SYSTEM_PROMPT, /clarify.*approaches/i);
    assert.match(SYSTEM_PROMPT, /at most 3 questions/i);
    assert.match(SYSTEM_PROMPT, /at most 5 questions/i);
    assert.match(SYSTEM_PROMPT, /#0071bc/);
  });

  it("QUESTION_ONLY_PROMPT includes questionKind scope", () => {
    assert.ok(QUESTION_ONLY_PROMPT.includes("questionKind"));
    assert.ok(QUESTION_ONLY_PROMPT.includes("scope"));
  });
});

describe("runTurn", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function mockOkResponse(body) {
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          model: "gpt-4.1-mini",
          usage: { total_tokens: 10 },
          choices: [{ message: { content: JSON.stringify(body) } }],
        });
      },
    };
  }

  it("parses model JSON and returns normalized fields", async () => {
    globalThis.fetch = mock.fn(async () =>
      mockOkResponse({
        phase: "clarify",
        questionKind: "layout",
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
      })
    );

    const result = await runTurn({
      apiKey: "sk-test",
      request: { text: "dashboard", referenceUrl: null, referenceImage: null },
      history: [],
      userMessage: "dashboard",
    });

    assert.equal(result.phase, "clarify");
    assert.equal(result.questionKind, "layout");
    assert.equal(result.wireframes.length, 2);
    assert.equal(result.question.text, "Sidebar?");
    assert.equal(result.refreshWireframes, true);
    assert.equal(result.model, "gpt-4.1-mini");
  });

  it("passes image as image_url content part when referenceImage present and firstTurn", async () => {
    let captured;
    globalThis.fetch = mock.fn(async (_, init) => {
      captured = JSON.parse(init.body);
      return mockOkResponse({
        phase: "clarify",
        questionKind: "layout",
        question: { text: "?", choices: [{ id: "a", label: "A" }] },
        wireframes: [{ id: "a", title: "A", html: "<div/>" }],
      });
    });

    await runTurn({
      apiKey: "sk-test",
      request: {
        text: "clone this page",
        referenceUrl: null,
        referenceImage: {
          mediaType: "image/png",
          dataUrl: "data:image/png;base64,AAAA",
        },
      },
      history: [],
      userMessage: "clone this page",
      firstTurn: true,
    });

    const userMsg = captured.messages.find((m) => m.role === "user");
    assert.ok(Array.isArray(userMsg.content), "user content should be array with image_url");
    const imagePart = userMsg.content.find((p) => p.type === "image_url");
    assert.ok(imagePart, "no image_url part");
    assert.equal(imagePart.image_url.url, "data:image/png;base64,AAAA");
  });

  it("does NOT attach image on non-first turn", async () => {
    let captured;
    globalThis.fetch = mock.fn(async (_, init) => {
      captured = JSON.parse(init.body);
      return mockOkResponse({
        phase: "clarify",
        questionKind: "layout",
        question: { text: "?", choices: [{ id: "a", label: "A" }] },
        wireframes: [{ id: "a", title: "A", html: "<div/>" }],
      });
    });

    await runTurn({
      apiKey: "sk-test",
      request: {
        text: "x",
        referenceImage: { mediaType: "image/png", dataUrl: "data:image/png;base64,AAAA" },
      },
      history: [{ role: "user", content: "prior" }],
      userMessage: "next",
      firstTurn: false,
    });

    const userMsg = captured.messages.find((m) => m.role === "user");
    assert.equal(typeof userMsg.content, "string");
  });

  it("appends referenceUrl note to prompt text", async () => {
    let captured;
    globalThis.fetch = mock.fn(async (_, init) => {
      captured = JSON.parse(init.body);
      return mockOkResponse({
        phase: "clarify",
        questionKind: "layout",
        question: { text: "?", choices: [{ id: "a", label: "A" }] },
        wireframes: [{ id: "a", title: "A", html: "<div/>" }],
      });
    });

    await runTurn({
      apiKey: "sk-test",
      request: { text: "x", referenceUrl: "https://example.gov/foo", referenceImage: null },
      history: [],
      userMessage: "x",
      firstTurn: true,
    });

    const userMsg = captured.messages.find((m) => m.role === "user");
    const text =
      typeof userMsg.content === "string"
        ? userMsg.content
        : userMsg.content.find((p) => p.type === "text").text;
    assert.match(text, /Reference URL.*example\.gov\/foo/);
  });

  it("returns scope questionKind with empty wireframes and refreshWireframes false", async () => {
    globalThis.fetch = mock.fn(async () =>
      mockOkResponse({
        phase: "clarify",
        questionKind: "scope",
        question: {
          text: "Audience?",
          choices: [
            { id: "a", label: "Researchers" },
            { id: "b", label: "Public" },
          ],
        },
        wireframes: [],
        refreshWireframes: false,
      })
    );

    const result = await runTurn({
      apiKey: "sk-test",
      request: { text: "blast home", referenceUrl: null, referenceImage: null },
      history: [],
      userMessage: "blast home",
    });

    assert.equal(result.questionKind, "scope");
    assert.equal(result.wireframes.length, 0);
    assert.equal(result.refreshWireframes, false);
    assert.equal(result.question.choices.length, 2);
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
          request: { text: "x" },
          history: [],
          userMessage: "x",
        }),
      /bad key/
    );
  });
});
