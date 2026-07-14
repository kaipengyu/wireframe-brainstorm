import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  checkPasscode,
  issueToken,
  isValidToken,
  clearTokens,
  requireAuth,
  passcodeConfigured,
} from "../lib/auth.js";

describe("auth", () => {
  beforeEach(() => {
    clearTokens();
    process.env.PASSCODE = "secret-test";
  });

  it("checkPasscode matches exact value", () => {
    assert.equal(checkPasscode("secret-test"), true);
    assert.equal(checkPasscode("wrong"), false);
    assert.equal(checkPasscode(""), false);
  });

  it("issueToken creates valid bearer token", () => {
    const token = issueToken();
    assert.ok(token.length > 10);
    assert.equal(isValidToken(token), true);
    assert.equal(isValidToken("nope"), false);
  });

  it("requireAuth rejects missing bearer", () => {
    const err = requireAuth({ headers: {} });
    assert.match(err, /Passcode required/);
  });

  it("requireAuth accepts valid bearer", () => {
    const token = issueToken();
    const err = requireAuth({ headers: { authorization: `Bearer ${token}` } });
    assert.equal(err, null);
  });

  it("passcodeConfigured reflects env", () => {
    assert.equal(passcodeConfigured(), true);
    delete process.env.PASSCODE;
    assert.equal(passcodeConfigured(), false);
    process.env.PASSCODE = "secret-test";
  });
});
