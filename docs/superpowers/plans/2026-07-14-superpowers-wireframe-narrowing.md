# Superpowers Wireframe Narrowing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace one-shot wireframe generation with a Superpowers-style MC Q&A loop that updates ≤3 competing wireframes each turn and locks one via `.env` OpenAI key only.

**Architecture:** In-memory sessions + `POST /api/turn` (model) + `POST /api/lock` (deterministic). Pure helpers in `lib/` for phases/normalize/session; `server.js` wires HTTP; `public/` is checklist + chat + gallery with no API key UI.

**Tech Stack:** Node 20 ESM, built-in `node:test` / `node:assert`, OpenAI Chat Completions (`gpt-4.1-mini`), static HTML/CSS/JS. Zero npm deps.

**Spec:** `docs/superpowers/specs/2026-07-14-superpowers-wireframe-narrowing-design.md`

**Commits:** Skip git commits unless user explicitly asks (repo may have no git / user rule).

---

## File map

| File | Responsibility |
|------|----------------|
| `lib/phases.js` | Phase ids, checklist builder from phase |
| `lib/session.js` | In-memory Map CRUD, create/get/lock, serialize public view |
| `lib/normalize.js` | Coerce model JSON → safe question/wireframes/phase |
| `lib/openai-turn.js` | System prompt + OpenAI call + parse |
| `server.js` | `.env` load, static, `/api/health`, `/api/turn`, `/api/lock`; remove `/api/generate` |
| `public/index.html` | Checklist + composer + question + gallery layout |
| `public/app.js` | Turn/lock client; no key storage |
| `public/styles.css` | Sticky checklist + chat + gallery |
| `tests/phases.test.js` | Checklist/status tests |
| `tests/session.test.js` | Create/lock/serialize tests |
| `tests/normalize.test.js` | Model payload coercion tests |
| `package.json` | Add `"test": "node --test tests/*.test.js"` |
| Delete or ignore | `server.mjs` (broken orphan) — delete in cleanup task |

---

### Task 1: Phases + checklist helper

**Files:**
- Create: `lib/phases.js`
- Create: `tests/phases.test.js`
- Modify: `package.json`

- [ ] **Step 1: Add test script to package.json**

```json
{
  "name": "wireframe-brainstorm",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "start": "node server.js",
    "dev": "node --watch server.js",
    "test": "node --test tests/*.test.js"
  }
}
```

- [ ] **Step 2: Write failing tests**

Create `tests/phases.test.js`:

```js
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
```

- [ ] **Step 3: Run tests — expect FAIL**

Run: `npm test`  
Expected: fail — cannot find module `../lib/phases.js`

- [ ] **Step 4: Implement `lib/phases.js`**

```js
export const PHASES = [
  { id: "intake", label: "Intake" },
  { id: "clarify", label: "Clarify" },
  { id: "approaches", label: "Approaches" },
  { id: "refine", label: "Refine" },
  { id: "locked", label: "Locked" },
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

- [ ] **Step 5: Run tests — expect PASS**

Run: `npm test`  
Expected: all phases tests pass

---

### Task 2: Session store

**Files:**
- Create: `lib/session.js`
- Create: `tests/session.test.js`

- [ ] **Step 1: Write failing tests**

Create `tests/session.test.js`:

```js
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  getSession,
  lockSession,
  toPublic,
  clearSessions,
} from "../lib/session.js";

describe("session", () => {
  beforeEach(() => clearSessions());

  it("createSession stores request and starts at clarify after intake handoff", () => {
    const s = createSession("login page");
    assert.ok(s.id);
    assert.equal(s.request, "login page");
    assert.equal(s.phase, "clarify");
    assert.equal(s.lockedId, null);
    assert.equal(getSession(s.id), s);
  });

  it("getSession returns null for unknown id", () => {
    assert.equal(getSession("nope"), null);
  });

  it("lockSession sets phase locked and lockedId", () => {
    const s = createSession("x");
    s.wireframes = [
      { id: "a", title: "A", summary: "", html: "<div>a</div>" },
      { id: "b", title: "B", summary: "", html: "<div>b</div>" },
    ];
    const locked = lockSession(s.id, "b");
    assert.equal(locked.phase, "locked");
    assert.equal(locked.lockedId, "b");
    assert.equal(locked.question, null);
  });

  it("lockSession throws if wireframe missing", () => {
    const s = createSession("x");
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    assert.throws(() => lockSession(s.id, "z"), /wireframe/i);
  });

  it("toPublic includes checklist from phase", () => {
    const s = createSession("x");
    const pub = toPublic(s);
    assert.equal(pub.sessionId, s.id);
    assert.ok(Array.isArray(pub.checklist));
    assert.equal(pub.checklist.find((c) => c.id === "clarify").status, "active");
  });
});
```

- [ ] **Step 2: Run — expect FAIL**

Run: `node --test tests/session.test.js`  
Expected: fail — module not found

- [ ] **Step 3: Implement `lib/session.js`**

```js
import { randomUUID } from "node:crypto";
import { buildChecklist } from "./phases.js";

