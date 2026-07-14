import { randomBytes, timingSafeEqual } from "node:crypto";

const tokens = new Map(); // token -> expiresAt
const TTL_MS = 1000 * 60 * 60 * 12; // 12h

export function passcodeConfigured() {
  return Boolean(String(process.env.PASSCODE || "").trim());
}

export function checkPasscode(input) {
  const expected = String(process.env.PASSCODE || "");
  const got = String(input || "");
  if (!expected) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(got);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function issueToken() {
  const token = randomBytes(24).toString("base64url");
  tokens.set(token, Date.now() + TTL_MS);
  return token;
}

export function revokeToken(token) {
  tokens.delete(token);
}

export function isValidToken(token) {
  if (!token) return false;
  const exp = tokens.get(token);
  if (!exp) return false;
  if (Date.now() > exp) {
    tokens.delete(token);
    return false;
  }
  return true;
}

export function extractBearer(req) {
  const h = req.headers.authorization || "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : "";
}

/** Returns error message or null if ok. */
export function requireAuth(req) {
  if (!passcodeConfigured()) {
    return "PASSCODE missing. Set it in .env.";
  }
  const token = extractBearer(req);
  if (!isValidToken(token)) {
    return "Passcode required.";
  }
  return null;
}

export function clearTokens() {
  tokens.clear();
}
