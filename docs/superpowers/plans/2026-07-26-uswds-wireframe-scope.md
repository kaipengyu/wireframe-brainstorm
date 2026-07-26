# USWDS Wireframe Brainstormer — Scope Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rescope the app into a USWDS Wireframe Brainstormer with screenshot/URL reference input, USWDS-grounded thumbnails, and a Build button that produces a full USWDS HTML page rendered inline.

**Architecture:** Incremental refactor of existing Node HTTP + vanilla JS. Add `built` phase (replacing `locked`), extend session with `selectedId` + `built.html` + structured `request` object, add `/api/build` endpoint (drops `/api/lock`), inject a bundled USWDS cheatsheet into system prompts, add multimodal (image) support to OpenAI calls.

**Tech Stack:** Node.js (built-in `http`, `node:test`), vanilla JS + CSS, OpenAI Chat Completions API (multimodal), USWDS 3.x via jsDelivr CDN.

**Spec reference:** `docs/superpowers/specs/2026-07-26-uswds-wireframe-scope-design.md`

---

## Task 1: Rename `locked` phase to `built`

**Files:**
- Modify: `lib/phases.js`
- Test: `tests/phases.test.js`

- [ ] **Step 1: Update failing test**

Replace `tests/phases.test.js` contents:

```js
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
```

- [ ] **Step 2: Run tests, expect failure**

Run: `node --test tests/phases.test.js`
Expected: FAIL (`built` not in PHASES).

- [ ] **Step 3: Update `lib/phases.js`**

Replace file contents:

```js
export const PHASES = [
  { id: "intake", label: "Intake" },
  { id: "clarify", label: "Clarify" },
  { id: "approaches", label: "Approaches" },
  { id: "refine", label: "Refine" },
  { id: "built", label: "Built" },
];

const ORDER = PHASES.map((p) => p.id);

export function buildChecklist(phase) {
  const idx = ORDER.indexOf(phase);
  const activeIdx = idx < 0 ? 0 : idx;
  return PHASES.map((p, i) => ({
    id: p.id,
    label: p.label,
    status: i < activeIdx ? "done" : i === activeIdx ? "active" : "pending",
  }));
}

export function isValidPhase(phase) {
  return ORDER.includes(phase);
}
```

- [ ] **Step 4: Run tests, expect pass**

Run: `node --test tests/phases.test.js`
Expected: PASS (4/4).

- [ ] **Step 5: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add lib/phases.js tests/phases.test.js
git commit -m "Rename 'locked' phase to 'built' in phase model."
```

---

## Task 2: Extend session model (structured request, selectedId, built, drop lockedId)

**Files:**
- Modify: `lib/session.js`
- Test: `tests/session.test.js`

- [ ] **Step 1: Rewrite `tests/session.test.js`**

Replace contents:

```js
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  getSession,
  setSelected,
  setBuilt,
  toPublic,
  clearSessions,
} from "../lib/session.js";

describe("session", () => {
  beforeEach(() => clearSessions());

  it("createSession stores structured request and starts at clarify", () => {
    const s = createSession({ text: "login page" });
    assert.ok(s.id);
    assert.equal(s.request.text, "login page");
    assert.equal(s.request.referenceUrl, null);
    assert.equal(s.request.referenceImage, null);
    assert.equal(s.phase, "clarify");
    assert.equal(s.selectedId, null);
    assert.equal(s.built, null);
    assert.equal(getSession(s.id), s);
  });

  it("createSession accepts reference image + url", () => {
    const s = createSession({
      text: "dash",
      referenceUrl: "https://example.gov/page",
      referenceImage: {
        mediaType: "image/png",
        dataUrl: "data:image/png;base64,AAAA",
      },
    });
    assert.equal(s.request.referenceUrl, "https://example.gov/page");
    assert.equal(s.request.referenceImage.mediaType, "image/png");
    assert.match(s.request.referenceImage.dataUrl, /^data:image\/png/);
  });

  it("createSession trims text and rejects empty", () => {
    const s = createSession({ text: "  x  " });
    assert.equal(s.request.text, "x");
    assert.throws(() => createSession({ text: "" }), /text/i);
    assert.throws(() => createSession({}), /text/i);
  });

  it("setSelected updates selectedId if wireframe exists", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [
      { id: "a", title: "A", summary: "", html: "<div/>" },
      { id: "b", title: "B", summary: "", html: "<div/>" },
    ];
    setSelected(s.id, "b");
    assert.equal(getSession(s.id).selectedId, "b");
  });

  it("setSelected throws for unknown id", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    assert.throws(() => setSelected(s.id, "z"), /wireframe/i);
  });

  it("setBuilt requires selectedId and moves phase to built", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    setSelected(s.id, "a");
    const built = setBuilt(s.id, "<!doctype html><html></html>");
    assert.equal(built.phase, "built");
    assert.equal(built.built.html, "<!doctype html><html></html>");
    assert.equal(built.question, null);
  });

  it("setBuilt throws when no selectedId", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    assert.throws(() => setBuilt(s.id, "<html/>"), /selected/i);
  });

  it("setBuilt throws when already built", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    setSelected(s.id, "a");
    setBuilt(s.id, "<html/>");
    assert.throws(() => setBuilt(s.id, "<html/>"), /already/i);
  });

  it("toPublic includes new fields", () => {
    const s = createSession({ text: "x" });
    const pub = toPublic(s);
    assert.equal(pub.sessionId, s.id);
    assert.equal(pub.selectedId, null);
    assert.equal(pub.built, null);
    assert.equal(pub.request.text, "x");
    assert.ok(Array.isArray(pub.checklist));
    assert.equal(pub.checklist.find((c) => c.id === "clarify").status, "active");
  });
});
```

- [ ] **Step 2: Run tests, expect failure**

Run: `node --test tests/session.test.js`
Expected: FAIL (new signature, missing exports).

- [ ] **Step 3: Rewrite `lib/session.js`**

Replace file contents:

```js
import { randomUUID } from "node:crypto";
import { buildChecklist } from "./phases.js";

const sessions = new Map();

export function clearSessions() {
  sessions.clear();
}

/**
 * @param {{ text: string, referenceUrl?: string|null, referenceImage?: { mediaType: string, dataUrl: string }|null }} input
 */
export function createSession(input) {
  const text = String(input?.text ?? "").trim();
  if (!text) throw new Error("request text is required");
  const id = randomUUID();
  const session = {
    id,
    createdAt: Date.now(),
    phase: "clarify",
    request: {
      text,
      referenceUrl: input.referenceUrl ? String(input.referenceUrl) : null,
      referenceImage: input.referenceImage
        ? {
            mediaType: String(input.referenceImage.mediaType),
            dataUrl: String(input.referenceImage.dataUrl),
          }
        : null,
    },
    messages: [],
    question: null,
    wireframes: [],
    selectedId: null,
    built: null,
  };
  sessions.set(id, session);
  return session;
}

export function getSession(id) {
  return sessions.get(id) || null;
}

export function setSelected(sessionId, wireframeId) {
  const s = getSession(sessionId);
  if (!s) throw new Error("session not found");
  const wf = (s.wireframes || []).find((w) => w.id === wireframeId);
  if (!wf) throw new Error("wireframe not found");
  s.selectedId = wireframeId;
  return s;
}

export function setBuilt(sessionId, html) {
  const s = getSession(sessionId);
  if (!s) throw new Error("session not found");
  if (s.phase === "built") throw new Error("session already built");
  if (!s.selectedId) throw new Error("no selected direction");
  s.built = { html: String(html) };
  s.phase = "built";
  s.question = null;
  return s;
}