const sessions = new Map();

export function clearSessions() {
  sessions.clear();
}

export function createSession(request) {
  const id = randomUUID();
  const session = {
    id,
    createdAt: Date.now(),
    phase: "clarify",
    request: String(request).trim(),
    messages: [],
    question: null,
    wireframes: [],
    lockedId: null,
  };
  sessions.set(id, session);
  return session;
}

export function getSession(id) {
  return sessions.get(id) || null;
}

export function lockSession(sessionId, wireframeId) {
  const s = getSession(sessionId);
  if (!s) throw new Error("session not found");
  if (s.phase === "locked") return s;
  const wf = (s.wireframes || []).find((w) => w.id === wireframeId);
  if (!wf) throw new Error("wireframe not found");
  s.lockedId = wireframeId;
  s.phase = "locked";
  s.question = null;
  return s;
}

export function toPublic(session, extras = {}) {
  return {
    sessionId: session.id,
    phase: session.phase,
    checklist: buildChecklist(session.phase),
    question: session.phase === "locked" ? null : session.question,
    wireframes: session.wireframes || [],
    lockedId: session.lockedId,
    ...extras,
  };
}
```

- [ ] **Step 4: Run — expect PASS**

Run: `npm test`  
Expected: phases + session tests pass

---

### Task 3: Normalize model payload

**Files:**
- Create: `lib/normalize.js`
- Create: `tests/normalize.test.js`

- [ ] **Step 1: Write failing tests**

```js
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
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement `lib/normalize.js`**

```js
import { isValidPhase } from "./phases.js";

const IDS = ["a", "b", "c", "d"];

export function normalizeTurnResult(raw) {
  let phase = String(raw?.phase || "clarify");
  if (phase === "locked" || phase === "intake" || !isValidPhase(phase)) {
    phase = phase === "intake" ? "clarify" : phase === "locked" ? "refine" : "clarify";
  }

  const qRaw = raw?.question || {};
  const choices = (Array.isArray(qRaw.choices) ? qRaw.choices : [])
    .slice(0, 4)
    .map((c, i) => ({
      id: String(c.id || IDS[i] || `c${i}`),
      label: String(c.label || c.text || `Option ${i + 1}`),
    }));

  const question =
    qRaw.text || choices.length
      ? { text: String(qRaw.text || "Which direction?"), choices }
      : null;

  const wireframes = (Array.isArray(raw?.wireframes) ? raw.wireframes : [])
    .slice(0, 3)
    .map((w, i) => ({
      id: String(w.id || IDS[i]),
      title: String(w.title || `Option ${IDS[i]}`),
      summary: String(w.summary || ""),
      html: String(w.html || "<div>Empty wireframe</div>"),
    }));

  return { phase, question, wireframes };
}
```

- [ ] **Step 4: Run — expect PASS**

---

### Task 4: OpenAI turn client

**Files:**
- Create: `lib/openai-turn.js`
- Create: `tests/openai-turn.test.js` (mock `fetch`)

- [ ] **Step 1: Write failing test with mocked fetch**

```js
import { describe, it, mock, beforeEach, afterEach } from "node:test";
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
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement `lib/openai-turn.js`**

```js
import { normalizeTurnResult } from "./normalize.js";

export const SYSTEM_PROMPT = `You are a Superpowers-style design interviewer whose only goal is to narrow low-fi UI wireframes.

Each turn you MUST:
- Ask exactly ONE clarifying question.
- Prefer 2–4 short multiple-choice options (ids a,b,c…).
- Return up to 3 distinct low-fi wireframe HTML fragments that reflect answers so far.
- Advance phase among: clarify | approaches | refine (never intake, never locked — user locks in UI).
- Keep wireframes grayscale, inline CSS only, max-width ~360px, no script/html/head tags.

Return ONLY valid JSON:
{
  "phase": "clarify" | "approaches" | "refine",
  "question": { "text": "...", "choices": [{ "id": "a", "label": "..." }] },
  "wireframes": [{ "id": "a", "title": "...", "summary": "...", "html": "<div>...</div>" }]
}`;

