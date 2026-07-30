import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  getSession,
  setSelected,
  setBuilt,
  toPublic,
  clearSessions,
} from "../lib/session.js";

describe("session", () => {
  beforeEach(() => clearSessions());

  it("createSession stores structured request and starts at clarify", () => {
    const s = createSession({ text: "login page" });
    assert.ok(s.id);
    assert.equal(s.request.text, "login page");
    assert.equal(s.request.referenceUrl, null);
    assert.equal(s.request.referenceImage, null);
    assert.equal(s.phase, "clarify");
    assert.equal(s.selectedId, null);
    assert.equal(s.built, null);
    assert.equal(getSession(s.id), s);
  });

  it("createSession accepts reference image + url", () => {
    const s = createSession({
      text: "dash",
      referenceUrl: "https://example.gov/page",
      referenceImage: {
        mediaType: "image/png",
        dataUrl: "data:image/png;base64,AAAA",
      },
    });
    assert.equal(s.request.referenceUrl, "https://example.gov/page");
    assert.equal(s.request.referenceImage.mediaType, "image/png");
    assert.match(s.request.referenceImage.dataUrl, /^data:image\/png/);
  });

  it("createSession trims text and rejects empty", () => {
    const s = createSession({ text: "  x  " });
    assert.equal(s.request.text, "x");
    assert.throws(() => createSession({ text: "" }), /text/i);
    assert.throws(() => createSession({}), /text/i);
  });

  it("setSelected updates selectedId if wireframe exists", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [
      { id: "a", title: "A", summary: "", html: "<div/>" },
      { id: "b", title: "B", summary: "", html: "<div/>" },
    ];
    setSelected(s.id, "b");
    assert.equal(getSession(s.id).selectedId, "b");
  });

  it("setSelected throws for unknown id", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    assert.throws(() => setSelected(s.id, "z"), /wireframe/i);
  });

  it("setBuilt requires selectedId and moves phase to built", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    setSelected(s.id, "a");
    const built = setBuilt(s.id, "<!doctype html><html></html>");
    assert.equal(built.phase, "built");
    assert.equal(built.built.html, "<!doctype html><html></html>");
    assert.equal(built.question, null);
  });

  it("setBuilt throws when no selectedId", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    assert.throws(() => setBuilt(s.id, "<html/>"), /selected/i);
  });

  it("setBuilt throws when already built", () => {
    const s = createSession({ text: "x" });
    s.wireframes = [{ id: "a", title: "A", summary: "", html: "<div/>" }];
    setSelected(s.id, "a");
    setBuilt(s.id, "<html/>");
    assert.throws(() => setBuilt(s.id, "<html/>"), /already/i);
  });

  it("toPublic includes new fields", () => {
    const s = createSession({ text: "x" });
    const pub = toPublic(s);
    assert.equal(pub.sessionId, s.id);
    assert.equal(pub.selectedId, null);
    assert.equal(pub.built, null);
    assert.equal(pub.request.text, "x");
    assert.equal(pub.questionKind, null);
    assert.deepEqual(pub.phaseCounts, {
      clarify: 0,
      approaches: 0,
      refine: 0,
    });
    assert.deepEqual(pub.phaseBudget, {
      phase: "clarify",
      asked: 0,
      max: 3,
    });
    assert.ok(Array.isArray(pub.checklist));
    assert.equal(pub.checklist.find((c) => c.id === "clarify").status, "active");
  });
});
