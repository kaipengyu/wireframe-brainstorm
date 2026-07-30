import { rewriteThemeUrls } from "./theme-urls.js";

const TOKEN_KEY = "wireframe-brainstorm.authToken";
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const el = {
  gate: document.getElementById("gate"),
  workspace: document.getElementById("workspace"),
  passcode: document.getElementById("passcode"),
  unlock: document.getElementById("unlock"),
  gateStatus: document.getElementById("gate-status"),
  prompt: document.getElementById("prompt"),
  refImage: document.getElementById("ref-image"),
  refPreview: document.getElementById("ref-preview"),
  refThumb: document.getElementById("ref-thumb"),
  refName: document.getElementById("ref-name"),
  refClear: document.getElementById("ref-clear"),
  refUrl: document.getElementById("ref-url"),
  upload: document.querySelector(".upload"),
  start: document.getElementById("start"),
  composer: document.getElementById("composer"),
  checklist: document.getElementById("checklist"),
  question: document.getElementById("question"),
  questionText: document.getElementById("question-text"),
  phaseBudget: document.getElementById("phase-budget"),
  other: document.getElementById("other"),
  sendOther: document.getElementById("send-other"),
  status: document.getElementById("status"),
  tiles: document.getElementById("tiles"),
  buildBar: document.getElementById("build-bar"),
  buildBtn: document.getElementById("build"),
  building: document.getElementById("building"),
  buildingStage: document.getElementById("building-stage"),
  buildingElapsed: document.getElementById("building-elapsed"),
  built: document.getElementById("built"),
  builtFrame: document.getElementById("built-frame"),
  copyHtml: document.getElementById("copy-html"),
  openTab: document.getElementById("open-tab"),
  restart: document.getElementById("restart"),
  sessionActions: document.getElementById("session-actions"),
};

let sessionId = null;
let state = null;
let authToken = sessionStorage.getItem(TOKEN_KEY) || "";
let refImage = null; // { mediaType, dataUrl, name }

function setStatus(msg, isError = false) {
  el.status.textContent = msg || "";
  el.status.classList.toggle("is-error", Boolean(isError));
}

function setGateStatus(msg, isError = false) {
  el.gateStatus.textContent = msg || "";
  el.gateStatus.classList.toggle("is-error", Boolean(isError));
}

function authHeaders(extra = {}) {
  const headers = { ...extra };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  return headers;
}

function showWorkspace() {
  el.gate.hidden = true;
  el.workspace.hidden = false;
}