export async function runTurn({
  apiKey,
  model = "gpt-4.1-mini",
  request,
  history,
  userMessage,
}) {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: `Original design request:\n${request}\n\nConversation so far (JSON):\n${JSON.stringify(history)}\n\nLatest user message:\n${userMessage}\n\nRespond with the next question and updated wireframes.`,
    },
  ];

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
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
  if (normalized.wireframes.length < 2 && history.length === 0) {
    // still return — UI/success criteria prefer ≥2; do not hard-fail mid-session
  }

  return {
    ...normalized,
    model: data.model || model,
    usage: data.usage || null,
  };
}
```

- [ ] **Step 4: Run — expect PASS**

---

### Task 5: Wire `/api/turn` and `/api/lock` in server.js

**Files:**
- Modify: `server.js` (replace generate route; keep loadEnvFile, static, health)
- Delete: `server.mjs` (orphan)

- [ ] **Step 1: Replace generate handler with turn + lock**

Keep `loadEnvFile`, MIME, `readBody`, `sendJson`, `serveStatic`, health.

Remove `SYSTEM_PROMPT`, `generateWithOpenAI`, and `/api/generate` block.

Add imports at top (after loadEnv is fine — dynamic import or static):

```js
import {
  createSession,
  getSession,
  lockSession,
  toPublic,
} from "./lib/session.js";
import { runTurn } from "./lib/openai-turn.js";
```

**`POST /api/turn` logic:**

```js
if (req.method === "POST" && url.pathname === "/api/turn") {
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

    if (!body.sessionId) {
      const message = String(body.message || "").trim();
      if (!message) {
        sendJson(res, 400, { error: "message required to start" });
        return;
      }
      if (message.length > 4000) {
        sendJson(res, 400, { error: "message too long (max 4000)" });
        return;
      }
      session = createSession(message);
      userMessage = message;
    } else {
      session = getSession(String(body.sessionId));
      if (!session) {
        sendJson(res, 404, { error: "session not found" });
        return;
      }
      if (session.phase === "locked") {
        sendJson(res, 400, { error: "session already locked" });
        return;
      }
      const choiceId = body.choiceId != null ? String(body.choiceId) : "";
      const message = String(body.message || "").trim();
      if (!choiceId && !message) {
        sendJson(res, 400, { error: "choiceId or message required" });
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
      result = await runTurn({
        apiKey,
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        request: session.request,
        history: session.messages,
        userMessage,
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
        wireframeIds: result.wireframes.map((w) => w.id),
      }),
    });
    session.phase = result.phase;
    session.question = result.question;
    session.wireframes = result.wireframes;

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

**`POST /api/lock`:**

```js
if (req.method === "POST" && url.pathname === "/api/lock") {
  try {
    const body = JSON.parse((await readBody(req)) || "{}");
    const sessionId = String(body.sessionId || "");
    const wireframeId = String(body.wireframeId || "");
    if (!sessionId || !wireframeId) {
      sendJson(res, 400, { error: "sessionId and wireframeId required" });
      return;
    }
    if (!getSession(sessionId)) {
      sendJson(res, 404, { error: "session not found" });
      return;
    }
    const session = lockSession(sessionId, wireframeId);
    sendJson(res, 200, toPublic(session));
  } catch (err) {
    const msg = err.message || "lock failed";
    const status = /not found/i.test(msg) ? 404 : 400;
    sendJson(res, status, { error: msg });
  }
  return;
}
```

Health stays. Delete `server.mjs`.

- [ ] **Step 2: Smoke-test without key**

Run (in shell that unsets key if needed — server loads `.env`, so temporarily rename or test 503 by reading code path with unit-less manual check):

```bash
# With .env present:
curl -s http://localhost:3847/api/health
# Expect hasEnvKey true after restart

# Start session (server must be running with npm run dev):
curl -s -X POST http://localhost:3847/api/turn \
  -H 'Content-Type: application/json' \
  -d '{"message":"Simple settings page with dark mode toggle"}'
```

Expected: JSON with `sessionId`, `question.choices`, `wireframes.length` ≥ 2.

- [ ] **Step 3: Smoke lock**

```bash
# Use sessionId and a wireframe id from previous response
curl -s -X POST http://localhost:3847/api/lock \
  -H 'Content-Type: application/json' \
  -d '{"sessionId":"SESSION","wireframeId":"a"}'
```

Expected: `phase":"locked"`, `question":null`, `lockedId":"a"`

---

### Task 6: UI — HTML structure (no API key)

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Replace body content**

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Wireframe Brainstorm</title>
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <div class="app">
      <header class="hero">
        <p class="brand">Wireframe Brainstorm</p>
        <h1>Narrow the wireframe.</h1>
        <p class="lede">
          Describe a UI. Answer one question at a time. Lock a direction when it fits.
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
              placeholder="e.g. BLAST results table with filters opening into a right panel"
            ></textarea>
            <div class="actions">
              <button type="button" class="btn btn-primary" id="start">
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

          <p class="status" id="status" role="status" aria-live="polite"></p>

          <section class="pick" id="pick" hidden>
            <h2>Locked</h2>
            <p id="pick-text"></p>
            <pre id="pick-json"></pre>
            <button type="button" class="btn btn-ghost" id="restart">
              Start over
            </button>
          </section>
        </main>

        <section class="gallery" id="gallery" aria-label="Wireframe options"></section>
      </div>
    </div>
    <script src="/app.js" type="module"></script>
  </body>
</html>
```

- [ ] **Step 2: Open http://localhost:3847 — expect new layout, no API settings**

---

### Task 7: UI — app.js turn/lock client

**Files:**
- Modify: `public/app.js` (full rewrite)

- [ ] **Step 1: Implement client**

```js
const el = {
  prompt: document.getElementById("prompt"),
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
  pick: document.getElementById("pick"),
  pickText: document.getElementById("pick-text"),
  pickJson: document.getElementById("pick-json"),
  restart: document.getElementById("restart"),
};

let sessionId = null;
let state = null;

function setStatus(msg, isError = false) {
  el.status.textContent = msg || "";
  el.status.classList.toggle("is-error", Boolean(isError));
}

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
  if (!q || state?.phase === "locked") {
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
    btn.addEventListener("click", () => answer({ choiceId: c.id }));
    el.choices.appendChild(btn);
  }
}