export function toPublic(session, extras = {}) {
  return {
    sessionId: session.id,
    phase: session.phase,
    request: session.request,
    checklist: buildChecklist(session.phase),
    question: session.phase === "built" ? null : session.question,
    wireframes: session.wireframes || [],
    selectedId: session.selectedId,
    built: session.built,
    ...extras,
  };
}
```

- [ ] **Step 4: Run tests, expect pass**

Run: `node --test tests/session.test.js`
Expected: PASS (9/9).

- [ ] **Step 5: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add lib/session.js tests/session.test.js
git commit -m "Session: structured request, selectedId, built fields; drop lockedId."
```

---

## Task 3: Enforce choice ↔ wireframe id pairing in normalize

**Files:**
- Modify: `lib/normalize.js`
- Test: `tests/normalize.test.js`

- [ ] **Step 1: Update `tests/normalize.test.js`**

Replace contents:

```js
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeTurnResult } from "../lib/normalize.js";

describe("normalizeTurnResult", () => {
  it("caps wireframes at 4 and fills defaults", () => {
    const out = normalizeTurnResult({
      phase: "refine",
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
    assert.equal(out.wireframes.length, 4);
    assert.equal(out.question.choices.length, 4);
  });

  it("rejects legacy 'locked' phase (maps to refine)", () => {
    const out = normalizeTurnResult({
      phase: "locked",
      question: { text: "x", choices: [{ id: "a", label: "a" }] },
      wireframes: [{ id: "a", title: "T", html: "<div/>" }],
    });
    assert.equal(out.phase, "refine");
  });

  it("rejects legacy 'built' phase from model (maps to refine)", () => {
    const out = normalizeTurnResult({
      phase: "built",
      question: { text: "x", choices: [{ id: "a", label: "a" }] },
      wireframes: [{ id: "a", title: "T", html: "<div/>" }],
    });
    assert.equal(out.phase, "refine");
  });

  it("assigns matching ids across choices and wireframes when both missing", () => {
    const out = normalizeTurnResult({
      phase: "clarify",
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
    // choice[i].id === wireframes[i].id after normalization
    for (let i = 0; i < out.question.choices.length; i++) {
      assert.equal(out.question.choices[i].id, out.wireframes[i].id);
    }
  });
});
```

- [ ] **Step 2: Run tests, expect failure**

Run: `node --test tests/normalize.test.js`
Expected: FAIL (pairing not enforced, cap at 3).

- [ ] **Step 3: Rewrite `lib/normalize.js`**

Replace file contents:

```js
import { isValidPhase } from "./phases.js";

const IDS = ["a", "b", "c", "d"];
const ALLOWED_PHASES = new Set(["clarify", "approaches", "refine"]);

export function normalizeTurnResult(raw) {
  let phase = String(raw?.phase || "clarify");
  if (!ALLOWED_PHASES.has(phase) || !isValidPhase(phase)) {
    // Legacy 'locked'/'built' from the model → treat as refine (user drives Build).
    phase = "clarify";
    if (raw?.phase === "locked" || raw?.phase === "built" || raw?.phase === "refine") {
      phase = "refine";
    }
  }

  const qRaw = raw?.question || {};
  const rawChoices = Array.isArray(qRaw.choices) ? qRaw.choices.slice(0, 4) : [];
  const rawFrames = Array.isArray(raw?.wireframes) ? raw.wireframes.slice(0, 4) : [];

  // Pair 1:1 by position, use IDS[i] to guarantee alignment regardless of model output.
  const pairLen = Math.min(rawChoices.length, rawFrames.length) || rawChoices.length || rawFrames.length;

  const choices = rawChoices.slice(0, pairLen).map((c, i) => ({
    id: IDS[i] || `c${i}`,
    label: String(c.label || c.text || `Option ${i + 1}`),
  }));

  const wireframes = rawFrames.slice(0, pairLen).map((w, i) => ({
    id: IDS[i] || `c${i}`,
    title: String(w.title || `Option ${IDS[i] || i}`),
    summary: String(w.summary || ""),
    html: String(w.html || "<div>Empty wireframe</div>"),
  }));

  const question =
    qRaw.text || choices.length
      ? { text: String(qRaw.text || "Which direction?"), choices }
      : null;

  return { phase, question, wireframes };
}
```

- [ ] **Step 4: Run tests, expect pass**

Run: `node --test tests/normalize.test.js`
Expected: PASS (5/5).

- [ ] **Step 5: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add lib/normalize.js tests/normalize.test.js
git commit -m "Normalize: enforce 1:1 pairing of choice/wireframe ids; cap 4."
```

---

## Task 4: Add USWDS cheatsheet reference file

**Files:**
- Create: `lib/uswds-patterns.md`
- Test: `tests/uswds-patterns.test.js`

- [ ] **Step 1: Write failing test**

Create `tests/uswds-patterns.test.js`:

```js
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHEATSHEET = fs.readFileSync(
  path.join(__dirname, "..", "lib", "uswds-patterns.md"),
  "utf8"
);

describe("uswds-patterns cheatsheet", () => {
  it("mentions core USWDS components", () => {
    for (const token of [
      "usa-banner",
      "usa-header",
      "usa-hero",
      "usa-nav",
      "usa-card",
      "usa-alert",
      "usa-button",
      "usa-form",
      "usa-table",
      "usa-footer",
      "usa-identifier",
      "usa-sidenav",
    ]) {
      assert.ok(CHEATSHEET.includes(token), `missing ${token}`);
    }
  });

  it("names USWDS color tokens", () => {
    assert.ok(CHEATSHEET.includes("#005ea2"));
  });

  it("stays under 5KB (prompt budget)", () => {
    assert.ok(CHEATSHEET.length < 5000, `size=${CHEATSHEET.length}`);
  });
});
```

- [ ] **Step 2: Run test, expect failure**

Run: `node --test tests/uswds-patterns.test.js`
Expected: FAIL (file not found).

- [ ] **Step 3: Create `lib/uswds-patterns.md`**

Write file contents:

```markdown
# USWDS 3.x quick reference

## Page skeleton
- `<body>` wraps everything; order: usa-banner → header → main → footer → usa-identifier.
- Layout containers: `usa-section`, `grid-container`, `grid-row`, `grid-col-{n}` / `desktop:grid-col-{n}`.
- Fonts ship with USWDS: Source Sans 3 (body), Merriweather (serif accent).

## Color tokens (use verbatim)
- Primary `#005ea2` (buttons, links, header band)
- Primary-dark `#00405a` (hover)
- Base `#71767a`, base-dark `#3d4551`, base-darkest `#1b1b1b`
- Base-lightest `#f0f0f0` (surfaces), white `#ffffff`
- Accent-warm `#fa9441`, accent-cool `#00bde3`
- Error `#d54309`, warning `#ffbe2e`, success `#00a91c`, info `#00bde3`

