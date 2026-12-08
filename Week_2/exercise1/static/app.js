const state = {
  assistants: [],
  assistantId: null,
  messages: [], // plain user/assistant history; the system prompt and filled
  turns: [], //    template live server-side and come back in the response
  lastSentMessages: [],
  busy: false,
  error: "",
  streamEnabled: false,
};

const elements = {
  form: document.getElementById("chat-form"),
  input: document.getElementById("message-input"),
  sendButton: document.getElementById("send-button"),
  streamToggle: document.getElementById("stream-toggle"),
  chatLog: document.getElementById("chat-log"),
  lastRequest: document.getElementById("last-request"),
  turnHistory: document.getElementById("turn-history"),
  status: document.getElementById("status"),
  assistantList: document.getElementById("assistant-list"),
  assistantForm: document.getElementById("assistant-form"),
  assistantName: document.getElementById("assistant-name"),
  assistantSystem: document.getElementById("assistant-system"),
  assistantTemplate: document.getElementById("assistant-template"),
  assistantFile: document.getElementById("assistant-file"),
  assistantFormStatus: document.getElementById("assistant-form-status"),
  assistantCreate: document.getElementById("assistant-create"),
  assistantIndicator: document.getElementById("assistant-indicator"),
};

function cloneMessages(messages) {
  if (typeof structuredClone === "function") {
    return structuredClone(messages);
  }

  return JSON.parse(JSON.stringify(messages));
}

function renderMarkdown(content) {
  const html = marked.parse(content || "");
  return DOMPurify.sanitize(html);
}

function formatBytes(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const kilobytes = bytes / 1024;
  return kilobytes < 10 ? `${kilobytes.toFixed(1)} KB` : `${Math.round(kilobytes)} KB`;
}

function formatJSON(value) {
  return JSON.stringify(value, null, 2);
}

function setStatus(text, isError = false) {
  elements.status.textContent = text;
  elements.status.classList.toggle("error", isError);
}

function setAssistantStatus(text, isError = false) {
  elements.assistantFormStatus.textContent = text;
  elements.assistantFormStatus.hidden = !text;
  elements.assistantFormStatus.classList.toggle("error", Boolean(text && isError));
}

function currentAssistant() {
  return state.assistants.find((assistant) => assistant.id === state.assistantId) || null;
}

function resetConversation() {
  state.messages = [];
  state.turns = [];
  state.lastSentMessages = [];
  state.error = "";
}

async function readError(response) {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed.detail === "string") {
      return parsed.detail;
    }
    if (Array.isArray(parsed.detail)) {
      return parsed.detail.map((item) => item.msg || JSON.stringify(item)).join("; ");
    }
    return text;
  } catch {
    return text || `HTTP ${response.status}`;
  }
}

async function loadAssistants() {
  try {
    const response = await fetch("/api/assistants");
    if (!response.ok) {
      throw new Error(await readError(response));
    }
    state.assistants = await response.json();

    if (state.assistantId && !state.assistants.some((a) => a.id === state.assistantId)) {
      state.assistantId = null;
      resetConversation();
    }
    state.error = "";
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
  }
  renderAll();
}

function selectAssistant(assistantId) {
  if (state.assistantId === assistantId) {
    return;
  }
  state.assistantId = assistantId;
  resetConversation();
  renderAll();
}

async function deleteAssistant(assistantId) {
  try {
    const response = await fetch(`/api/assistants/${assistantId}`, { method: "DELETE" });
    if (!response.ok && response.status !== 204) {
      throw new Error(await readError(response));
    }
    if (state.assistantId === assistantId) {
      state.assistantId = null;
      resetConversation();
    }
    await loadAssistants();
  } catch (error) {
    setAssistantStatus(error instanceof Error ? error.message : String(error), true);
  }
}