function renderGallery(wireframes) {
  el.gallery.innerHTML = "";
  for (const opt of wireframes || []) {
    const card = document.createElement("article");
    card.className =
      "card" + (state?.lockedId === opt.id ? " is-selected" : "");
    card.innerHTML = `
      <div class="card-kicker">
        <span class="card-id">${opt.id}</span>
      </div>
      <h3></h3>
      <p class="card-summary"></p>
      <div class="frame"></div>
      <button type="button" class="btn btn-primary lock-btn">Lock</button>
    `;
    card.querySelector("h3").textContent = opt.title;
    card.querySelector(".card-summary").textContent = opt.summary;
    card.querySelector(".frame").innerHTML = opt.html;
    const lockBtn = card.querySelector(".lock-btn");
    if (state?.phase === "locked") {
      lockBtn.hidden = true;
    } else {
      lockBtn.addEventListener("click", () => lock(opt.id));
    }
    el.gallery.appendChild(card);
  }
}

function renderPick() {
  if (state?.phase !== "locked") {
    el.pick.hidden = true;
    return;
  }
  const opt = (state.wireframes || []).find((w) => w.id === state.lockedId);
  el.pick.hidden = false;
  el.question.hidden = true;
  el.composer.hidden = true;
  el.pickText.textContent = opt
    ? `${opt.title} — ${opt.summary}`
    : `Locked ${state.lockedId}`;
  el.pickJson.textContent = JSON.stringify(
    {
      id: state.lockedId,
      title: opt?.title,
      summary: opt?.summary,
      request: null,
    },
    null,
    2
  );
}

function applyState(data) {
  state = data;
  sessionId = data.sessionId;
  renderChecklist(data.checklist);
  renderQuestion(data.question);
  renderGallery(data.wireframes);
  renderPick();
}

async function start() {
  const message = el.prompt.value.trim();
  if (!message) {
    setStatus("Enter a design request first.", true);
    return;
  }
  el.start.disabled = true;
  setStatus("Thinking…");
  try {
    const res = await fetch("/api/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Start failed");
    el.composer.hidden = true;
    applyState(data);
    setStatus("Answer to refine the wireframes.");
  } catch (err) {
    setStatus(err.message || "Start failed", true);
  } finally {
    el.start.disabled = false;
  }
}

async function answer(payload) {
  if (!sessionId) return;
  setStatus("Updating…");
  el.choices.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    const res = await fetch("/api/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Turn failed");
    applyState(data);
    setStatus("Answer to refine the wireframes.");
  } catch (err) {
    setStatus(err.message || "Turn failed", true);
    renderQuestion(state?.question);
  }
}

async function lock(wireframeId) {
  if (!sessionId) return;
  setStatus("Locking…");
  try {
    const res = await fetch("/api/lock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, wireframeId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Lock failed");
    applyState(data);
    setStatus("Locked.");
  } catch (err) {
    setStatus(err.message || "Lock failed", true);
  }
}