## Components (class + when to use)
- `usa-banner` — official gov site banner; ALWAYS at top of page.
- `usa-header` `usa-header--basic` — simple site header + top nav.
- `usa-header--extended` — mega-menu header with secondary nav row.
- `usa-nav` / `usa-nav__primary` — primary nav inside header.
- `usa-sidenav` — vertical sub-navigation in a sidebar.
- `usa-hero` — full-bleed intro band with heading + CTA.
- `usa-card` / `usa-card__container` / `__header` / `__body` / `__footer` — content card.
- `usa-alert` `usa-alert--info|--warning|--error|--success` — inline status.
- `usa-button` — primary CTA. Modifiers: `--secondary`, `--outline`, `--accent-cool`, `--big`, `--unstyled`.
- `usa-form` — form wrapper. Inside: `usa-label`, `usa-input`, `usa-textarea`, `usa-select`, `usa-checkbox`, `usa-radio`.
- `usa-table` `usa-table--borderless` `usa-table--striped` — data table.
- `usa-accordion` — collapsible sections.
- `usa-modal` — dialog (requires uswds.js init).
- `usa-breadcrumb` — hierarchy trail.
- `usa-footer` `usa-footer--big|--medium|--slim` — site footer.
- `usa-identifier` — agency identity block; ALWAYS at bottom of page.
- `usa-search` — search box (small/medium/big).
- `usa-tag` — inline label/badge.
- `usa-process-list` — numbered vertical steps.
- `usa-step-indicator` — horizontal progress steps for wizards.
- `usa-summary-box` — highlighted callout block.
- `usa-collection` — list of items (news, resources).
- `usa-icon-list` — bulleted list with icons.

## Do / Don't
- Do use class names verbatim; no custom class names for the primitives above.
- Do include `usa-banner` at top and `usa-identifier` at bottom of every page.
- Do use USWDS color tokens; do not invent hexes.
- Don't add custom fonts, custom CSS frameworks, or ad-hoc utility classes.
- Don't rely on JS beyond the USWDS bundle for interactive components.
```

- [ ] **Step 4: Run tests, expect pass**

Run: `node --test tests/uswds-patterns.test.js`
Expected: PASS (3/3).

- [ ] **Step 5: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add lib/uswds-patterns.md tests/uswds-patterns.test.js
git commit -m "Add USWDS pattern cheatsheet for prompt injection."
```

---

## Task 5: Update Q&A prompts to inject USWDS cheatsheet + pairing rule + polished thumbnail spec

**Files:**
- Modify: `lib/openai-turn.js`
- Test: `tests/openai-turn.test.js`

- [ ] **Step 1: Update `tests/openai-turn.test.js`**

Replace contents:

```js
import { describe, it, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runTurn, SYSTEM_PROMPT, QUESTION_ONLY_PROMPT } from "../lib/openai-turn.js";

describe("openai-turn prompts", () => {
  it("SYSTEM_PROMPT embeds USWDS cheatsheet and pairing rule", () => {
    assert.ok(SYSTEM_PROMPT.includes("USWDS"), "no USWDS mention");
    assert.ok(SYSTEM_PROMPT.includes("usa-banner"), "cheatsheet not injected");
    assert.match(SYSTEM_PROMPT, /choices\[i\]\.id.*wireframes\[i\]\.id/i);
    assert.match(SYSTEM_PROMPT, /#005ea2/);
  });

  it("QUESTION_ONLY_PROMPT includes pairing rule", () => {
    assert.match(QUESTION_ONLY_PROMPT, /choices\[i\]\.id.*wireframes\[i\]\.id/i);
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
    assert.equal(result.wireframes.length, 2);
    assert.equal(result.question.text, "Sidebar?");
    assert.equal(result.model, "gpt-4.1-mini");
  });

  it("passes image as image_url content part when referenceImage present and firstTurn", async () => {
    let captured;
    globalThis.fetch = mock.fn(async (_, init) => {
      captured = JSON.parse(init.body);
      return mockOkResponse({
        phase: "clarify",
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
```

- [ ] **Step 2: Run tests, expect failure**

Run: `node --test tests/openai-turn.test.js`
Expected: FAIL (cheatsheet not injected, image path missing, request signature).

- [ ] **Step 3: Rewrite `lib/openai-turn.js`**

Replace file contents:

```js
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeTurnResult } from "./normalize.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHEATSHEET = fs.readFileSync(
  path.join(__dirname, "uswds-patterns.md"),
  "utf8"
);

const THUMB_STYLE = `Thumbnail HTML rules (each wireframe.html):
- Max-width 320px, max-height 150px, HTML <= 20 lines.
- Inline styles only. Font family: "Source Sans 3", system-ui, sans-serif.
- Header band: solid #005ea2, 40px tall, white "SITE" label left.
- Content blocks: fill #f0f0f0, 1px solid #a9aeb1, 4px radius.
- Text placeholder bars: #565c65.
- Small region label below each block (nav, hero, card grid, footer...).`;

const PAIRING_RULE = `PAIRING RULE: choices[i].id MUST equal wireframes[i].id. 2-4 options per turn.`;

export const SYSTEM_PROMPT = `You are a USWDS wireframe brainstormer. Ask ONE MC question per turn to narrow low-fi UI directions, grounded in the USWDS pattern library.

Return ONLY JSON:
{
  "phase": "clarify" | "approaches" | "refine",
  "question": { "text": "...", "choices": [{ "id": "a", "label": "..." }] },
  "wireframes": [{ "id": "a", "title": "...", "summary": "...", "html": "<div>...</div>" }],
  "refreshWireframes": true
}

${PAIRING_RULE}
Never use phase "intake" or "built".
Set refreshWireframes false only when prior frames still fit and only the question changes.

${THUMB_STYLE}

Ground every direction in USWDS patterns from the reference below:
---
${CHEATSHEET}
---`;

export const QUESTION_ONLY_PROMPT = `You are a USWDS wireframe brainstormer. Ask ONE clarifying MC question. Do NOT invent wireframes.

Return ONLY JSON:
{
  "phase": "clarify" | "approaches" | "refine",
  "question": { "text": "...", "choices": [{ "id": "a", "label": "..." }] },
  "refreshWireframes": false
}

${PAIRING_RULE}
Never use phase "intake" or "built". Prefer 2-4 short choices.`;

function compactFrames(frames) {
  return (frames || []).map((w) => ({
    id: w.id,
    title: w.title,
    summary: w.summary,
  }));
}

function buildTextBlock({ request, history, frameNote, userMessage }) {
  const urlNote = request?.referenceUrl
    ? `\nReference URL (not fetched): ${request.referenceUrl}`
    : "";
  const imgNote = request?.referenceImage
    ? `\n(A reference screenshot is attached as an image_url part.)`
    : "";
  return `Original design request:
${request?.text || ""}${urlNote}${imgNote}

Conversation so far:
${JSON.stringify(history || [])}

${frameNote}

Latest user message:
${userMessage}

Respond with JSON.`;
}

export async function runTurn({
  apiKey,
  model = "gpt-4.1-mini",
  request,
  history,
  userMessage,
  currentWireframes = [],
  questionOnly = false,
  firstTurn = false,
}) {
  const system = questionOnly ? QUESTION_ONLY_PROMPT : SYSTEM_PROMPT;
  const frameNote = questionOnly
    ? `Existing directions (do not regenerate HTML):\n${JSON.stringify(compactFrames(currentWireframes))}`
    : `Current directions to reshape/prune (titles only — regenerate compact html if refreshWireframes true):\n${JSON.stringify(compactFrames(currentWireframes))}`;

  const text = buildTextBlock({ request, history, frameNote, userMessage });

  const userContent =
    firstTurn && request?.referenceImage
      ? [
          { type: "text", text },
          {
            type: "image_url",
            image_url: { url: request.referenceImage.dataUrl },
          },
        ]
      : text;

  const messages = [
    { role: "system", content: system },
    { role: "user", content: userContent },
  ];

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.5,
      max_tokens: questionOnly ? 400 : 1200,
      response_format: { type: "json_object" },
      messages,
    }),
  });

  const raw = await res.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`OpenAI returned non-JSON (${res.status})`);
  }
  if (!res.ok) {
    throw new Error(data?.error?.message || raw.slice(0, 200));
  }

  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Empty model response");

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("Model did not return valid JSON");
  }

  const normalized = normalizeTurnResult(parsed);
  const refresh =
    !questionOnly &&
    (parsed.refreshWireframes !== false || currentWireframes.length === 0);

  return {
    ...normalized,
    refreshWireframes: refresh,
    model: data.model || model,
    usage: data.usage || null,
  };
}
```

