import { normalizeTurnResult } from "./normalize.js";

export const SYSTEM_PROMPT = `Superpowers-style wireframe interviewer. Goal: narrow low-fi UI directions fast.

Each turn return ONLY JSON:
{
  "phase": "clarify" | "approaches" | "refine",
  "question": { "text": "...", "choices": [{ "id": "a", "label": "..." }] },
  "wireframes": [{ "id": "a", "title": "...", "summary": "...", "html": "<div>...</div>" }],
  "refreshWireframes": true
}

Rules:
- ONE question, 2–4 short MC choices (ids a,b,c…).
- Never phase intake or locked.
- Wireframes: crude boxes + labels only. Inline styles. Grayscale. Max-width 320px.
- Each html UNDER 12 lines. No polish, no icons, no long copy.
- Up to 3 wireframes. Distinct layouts.
- Set refreshWireframes false when prior frames still fit and only the question changes.`;

export const QUESTION_ONLY_PROMPT = `Superpowers-style interviewer. Ask ONE clarifying MC question. Do NOT invent wireframes.

Return ONLY JSON:
{
  "phase": "clarify" | "approaches" | "refine",
  "question": { "text": "...", "choices": [{ "id": "a", "label": "..." }] },
  "refreshWireframes": false
}

Never use phase intake or locked. Prefer 2–4 short choices.`;

function compactFrames(frames) {
  return (frames || []).map((w) => ({
    id: w.id,
    title: w.title,
    summary: w.summary,
  }));
}

export async function runTurn({
  apiKey,
  model = "gpt-4.1-mini",
  request,
  history,
  userMessage,
  currentWireframes = [],
  questionOnly = false,
}) {
  const system = questionOnly ? QUESTION_ONLY_PROMPT : SYSTEM_PROMPT;
  const frameNote = questionOnly
    ? `Existing directions (do not regenerate HTML):\n${JSON.stringify(compactFrames(currentWireframes))}`
    : `Current directions to reshape/prune (titles only — regenerate compact html if refreshWireframes true):\n${JSON.stringify(compactFrames(currentWireframes))}`;

  const messages = [
    { role: "system", content: system },
    {
      role: "user",
      content: `Original design request:\n${request}\n\nConversation so far:\n${JSON.stringify(history)}\n\n${frameNote}\n\nLatest user message:\n${userMessage}\n\nRespond with JSON.`,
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
      temperature: 0.5,
      max_tokens: questionOnly ? 400 : 1100,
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