function showGate() {
  el.gate.hidden = false;
  el.workspace.hidden = true;
  authToken = "";
  sessionStorage.removeItem(TOKEN_KEY);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: authHeaders({
      "Content-Type": "application/json",
      ...(options.headers || {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    showGate();
    throw new Error(data.error || "Passcode required.");
  }
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

async function unlock() {
  const passcode = el.passcode.value;
  if (!passcode) {
    setGateStatus("Enter the passcode.", true);
    return;
  }
  el.unlock.disabled = true;
  setGateStatus("Checking…");
  try {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Unlock failed");
    authToken = data.token;
    sessionStorage.setItem(TOKEN_KEY, authToken);
    el.passcode.value = "";
    setGateStatus("");
    showWorkspace();
  } catch (err) {
    setGateStatus(err.message || "Unlock failed", true);
  } finally {
    el.unlock.disabled = false;
  }
}

/* ---------- Intake ---------- */

function updateStartEnabled() {
  el.start.disabled = el.prompt.value.trim().length === 0;
}

async function fileToRef(file) {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
    throw new Error("Unsupported image type. Use PNG, JPG, or WEBP.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("Image exceeds 2MB.");
  }
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
  return { mediaType: file.type, dataUrl, name: file.name || "screenshot" };
}

function showRefPreview() {
  if (!refImage) {
    el.refPreview.hidden = true;
    el.refThumb.removeAttribute("src");
    el.refName.textContent = "";
    return;
  }
  el.refThumb.src = refImage.dataUrl;
  el.refName.textContent = refImage.name;
  el.refPreview.hidden = false;
}

async function pickFile(file) {
  try {
    refImage = await fileToRef(file);
    showRefPreview();
    setStatus("");
  } catch (err) {
    refImage = null;
    showRefPreview();
    setStatus(err.message, true);
  } finally {
    // Reset the file input so selecting the same file again re-triggers change.
    el.refImage.value = "";
  }
}

function clearRef() {
  refImage = null;
  el.refImage.value = "";
  showRefPreview();
}

function validateUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return { ok: true, value: null };
  if (!/^https?:\/\//i.test(s)) {
    return { ok: false, error: "URL must start with http:// or https://" };
  }
  return { ok: true, value: s };
}

/* ---------- Rendering ---------- */

function renderChecklist(list) {
  el.checklist.innerHTML = "";
  for (const item of list || []) {
    const li = document.createElement("li");
    li.className = `check check-${item.status}`;
    li.textContent = item.label;
    el.checklist.appendChild(li);
  }
}

function renderQuestion(q) {
  if (!q || state?.phase === "built") {
    el.question.hidden = true;
    return;
  }
  el.question.hidden = false;
  el.questionText.textContent = q.text;
  const budget = state?.phaseBudget;
  if (budget && el.phaseBudget) {
    el.phaseBudget.hidden = false;
    const label =
      budget.phase.charAt(0).toUpperCase() + budget.phase.slice(1);
    el.phaseBudget.textContent = `${label} · question ${budget.asked} of ${budget.max}`;
  } else if (el.phaseBudget) {
    el.phaseBudget.hidden = true;
    el.phaseBudget.textContent = "";
  }
  const kind = state?.questionKind || "layout";
  // Scope: choice buttons only. Layout: tiles with thumbs (use current wireframes).
  const frames = kind === "scope" ? [] : state?.wireframes || [];
  renderTiles(q.choices || [], frames, kind);
}

function renderTiles(choices, wireframes, questionKind = "layout") {
  el.tiles.innerHTML = "";
  const isScope = questionKind === "scope";
  el.tiles.classList.toggle("tiles--scope", isScope);
  const wfById = new Map(wireframes.map((w) => [w.id, w]));
  for (const c of choices) {
    const wf = wfById.get(c.id);
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = isScope ? "tile tile--choice" : "tile";
    tile.disabled = state?.phase === "built";
    if (isScope) {
      tile.innerHTML = `
        <div class="tile-header">
          <span class="tile-id">${c.id}</span>
          <span class="tile-label"></span>
        </div>
      `;
      tile.querySelector(".tile-label").textContent = c.label;
      tile.addEventListener("click", () => answer({ choiceId: c.id }));
    } else {
      tile.innerHTML = `
        <div class="tile-header">
          <span class="tile-id">${c.id}</span>
          <span class="tile-label"></span>
        </div>
        <div class="tile-frame"></div>
      `;
      tile.querySelector(".tile-label").textContent = c.label;
      if (wf) {
        const thumb = document.createElement("iframe");
        thumb.sandbox = "allow-scripts";
        thumb.title = `Preview: ${c.label}`;
        thumb.srcdoc = wf.html;
        tile.querySelector(".tile-frame").appendChild(thumb);
      } else {
        tile.querySelector(".tile-frame").textContent = "(no preview)";
      }
      tile.addEventListener("click", () =>
        answer({ choiceId: c.id, selectedId: c.id })
      );
    }
    el.tiles.appendChild(tile);
  }
}

function renderBuildBar() {
  const canBuild = Boolean(state?.selectedId) && state?.phase !== "built";
  el.buildBar.hidden = !canBuild;
  if (!canBuild) return;
  const ready = state?.phase === "refine" || !state?.question;
  el.buildBar.classList.toggle("is-ready", ready);
  const hint = el.buildBar.querySelector(".build-hint");
  if (hint) {
    hint.textContent = ready
      ? "System says it's ready. Build the wireframe."
      : "Answer a couple more to sharpen — or Build now.";
  }
}

function renderBuilt() {
  if (state?.phase !== "built" || !state?.built?.html) {
    el.built.hidden = true;
    return;
  }
  el.built.hidden = false;
  el.question.hidden = true;
  el.composer.hidden = true;
  el.buildBar.hidden = true;
  el.builtFrame.srcdoc = rewriteThemeUrls(
    state.built.html,
    window.location.origin
  );
}

function applyState(data) {
  state = data;
  sessionId = data.sessionId;
  el.sessionActions.hidden = false;
  renderChecklist(data.checklist);
  renderQuestion(data.question);
  renderBuildBar();
  renderBuilt();
}

/* ---------- Actions ---------- */

async function start() {
  const text = el.prompt.value.trim();
  if (!text) {
    setStatus("Enter a design request first.", true);
    return;
  }
  const urlCheck = validateUrl(el.refUrl.value);
  if (!urlCheck.ok) {
    setStatus(urlCheck.error, true);
    return;
  }
  el.start.disabled = true;
  setStatus("Thinking…");
  try {
    const body = { text };
    if (urlCheck.value) body.referenceUrl = urlCheck.value;
    if (refImage) {
      body.referenceImageDataUrl = refImage.dataUrl;
      body.referenceImageMediaType = refImage.mediaType;
    }
    const data = await api("/api/turn", {
      method: "POST",
      body: JSON.stringify(body),
    });
    el.composer.hidden = true;
    applyState(data);
    setStatus("Answer to refine the wireframes.");
  } catch (err) {
    setStatus(err.message || "Start failed", true);
  } finally {
    updateStartEnabled();
  }
}

async function answer(payload) {
  if (!sessionId) return;
  setStatus("Updating…");
  el.tiles.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    const data = await api("/api/turn", {
      method: "POST",
      body: JSON.stringify({ sessionId, ...payload }),
    });
    applyState(data);
    setStatus("Answer to refine the wireframes, or Build when ready.");
  } catch (err) {
    setStatus(err.message || "Turn failed", true);
    // Re-enable choice buttons so the user can retry after a network error.
    el.tiles.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
}

const BUILD_STAGES = [
  "Composing layout…",
  "Applying USWDS components…",
  "Filling in placeholder copy…",
  "Wiring header, hero, and footer…",
  "Almost done…",
];

let buildProgressTimer = null;

function startBuildProgress() {
  const started = Date.now();
  el.building.hidden = false;
  el.built.hidden = true;
  el.buildingStage.textContent = BUILD_STAGES[0];
  el.buildingElapsed.textContent = "0s";
  let i = 0;
  buildProgressTimer = setInterval(() => {
    const elapsed = Math.floor((Date.now() - started) / 1000);
    el.buildingElapsed.textContent = `${elapsed}s`;
    // Advance stage message every ~4s, cap at last message.
    const next = Math.min(Math.floor(elapsed / 4), BUILD_STAGES.length - 1);
    if (next !== i) {
      i = next;
      el.buildingStage.textContent = BUILD_STAGES[i];
    }
  }, 500);
}

function stopBuildProgress() {
  if (buildProgressTimer) {
    clearInterval(buildProgressTimer);
    buildProgressTimer = null;
  }
  el.building.hidden = true;
}

async function build() {
  if (!sessionId) return;
  el.buildBtn.disabled = true;
  setStatus("");
  startBuildProgress();
  try {
    const data = await api("/api/build", {
      method: "POST",
      body: JSON.stringify({ sessionId }),
    });
    stopBuildProgress();
    applyState(data);
    setStatus("Built.");
  } catch (err) {
    stopBuildProgress();
    setStatus(`${err.message || "Build failed"} — try again.`, true);
  } finally {
    el.buildBtn.disabled = false;
  }
}

function copyBuiltHtml() {
  if (!state?.built?.html) return;
  void navigator.clipboard.writeText(state.built.html).then(
    () => setStatus("HTML copied to clipboard."),
    () => setStatus("Copy failed.", true)
  );
}

function openBuiltInTab() {
  if (!state?.built?.html) return;
  const html = rewriteThemeUrls(state.built.html, window.location.origin);
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function restart() {
  stopBuildProgress();
  sessionId = null;
  state = null;
  refImage = null;
  el.composer.hidden = false;
  el.prompt.value = "";
  el.refUrl.value = "";
  showRefPreview();
  el.question.hidden = true;
  el.built.hidden = true;
  el.buildBar.hidden = true;
  el.sessionActions.hidden = true;
  el.tiles.innerHTML = "";
  el.checklist.innerHTML = "";
  el.other.value = "";
  setStatus("");
  updateStartEnabled();
}

/* ---------- Wire events ---------- */

el.unlock.addEventListener("click", unlock);
el.passcode.addEventListener("keydown", (e) => {
  if (e.key === "Enter") unlock();
});

el.prompt.addEventListener("input", updateStartEnabled);
el.prompt.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") start();
});
el.start.addEventListener("click", start);
el.restart.addEventListener("click", restart);

el.refImage.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) void pickFile(file);
});
el.refClear.addEventListener("click", clearRef);

