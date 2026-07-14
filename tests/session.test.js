import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  getSession,
  lockSession,
  toPublic,
  clearSessions,
} from "../lib/session.js";

describe("session", () => {
  beforeEach(() => clearSessions());

  it("createSession stores request and starts at clarify after intake handoff", () => {
    const s = createSession("login page");
    assert.ok(s.id);
    assert.equal(s.request, "login page");
    assert.equal(s.phase, "clarify");
    assert.equal(s.lockedId, null);
    assert.equal(getSession(s.id), s);
  });

  it("getSession returns null for unknown id", () => {
    assert.equal(getSession("nope"), null);
  });

  it("lockSession sets phase locked and lockedId", () => {
    const s = createSession("x");
    s.wireframes = [
      { id: "a", title: "A", summary: "", html: "<div>a</div>" },
      { id: "b", title: "B", summary: "", html: "<div>b</div>" },
    ];
    const locked = lockSession(s.id, "b");
    assert.equal(locked.phase, "locked");
    assert.equal(locked.lockedId, "b");
    assert.equal(locked.question, null);
  });

  it("lockSession throws if wireframe missing", () => {
    const s = createSession("x");
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    assert.throws(() => lockSession(s.id, "z"), /wireframe/i);
  });

  it("toPublic includes checklist from phase", () => {
    const s = createSession("x");
    const pub = toPublic(s);
    assert.equal(pub.sessionId, s.id);
    assert.ok(Array.isArray(pub.checklist));
    assert.equal(pub.checklist.find((c) => c.id === "clarify").status, "active");
  });
});
