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
  if (!/uswds(?:-init)?(?:\.min)?\.(?:css|js)/i.test(html)) {
    throw new Error("built html missing USWDS CDN links");
  }
  return html;
}

async function callOpenAiOnce({ apiKey, model, userContent }) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: 8000,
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
  return { content, model: data.model || model, usage: data.usage || null };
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

  // Retry once on invalid JSON — usually caused by transient truncation.
  const maxAttempts = 2;
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const { content, model: modelUsed, usage } = await callOpenAiOnce({
      apiKey,
      model,
      userContent,
    });
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      lastErr = new Error("model did not return valid JSON");
      continue;
    }
    try {
      const html = validateHtml(parsed.html);
      return { html, model: modelUsed, usage };
    } catch (err) {
      lastErr = err;
      continue;
    }
  }
  throw lastErr || new Error("build failed after retries");
}
