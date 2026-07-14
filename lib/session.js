import { randomUUID } from "node:crypto";
import { buildChecklist } from "./phases.js";

const sessions = new Map();

export function clearSessions() {
  sessions.clear();
}

export function createSession(request) {
  const id = randomUUID();
  const session = {
    id,
    createdAt: Date.now(),
    phase: "clarify",
    request: String(request).trim(),
    messages: [],
    question: null,
    wireframes: [],
    lockedId: null,
  };
  sessions.set(id, session);
  return session;
}

export function getSession(id) {
  return sessions.get(id) || null;
}

export function lockSession(sessionId, wireframeId) {
  const s = getSession(sessionId);
  if (!s) throw new Error("session not found");
  if (s.phase === "locked") return s;
  const wf = (s.wireframes || []).find((w) => w.id === wireframeId);
  if (!wf) throw new Error("wireframe not found");
  s.lockedId = wireframeId;
  s.phase = "locked";
  s.question = null;
  return s;
}

export function toPublic(session, extras = {}) {
  return {
    sessionId: session.id,
    phase: session.phase,
    request: session.request,
    checklist: buildChecklist(session.phase),
    question: session.phase === "locked" ? null : session.question,
    wireframes: session.wireframes || [],
    lockedId: session.lockedId,
    ...extras,
  };
}