el.upload.addEventListener("dragover", (e) => {
  e.preventDefault();
  el.upload.classList.add("is-drag");
});
el.upload.addEventListener("dragleave", () => el.upload.classList.remove("is-drag"));
el.upload.addEventListener("drop", (e) => {
  e.preventDefault();
  el.upload.classList.remove("is-drag");
  const file = e.dataTransfer?.files?.[0];
  if (file) void pickFile(file);
});

el.composer.addEventListener("paste", (e) => {
  const item = Array.from(e.clipboardData?.items || []).find((it) =>
    it.type.startsWith("image/")
  );
  if (!item) return;
  const file = item.getAsFile();
  if (file) {
    e.preventDefault();
    void pickFile(file);
  }
});

el.sendOther.addEventListener("click", () => {
  const message = el.other.value.trim();
  if (!message) return;
  answer({ message });
  el.other.value = "";
});

el.buildBtn.addEventListener("click", build);
el.copyHtml.addEventListener("click", copyBuiltHtml);
el.openTab.addEventListener("click", openBuiltInTab);

if (authToken) {
  showWorkspace();
} else {
  showGate();
}
updateStartEnabled();

fetch("/api/health")
  .then((r) => r.json())
  .then((h) => {
    if (!h.hasEnvKey) {
      setStatus("Server missing OPENAI_API_KEY in .env", true);
    }
    if (!h.passcodeRequired) {
      setGateStatus("Server missing PASSCODE in .env", true);
    }
  })
  .catch(() => {});
