import { randomUUID } from "node:crypto";
import { buildChecklist } from "./phases.js";
import { emptyPhaseCounts, PHASE_CAPS } from "./phase-caps.js";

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
    questionKind: null,
    wireframes: [],
    selectedId: null,
    built: null,
    seenPhases: ["clarify"],
    phaseCounts: emptyPhaseCounts(),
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
  s.questionKind = null;
  return s;
}

export function toPublic(session, extras = {}) {
  const counts = session.phaseCounts || emptyPhaseCounts();
  const phase = session.phase;
  const cap = PHASE_CAPS[phase] || null;
  const asked = cap != null ? Number(counts[phase]) || 0 : null;
  return {
    sessionId: session.id,
    phase: session.phase,
    request: session.request,
    checklist: buildChecklist(session.phase),
    question: session.phase === "built" ? null : session.question,
    questionKind: session.phase === "built" ? null : session.questionKind,
    wireframes: session.wireframes || [],
    selectedId: session.selectedId,
    built: session.built,
    phaseCounts: { ...counts },
    phaseBudget:
      session.phase === "built" || !cap
        ? null
        : { phase, asked, max: cap },
    ...extras,
  };
}