- [ ] **Step 4: Run tests, expect pass**

Run: `node --test tests/openai-turn.test.js`
Expected: PASS (6/6).

- [ ] **Step 5: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add lib/openai-turn.js tests/openai-turn.test.js
git commit -m "openai-turn: USWDS cheatsheet + vision + URL note; pairing rule."
```

---

## Task 6: Add `lib/build.js` for full USWDS HTML generation

**Files:**
- Create: `lib/build.js`
- Test: `tests/build.test.js`

- [ ] **Step 1: Write failing test**

Create `tests/build.test.js`:

```js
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
});
```

- [ ] **Step 2: Run test, expect failure**

Run: `node --test tests/build.test.js`
Expected: FAIL (module not found).

- [ ] **Step 3: Create `lib/build.js`**

```js
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHEATSHEET = fs.readFileSync(
  path.join(__dirname, "uswds-patterns.md"),
  "utf8"
);

const MAX_BYTES = 80 * 1024;

export const USWDS_CDN_LINKS = [
  '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/css/uswds.min.css">',
  '<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/js/uswds-init.min.js"></script>',
  '<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/js/uswds.min.js" defer></script>',
];

export const BUILD_PROMPT = `You produce a single self-contained USWDS 3.x HTML page for the direction the user picked.

REQUIREMENTS:
- One complete HTML document, starting with <!doctype html>.
- Include EXACTLY these three CDN lines inside <head> (uswds-init.min.js and uswds.min.css MUST both appear, uswds.min.js may be deferred at end of <head> or start of <body>):
${USWDS_CDN_LINKS.join("\n")}
- No other external stylesheets or scripts.
- Custom CSS allowed only for minor spacing inside a single <style> block, max 40 lines.
- Only USWDS class names from the cheatsheet below. No custom class names for USWDS primitives.
- Always include usa-banner at the top and usa-identifier at the bottom.
- Fill sections with realistic placeholder copy tied to the user's request.

Return ONLY JSON: {"html": "<!doctype html>..."}

USWDS reference:
---
${CHEATSHEET}
---`;

function buildTextBlock(session) {
  const selected = (session.wireframes || []).find(
    (w) => w.id === session.selectedId
  );
  const urlNote = session.request?.referenceUrl
    ? `\nReference URL (not fetched): ${session.request.referenceUrl}`
    : "";
  const imgNote = session.request?.referenceImage
    ? `\n(A reference screenshot is attached as an image_url part.)`
    : "";
  return `Design request:
${session.request?.text || ""}${urlNote}${imgNote}

Chosen direction:
${JSON.stringify({
  id: selected?.id,
  title: selected?.title,
  summary: selected?.summary,
})}

Conversation history (context only):
${JSON.stringify(session.messages || [])}

Produce the JSON response now.`;
}

function validateHtml(html) {
  if (typeof html !== "string" || html.length === 0) {
    throw new Error("model returned empty html");
  }
  if (Buffer.byteLength(html, "utf8") > MAX_BYTES) {
    throw new Error("built html too large (>80KB)");
  }
  const head = html.trimStart().toLowerCase();
  if (!head.startsWith("<!doctype") && !head.startsWith("<html")) {
    throw new Error("model output is not an html document");
  }
  if (!/uswds(-init|\.min)?\.(css|js)/i.test(html)) {
    throw new Error("built html missing USWDS CDN links");
  }
  return html;
}

export async function runBuild({ apiKey, model = "gpt-4.1-mini", session }) {
  if (!session?.selectedId) {
    throw new Error("no selected direction to build");
  }

  const text = buildTextBlock(session);
  const userContent = session.request?.referenceImage
    ? [
        { type: "text", text },
        {
          type: "image_url",
          image_url: { url: session.request.referenceImage.dataUrl },
        },
      ]
    : text;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: 4000,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: BUILD_PROMPT },
        { role: "user", content: userContent },
      ],
    }),
  });

  const raw = await res.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`OpenAI returned non-JSON (${res.status})`);
  }
  if (!res.ok) {
    throw new Error(data?.error?.message || raw.slice(0, 200));
  }

  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("empty model response");

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("model did not return valid JSON");
  }

  const html = validateHtml(parsed.html);
  return { html, model: data.model || model, usage: data.usage || null };
}
```

- [ ] **Step 4: Run tests, expect pass**

Run: `node --test tests/build.test.js`
Expected: PASS (8/8).

- [ ] **Step 5: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add lib/build.js tests/build.test.js
git commit -m "Add build.js: BUILD_PROMPT + runBuild with USWDS HTML validation."
```

---

## Task 7: Wire server intake payload (text/URL/image) + selectedId + /api/build; drop /api/lock

**Files:**
- Modify: `server.js`

- [ ] **Step 1: Rewrite the two request handler bodies in `server.js`**

Full replacement for the current `/api/turn` handler block (lines 129–258) and `/api/lock` handler block (lines 260–286). Also update the `import` at the top.

Replace the imports block at the top of `server.js`:

```js
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createSession,
  getSession,
  setSelected,
  setBuilt,
  toPublic,
} from "./lib/session.js";
import { runTurn } from "./lib/openai-turn.js";
import { runBuild } from "./lib/build.js";
import {
  checkPasscode,
  issueToken,
  requireAuth,
  passcodeConfigured,
} from "./lib/auth.js";
```

Replace the `/api/turn` handler (starting at `if (req.method === "POST" && url.pathname === "/api/turn")`) with:

