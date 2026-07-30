import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createSession,
  getSession,
  setSelected,
  setBuilt,
  toPublic,
} from "./lib/session.js";
import { runTurn } from "./lib/openai-turn.js";
import { runBuild } from "./lib/build.js";
import {
  resolvePhaseWithCaps,
  emptyPhaseCounts,
} from "./lib/phase-caps.js";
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
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

const MAX_BODY_BYTES = 10 * 1024 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("request too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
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
      let firstTurn = false;

      if (!body.sessionId) {
        const text = String(body.text || body.message || "").trim();
        if (!text) {
          sendJson(res, 400, { error: "text required to start" });
          return;
        }
        if (text.length > 4000) {
          sendJson(res, 400, { error: "text too long (max 4000)" });
          return;
        }

        let referenceImage = null;
        if (body.referenceImageDataUrl) {
          const mediaType = String(body.referenceImageMediaType || "");
          if (!/^image\/(png|jpe?g|webp)$/.test(mediaType)) {
            sendJson(res, 400, { error: "unsupported image media type" });
            return;
          }
          const dataUrl = String(body.referenceImageDataUrl);
          if (!dataUrl.startsWith(`data:${mediaType};base64,`)) {
            sendJson(res, 400, { error: "malformed image data URL" });
            return;
          }
          const b64 = dataUrl.split(",", 2)[1] || "";
          // ~2MB decoded (base64 inflates ~4/3).
          if (b64.length > 2_800_000) {
            sendJson(res, 400, { error: "image exceeds 2MB" });
            return;
          }
          referenceImage = { mediaType, dataUrl };
        }

        let referenceUrl = null;
        if (body.referenceUrl) {
          const raw = String(body.referenceUrl).trim();
          if (!/^https?:\/\//i.test(raw)) {
            sendJson(res, 400, { error: "URL must start with http(s)://" });
            return;
          }
          referenceUrl = raw;
        }

        session = createSession({ text, referenceUrl, referenceImage });
        userMessage = text;
        firstTurn = true;
      } else {
        session = getSession(String(body.sessionId));
        if (!session) {
          sendJson(res, 404, { error: "session not found" });
          return;
        }
        if (session.phase === "built") {
          sendJson(res, 400, { error: "session already built" });
          return;
        }

        if (body.selectedId) {
          try {
            setSelected(session.id, String(body.selectedId));
          } catch (err) {
            sendJson(res, 400, { error: err.message });
            return;
          }
        }

        const choiceId = body.choiceId != null ? String(body.choiceId) : "";
        const message = String(body.message || "").trim();

        // selectedId-only ping: persist selection, return snapshot, DO NOT call the model.
        if (!choiceId && !message) {
          if (!body.selectedId) {
            sendJson(res, 400, { error: "choiceId, message, or selectedId required" });
            return;
          }
          sendJson(res, 200, toPublic(session));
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
        result = await runTurn({
          apiKey,
          model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
          request: session.request,
          history: session.messages,
          userMessage,
          currentWireframes: session.wireframes,
          firstTurn,
          phaseCounts: session.phaseCounts || emptyPhaseCounts(),
        });
      } catch (err) {
        session.phase = snapshot.phase;
        session.question = snapshot.question;
        session.wireframes = snapshot.wireframes;
        sendJson(res, 500, { error: err.message || "turn failed" });
        return;
      }

      session.messages.push({ role: "user", content: userMessage });
      const framesForHistory = (
        result.refreshWireframes ? result.wireframes : session.wireframes
      ).map((w) => ({ id: w.id, title: w.title, summary: w.summary }));
      session.messages.push({
        role: "assistant",
        content: JSON.stringify({
          phase: result.phase,
          questionKind: result.questionKind,
          question: result.question,
          wireframes: framesForHistory,
        }),
      });

      if (!session.phaseCounts) session.phaseCounts = emptyPhaseCounts();
      if (!Array.isArray(session.seenPhases)) session.seenPhases = ["clarify"];

      const { phase: nextPhase, refineFull } = resolvePhaseWithCaps({
        requestedPhase: result.phase,
        phaseCounts: session.phaseCounts,
        seenPhases: session.seenPhases,
      });

      if (refineFull) {
        session.phase = "refine";
        session.question = null;
        session.questionKind = null;
        if (!session.seenPhases.includes("refine")) {
          session.seenPhases.push("refine");
        }
      } else {
        session.phase = nextPhase;
        if (!session.seenPhases.includes(nextPhase)) {
          session.seenPhases.push(nextPhase);
        }
        session.phaseCounts[nextPhase] =
          (Number(session.phaseCounts[nextPhase]) || 0) + 1;

        session.questionKind = result.questionKind || null;
        session.question =
          result.question ||
          ({
            text: "Anything else to refine before you Build?",
            choices: [
              { id: "a", label: "Looks good — I'll Build" },
              { id: "b", label: "Simplify the layout" },
              { id: "c", label: "Add more detail" },
            ],
          });
        // Scope turns keep prior wireframes; only layout refreshes them.
        if (result.questionKind === "layout") {
          if (result.refreshWireframes && result.wireframes.length >= 2) {
            session.wireframes = result.wireframes;
          } else if (
            result.wireframes.length >= 2 &&
            !session.wireframes.length
          ) {
            session.wireframes = result.wireframes;
          }
        }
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

  if (req.method === "POST" && url.pathname === "/api/build") {
    const authErr = requireAuth(req);
    if (authErr) {
      sendJson(res, 401, { error: authErr });
      return;
    }
    try {
      const body = JSON.parse((await readBody(req)) || "{}");
      const sessionId = String(body.sessionId || "");
      if (!sessionId) {
        sendJson(res, 400, { error: "sessionId required" });
        return;
      }
      const session = getSession(sessionId);
      if (!session) {
        sendJson(res, 404, { error: "session not found" });
        return;
      }
      if (session.phase === "built") {
        sendJson(res, 400, { error: "session already built" });
        return;
      }
      if (!session.selectedId) {
        sendJson(res, 400, { error: "pick a direction first" });
        return;
      }
      const apiKey = String(process.env.OPENAI_API_KEY || "").trim();
      if (!apiKey) {
        sendJson(res, 503, { error: "OPENAI_API_KEY missing." });
        return;
      }

      const result = await runBuild({
        apiKey,
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        session,
      });
      setBuilt(session.id, result.html);
      sendJson(
        res,
        200,
        toPublic(session, { model: result.model, usage: result.usage })
      );
    } catch (err) {
      sendJson(res, 500, { error: err.message || "build failed" });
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