async function handleAssistantSubmit(event) {
  event.preventDefault();

  const file = elements.assistantFile.files?.[0];
  if (!file) {
    setAssistantStatus("Please choose a .txt document.", true);
    return;
  }

  const formData = new FormData();
  formData.append("name", elements.assistantName.value);
  formData.append("system_prompt", elements.assistantSystem.value);
  formData.append("prompt_template", elements.assistantTemplate.value);
  formData.append("file", file);

  elements.assistantCreate.disabled = true;
  setAssistantStatus("Creating…");

  try {
    const response = await fetch("/api/assistants", { method: "POST", body: formData });
    if (!response.ok) {
      throw new Error(await readError(response));
    }
    const created = await response.json();
    elements.assistantForm.reset();
    setAssistantStatus("");
    await loadAssistants();
    selectAssistant(created.id);
  } catch (error) {
    setAssistantStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    elements.assistantCreate.disabled = state.busy;
  }
}

function renderAssistants() {
  const list = elements.assistantList;
  list.innerHTML = "";

  if (state.assistants.length === 0) {
    const empty = document.createElement("div");
    empty.className = "assistant-card empty";
    empty.textContent = "No assistants yet. Create one below.";
    list.appendChild(empty);
    return;
  }

  for (const assistant of state.assistants) {
    const card = document.createElement("div");
    card.className = `assistant-card${assistant.id === state.assistantId ? " active" : ""}`;

    const info = document.createElement("button");
    info.type = "button";
    info.className = "assistant-select";

    const title = document.createElement("strong");
    title.textContent = assistant.name;

    const meta = document.createElement("span");
    meta.textContent = `${assistant.document_filename} · ${formatBytes(assistant.document_chars)}`;

    info.append(title, meta);
    info.addEventListener("click", () => selectAssistant(assistant.id));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "assistant-delete";
    remove.textContent = "Delete";
    remove.title = `Delete ${assistant.name}`;
    remove.disabled = state.busy;
    remove.addEventListener("click", () => deleteAssistant(assistant.id));

    card.append(info, remove);
    list.appendChild(card);
  }
}

function renderChat() {
  const assistant = currentAssistant();

  elements.assistantIndicator.textContent = assistant
    ? `Assistant: ${assistant.name} · document: ${assistant.document_filename}`
    : "No assistant selected";
  elements.assistantIndicator.classList.toggle("unset", !assistant);

  elements.chatLog.innerHTML = "";

  if (state.messages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "message system";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.textContent = assistant
      ? `Chat with ${assistant.name}. The full document is sent with every message.`
      : "Create or select an assistant to start chatting.";
    empty.appendChild(bubble);
    elements.chatLog.appendChild(empty);
    return;
  }

  for (const message of state.messages) {
    const wrapper = document.createElement("div");
    wrapper.className = `message ${message.role}${message.streaming ? " streaming" : ""}`;

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = message.role;

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    if (message.role === "assistant") {
      if (message.streaming) {
        bubble.textContent = message.content;
      } else {
        bubble.innerHTML = renderMarkdown(message.content);
      }
    } else {
      const textBlock = document.createElement("div");
      textBlock.className = "message-user-text";
      textBlock.textContent = message.content;
      bubble.appendChild(textBlock);
    }

    wrapper.append(meta, bubble);
    elements.chatLog.appendChild(wrapper);
  }

  elements.chatLog.scrollTop = elements.chatLog.scrollHeight;
}

function renderContext() {
  elements.lastRequest.textContent = formatJSON(state.lastSentMessages);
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
    requestLabel.innerHTML = "<div><strong>Messages sent to model (filled template includes the document)</strong></div>";

    const request = document.createElement("pre");
    request.className = "code-block";
    request.textContent = formatJSON(turn.sentMessages);

    card.append(summary, meta, preview, requestLabel, request);
    elements.turnHistory.appendChild(card);
  });
}

function renderAll() {
  renderAssistants();
  renderChat();
  renderContext();
  elements.input.disabled = state.busy || !state.assistantId;
  elements.sendButton.disabled = state.busy || !state.assistantId;
  elements.streamToggle.disabled = state.busy;
  elements.assistantCreate.disabled = state.busy;
  const statusText = state.busy ? "Waiting for reply…" : state.error || "Ready";
  setStatus(statusText, Boolean(state.error && !state.busy));
}

