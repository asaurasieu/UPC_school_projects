const SYSTEM_MESSAGE = {
  role: "system",
  content: "You are a helpful assistant. Be concise unless the user asks for detail.",
};

const state = {
  messages: [SYSTEM_MESSAGE],
  turns: [],
  lastRequestMessages: [SYSTEM_MESSAGE],
  busy: false,
  error: "",
};

const elements = {
  form: document.getElementById("chat-form"),
  input: document.getElementById("message-input"),
  sendButton: document.getElementById("send-button"),
  chatLog: document.getElementById("chat-log"),
  lastRequest: document.getElementById("last-request"),
  turnHistory: document.getElementById("turn-history"),
  status: document.getElementById("status"),
};

function cloneMessages(messages) {
  return messages.map(({ role, content }) => ({ role, content }));
}

function renderMarkdown(content) {
  const html = marked.parse(content || "");
  return DOMPurify.sanitize(html);
}

function formatJSON(value) {
  return JSON.stringify(value, null, 2);
}

function setStatus(text, isError = false) {
  elements.status.textContent = text;
  elements.status.classList.toggle("error", isError);
}

function renderChat() {
  const visibleMessages = state.messages.filter((message) => message.role !== "system");

  elements.chatLog.innerHTML = "";

  if (visibleMessages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "message system";
    empty.innerHTML = '<div class="bubble">Start a conversation.</div>';
    elements.chatLog.appendChild(empty);
    return;
  }

  for (const message of visibleMessages) {
    const wrapper = document.createElement("div");
    wrapper.className = `message ${message.role}`;

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = message.role;

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    if (message.role === "assistant") {
      bubble.innerHTML = renderMarkdown(message.content);
    } else {
      bubble.textContent = message.content;
    }

    wrapper.append(meta, bubble);
    elements.chatLog.appendChild(wrapper);
  }

  elements.chatLog.scrollTop = elements.chatLog.scrollHeight;
}

function renderContext() {
  elements.lastRequest.textContent = formatJSON(state.lastRequestMessages);
  elements.turnHistory.innerHTML = "";

  if (state.turns.length === 0) {
    const empty = document.createElement("div");
    empty.className = "turn-card";
    empty.textContent = "No turns yet.";
    elements.turnHistory.appendChild(empty);
    return;
  }

  [...state.turns].reverse().forEach((turn, index) => {
    const card = document.createElement("details");
    card.className = "turn-card";
    if (index === 0) {
      card.open = true;
    }

    const summary = document.createElement("summary");
    summary.textContent = `Turn ${state.turns.length - index}`;

    const meta = document.createElement("div");
    meta.className = "turn-meta";
    meta.innerHTML = `
      <div><strong>Finish reason:</strong> ${turn.finishReason ?? "n/a"}</div>
      <div><strong>Prompt:</strong> ${turn.usage.prompt_tokens}</div>
      <div><strong>Completion:</strong> ${turn.usage.completion_tokens}</div>
      <div><strong>Total:</strong> ${turn.usage.total_tokens}</div>
    `;

    const preview = document.createElement("div");
    preview.className = "turn-preview";
    preview.innerHTML = renderMarkdown(turn.assistant_message.content);

    const requestLabel = document.createElement("div");
    requestLabel.className = "turn-meta";
    requestLabel.innerHTML = "<div><strong>Request messages</strong></div>";

    const request = document.createElement("pre");
    request.className = "code-block";
    request.textContent = formatJSON(turn.requestMessages);

    card.append(summary, meta, preview, requestLabel, request);
    elements.turnHistory.appendChild(card);
  });
}

function renderAll() {
  renderChat();
  renderContext();
  elements.input.disabled = state.busy;
  elements.sendButton.disabled = state.busy;
  setStatus(state.busy ? "Waiting for reply…" : "Ready", false);
}

async function readError(response) {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text);
    return parsed.detail || text;
  } catch {
    return text || `HTTP ${response.status}`;
  }
}

async function handleSubmit(event) {
  event.preventDefault();

  if (state.busy) {
    return;
  }

  const content = elements.input.value.trim();
  if (!content) {
    return;
  }

  const userMessage = { role: "user", content };
  state.messages.push(userMessage);
  state.lastRequestMessages = cloneMessages([...state.messages]);
  elements.input.value = "";
  state.error = "";
  state.busy = true;
  renderAll();

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: state.lastRequestMessages }),
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    const data = await response.json();
    const assistantMessage = data.assistant_message;
    state.messages.push(assistantMessage);
    state.turns.push({
      requestMessages: cloneMessages(state.lastRequestMessages),
      assistant_message: assistantMessage,
      usage: data.usage,
      finishReason: data.finish_reason,
      model: data.model,
    });
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
    setStatus(state.error, true);
  } finally {
    state.busy = false;
    renderAll();
    if (state.error) {
      setStatus(state.error, true);
    }
  }
}

elements.form.addEventListener("submit", handleSubmit);
elements.input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    elements.form.requestSubmit();
  }
});

renderAll();