```js
  if (req.method === "POST" && url.pathname === "/api/turn") {
    const authErr = requireAuth(req);
    if (authErr) {
      sendJson(res, 401, { error: authErr });
      return;
    }
    try {
      const body = JSON.parse((await readBody(req)) || "{}");
      const apiKey = String(process.env.OPENAI_API_KEY || "").trim();
      if (!apiKey) {
        sendJson(res, 503, {
          error: "OPENAI_API_KEY missing. Set it in .env or the host env.",
        });
        return;
      }

      let session;
      let userMessage;
      let firstTurn = false;

      if (!body.sessionId) {
        const text = String(body.text || body.message || "").trim();
        if (!text) {
          sendJson(res, 400, { error: "text required to start" });
          return;
        }
        if (text.length > 4000) {
          sendJson(res, 400, { error: "text too long (max 4000)" });
          return;
        }

        let referenceImage = null;
        if (body.referenceImageDataUrl) {
          const mediaType = String(body.referenceImageMediaType || "");
          if (!/^image\/(png|jpe?g|webp)$/.test(mediaType)) {
            sendJson(res, 400, { error: "unsupported image media type" });
            return;
          }
          const dataUrl = String(body.referenceImageDataUrl);
          if (!dataUrl.startsWith(`data:${mediaType};base64,`)) {
            sendJson(res, 400, { error: "malformed image data URL" });
            return;
          }
          const b64 = dataUrl.split(",", 2)[1] || "";
          // ~2MB decoded (base64 inflates ~4/3).
          if (b64.length > 2_800_000) {
            sendJson(res, 400, { error: "image exceeds 2MB" });
            return;
          }
          referenceImage = { mediaType, dataUrl };
        }

        let referenceUrl = null;
        if (body.referenceUrl) {
          const raw = String(body.referenceUrl).trim();
          if (!/^https?:\/\//i.test(raw)) {
            sendJson(res, 400, { error: "URL must start with http(s)://" });
            return;
          }
          referenceUrl = raw;
        }

        session = createSession({ text, referenceUrl, referenceImage });
        userMessage = text;
        firstTurn = true;
      } else {
        session = getSession(String(body.sessionId));
        if (!session) {
          sendJson(res, 404, { error: "session not found" });
          return;
        }
        if (session.phase === "built") {
          sendJson(res, 400, { error: "session already built" });
          return;
        }

        if (body.selectedId) {
          try {
            setSelected(session.id, String(body.selectedId));
          } catch (err) {
            sendJson(res, 400, { error: err.message });
            return;
          }
        }

        const choiceId = body.choiceId != null ? String(body.choiceId) : "";
        const message = String(body.message || "").trim();

        // selectedId-only ping: persist selection, return snapshot, DO NOT call the model.
        if (!choiceId && !message) {
          if (!body.selectedId) {
            sendJson(res, 400, { error: "choiceId, message, or selectedId required" });
            return;
          }
          sendJson(res, 200, toPublic(session));
          return;
        }

        if (choiceId && session.question?.choices) {
          const choice = session.question.choices.find((c) => c.id === choiceId);
          userMessage = choice
            ? `Chose ${choiceId}: ${choice.label}`
            : `Chose ${choiceId}`;
          if (message) userMessage += `\nNote: ${message}`;
        } else {
          userMessage = message;
        }
      }

      const snapshot = {
        phase: session.phase,
        question: session.question,
        wireframes: session.wireframes,
      };

      let result;
      try {
        const hasFrames = (session.wireframes || []).length >= 2;
        const userTurns = session.messages.filter((m) => m.role === "user").length;
        const questionOnly = hasFrames && userTurns > 0 && userTurns % 2 === 1;
        result = await runTurn({
          apiKey,
          model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
          request: session.request,
          history: session.messages,
          userMessage,
          currentWireframes: session.wireframes,
          questionOnly,
          firstTurn,
        });
      } catch (err) {
        session.phase = snapshot.phase;
        session.question = snapshot.question;
        session.wireframes = snapshot.wireframes;
        sendJson(res, 500, { error: err.message || "turn failed" });
        return;
      }

      session.messages.push({ role: "user", content: userMessage });
      session.messages.push({
        role: "assistant",
        content: JSON.stringify({
          phase: result.phase,
          question: result.question,
          wireframes: (result.refreshWireframes
            ? result.wireframes
            : session.wireframes
          ).map((w) => ({ id: w.id, title: w.title, summary: w.summary })),
        }),
      });
      session.phase = result.phase;
      session.question =
        result.question ||
        ({
          text: "Anything else to refine before you Build?",
          choices: [
            { id: "a", label: "Looks good — I'll Build" },
            { id: "b", label: "Simplify the layout" },
            { id: "c", label: "Add more detail" },
          ],
        });
      if (result.refreshWireframes && result.wireframes.length >= 2) {
        session.wireframes = result.wireframes;
        // If selectedId no longer matches a wireframe, clear it.
        if (
          session.selectedId &&
          !session.wireframes.find((w) => w.id === session.selectedId)
        ) {
          session.selectedId = null;
        }
      } else if (result.wireframes.length >= 2 && !session.wireframes.length) {
        session.wireframes = result.wireframes;
      }

      sendJson(
        res,
        200,
        toPublic(session, { model: result.model, usage: result.usage })
      );
    } catch (err) {
      sendJson(res, 500, { error: err.message || "turn failed" });
    }
    return;
  }
```

Replace the `/api/lock` block entirely with a new `/api/build` handler:

```js
  if (req.method === "POST" && url.pathname === "/api/build") {
    const authErr = requireAuth(req);
    if (authErr) {
      sendJson(res, 401, { error: authErr });
      return;
    }
    try {
      const body = JSON.parse((await readBody(req)) || "{}");
      const sessionId = String(body.sessionId || "");
      if (!sessionId) {
        sendJson(res, 400, { error: "sessionId required" });
        return;
      }
      const session = getSession(sessionId);
      if (!session) {
        sendJson(res, 404, { error: "session not found" });
        return;
      }
      if (session.phase === "built") {
        sendJson(res, 400, { error: "session already built" });
        return;
      }
      if (!session.selectedId) {
        sendJson(res, 400, { error: "pick a direction first" });
        return;
      }
      const apiKey = String(process.env.OPENAI_API_KEY || "").trim();
      if (!apiKey) {
        sendJson(res, 503, { error: "OPENAI_API_KEY missing." });
        return;
      }

      const result = await runBuild({
        apiKey,
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        session,
      });
      setBuilt(session.id, result.html);
      sendJson(
        res,
        200,
        toPublic(session, { model: result.model, usage: result.usage })
      );
    } catch (err) {
      sendJson(res, 500, { error: err.message || "build failed" });
    }
    return;
  }
```

- [ ] **Step 2: Sanity-run existing tests to confirm no regressions in libs**

Run: `node --test tests/`
Expected: PASS (all previous test suites still pass; `session.test.js` now includes new-field cases).

- [ ] **Step 3: Manually smoke-boot server**

Run in one terminal: `PASSCODE=abc OPENAI_API_KEY=sk-test node server.js`
Expected startup logs:
- `Wireframe brainstorm → http://localhost:3847`
- `OPENAI_API_KEY found in .env.` (or "Set OPENAI_API_KEY..." if the terminal env var wasn't picked up — that's fine for the smoke)
- `PASSCODE gate on.`

Then in another terminal:
```bash
curl -s http://localhost:3847/api/health
```
Expected: JSON with `"ok":true`.

Kill the server (Ctrl-C).