async function consumeStreamingResponse(response, handlers) {
  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("Streaming response body is not available.");
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let currentEvent = "message";
  let dataLines = [];

  const dispatch = () => {
    if (dataLines.length === 0) {
      currentEvent = "message";
      return;
    }

    handlers.onEvent({
      event: currentEvent,
      data: dataLines.join("\n"),
    });

    currentEvent = "message";
    dataLines = [];
  };

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (line === "") {
        dispatch();
        continue;
      }

      if (line.startsWith(":")) {
        continue;
      }

      if (line.startsWith("event:")) {
        currentEvent = line.slice(6).trimStart();
        continue;
      }

      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).replace(/^ /, ""));
      }
    }

    if (done) {
      if (buffer.length > 0) {
        const finalLines = `${buffer}\n`.split(/\r?\n/);
        buffer = finalLines.pop() ?? "";

        for (const line of finalLines) {
          if (line === "") {
            dispatch();
            continue;
          }

          if (line.startsWith(":")) {
            continue;
          }

          if (line.startsWith("event:")) {
            currentEvent = line.slice(6).trimStart();
            continue;
          }

          if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).replace(/^ /, ""));
          }
        }
      }

      dispatch();
      break;
    }
  }
}

async function handleSubmit(event) {
  event.preventDefault();

  if (state.busy || !state.assistantId) {
    return;
  }

  const content = elements.input.value.trim();
  if (!content) {
    return;
  }

  const userMessage = { role: "user", content };
  state.messages.push(userMessage);
  const historyPayload = cloneMessages(state.messages);
  elements.input.value = "";
  state.error = "";
  state.busy = true;
  state.streamEnabled = elements.streamToggle.checked;
  renderAll();

  let streamingAssistantMessage = null;

  try {
    const endpoint = state.streamEnabled ? "/api/chat/stream" : "/api/chat";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assistant_id: state.assistantId, messages: historyPayload }),
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    if (!state.streamEnabled) {
      const data = await response.json();
      const assistantMessage = data.assistant_message;
      state.messages.push(assistantMessage);
      state.lastSentMessages = data.sent_messages || [];
      state.turns.push({
        sentMessages: data.sent_messages || [],
        assistant_message: assistantMessage,
        usage: data.usage,
        finishReason: data.finish_reason,
        model: data.model,
      });
    } else {
      streamingAssistantMessage = { role: "assistant", content: "", streaming: true };
      state.messages.push(streamingAssistantMessage);
      renderChat();

      await consumeStreamingResponse(response, {
        onEvent: (event) => {
          if (event.event === "meta") {
            const payload = JSON.parse(event.data);
            state.lastSentMessages = payload.sent_messages || [];
            renderContext();
            return;
          }

          if (event.event === "chunk") {
            const payload = JSON.parse(event.data);
            streamingAssistantMessage.content += payload.delta || "";
            renderChat();
            return;
          }

          if (event.event === "done") {
            const payload = JSON.parse(event.data);
            streamingAssistantMessage.content =
              payload.assistant_message?.content || streamingAssistantMessage.content;
            streamingAssistantMessage.streaming = false;
            state.lastSentMessages = payload.sent_messages || state.lastSentMessages;
            state.turns.push({
              sentMessages: payload.sent_messages || state.lastSentMessages,
              assistant_message: {
                role: "assistant",
                content: streamingAssistantMessage.content,
              },
              usage: payload.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
              finishReason: payload.finish_reason,
              model: payload.model,
            });
            renderChat();
            renderContext();
            return;
          }

          if (event.event === "error") {
            const payload = JSON.parse(event.data);
            throw new Error(payload.detail || "Streaming request failed.");
          }
        },
      });
    }
  } catch (error) {
    if (streamingAssistantMessage) {
      streamingAssistantMessage.streaming = false;
    }
    // Roll back the unanswered user message so history stays consistent.
    if (state.messages.at(-1)?.role === "user" && state.messages.at(-1)?.content === userMessage.content) {
      state.messages.pop();
    }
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

elements.assistantForm.addEventListener("submit", handleAssistantSubmit);

loadAssistants();
