const TOKEN_KEY = "wireframe-brainstorm.authToken";

const el = {
  gate: document.getElementById("gate"),
  workspace: document.getElementById("workspace"),
  passcode: document.getElementById("passcode"),
  unlock: document.getElementById("unlock"),
  gateStatus: document.getElementById("gate-status"),
  prompt: document.getElementById("prompt"),
  start: document.getElementById("start"),
  composer: document.getElementById("composer"),
  checklist: document.getElementById("checklist"),
  question: document.getElementById("question"),
  questionText: document.getElementById("question-text"),
  choices: document.getElementById("choices"),
  other: document.getElementById("other"),
  sendOther: document.getElementById("send-other"),
  status: document.getElementById("status"),
  gallery: document.getElementById("gallery"),
  pick: document.getElementById("pick"),
  pickText: document.getElementById("pick-text"),
  pickJson: document.getElementById("pick-json"),
  restart: document.getElementById("restart"),
  sessionActions: document.getElementById("session-actions"),
};

let sessionId = null;
let state = null;
let authToken = sessionStorage.getItem(TOKEN_KEY) || "";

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
  if (!q || state?.phase === "locked") {
    el.question.hidden = true;
    return;
  }
  el.question.hidden = false;
  el.questionText.textContent = q.text;
  el.choices.innerHTML = "";
  for (const c of q.choices || []) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn choice";
    btn.textContent = c.label;
    btn.addEventListener("click", () => answer({ choiceId: c.id }));
    el.choices.appendChild(btn);
  }
}

function renderGallery(wireframes) {
  el.gallery.innerHTML = "";
  for (const opt of wireframes || []) {
    const card = document.createElement("article");
    card.className =
      "card" + (state?.lockedId === opt.id ? " is-selected" : "");
    card.innerHTML = `
      <div class="card-kicker">
        <span class="card-id">${opt.id}</span>
      </div>
      <h3></h3>
      <p class="card-summary"></p>
      <div class="frame"></div>
      <button type="button" class="btn btn-primary lock-btn">Lock</button>
    `;
    card.querySelector("h3").textContent = opt.title;
    card.querySelector(".card-summary").textContent = opt.summary;
    card.querySelector(".frame").innerHTML = opt.html;
    const lockBtn = card.querySelector(".lock-btn");
    if (state?.phase === "locked") {
      lockBtn.hidden = true;
    } else {
      lockBtn.addEventListener("click", () => lock(opt.id));
    }
    el.gallery.appendChild(card);
  }
}

function renderPick() {
  if (state?.phase !== "locked") {
    el.pick.hidden = true;
    return;
  }
  const opt = (state.wireframes || []).find((w) => w.id === state.lockedId);
  el.pick.hidden = false;
  el.question.hidden = true;
  el.composer.hidden = true;
  el.pickText.textContent = opt
    ? `${opt.title} — ${opt.summary}`
    : `Locked ${state.lockedId}`;
  el.pickJson.textContent = JSON.stringify(
    {
      id: state.lockedId,
      title: opt?.title,
      summary: opt?.summary,
      request: state.request,
    },
    null,
    2
  );
}

function applyState(data) {
  state = data;
  sessionId = data.sessionId;
  el.sessionActions.hidden = false;
  renderChecklist(data.checklist);
  renderQuestion(data.question);
  renderGallery(data.wireframes);
  renderPick();
}

async function start() {
  const message = el.prompt.value.trim();
  if (!message) {
    setStatus("Enter a design request first.", true);
    return;
  }
  el.start.disabled = true;
  setStatus("Thinking…");
  try {
    const data = await api("/api/turn", {
      method: "POST",
      body: JSON.stringify({ message }),
    });
    el.composer.hidden = true;
    applyState(data);
    setStatus("Answer to refine the wireframes.");
  } catch (err) {
    setStatus(err.message || "Start failed", true);
  } finally {
    el.start.disabled = false;
  }
}

async function answer(payload) {
  if (!sessionId) return;
  setStatus("Updating…");
  el.choices.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    const data = await api("/api/turn", {
      method: "POST",
      body: JSON.stringify({ sessionId, ...payload }),
    });
    applyState(data);
    setStatus("Answer to refine the wireframes.");
  } catch (err) {
    setStatus(err.message || "Turn failed", true);
    renderQuestion(state?.question);
  }
}

async function lock(wireframeId) {
  if (!sessionId) return;
  setStatus("Locking…");
  try {
    const data = await api("/api/lock", {
      method: "POST",
      body: JSON.stringify({ sessionId, wireframeId }),
    });
    applyState(data);
    setStatus("Locked.");
  } catch (err) {
    setStatus(err.message || "Lock failed", true);
  }
}

function restart() {
  sessionId = null;
  state = null;
  el.composer.hidden = false;
  el.prompt.value = "";
  el.question.hidden = true;
  el.pick.hidden = true;
  el.sessionActions.hidden = true;
  el.gallery.innerHTML = "";
  el.checklist.innerHTML = "";
  el.other.value = "";
  setStatus("");
}

el.unlock.addEventListener("click", unlock);
el.passcode.addEventListener("keydown", (e) => {
  if (e.key === "Enter") unlock();
});
el.start.addEventListener("click", start);
el.sendOther.addEventListener("click", () => {
  const message = el.other.value.trim();
  if (!message) return;
  answer({ message });
  el.other.value = "";
});
el.restart.addEventListener("click", restart);
el.prompt.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") start();
});

if (authToken) {
  showWorkspace();
} else {
  showGate();
}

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
