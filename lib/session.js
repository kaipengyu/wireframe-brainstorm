import { randomUUID } from "node:crypto";
import { buildChecklist } from "./phases.js";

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
    wireframes: [],
    selectedId: null,
    built: null,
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
  return s;
}

export function toPublic(session, extras = {}) {
  return {
    sessionId: session.id,
    phase: session.phase,
    request: session.request,
    checklist: buildChecklist(session.phase),
    question: session.phase === "built" ? null : session.question,
    wireframes: session.wireframes || [],
    selectedId: session.selectedId,
    built: session.built,
    ...extras,
  };
}
