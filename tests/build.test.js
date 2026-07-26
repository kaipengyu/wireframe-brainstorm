import { describe, it, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runBuild, BUILD_PROMPT, USWDS_CDN_LINKS } from "../lib/build.js";

describe("BUILD_PROMPT", () => {
  it("includes cheatsheet tokens and CDN lines", () => {
    assert.ok(BUILD_PROMPT.includes("usa-banner"));
    assert.ok(BUILD_PROMPT.includes("usa-identifier"));
    assert.ok(BUILD_PROMPT.includes("uswds.min.css"));
    assert.match(BUILD_PROMPT, /Return ONLY JSON/i);
  });

  it("exposes USWDS_CDN_LINKS array of three strings", () => {
    assert.equal(USWDS_CDN_LINKS.length, 3);
    for (const link of USWDS_CDN_LINKS) {
      assert.match(link, /jsdelivr\.net.*uswds/);
    }
  });
});

describe("runBuild", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function fakeResponse(html) {
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          model: "gpt-4.1-mini",
          usage: {},
          choices: [{ message: { content: JSON.stringify({ html }) } }],
        });
      },
    };
  }

  const goodSession = {
    request: { text: "landing page", referenceUrl: null, referenceImage: null },
    messages: [],
    wireframes: [
      { id: "a", title: "Hero + cards", summary: "", html: "<div>a</div>" },
    ],
    selectedId: "a",
  };

  const goodHtml = `<!doctype html><html><head><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/css/uswds.min.css"></head><body class="usa-body"><section class="usa-banner">gov</section><header class="usa-header usa-header--basic"></header><main></main><footer class="usa-identifier"></footer></body></html>`;

  it("returns validated html on happy path", async () => {
    globalThis.fetch = mock.fn(async () => fakeResponse(goodHtml));
    const out = await runBuild({ apiKey: "sk-test", session: goodSession });
    assert.equal(out.html, goodHtml);
    assert.equal(out.model, "gpt-4.1-mini");
  });

  it("rejects html missing USWDS stylesheet link", async () => {
    globalThis.fetch = mock.fn(async () =>
      fakeResponse("<!doctype html><html><body></body></html>")
    );
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /uswds/i
    );
  });

  it("rejects html not starting with doctype/html tag", async () => {
    globalThis.fetch = mock.fn(async () =>
      fakeResponse('<div class="usa-alert">uswds.min.css</div>')
    );
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /html document/i
    );
  });

  it("rejects html larger than 80KB", async () => {
    const big =
      '<!doctype html><html><head><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/css/uswds.min.css"></head><body>' +
      "x".repeat(90000) +
      "</body></html>";
    globalThis.fetch = mock.fn(async () => fakeResponse(big));
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /too large/i
    );
  });

  it("throws when session has no selectedId", async () => {
    globalThis.fetch = mock.fn(async () => fakeResponse(goodHtml));
    await assert.rejects(
      () =>
        runBuild({
          apiKey: "sk-test",
          session: { ...goodSession, selectedId: null },
        }),
      /selected/i
    );
  });

  it("passes reference image on build call", async () => {
    let captured;
    globalThis.fetch = mock.fn(async (_, init) => {
      captured = JSON.parse(init.body);
      return fakeResponse(goodHtml);
    });
    await runBuild({
      apiKey: "sk-test",
      session: {
        ...goodSession,
        request: {
          text: "clone",
          referenceUrl: null,
          referenceImage: {
            mediaType: "image/png",
            dataUrl: "data:image/png;base64,AAAA",
          },
        },
      },
    });
    const userMsg = captured.messages.find((m) => m.role === "user");
    assert.ok(Array.isArray(userMsg.content));
    assert.ok(userMsg.content.some((p) => p.type === "image_url"));
  });

  it("accepts html with uswds-init.min.js link", async () => {
    const htmlWithInit = `<!doctype html><html><head><script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/js/uswds-init.min.js"></script></head><body></body></html>`;
    globalThis.fetch = mock.fn(async () => fakeResponse(htmlWithInit));
    const out = await runBuild({ apiKey: "sk-test", session: goodSession });
    assert.equal(out.html, htmlWithInit);
  });
});
