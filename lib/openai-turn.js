import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeTurnResult } from "./normalize.js";
import { phaseBudgetNote } from "./phase-caps.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHEATSHEET = fs.readFileSync(
  path.join(__dirname, "uswds-patterns.md"),
  "utf8"
);

const THUMB_STYLE = `Thumbnail HTML rules (each wireframe.html when questionKind is layout):
- Max-width 320px, max-height 150px, HTML <= 20 lines.
- Inline styles only. Font family: "Source Sans 3", system-ui, sans-serif.
- Header band: solid #0071bc, 40px tall, white "SITE" label left.
- Content blocks: fill #f0f0f0, 1px solid #a9aeb1, 4px radius.
- Text placeholder bars: #565c65.
- Small region label below each block (nav, hero, card grid, footer...).`;

const QUESTION_KIND_RULE = `QUESTION KIND (required every turn):
- "scope": audience, goal, content priority, constraints — NO wireframes. Return wireframes: [] and refreshWireframes: false. Choices are answers only (not layout directions).
- "layout": structure/visual direction — return 2-4 wireframes paired with choices (choices[i].id === wireframes[i].id) and refreshWireframes: true.
- Prefer scope during clarify. Approaches may be scope or layout; keep each wireframe.html ≤20 lines so JSON does not truncate. Refine is usually layout.
- You MUST visit phase "clarify" then "approaches" before "refine" (at least one turn in each). Do not jump to refine early.`;

const PHASE_CAPS_RULE = `PHASE CAPS (hard limits — never exceed):
- clarify: at most 3 questions
- approaches: at most 3 questions
- refine: at most 5 questions
When a phase hits its max, advance to the next phase on the next turn. Prefer fewer high-signal questions; do not burn the budget on cosmetics.`;

const QUESTION_QUALITY = `QUESTION QUALITY (critical):
- Ask about decisions that MATERIALLY change scope or the wireframe's structure.
- Prioritize: primary audience → page purpose/goal → content priority → top-level layout → main content blocks → nav depth → CTA.
- SKIP anything the model can infer confidently from the design request text or reference image.
- SKIP low-signal cosmetic questions (button color, exact copy, icon choice, corners, footer size).
- Prefer one high-signal question per turn.`;

export const SYSTEM_PROMPT = `You are a NCBI Design System (USWDS + NCBI theme) wireframe brainstormer. Ask ONE MC question per turn to narrow the design.

Return ONLY JSON:
{
  "phase": "clarify" | "approaches" | "refine",
  "questionKind": "scope" | "layout",
  "question": { "text": "...", "choices": [{ "id": "a", "label": "..." }] },
  "wireframes": [{ "id": "a", "title": "...", "summary": "...", "html": "<div>...</div>" }],
  "refreshWireframes": true
}

${QUESTION_KIND_RULE}
${PHASE_CAPS_RULE}
Never use phase "intake" or "built". Prefer 2-4 short choices.

${QUESTION_QUALITY}

${THUMB_STYLE}

Ground layout directions in NCBI / USWDS patterns from the reference below:
---
${CHEATSHEET}
---`;

export const QUESTION_ONLY_PROMPT = `You are a NCBI Design System (USWDS + NCBI theme) wireframe brainstormer. Ask ONE clarifying MC question. Do NOT invent wireframes.

Return ONLY JSON:
{
  "phase": "clarify" | "approaches" | "refine",
  "questionKind": "scope",
  "question": { "text": "...", "choices": [{ "id": "a", "label": "..." }] },
  "wireframes": [],
  "refreshWireframes": false
}

${QUESTION_KIND_RULE}
${PHASE_CAPS_RULE}
Never use phase "intake" or "built". Prefer 2-4 short choices.`;

function compactFrames(frames) {
  return (frames || []).map((w) => ({
    id: w.id,
    title: w.title,
    summary: w.summary,
  }));
}

function buildTextBlock({ request, history, frameNote, userMessage, phaseCounts }) {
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

${phaseBudgetNote(phaseCounts)}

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
  firstTurn = false,
  phaseCounts = null,
}) {
  const system = SYSTEM_PROMPT;
  const frameNote = `Current layout directions (titles only — regenerate compact html only when questionKind is layout):\n${JSON.stringify(compactFrames(currentWireframes))}`;

  const text = buildTextBlock({
    request,
    history,
    frameNote,
    userMessage,
    phaseCounts,
  });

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

  // Layout turns embed 2–4 thumbnail HTML blobs; 1200 tokens truncates mid-JSON.
  const maxTokens = 4000;
  const maxAttempts = 2;
  let lastErr;
  let data;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.5,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
        messages,
      }),
    });

    const raw = await res.text();
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(`OpenAI returned non-JSON (${res.status})`);
    }
    if (!res.ok) {
      throw new Error(data?.error?.message || raw.slice(0, 200));
    }

    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      lastErr = new Error("Empty model response");
      continue;
    }

    const finish = data.choices?.[0]?.finish_reason;
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      lastErr = new Error(
        finish === "length"
          ? "Model response truncated (invalid JSON) — retrying…"
          : "Model did not return valid JSON"
      );
      continue;
    }

    const normalized = normalizeTurnResult(parsed);
    const refreshWireframes =
      normalized.questionKind === "layout" &&
      (parsed.refreshWireframes !== false || normalized.wireframes.length >= 2);

    return {
      ...normalized,
      refreshWireframes: Boolean(refreshWireframes),
      model: data.model || model,
      usage: data.usage || null,
    };
  }

  throw lastErr || new Error("Model did not return valid JSON");
}
