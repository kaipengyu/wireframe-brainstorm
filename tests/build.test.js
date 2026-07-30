import { describe, it, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runBuild, BUILD_PROMPT, THEME_HEAD_LINKS } from "../lib/build.js";

describe("BUILD_PROMPT", () => {
  it("includes NCBI theme links and chrome classes", () => {
    assert.ok(BUILD_PROMPT.includes("styles.css"));
    assert.ok(BUILD_PROMPT.includes("custom.css"));
    assert.ok(BUILD_PROMPT.includes("ncbi-header"));
    assert.ok(BUILD_PROMPT.includes("ncbi-footer"));
    assert.ok(BUILD_PROMPT.includes("ncbi-hero"));
    assert.ok(BUILD_PROMPT.includes("placeholder-icon.svg"));
    assert.match(BUILD_PROMPT, /solid colors? only|No photo/i);
    assert.match(BUILD_PROMPT, /light text|Contrast/i);
    assert.match(BUILD_PROMPT, /Return ONLY JSON/i);
  });

  it("exposes THEME_HEAD_LINKS with styles + custom css", () => {
    assert.ok(THEME_HEAD_LINKS.some((l) => /styles\.css/.test(l)));
    assert.ok(THEME_HEAD_LINKS.some((l) => /custom\.css/.test(l)));
    assert.ok(THEME_HEAD_LINKS.some((l) => /uswds-init/.test(l)));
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

  const goodHtml = `<!doctype html><html><head>
<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds-init.min.js"></script>
<link rel="stylesheet" href="styles.css" />
<link rel="stylesheet" href="custom.css" />
</head><body>
<header class="usa-header"><div class="ncbi-header">NCBI</div></header>
<main id="maincontent"></main>
<footer class="ncbi-footer">foot</footer>
<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds.min.js"></script>
</body></html>`;

  it("returns validated html on happy path", async () => {
    globalThis.fetch = mock.fn(async () => fakeResponse(goodHtml));
    const out = await runBuild({ apiKey: "sk-test", session: goodSession });
    assert.equal(out.html, goodHtml);
  });

  it("rejects html missing theme stylesheets", async () => {
    globalThis.fetch = mock.fn(async () =>
      fakeResponse(
        `<!doctype html><html><head><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/css/uswds.min.css"></head><body><div class="ncbi-header"></div><div class="ncbi-footer"></div></body></html>`
      )
    );
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /theme|styles\.css|custom\.css/i
    );
  });

  it("rejects html missing ncbi-header or ncbi-footer", async () => {
    globalThis.fetch = mock.fn(async () =>
      fakeResponse(
        `<!doctype html><html><head><link rel="stylesheet" href="styles.css" /><link rel="stylesheet" href="custom.css" /></head><body><main></main></body></html>`
      )
    );
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /ncbi-header|ncbi-footer/i
    );
  });

  it("rejects html not starting with doctype/html tag", async () => {
    globalThis.fetch = mock.fn(async () =>
      fakeResponse('<div class="ncbi-header">styles.css custom.css</div>')
    );
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /html document/i
    );
  });

  it("rejects html larger than 80KB", async () => {
    const big =
      '<!doctype html><html><head><link rel="stylesheet" href="styles.css" /><link rel="stylesheet" href="custom.css" /></head><body><div class="ncbi-header"></div><div class="ncbi-footer"></div>' +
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
});
