# Superpowers-style wireframe narrowing

Date: 2026-07-14  
Status: draft for user review

## Goal

Turn Wireframe Brainstorm into a Superpowers-style clarifying loop whose only job is to **narrow and lock a low-fi wireframe**. Not a full build pipeline (no implementation plans, no code gen).

## Product decisions

| Decision | Choice |
|----------|--------|
| Purpose | Superpowers Q&A focused on wireframes |
| When frames appear | Early — sketches update while questions continue |
| How many frames | Up to 3 competing; user can lock one |
| Question style | Mostly multiple-choice (A/B/C); free text only when needed |
| Progress UI | Sticky checklist mirroring phases |
| API key | Server `.env` / `OPENAI_API_KEY` only — **no key field in UI** |
| Architecture | Single turn API + in-memory sessions |

## User flow

1. User enters an initial design request and starts a session.
2. Server creates a session, calls the model once, returns:
   - checklist / phase
   - one MC question (+ choices)
   - up to 3 wireframe HTML fragments
3. User answers by clicking a choice (or rare free-text).
4. Each answer posts to the same turn endpoint; model updates transcript, may advance phase, reshapes/prunes wireframes.
5. User locks one wireframe → phase `locked`; questions stop; UI shows final selection + JSON export.
6. User can start over (new session).

## Phases (checklist)

Ordered steps shown in the sticky checklist:

1. `intake` — capture initial request
2. `clarify` — one-at-a-time MC questions
3. `approaches` — differentiate the ≤3 wireframe directions
4. `refine` — prune/reshape toward a pick
5. `locked` — one wireframe selected; session done for Q&A

The model (constrained by system prompt + response schema) advances phase when appropriate. Client displays checklist from server state; does not invent phase transitions.

## Architecture

### Stack (keep)

- `server.js` — Node HTTP server, loads `.env` via existing `loadEnvFile()`
- `public/` — static UI (HTML/CSS/JS)
- OpenAI Chat Completions with `response_format: json_object`

### Remove / change in UI

- Remove API key input, model override fields, and localStorage key persistence.
- Health endpoint may still report `hasEnvKey` for status messaging (“server missing key” vs ready).
- If `OPENAI_API_KEY` missing → turn endpoint returns 503 with clear error; UI shows it.

### New: session store

In-memory `Map<sessionId, Session>`:

```
Session {
  id: string
  createdAt: number
  phase: "intake" | "clarify" | "approaches" | "refine" | "locked"
  request: string                 // original prompt
  messages: { role, content }[]   // compact transcript for model
  checklist: { id, label, status }[]
  question: { text, choices: { id, label }[] } | null
  wireframes: { id, title, summary, html }[]  // 0–3
  lockedId: string | null
}
```

v1: memory only (lost on restart). Fine for local / single-instance.

### API

**`GET /api/health`**  
`{ ok, hasEnvKey }`

**`POST /api/turn`**

Request:

```json
{
  "sessionId": "optional-for-continuations",
  "message": "optional free text (initial request or Other…)",
  "choiceId": "optional a|b|c"
}
```

Rules:

- No `sessionId` + `message` → create session (intake).
- `sessionId` + `choiceId` and/or `message` → continue.
- Reject if session missing/expired or phase is `locked` (except no-op get — not required in v1).
- Never accept `apiKey` from client.

Response:

```json
{
  "sessionId": "...",
  "phase": "clarify",
  "checklist": [
    { "id": "intake", "label": "Intake", "status": "done" },
    { "id": "clarify", "label": "Clarify", "status": "active" },
    { "id": "approaches", "label": "Approaches", "status": "pending" },
    { "id": "refine", "label": "Refine", "status": "pending" },
    { "id": "locked", "label": "Locked", "status": "pending" }
  ],
  "question": {
    "text": "…",
    "choices": [
      { "id": "a", "label": "…" },
      { "id": "b", "label": "…" },
      { "id": "c", "label": "…" }
    ]
  },
  "wireframes": [
    { "id": "a", "title": "…", "summary": "…", "html": "<div>…</div>" }
  ],
  "lockedId": null,
  "model": "gpt-4.1-mini",
  "usage": null
}
```

When locked: `question` is `null`, `lockedId` set, `phase` = `locked`.

**`POST /api/lock`** (optional thin helper)

```json
{ "sessionId": "...", "wireframeId": "a" }
```

Sets lock without another model call (deterministic). Prefer this over asking the model to “lock” so lock is instant and reliable. After lock, response shape matches `/api/turn` locked state.

**Deprecate** `POST /api/generate` — remove or leave unused; UI must not call it.

### Model contract

System prompt teaches Superpowers-style behavior for **wireframe narrowing only**:

- Ask **one** question per turn.
- Prefer 2–4 short multiple-choice options.
- Always return ≤3 distinct wireframe HTML fragments (low-fi, inline CSS, grayscale).
- Update wireframes to reflect answers so far (reshape / drop weak options).
- Advance phase when enough signal exists; do not rush to `locked` (user locks via UI).
- Return **only** JSON matching the schema (no markdown fences).

Server validates/normalizes: coerce missing fields, cap wireframes at 3, ensure choice ids unique.

### UI layout

- **Left / top:** sticky checklist.
- **Center:** conversation — initial prompt composer, then current question + choice buttons (+ optional “Other” expand for free text).
- **Right / below:** gallery of ≤3 wireframe cards; click **Lock** on one (or select then Lock).
- Status line for loading / errors.
- No API settings panel.

Mobile: stack checklist → chat → wireframes.

## Error handling

- Missing `OPENAI_API_KEY`: 503, UI message to set env.
- OpenAI failure: 500 with model error message; session preserved; user can retry last turn.
- Invalid JSON from model: 500 “bad model response”; no partial overwrite of wireframes if parse fails (keep previous session snapshot).
- Unknown `sessionId`: 404.

## Out of scope (v1)

- Persisted sessions / DB
- Auth / multi-user
- Streaming SSE
- Visual companion browser tool
- Writing design docs / implementation plans inside the app
- Deploy adapter for Vercel (note: long-lived memory Map needs sticky instance or later KV; document for later)
- Sanitizing model HTML beyond basic trust-of-own-API (follow-up XSS hardening OK as stretch)

## Success criteria

- User never pastes an API key.
- First response after initial request includes a question **and** at least 2 wireframes.
- Each subsequent answer yields a new question (until lock) and updated wireframes.
- Checklist reflects server phase.
- Locking one frame ends Q&A and shows exportable pick JSON.

## Testing (manual v1)

1. Start with `.env` key → health `hasEnvKey: true`.
2. Submit “login page” → MC question + 2–3 frames.
3. Answer 2–3 choices → frames change; checklist advances.
4. Lock option B → phase locked; no new question.
5. Restart server without key → turn fails clearly.