- [ ] **Step 4: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add server.js
git commit -m "Server: intake payload (text/URL/image), selectedId, /api/build; drop /api/lock."
```

---

## Task 8: Frontend HTML — rebrand, intake fields, selectedId gallery, built section

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Replace `public/index.html`**

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>USWDS Wireframe Brainstormer</title>
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <div class="app">
      <section class="gate" id="gate" aria-label="Passcode">
        <p class="brand">USWDS Wireframe Brainstormer</p>
        <h1>Enter passcode</h1>
        <p class="lede">Shared access only. Ask the owner if you need the code.</p>
        <label class="field-label" for="passcode">Passcode</label>
        <input id="passcode" type="password" autocomplete="current-password" />
        <div class="actions">
          <button type="button" class="btn btn-primary" id="unlock">Unlock</button>
        </div>
        <p class="status" id="gate-status" role="status" aria-live="polite"></p>
      </section>

      <div id="workspace" hidden>
        <header class="hero">
          <p class="brand">USWDS Wireframe Brainstormer</p>
          <h1>Narrow to a USWDS direction, then Build.</h1>
          <p class="lede">
            Describe a page. Attach a screenshot for reference. Answer one question at a time.
            Build a full USWDS wireframe when ready.
          </p>
        </header>

        <div class="layout">
          <aside class="checklist-panel" aria-label="Progress">
            <h2 class="panel-title">Progress</h2>
            <ol class="checklist" id="checklist"></ol>
          </aside>

          <main class="main">
            <section class="composer" id="composer" aria-label="Design request">
              <label class="field-label" for="prompt">Design request</label>
              <textarea
                id="prompt"
                rows="4"
                placeholder="e.g. Landing page for a rebate program — hero, three benefit cards, FAQ, contact CTA"
              ></textarea>

              <fieldset class="reference">
                <legend class="field-label">Reference (optional)</legend>

                <label class="upload" for="ref-image">
                  <input
                    id="ref-image"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                  />
                  <span class="upload-cta">Drop a screenshot or click to upload</span>
                  <span class="upload-hint">PNG · JPG · WEBP, up to 2MB. Paste from clipboard also works.</span>
                </label>
                <div class="upload-preview" id="ref-preview" hidden>
                  <img id="ref-thumb" alt="Screenshot preview" />
                  <span id="ref-name"></span>
                  <button type="button" class="btn btn-ghost btn-mini" id="ref-clear">×</button>
                </div>

                <label class="field-label" for="ref-url">Reference URL</label>
                <input
                  id="ref-url"
                  type="text"
                  inputmode="url"
                  placeholder="https://example.gov/page (stored for later — not fetched in MVP)"
                />
              </fieldset>

              <div class="actions">
                <button type="button" class="btn btn-primary" id="start" disabled>
                  Start
                </button>
              </div>
            </section>

            <section class="question" id="question" hidden aria-live="polite">
              <h2 class="panel-title">Question</h2>
              <p id="question-text"></p>
              <div class="choices" id="choices"></div>
              <details class="other">
                <summary>Other…</summary>
                <textarea id="other" rows="2" placeholder="Free-text answer"></textarea>
                <button type="button" class="btn btn-ghost" id="send-other">
                  Send
                </button>
              </details>
            </section>

            <section class="gallery" id="gallery" aria-label="Wireframe directions"></section>

            <div class="build-bar" id="build-bar" hidden>
              <button type="button" class="btn btn-primary" id="build">
                Build this wireframe
              </button>
              <span class="build-hint">Pick a direction, then Build to render the full USWDS page.</span>
            </div>

            <p class="status" id="status" role="status" aria-live="polite"></p>

            <div class="actions" id="session-actions" hidden>
              <button type="button" class="btn btn-ghost" id="restart">
                Start over
              </button>
            </div>

            <section class="built" id="built" hidden>
              <div class="built-bar">
                <h2 class="panel-title">Built wireframe</h2>
                <div class="actions built-actions">
                  <button type="button" class="btn btn-ghost" id="copy-html">Copy HTML</button>
                  <button type="button" class="btn btn-ghost" id="open-tab">Open in new tab</button>
                </div>
              </div>
              <iframe
                id="built-frame"
                title="Built USWDS wireframe"
                sandbox="allow-scripts"
              ></iframe>
            </section>
          </main>
        </div>
      </div>
    </div>
    <script src="/app.js" type="module"></script>
  </body>
</html>
```

- [ ] **Step 2: Boot server + open in browser**

Run: `PASSCODE=abc OPENAI_API_KEY=sk-test node server.js` then open `http://localhost:3847` in a browser.
Expected: page loads, passcode gate appears, layout intact (no runtime errors in devtools console — buttons will be inert until Task 10).

Kill the server (Ctrl-C).

- [ ] **Step 3: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add public/index.html
git commit -m "Rebrand HTML to USWDS Wireframe Brainstormer; add intake/build/built sections."
```

---

## Task 9: Frontend CSS — upload zone, thumbnail frame, built section, selectedId ring

**Files:**
- Modify: `public/styles.css`

- [ ] **Step 1: Append to `public/styles.css` (add at the end)**

```css
/* ---------- Intake reference block ---------- */

.reference {
  border: 1px solid var(--line);
  padding: 0.85rem 0.85rem 1rem;
  margin-top: 1rem;
}

.reference legend {
  padding: 0 0.35rem;
}

