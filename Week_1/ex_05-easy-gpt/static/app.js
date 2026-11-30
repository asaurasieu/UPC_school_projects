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
  streamEnabled: false,
  draftImage: null,
};

const elements = {
  form: document.getElementById("chat-form"),
  input: document.getElementById("message-input"),
  imageInput: document.getElementById("image-input"),
  attachButton: document.getElementById("attach-button"),
  attachmentPreview: document.getElementById("attachment-preview"),
  sendButton: document.getElementById("send-button"),
  streamToggle: document.getElementById("stream-toggle"),
  chatLog: document.getElementById("chat-log"),
  lastRequest: document.getElementById("last-request"),
  turnHistory: document.getElementById("turn-history"),
  status: document.getElementById("status"),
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

function dataUrlToPlaceholder(value) {
  if (typeof value !== "string" || !value.startsWith("data:image/")) {
    return value;
  }

  const commaIndex = value.indexOf(",");
  if (commaIndex === -1) {
    return "<image>";
  }

  const base64 = value.slice(commaIndex + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const bytes = Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
  return `<image ${formatBytes(bytes)}>`;
}

function summarizeForContext(value) {
  if (typeof value === "string") {
    return dataUrlToPlaceholder(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => summarizeForContext(item));
  }

  if (value && typeof value === "object") {
    const output = {};
    for (const [key, item] of Object.entries(value)) {
      output[key] = summarizeForContext(item);
    }
    return output;
  }

  return value;
}

function formatJSON(value) {
  return JSON.stringify(summarizeForContext(value), null, 2);
}

function setStatus(text, isError = false) {
  elements.status.textContent = text;
  elements.status.classList.toggle("error", isError);
}

function extractMessageParts(content) {
  if (typeof content === "string") {
    return { text: content, images: [] };
  }

  const textParts = [];
  const images = [];

  for (const part of content) {
    if (part?.type === "text" && typeof part.text === "string") {
      textParts.push(part.text);
    }

    if (part?.type === "image_url" && typeof part.image_url?.url === "string") {
      images.push(part.image_url.url);
    }
  }

  return {
    text: textParts.join("\n"),
    images,
  };
}

function createThumbnail(url) {
  const image = document.createElement("img");
  image.className = "message-thumbnail";
  image.src = url;
  image.alt = "Attached image";
  image.loading = "lazy";
  return image;
}

function renderAttachmentPreview() {
  const preview = elements.attachmentPreview;
  preview.innerHTML = "";

  if (!state.draftImage) {
    preview.hidden = true;
    elements.attachButton.textContent = "Attach image";
    return;
  }

  const thumbnail = document.createElement("img");
  thumbnail.className = "attachment-thumb";
  thumbnail.src = state.draftImage.dataUrl;
  thumbnail.alt = state.draftImage.name || "Selected image";

  const meta = document.createElement("div");
  meta.className = "attachment-meta";

  const title = document.createElement("strong");
  title.textContent = state.draftImage.name || "Attached image";

  const details = document.createElement("span");
  const sizeText = formatBytes(state.draftImage.sizeBytes);
  const dimensionText = `${state.draftImage.width}×${state.draftImage.height}`;
  details.textContent = `${sizeText} · ${dimensionText}`;

  meta.append(title, details);

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "attachment-clear";
  clearButton.textContent = "Remove";
  clearButton.disabled = state.busy;
  clearButton.addEventListener("click", clearDraftImage);

  preview.append(thumbnail, meta, clearButton);
  preview.hidden = false;
  elements.attachButton.textContent = "Replace image";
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
      const { text, images } = extractMessageParts(message.content);

      if (text) {
        const textBlock = document.createElement("div");
        textBlock.className = "message-user-text";
        textBlock.textContent = text;
        bubble.appendChild(textBlock);
      }

      for (const imageUrl of images) {
        bubble.appendChild(createThumbnail(imageUrl));
      }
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
  elements.imageInput.disabled = state.busy;
  elements.attachButton.disabled = state.busy;
  elements.sendButton.disabled = state.busy;
  elements.streamToggle.disabled = state.busy;
  elements.attachButton.textContent = state.draftImage ? "Replace image" : "Attach image";
  renderAttachmentPreview();
  const statusText = state.busy ? "Waiting for reply…" : state.error || "Ready";
  setStatus(statusText, Boolean(state.error && !state.busy));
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

async function resizeImage(file) {
  const objectUrl = URL.createObjectURL(file);

  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Unable to load the selected image."));
      element.src = objectUrl;
    });

    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const scale = Math.min(1, 1024 / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Canvas is not available for image resizing.");
    }

    context.drawImage(image, 0, 0, targetWidth, targetHeight);

    const fallbackType = file.type && file.type.startsWith("image/") ? file.type : "image/jpeg";
    const exportType = ["image/jpeg", "image/png", "image/webp"].includes(fallbackType)
      ? fallbackType
      : "image/jpeg";
    const quality = exportType === "image/jpeg" || exportType === "image/webp" ? 0.9 : undefined;

    return {
      dataUrl: canvas.toDataURL(exportType, quality),
      width: targetWidth,
      height: targetHeight,
      name: file.name,
      sizeBytes: file.size,
      type: file.type || exportType,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function attachImage(file) {
  if (!file) {
    return;
  }

  if (!file.type.startsWith("image/")) {
    state.error = "Please choose an image file.";
    setStatus(state.error, true);
    return;
  }

  try {
    state.draftImage = await resizeImage(file);
    state.error = "";
    renderAll();
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
    setStatus(state.error, true);
  }
}

function clearDraftImage() {
  state.draftImage = null;
  elements.imageInput.value = "";
  renderAll();
}

async function handleSubmit(event) {
  event.preventDefault();

  if (state.busy) {
    return;
  }

  const content = elements.input.value.trim();
  const hasImage = Boolean(state.draftImage);
  if (!content && !hasImage) {
    return;
  }

  const userMessage = {
    role: "user",
    content: hasImage
      ? [
          ...(content ? [{ type: "text", text: content }] : []),
          {
            type: "image_url",
            image_url: {
              url: state.draftImage.dataUrl,
            },
          },
        ]
      : content,
  };

  state.messages.push(userMessage);
  state.lastRequestMessages = cloneMessages(state.messages);
  elements.input.value = "";
  elements.imageInput.value = "";
  state.draftImage = null;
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
      body: JSON.stringify({ messages: state.lastRequestMessages }),
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    if (!state.streamEnabled) {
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
    } else {
      streamingAssistantMessage = { role: "assistant", content: "", streaming: true };
      state.messages.push(streamingAssistantMessage);
      renderChat();

      await consumeStreamingResponse(response, {
        onEvent: (event) => {
          if (event.event === "chunk") {
            const payload = JSON.parse(event.data);
            streamingAssistantMessage.content += payload.delta || "";
            renderChat();
            return;
          }

          if (event.event === "done") {
            const payload = JSON.parse(event.data);
            streamingAssistantMessage.content = payload.assistant_message?.content || streamingAssistantMessage.content;
            streamingAssistantMessage.streaming = false;
            state.turns.push({
              requestMessages: cloneMessages(state.lastRequestMessages),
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

elements.attachButton.addEventListener("click", () => {
  elements.imageInput.click();
});

elements.imageInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  await attachImage(file);
  event.target.value = "";
});

elements.input.addEventListener("paste", async (event) => {
  const clipboardItems = Array.from(event.clipboardData?.items || []);
  const imageItem = clipboardItems.find((item) => item.kind === "file" && item.type.startsWith("image/"));

  if (!imageItem) {
    return;
  }

  const file = imageItem.getAsFile();
  if (!file) {
    return;
  }

  event.preventDefault();
  await attachImage(file);
});

renderAll();
