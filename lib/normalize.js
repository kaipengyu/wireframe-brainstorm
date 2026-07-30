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

  let questionKind = String(raw?.questionKind || "").toLowerCase();
  if (questionKind !== "scope" && questionKind !== "layout") {
    questionKind = rawFrames.length >= 2 ? "layout" : "scope";
  }

  if (questionKind === "scope") {
    const choices = rawChoices.map((c, i) => ({
      id: IDS[i] || `c${i}`,
      label: String(c.label || c.text || `Option ${i + 1}`),
    }));
    const question =
      qRaw.text || choices.length
        ? { text: String(qRaw.text || "Which option?"), choices }
        : null;
    return { phase, questionKind: "scope", question, wireframes: [] };
  }

  // layout: pair 1:1 by position
  const pairLen =
    Math.min(rawChoices.length, rawFrames.length) ||
    rawChoices.length ||
    rawFrames.length;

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

  return { phase, questionKind: "layout", question, wireframes };
}
