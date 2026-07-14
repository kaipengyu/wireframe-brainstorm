import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createSession,
  getSession,
  lockSession,
  toPublic,
} from "./lib/session.js";
import { runTurn } from "./lib/openai-turn.js";
import {
  checkPasscode,
  issueToken,
  requireAuth,
  passcodeConfigured,
} from "./lib/auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Load .env from project root. Existing process.env wins (Vercel/CI). */
function loadEnvFile() {
  const envPath = path.join(__dirname, ".env");
  let raw;
  try {
    raw = fs.readFileSync(envPath, "utf8");
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvFile();

const PUBLIC = path.join(__dirname, "public");
const PORT = Number(process.env.PORT) || 3847;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (urlPath === "/") urlPath = "/index.html";
  const filePath = path.normalize(path.join(PUBLIC, urlPath));
  if (!filePath.startsWith(PUBLIC)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404).end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      hasEnvKey: Boolean(process.env.OPENAI_API_KEY),
      passcodeRequired: passcodeConfigured(),
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/auth") {
    try {
      if (!passcodeConfigured()) {
        sendJson(res, 503, { error: "PASSCODE missing. Set it in .env." });
        return;
      }
      const body = JSON.parse((await readBody(req)) || "{}");
      if (!checkPasscode(body.passcode)) {
        sendJson(res, 401, { error: "Wrong passcode." });
        return;
      }
      sendJson(res, 200, { token: issueToken() });
    } catch (err) {
      sendJson(res, 500, { error: err.message || "auth failed" });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/turn") {
    const authErr = requireAuth(req);
    if (authErr) {
      sendJson(res, 401, { error: authErr });
      return;
    }
    try {
      const body = JSON.parse((await readBody(req)) || "{}");
      const apiKey = String(process.env.OPENAI_API_KEY || "").trim();
      if (!apiKey) {
        sendJson(res, 503, {
          error: "OPENAI_API_KEY missing. Set it in .env or the host env.",
        });
        return;
      }

      let session;
      let userMessage;

      if (!body.sessionId) {
        const message = String(body.message || "").trim();
        if (!message) {
          sendJson(res, 400, { error: "message required to start" });
          return;
        }
        if (message.length > 4000) {
          sendJson(res, 400, { error: "message too long (max 4000)" });
          return;
        }
        session = createSession(message);
        userMessage = message;
      } else {
        session = getSession(String(body.sessionId));
        if (!session) {
          sendJson(res, 404, { error: "session not found" });
          return;
        }
        if (session.phase === "locked") {
          sendJson(res, 400, { error: "session already locked" });
          return;
        }
        const choiceId = body.choiceId != null ? String(body.choiceId) : "";
        const message = String(body.message || "").trim();
        if (!choiceId && !message) {
          sendJson(res, 400, { error: "choiceId or message required" });
          return;
        }
        if (choiceId && session.question?.choices) {
          const choice = session.question.choices.find((c) => c.id === choiceId);
          userMessage = choice
            ? `Chose ${choiceId}: ${choice.label}`
            : `Chose ${choiceId}`;
          if (message) userMessage += `\nNote: ${message}`;
        } else {
          userMessage = message;
        }
      }

      const snapshot = {
        phase: session.phase,
        question: session.question,
        wireframes: session.wireframes,
      };

      let result;
      try {
        const hasFrames = (session.wireframes || []).length >= 2;
        const userTurns = session.messages.filter((m) => m.role === "user").length;
        // First turn = full frames. Then alternate: question-only, full refresh, …
        const questionOnly = hasFrames && userTurns > 0 && userTurns % 2 === 1;
        result = await runTurn({
          apiKey,
          model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
          request: session.request,
          history: session.messages,
          userMessage,
          currentWireframes: session.wireframes,
          questionOnly,
        });
      } catch (err) {
        session.phase = snapshot.phase;
        session.question = snapshot.question;
        session.wireframes = snapshot.wireframes;
        sendJson(res, 500, { error: err.message || "turn failed" });
        return;
      }

      session.messages.push({ role: "user", content: userMessage });
      session.messages.push({
        role: "assistant",
        content: JSON.stringify({
          phase: result.phase,
          question: result.question,
          wireframes: (result.refreshWireframes
            ? result.wireframes
            : session.wireframes
          ).map((w) => ({
            id: w.id,
            title: w.title,
            summary: w.summary,
          })),
        }),
      });
      session.phase = result.phase;
      session.question =
        result.question ||
        ({
          text: "Anything else to refine before you lock a direction?",
          choices: [
            { id: "a", label: "Looks good — I'll lock one" },
            { id: "b", label: "Simplify the layout" },
            { id: "c", label: "Add more detail" },
          ],
        });
      if (result.refreshWireframes && result.wireframes.length >= 2) {
        session.wireframes = result.wireframes;
      } else if (result.wireframes.length >= 2 && !session.wireframes.length) {
        session.wireframes = result.wireframes;
      }

      sendJson(
        res,
        200,
        toPublic(session, { model: result.model, usage: result.usage })
      );
    } catch (err) {
      sendJson(res, 500, { error: err.message || "turn failed" });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/lock") {
    const authErr = requireAuth(req);
    if (authErr) {
      sendJson(res, 401, { error: authErr });
      return;
    }
    try {
      const body = JSON.parse((await readBody(req)) || "{}");
      const sessionId = String(body.sessionId || "");
      const wireframeId = String(body.wireframeId || "");
      if (!sessionId || !wireframeId) {
        sendJson(res, 400, { error: "sessionId and wireframeId required" });
        return;
      }
      if (!getSession(sessionId)) {
        sendJson(res, 404, { error: "session not found" });
        return;
      }
      const session = lockSession(sessionId, wireframeId);
      sendJson(res, 200, toPublic(session));
    } catch (err) {
      const msg = err.message || "lock failed";
      const status = /not found/i.test(msg) ? 404 : 400;
      sendJson(res, status, { error: msg });
    }
    return;
  }

  if (req.method === "GET") {
    serveStatic(req, res);
    return;
  }

  res.writeHead(405).end("Method not allowed");
});

server.listen(PORT, () => {
  console.log(`Wireframe brainstorm → http://localhost:${PORT}`);
  console.log(
    process.env.OPENAI_API_KEY
      ? "OPENAI_API_KEY found in .env."
      : "Set OPENAI_API_KEY in .env to enable turns."
  );
  console.log(
    passcodeConfigured()
      ? "PASSCODE gate on."
      : "No PASSCODE in .env — set one before publishing."
  );
});