function restart() {
  sessionId = null;
  state = null;
  el.composer.hidden = false;
  el.prompt.value = "";
  el.question.hidden = true;
  el.pick.hidden = true;
  el.gallery.innerHTML = "";
  el.checklist.innerHTML = "";
  el.other.value = "";
  setStatus("");
}

el.start.addEventListener("click", start);
el.sendOther.addEventListener("click", () => {
  const message = el.other.value.trim();
  if (!message) return;
  answer({ message });
  el.other.value = "";
});
el.restart.addEventListener("click", restart);
el.prompt.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") start();
});

fetch("/api/health")
  .then((r) => r.json())
  .then((h) => {
    if (!h.hasEnvKey) {
      setStatus("Server missing OPENAI_API_KEY in .env", true);
    }
  })
  .catch(() => {});
```

Fix pick JSON: include original request only if we add it to `toPublic` — **add `request: session.request` to `toPublic`** in Task 2/`lib/session.js` during this task if missing:

```js
// in toPublic:
request: session.request,
```

And client:

```js
el.pickJson.textContent = JSON.stringify(
  {
    id: state.lockedId,
    title: opt?.title,
    summary: opt?.summary,
    request: state.request,
  },
  null,
  2
);
```

- [ ] **Step 2: Manual UI test** — start → choose → lock → restart

---

### Task 8: Styles for checklist + layout

**Files:**
- Modify: `public/styles.css`

- [ ] **Step 1: Add layout / checklist / choices** (keep existing tokens; remove unused settings styles if dead)

Append/replace gallery grid + add:

```css
.layout {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr) minmax(0, 1.2fr);
  gap: 1.25rem;
  align-items: start;
}

@media (max-width: 960px) {
  .layout {
    grid-template-columns: 1fr;
  }
}

.checklist-panel {
  position: sticky;
  top: 1rem;
  background: var(--card);
  border: 1px solid var(--line);
  padding: 1rem;
}

.panel-title {
  margin: 0 0 0.75rem;
  font-size: 0.85rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.checklist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.45rem;
}

.check {
  font-size: 0.9rem;
  padding: 0.35rem 0.5rem;
  border-left: 3px solid var(--line);
  color: var(--muted);
}

.check-done {
  border-left-color: #8aa399;
  color: var(--ink);
}

.check-active {
  border-left-color: var(--accent);
  color: var(--accent);
  font-weight: 700;
  background: var(--accent-soft);
}

.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.75rem 0;
}

.btn.choice {
  background: #fff;
  border: 1px solid var(--line);
  color: var(--ink);
  text-align: left;
}

.btn.choice:hover {
  border-color: var(--accent);
}

.other {
  margin-top: 0.5rem;
}

.gallery {
  display: grid;
  gap: 1rem;
}

.lock-btn {
  margin-top: 0.75rem;
  width: 100%;
}
```

Keep prior `.card`, `.frame`, `.hero`, `.composer`, `.status`, `.pick` rules. Drop `.settings*` if unused.

- [ ] **Step 2: Visual check desktop + narrow width**

---

### Task 9: End-to-end verification

- [ ] **Step 1: Run unit tests**

```bash
npm test
```

Expected: all pass

- [ ] **Step 2: Manual path from spec**

1. `npm run dev` (`.env` auto-loaded)
2. Health → `hasEnvKey: true`
3. UI: “login page with email/password” → Start
4. See checklist + MC + ≥2 wireframes
5. Answer 2 choices → frames change
6. Lock one → pick panel + no new question
7. Start over works
8. Confirm no API key fields in DOM

- [ ] **Step 3: Confirm `/api/generate` gone**

```bash
curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:3847/api/generate \
  -H 'Content-Type: application/json' -d '{"prompt":"x"}'
```

Expected: `405` or `404` (not 200 success)

---

## Spec coverage check

| Spec item | Task |
|-----------|------|
| Superpowers MC loop | 4, 5, 7 |
| Early ≤3 wireframes | 3, 4, 5 |
| Sticky checklist | 1, 6, 7, 8 |
| `.env` key only | 5, 6, 7 |
| `/api/turn` + `/api/lock` | 5 |
| Remove generate / key UI | 5, 6 |
| Error: missing key 503 | 5 |
| Preserve session on model fail | 5 |
| Lock export JSON | 7 |
| Manual test criteria | 9 |

## Placeholder / consistency self-review

- Phase ids consistent: `intake|clarify|approaches|refine|locked`
- Public response always via `toPublic`
- Model never sets `locked`; only `/api/lock`
- No client `apiKey` field anywhere after Task 6–7
