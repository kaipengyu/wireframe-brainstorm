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