.upload {
  display: block;
  border: 2px dashed #9aa5b1;
  padding: 1rem;
  text-align: center;
  cursor: pointer;
  background: #fff;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.upload:hover,
.upload.is-drag {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.upload-cta {
  display: block;
  font-weight: 700;
  color: var(--ink);
}

.upload-hint {
  display: block;
  font-size: 0.8rem;
  color: var(--muted);
  margin-top: 0.35rem;
}

.upload-preview {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 0.75rem;
  padding: 0.5rem 0.65rem;
  background: #fff;
  border: 1px solid var(--line);
}

.upload-preview img {
  width: 96px;
  height: 96px;
  object-fit: cover;
  border: 1px solid var(--line);
}

.upload-preview span {
  flex: 1;
  font-size: 0.85rem;
  word-break: break-all;
}

.btn-mini {
  padding: 0.35rem 0.6rem;
  font-size: 0.85rem;
}

/* ---------- Gallery / thumbnails ---------- */

.gallery {
  margin-top: 1.25rem;
}

.card {
  cursor: pointer;
}

.frame {
  padding: 0;
  border: 1px solid var(--line);
  background: #fff;
  min-height: 150px;
  max-height: 170px;
  overflow: hidden;
  font-family: "Source Sans 3", system-ui, sans-serif;
  font-size: 0.8rem;
}

/* ---------- Build bar ---------- */

.build-bar {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  margin-top: 1.1rem;
  padding: 0.85rem 1rem;
  background: var(--accent-soft);
  border: 1px solid #9fc2b3;
}

.build-hint {
  font-size: 0.85rem;
  color: var(--muted);
}

/* ---------- Built section ---------- */

.built {
  margin-top: 1.5rem;
  border: 1px solid var(--line);
  background: var(--card);
  padding: 0.85rem;
  box-shadow: var(--shadow);
}

.built-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.built-actions {
  margin: 0;
}

#built-frame {
  width: 100%;
  height: min(80vh, 900px);
  border: 1px solid var(--line);
  background: #fff;
}
```

Also remove the now-dead `.lock-btn` rule (lines 256-259 of the original file).

Search for the block:

```css
.lock-btn {
  margin-top: 0.75rem;
  width: 100%;
}
```

Delete it.

- [ ] **Step 2: Boot server, verify visually**

Run: `PASSCODE=abc OPENAI_API_KEY=sk-test node server.js` then open the browser.
Expected: intake shows textarea + dashed upload zone + URL input + disabled Start. No console errors.

Kill the server.

- [ ] **Step 3: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add public/styles.css
git commit -m "Styles: upload zone, polished thumbnail frame, build bar, built section."
```

---

## Task 10: Frontend JS — intake handlers (file upload, URL, paste, validation)

**Files:**
- Modify: `public/app.js`

- [ ] **Step 1: Rewrite `public/app.js` (part 1 — full replacement)**

Since the whole frontend flow changes together, replace `public/app.js` in one shot:

```js
const TOKEN_KEY = "wireframe-brainstorm.authToken";
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const el = {
  gate: document.getElementById("gate"),
  workspace: document.getElementById("workspace"),
  passcode: document.getElementById("passcode"),
  unlock: document.getElementById("unlock"),
  gateStatus: document.getElementById("gate-status"),
  prompt: document.getElementById("prompt"),
  refImage: document.getElementById("ref-image"),
  refPreview: document.getElementById("ref-preview"),
  refThumb: document.getElementById("ref-thumb"),
  refName: document.getElementById("ref-name"),
  refClear: document.getElementById("ref-clear"),
  refUrl: document.getElementById("ref-url"),
  upload: document.querySelector(".upload"),
  start: document.getElementById("start"),
  composer: document.getElementById("composer"),
  checklist: document.getElementById("checklist"),
  question: document.getElementById("question"),
  questionText: document.getElementById("question-text"),
  choices: document.getElementById("choices"),
  other: document.getElementById("other"),
  sendOther: document.getElementById("send-other"),
  status: document.getElementById("status"),
  gallery: document.getElementById("gallery"),
  buildBar: document.getElementById("build-bar"),
  buildBtn: document.getElementById("build"),
  built: document.getElementById("built"),
  builtFrame: document.getElementById("built-frame"),
  copyHtml: document.getElementById("copy-html"),
  openTab: document.getElementById("open-tab"),
  restart: document.getElementById("restart"),
  sessionActions: document.getElementById("session-actions"),
};

let sessionId = null;
let state = null;
let authToken = sessionStorage.getItem(TOKEN_KEY) || "";
let refImage = null; // { mediaType, dataUrl, name }

function setStatus(msg, isError = false) {
  el.status.textContent = msg || "";
  el.status.classList.toggle("is-error", Boolean(isError));
}

function setGateStatus(msg, isError = false) {
  el.gateStatus.textContent = msg || "";
  el.gateStatus.classList.toggle("is-error", Boolean(isError));
}

function authHeaders(extra = {}) {
  const headers = { ...extra };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  return headers;
}

function showWorkspace() {
  el.gate.hidden = true;
  el.workspace.hidden = false;
}

function showGate() {
  el.gate.hidden = false;
  el.workspace.hidden = true;
  authToken = "";
  sessionStorage.removeItem(TOKEN_KEY);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: authHeaders({
      "Content-Type": "application/json",
      ...(options.headers || {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    showGate();
    throw new Error(data.error || "Passcode required.");
  }
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

async function unlock() {
  const passcode = el.passcode.value;
  if (!passcode) {
    setGateStatus("Enter the passcode.", true);
    return;
  }
  el.unlock.disabled = true;
  setGateStatus("Checking…");
  try {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Unlock failed");
    authToken = data.token;
    sessionStorage.setItem(TOKEN_KEY, authToken);
    el.passcode.value = "";
    setGateStatus("");
    showWorkspace();
  } catch (err) {
    setGateStatus(err.message || "Unlock failed", true);
  } finally {
    el.unlock.disabled = false;
  }
}

/* ---------- Intake ---------- */

function updateStartEnabled() {
  el.start.disabled = el.prompt.value.trim().length === 0;
}

async function fileToRef(file) {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
    throw new Error("Unsupported image type. Use PNG, JPG, or WEBP.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("Image exceeds 2MB.");
  }
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
  return { mediaType: file.type, dataUrl, name: file.name || "screenshot" };
}

function showRefPreview() {
  if (!refImage) {
    el.refPreview.hidden = true;
    el.refThumb.removeAttribute("src");
    el.refName.textContent = "";
    return;
  }
  el.refThumb.src = refImage.dataUrl;
  el.refName.textContent = refImage.name;
  el.refPreview.hidden = false;
}

async function pickFile(file) {
  try {
    refImage = await fileToRef(file);
    showRefPreview();
    setStatus("");
  } catch (err) {
    refImage = null;
    showRefPreview();
    setStatus(err.message, true);
  }
}

function clearRef() {
  refImage = null;
  el.refImage.value = "";
  showRefPreview();
}

function validateUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return { ok: true, value: null };
  if (!/^https?:\/\//i.test(s)) {
    return { ok: false, error: "URL must start with http:// or https://" };
  }
  return { ok: true, value: s };
}

/* ---------- Rendering ---------- */

function renderChecklist(list) {
  el.checklist.innerHTML = "";
  for (const item of list || []) {
    const li = document.createElement("li");
    li.className = `check check-${item.status}`;
    li.textContent = item.label;
    el.checklist.appendChild(li);
  }
}

function renderQuestion(q) {
  if (!q || state?.phase === "built") {
    el.question.hidden = true;
    return;
  }
  el.question.hidden = false;
  el.questionText.textContent = q.text;
  el.choices.innerHTML = "";
  for (const c of q.choices || []) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn choice";
    btn.textContent = c.label;
    btn.addEventListener("click", () => answer({ choiceId: c.id, selectedId: c.id }));
    el.choices.appendChild(btn);
  }
}

function renderGallery(wireframes) {
  el.gallery.innerHTML = "";
  for (const opt of wireframes || []) {
    const card = document.createElement("article");
    card.className =
      "card" + (state?.selectedId === opt.id ? " is-selected" : "");
    card.innerHTML = `
      <div class="card-kicker">
        <span class="card-id">${opt.id}</span>
      </div>
      <h3></h3>
      <p class="card-summary"></p>
      <div class="frame"></div>
    `;
    card.querySelector("h3").textContent = opt.title;
    card.querySelector(".card-summary").textContent = opt.summary;
    card.querySelector(".frame").innerHTML = opt.html;
    if (state?.phase !== "built") {
      card.addEventListener("click", () => selectDirection(opt.id));
    }
    el.gallery.appendChild(card);
  }
}

function renderBuildBar() {
  const canBuild =
    state?.phase === "refine" && state?.selectedId && state?.phase !== "built";
  el.buildBar.hidden = !canBuild;
}

function renderBuilt() {
  if (state?.phase !== "built" || !state?.built?.html) {
    el.built.hidden = true;
    return;
  }
  el.built.hidden = false;
  el.question.hidden = true;
  el.composer.hidden = true;
  el.buildBar.hidden = true;
  el.builtFrame.srcdoc = state.built.html;
}

function applyState(data) {
  state = data;
  sessionId = data.sessionId;
  el.sessionActions.hidden = false;
  renderChecklist(data.checklist);
  renderQuestion(data.question);
  renderGallery(data.wireframes);
  renderBuildBar();
  renderBuilt();
}

/* ---------- Actions ---------- */

async function start() {
  const text = el.prompt.value.trim();
  if (!text) {
    setStatus("Enter a design request first.", true);
    return;
  }
  const urlCheck = validateUrl(el.refUrl.value);
  if (!urlCheck.ok) {
    setStatus(urlCheck.error, true);
    return;
  }
  el.start.disabled = true;
  setStatus("Thinking…");
  try {
    const body = { text };
    if (urlCheck.value) body.referenceUrl = urlCheck.value;
    if (refImage) {
      body.referenceImageDataUrl = refImage.dataUrl;
      body.referenceImageMediaType = refImage.mediaType;
    }
    const data = await api("/api/turn", {
      method: "POST",
      body: JSON.stringify(body),
    });
    el.composer.hidden = true;
    applyState(data);
    setStatus("Answer to refine the wireframes.");
  } catch (err) {
    setStatus(err.message || "Start failed", true);
  } finally {
    updateStartEnabled();
  }
}

async function answer(payload) {
  if (!sessionId) return;
  setStatus("Updating…");
  el.choices.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    const data = await api("/api/turn", {
      method: "POST",
      body: JSON.stringify({ sessionId, ...payload }),
    });
    applyState(data);
    setStatus("Answer to refine the wireframes, or Build when ready.");
  } catch (err) {
    setStatus(err.message || "Turn failed", true);
    renderQuestion(state?.question);
  }
}

function selectDirection(id) {
  if (!state) return;
  state = { ...state, selectedId: id };
  renderGallery(state.wireframes);
  renderBuildBar();
  // Send to server so it's persisted, without spending a Q&A turn.
  void api("/api/turn", {
    method: "POST",
    body: JSON.stringify({ sessionId, selectedId: id }),
  })
    .then((data) => applyState(data))
    .catch((err) => setStatus(err.message || "Selection failed", true));
}

async function build() {
  if (!sessionId) return;
  el.buildBtn.disabled = true;
  setStatus("Building USWDS wireframe…");
  try {
    const data = await api("/api/build", {
      method: "POST",
      body: JSON.stringify({ sessionId }),
    });
    applyState(data);
    setStatus("Built.");
  } catch (err) {
    setStatus(err.message || "Build failed", true);
  } finally {
    el.buildBtn.disabled = false;
  }
}

function copyBuiltHtml() {
  if (!state?.built?.html) return;
  void navigator.clipboard.writeText(state.built.html).then(
    () => setStatus("HTML copied to clipboard."),
    () => setStatus("Copy failed.", true)
  );
}

function openBuiltInTab() {
  if (!state?.built?.html) return;
  const blob = new Blob([state.built.html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function restart() {
  sessionId = null;
  state = null;
  refImage = null;
  el.composer.hidden = false;
  el.prompt.value = "";
  el.refUrl.value = "";
  showRefPreview();
  el.question.hidden = true;
  el.built.hidden = true;
  el.buildBar.hidden = true;
  el.sessionActions.hidden = true;
  el.gallery.innerHTML = "";
  el.checklist.innerHTML = "";
  el.other.value = "";
  setStatus("");
  updateStartEnabled();
}

/* ---------- Wire events ---------- */

el.unlock.addEventListener("click", unlock);
el.passcode.addEventListener("keydown", (e) => {
  if (e.key === "Enter") unlock();
});

el.prompt.addEventListener("input", updateStartEnabled);
el.prompt.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") start();
});
el.start.addEventListener("click", start);
el.restart.addEventListener("click", restart);

el.refImage.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) void pickFile(file);
});
el.refClear.addEventListener("click", clearRef);

el.upload.addEventListener("dragover", (e) => {
  e.preventDefault();
  el.upload.classList.add("is-drag");
});
el.upload.addEventListener("dragleave", () => el.upload.classList.remove("is-drag"));
el.upload.addEventListener("drop", (e) => {
  e.preventDefault();
  el.upload.classList.remove("is-drag");
  const file = e.dataTransfer?.files?.[0];
  if (file) void pickFile(file);
});

el.composer.addEventListener("paste", (e) => {
  const item = Array.from(e.clipboardData?.items || []).find((it) =>
    it.type.startsWith("image/")
  );
  if (!item) return;
  const file = item.getAsFile();
  if (file) {
    e.preventDefault();
    void pickFile(file);
  }
});

el.sendOther.addEventListener("click", () => {
  const message = el.other.value.trim();
  if (!message) return;
  answer({ message });
  el.other.value = "";
});

el.buildBtn.addEventListener("click", build);
el.copyHtml.addEventListener("click", copyBuiltHtml);
el.openTab.addEventListener("click", openBuiltInTab);

if (authToken) {
  showWorkspace();
} else {
  showGate();
}
updateStartEnabled();

fetch("/api/health")
  .then((r) => r.json())
  .then((h) => {
    if (!h.hasEnvKey) {
      setStatus("Server missing OPENAI_API_KEY in .env", true);
    }
    if (!h.passcodeRequired) {
      setGateStatus("Server missing PASSCODE in .env", true);
    }
  })
  .catch(() => {});
```

- [ ] **Step 2: End-to-end manual test with a real OPENAI_API_KEY**

Run: `PASSCODE=abc OPENAI_API_KEY=<real key> node server.js`

In a browser at `http://localhost:3847`:

1. Unlock with `abc`.
2. Enter design request "Landing page for EV rebate program with hero, three benefit cards, and FAQ."
3. Upload a screenshot (any PNG/JPG under 2MB). Verify thumbnail appears with filename + × button.
4. Enter URL `https://www.energy.gov`. Blur field — no error.
5. Click Start. Verify:
   - Composer hides.
   - Question card renders with 2-4 option buttons.
   - Gallery renders 2-4 direction thumbnails with polished-grayscale look (blue header band, section labels).
6. Click a direction card. Verify the ring highlight moves and `Build this wireframe` bar appears once phase is `refine`.
7. Answer a couple of questions to advance to `refine`.
8. Click `Build this wireframe`. Wait for iframe to render a full USWDS page.
9. Click `Copy HTML` — verify clipboard.
10. Click `Open in new tab` — verify standalone render.
11. Click `Start over` — composer returns, everything resets.

Fix any regressions inline before committing.

- [ ] **Step 3: Commit**

```bash
rm -f .git/index.lock && sleep 0.5
git add public/app.js
git commit -m "Frontend: intake handlers, selectedId, /api/build flow, iframe render."
```

---

## Task 11: Update project README/AGENTS if present + inline docs

**Files:**
- Check + Modify: `README.md` (if it exists), `AGENTS.md` (if it exists)

- [ ] **Step 1: Check for docs**

Run: `ls README.md AGENTS.md 2>/dev/null`
Expected: list of any files that exist.

- [ ] **Step 2: If `README.md` exists, update its title / description**

Open it and change any occurrence of `Wireframe Brainstorm` to `USWDS Wireframe Brainstormer`. Update the description to reflect: reference input (text + optional screenshot + optional URL), USWDS grounding, and the Build flow (single button → inline iframe of full USWDS HTML).

If `README.md` does NOT exist, skip this step — do not create one.

- [ ] **Step 3: If `AGENTS.md` exists, update the same way**

Same rename + brief description update. Skip if the file doesn't exist.

- [ ] **Step 4: Commit (only if changes were made)**

```bash
rm -f .git/index.lock && sleep 0.5
git add README.md AGENTS.md 2>/dev/null
git diff --cached --quiet || git commit -m "Docs: reflect USWDS scope + Build flow."
```

---

## Task 12: Full test sweep + smoke verify

**Files:** none

- [ ] **Step 1: Run every test suite**

Run: `node --test tests/`
Expected: all suites pass. If anything fails, fix in place before proceeding.

- [ ] **Step 2: Boot + smoke**

Run: `PASSCODE=abc OPENAI_API_KEY=<real key> node server.js`
Open `http://localhost:3847`, run through the full happy path from Task 10 Step 2 one more time.
Kill the server (Ctrl-C).

- [ ] **Step 3: Confirm no stray files or leftover references**

Run: `grep -RIn "lockedId\|lockSession\|/api/lock" lib server.js public 2>/dev/null`
Expected: empty output (no references to removed symbols).

Run: `grep -RIn '"locked"' lib server.js public 2>/dev/null`
Expected: empty output.

Fix any hits inline (delete the reference or update to the new symbol), commit as a `Cleanup: drop leftover 'locked' references.` commit if any changes are needed.

---

## Notes for the executor

- Ordering matters: Tasks 1–3 change lib data shapes; do them before touching the server (Task 7) so the server compiles against the new API.
- The frontend refactor (Task 10) is one shot because the flow changes (selectedId, Build) intertwine; splitting it further creates a broken intermediate.
- Always run `node --test tests/` at each commit boundary. If it fails, fix before committing.
- USWDS CDN is `@uswds/uswds@3` on jsDelivr — do not swap versions or CDN providers without user approval.
