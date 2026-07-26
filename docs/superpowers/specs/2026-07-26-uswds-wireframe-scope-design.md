# USWDS Wireframe Brainstormer — scope expansion

Date: 2026-07-26
Status: draft for user review
Supersedes / extends: `2026-07-14-superpowers-wireframe-narrowing-design.md`

## Goal

Rescope Wireframe Brainstorm into a **USWDS Wireframe Brainstormer**: a Q&A narrowing loop that ends with a **built** full-page wireframe rendered inline using the [USWDS](https://designsystem.digital.gov/) pattern library.

Three feature changes:

1. Add optional **screenshot reference** (image upload) and **URL reference** (stored, not fetched in MVP) at intake, alongside the existing required text prompt.
2. Ground all wireframes in the **USWDS pattern library** via a bundled cheatsheet injected into system prompts.
3. Replace per-card "Lock" with a single **Build** button. After Build, the system produces a full self-contained USWDS HTML page and renders it in an inline iframe container. Thumbnails during the Q&A loop are upgraded from crude grayscale to a polished-grayscale style (USWDS type + primary blue header band).

## Product decisions

| Decision | Choice |
|----------|--------|
| Question ↔ wireframe pairing | Options = directions. `choices[i].id === wireframes[i].id`. |
| Build output | Inline iframe render, USWDS CDN. Copy HTML + open-in-tab actions. |
| Thumbnail fidelity during Q&A | Polished grayscale (USWDS type, primary blue header band). Not full USWDS. |
| Reference input | Text required + optional screenshot + optional URL. |
| URL handling | MVP stores only, no fetch. Fetch/summary deferred. |
| USWDS grounding | Bundled `lib/uswds-patterns.md` cheatsheet, injected in prompts. |
| Model | Env-configurable `OPENAI_MODEL`, default `gpt-4.1-mini` (supports vision). |
| After Build | Terminal. Restart only. No iteration on built page in MVP. |
| Architecture | Incremental refactor of existing Node HTTP + vanilla JS. |

## Phases

Ordered checklist steps (visual progress indicator):

1. `intake` — capture text + optional screenshot + optional URL
2. `clarify` — one-at-a-time MC questions
3. `approaches` — differentiate the 2–4 direction thumbnails
4. `refine` — narrow to one direction (`selectedId` set)
5. `built` — full USWDS HTML produced, iframe rendered, session terminal

Note: `intake` is a checklist marker only; the session's `phase` field never holds `"intake"` (sessions are created directly at `"clarify"` after the first turn, matching existing behavior). Enum: `"clarify" | "approaches" | "refine" | "built"`.

## Data model

```js
{
  id,
  createdAt,
  phase: "clarify" | "approaches" | "refine" | "built",
  request: {
    text: string,           // required
    referenceUrl: string | null,   // optional, http(s):// only; MVP stores but doesn't fetch
    referenceImage: {              // optional
      mediaType: "image/png" | "image/jpeg" | "image/webp",
      dataUrl: string              // base64 data URL, capped ~2MB decoded
    } | null
  },
  messages,                 // as today
  question,                 // MC choices; ids match wireframe ids
  wireframes,               // 2–4 polished-grayscale thumbnails
  selectedId,               // direction user is exploring (transient, may change)
  built: { html: string } | null   // populated only when phase === "built"
}
```

Removed: `lockedId`. Replaced by `selectedId` (transient) + `built.html` (final artifact).

## API surface

### `POST /api/turn` (extended)

First turn body:
```json
{
  "text": "...",
  "referenceUrl": "https://...",           // optional
  "referenceImageDataUrl": "data:image/png;base64,...", // optional
  "referenceImageMediaType": "image/png"    // optional
}
```

Subsequent turn body:
```json
{
  "sessionId": "...",
  "choiceId": "a",       // optional
  "message": "...",      // optional freeform
  "selectedId": "b"      // optional; updates direction user is exploring
}
```

Validation:
- `text` required, ≤4000 chars.
- Image ≤2MB decoded; media type must be `image/png|jpeg|webp`.
- URL if present must match `^https?://`.
- Post-`built` turn → 400.

Vision + reference handling passed to model:
- **Image**: passed as an `image_url` content part on the **first turn only** (cheaper; conversation history retains the model's own textual reactions to it). If a later turn re-attaches the image, resend. No server disk storage; lives in session Map only.
- **URL**: appended verbatim to the request text sent to the model each turn as `"Reference URL (not fetched): <url>"`, so the model can reason about the domain/path even without fetching.
- **`/api/build`** re-passes the image (if present) so the built page can visually echo the reference.

### `POST /api/build` (new)

Body: `{ sessionId }`.

Preconditions: session exists, `phase !== "built"`, `selectedId` set.

Server calls model with the Build prompt (see Prompts §). Response JSON: `{ html }`. Validation:
- Starts with `<!doctype html>` or `<html`.
- Contains the exact USWDS stylesheet CDN string.
- Size ≤80KB.

On success: `session.built = { html }`, `session.phase = "built"`, `session.question = null`. Returns full public session snapshot including `built.html`.

### `POST /api/auth`, `GET /api/health` — unchanged.

### `POST /api/lock` — removed.

## Intake UX

Composer (`public/index.html` `#composer`):

- **Design request** (textarea, required, unchanged copy).
- **Reference (optional)** section:
  - Drop-zone / file input for screenshot. Accepts `image/png,image/jpeg,image/webp`. `FileReader` → base64 data URL. Client-side reject >2MB with inline error. Shows 96px thumb + filename + `×` remove.
  - Paste-from-clipboard listener on the composer: if `image/*` blob on clipboard, populates the file preview.
  - URL text input. Validates `http(s)://` on blur. Tooltip: "URL fetch coming soon — stored for now."
- **Start** button disabled until textarea non-empty.

Hero copy update:
- Brand: "USWDS Wireframe Brainstormer"
- Heading: "Narrow to a USWDS direction, then Build."
- Lede: "Describe a page. Attach a screenshot for reference. Answer one question at a time. Build a full USWDS wireframe when ready."

## Q&A loop UX

Layout during `clarify` / `approaches` / `refine`:

```
Question card
  - question text
  - option buttons (map 1:1 to wireframes by id, ids a,b,c…)
  - Other… (freeform)

Directions gallery
  - 2–4 cards side by side
  - each card: id badge, title, one-line summary, polished-grayscale thumbnail
  - .is-selected ring when selectedId matches
  - clicking a card sets selectedId locally + is sent on next /api/turn

Build button
  - hidden until phase === "refine" AND selectedId set
  - copy: "Build this wireframe"
  - triggers POST /api/build
```

Behavior:
- Option-button click → advances turn with `choiceId` AND sets `selectedId` to matching id.
- Card click → sets `selectedId` only (no turn advance).
- "Other…" → advances turn with `message`, `selectedId` unchanged.

Thumbnail style (polished grayscale, still tiny):
- Font stack: `"Source Sans 3", system-ui, sans-serif`.
- Header band: solid `#005ea2` (USWDS primary) 40px tall, white "SITE" label left.
- Content blocks: `#f0f0f0` fill, `#a9aeb1` 1px border, 4px radius.
- Text placeholder bars: `#565c65`.
- Region labels: small dark caption below each block (`nav`, `hero`, `card grid`, `footer`, …).
- Max-width 320px, height ≤150px, HTML ≤20 lines per thumb.

## Build flow + iframe render

Trigger: `Build this wireframe` → `POST /api/build`.

Client render on `phase === "built"`:

```
Built section
  toolbar: [ Copy HTML ] [ Open in new tab ] [ Start over ]
  iframe:
    sandbox="allow-scripts"   (null-origin; USWDS init can run, no same-origin access)
    srcdoc={built.html}
    style: width:100%; height:min(80vh, 900px); border:1px solid var(--edge)
```

Actions:
- **Copy HTML** → `navigator.clipboard.writeText(built.html)`.
- **Open in new tab** → `URL.createObjectURL(new Blob([html], {type:"text/html"}))`, `window.open(url, "_blank")`, `URL.revokeObjectURL` after delay.
- **Start over** → existing `restart()` path, wipes session.

USWDS CDN lines the model must include verbatim:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/css/uswds.min.css">
<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/js/uswds-init.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/js/uswds.min.js" defer></script>
```

## Prompts

### USWDS cheatsheet — `lib/uswds-patterns.md` (new)

Short reference, injected into both Q&A and Build system prompts. Covers:

- Page skeleton: `<body class="usa-body">`, grid container / row / col.
- Color tokens: primary `#005ea2`, base `#71767a`, base-dark `#3d4551`, base-lightest `#f0f0f0`.
- Components (class + when to use): banner, header (basic/extended), hero, nav, sidenav, card, alert (info/warning/error/success), button (primary/secondary/outline/accent-cool/big), form (label/input/textarea/select/checkbox/radio), table (borderless/striped), accordion, modal, breadcrumb, footer (big/medium/slim), identifier, search, tag, process list, step indicator, summary box, collection, icon list.
- Do/don't: use verbatim class names; always include `usa-banner` at top; no invented hexes; no custom fonts.

### Q&A system prompt (updated `SYSTEM_PROMPT` in `lib/openai-turn.js`)

Additions:
- "You are brainstorming USWDS-compliant wireframes."
- "For each turn, `choices[i].id` MUST equal `wireframes[i].id`. 2–4 options."
- Thumbnail style spec (as in Q&A loop UX §, inline).
- Cheatsheet contents appended.

Existing `QUESTION_ONLY_PROMPT` retained; also gets the pairing constraint.

### Build system prompt (new `BUILD_PROMPT`)

- "Produce a single self-contained USWDS HTML page for the selected direction."
- "Include the exact CDN lines: [3 lines above]. No other stylesheets, no other scripts."
- "Use only USWDS classes from the cheatsheet. Custom CSS allowed only for minor spacing (`<style>` block ≤40 lines)."
- "Include `usa-banner` at top and `usa-identifier` at bottom (gov standard)."
- "Fill with realistic placeholder copy tied to the request."
- "Return ONLY JSON: `{\"html\": \"<!doctype html>...\"}`."
- Full cheatsheet appended.

## Testing

### Unit (node --test, existing pattern)

- `tests/session.test.js` — new fields (`selectedId`, `built`, `request.referenceUrl`, `request.referenceImage`). Cover: create with image; `selectedId` mutation; build sets phase + html; post-build turn rejects.
- `tests/normalize.test.js` — enforce `choices[i].id === wireframes[i].id`; reject mismatch with clear error.
- `tests/openai-turn.test.js` — mock fetch. New cases: image data URL becomes `image_url` part; cheatsheet injected in system prompt; `questionOnly` still works.
- `tests/build.test.js` (new) — mock fetch. Cases: happy path returns html; reject html missing `uswds` link; reject >80KB; reject when `selectedId` missing; reject when phase already `built`.
- `tests/phases.test.js`, `tests/auth.test.js` — add `built` phase to checklist; verify order.

### Manual test plan

1. Text only → 3 thumbnails render → pick option → thumbnails narrow → phase advances to `refine` → Build → iframe renders USWDS page with header/hero/content/footer.
2. Text + screenshot → first model turn references the screenshot in question/thumbnails.
3. Oversize image (>2MB) → client-side rejected with inline error, no upload attempt.
4. Bad URL (`ftp://…`) → validation error inline.
5. `POST /api/turn` after `built` → 400.
6. Copy HTML → clipboard contains full `<!doctype html>` doc. Open in new tab → renders standalone.
7. Restart from `built` → session wiped, composer returns.

## Out of scope (MVP)

- URL fetch / HTML summarization.
- Iteration on the built page (followup edits).
- Server-side image persistence (data URL lives in session Map only; lost on restart).
- USWDS source compilation (twig/Sass); CDN only.
- Multi-page site generation.
- Auth beyond existing passcode gate.

## Migration notes

- `/api/lock` removed. Any client caching the endpoint returns 405.
- `session.lockedId` removed. If ever serialized (currently in-memory only), reset sessions on deploy.
- Existing `SYSTEM_PROMPT` / `QUESTION_ONLY_PROMPT` string contents change; update the corresponding `openai-turn.test.js` snapshot expectations.
