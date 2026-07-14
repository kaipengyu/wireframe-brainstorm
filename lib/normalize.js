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
