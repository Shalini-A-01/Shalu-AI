(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const els = {
    sidebar: $("#sidebar"), scrim: $("#mobileScrim"), chatHistory: $("#chatHistory"),
    search: $("#chatSearch"), newChat: $("#newChatButton"), messages: $("#messagesContainer"),
    welcome: $("#welcomeScreen"), conversation: $("#conversation"), form: $("#chatForm"),
    input: $("#messageInput"), send: $("#sendButton"), stop: $("#stopButton"),
    fileInput: $("#fileInput"), attachmentChip: $("#attachmentChip"), attachmentName: $("#attachmentName"),
    fileStatus: $("#fileStatus"), toast: $("#toast"), settingsModal: $("#settingsModal"),
    profileModal: $("#profileModal"),
  };

  const STORAGE_KEY = "shaluAI.preferences.v1";
  let chats = [];
  let activeChatId = null;
  let isLoading = false;
  let activeController = null;
  let editingMessageId = null;
  let attachment = null;
  let toastTimer = null;
  let recognition = null;

  const defaultPreferences = {
    theme: "light", displayName: "Shalini", avatar: "S", responseStyle: "balanced",
    customInstructions: "", speechEnabled: false, enterToSend: true,
  };
  let preferences = loadPreferences();

  function loadPreferences() {
    try { return { ...defaultPreferences, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") }; }
    catch { return { ...defaultPreferences }; }
  }

  function savePreferences() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    applyPreferences();
    const status = $("#settingsSaveStatus");
    if (status) status.textContent = "Saved on this device ✓";
  }

  function applyPreferences() {
    const theme = preferences.theme === "system"
      ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
      : preferences.theme;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#171b19" : "#f5f7f2");
    const initial = (preferences.avatar || preferences.displayName || "S").trim().slice(0, 2).toUpperCase() || "S";
    ["#profileAvatar", "#profileModalAvatar"].forEach(id => { const node = $(id); if (node) node.textContent = initial; });
    $("#profileName").textContent = preferences.displayName || "Your profile";
    $("#profileModalName").textContent = preferences.displayName || "Your profile";
    document.querySelectorAll("[data-theme-choice]").forEach(button => button.classList.toggle("active", button.dataset.themeChoice === preferences.theme));
    $("#speechEnabled").checked = Boolean(preferences.speechEnabled);
    $("#enterToSend").checked = Boolean(preferences.enterToSend);
    $("#responseStyle").value = preferences.responseStyle;
    $("#customInstructions").value = preferences.customInstructions;
    $("#displayNameInput").value = preferences.displayName;
    $("#profileInitialInput").value = preferences.avatar;
  }

  function showToast(message, duration = 2600) {
    els.toast.textContent = message;
    els.toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("visible"), duration);
  }

  async function api(url, options = {}) {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }

  function activeChat() { return chats.find(chat => chat.id === activeChatId) || null; }
  function isDraft(chat) { return !chat.persisted; }

  async function loadChats(keepId = null) {
    try {
      const data = await api("/api/chats");
      chats = (data.chats || []).map(chat => ({ ...chat, persisted: true }));
      if (keepId && chats.some(chat => chat.id === keepId)) activeChatId = keepId;
      else if (!activeChatId || !chats.some(chat => chat.id === activeChatId)) activeChatId = chats[0]?.id || null;
      if (activeChatId) renderChat(activeChat());
      else renderWelcome();
      renderHistory();
    } catch (error) {
      console.error(error);
      showToast("Couldn't load saved conversations.");
      if (!chats.length) createNewChat(false);
    }
  }

  function createNewChat(focus = true) {
    if (isLoading) return;
    const chat = { id: `draft-${crypto.randomUUID()}`, title: "New chat", messages: [], persisted: false };
    chats.unshift(chat);
    activeChatId = chat.id;
    editingMessageId = null;
    renderWelcome();
    renderHistory();
    els.input.value = "";
    if (focus) els.input.focus();
    closeSidebar();
  }

  function renderWelcome() {
    els.messages.replaceChildren();
    els.welcome.hidden = false;
    els.input.value = "";
    els.input.style.height = "auto";
    editingMessageId = null;
  }

  function renderChat(chat) {
    if (!chat) return renderWelcome();
    els.messages.replaceChildren();
    els.welcome.hidden = chat.messages.length > 0;
    chat.messages.forEach((message, index) => {
      const isLastAssistant = message.role === "assistant" && !chat.messages.slice(index + 1).some(item => item.role === "assistant");
      addMessage(message, { showRegenerate: isLastAssistant });
    });
    scrollBottom();
  }

  function renderHistory() {
    const query = (els.search.value || "").trim().toLocaleLowerCase();
    els.chatHistory.replaceChildren();
    const filtered = chats.filter(chat => {
      if (!query) return true;
      return chat.title.toLocaleLowerCase().includes(query) || (chat.messages || []).some(message => message.content.toLocaleLowerCase().includes(query));
    });
    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "history-empty";
      empty.textContent = query ? "No matching conversations." : "Your conversations will appear here.";
      els.chatHistory.appendChild(empty);
      return;
    }
    filtered.forEach(chat => {
      const row = document.createElement("div");
      row.className = `history-row${chat.id === activeChatId ? " active" : ""}`;
      const open = document.createElement("button");
      open.className = "history-open";
      open.type = "button";
      open.textContent = chat.title || "New chat";
      open.title = chat.title || "New chat";
      open.addEventListener("click", () => {
        if (isLoading) return showToast("Stop the current response before switching chats.");
        activeChatId = chat.id;
        renderChat(chat);
        renderHistory();
        closeSidebar();
      });
      row.appendChild(open);
      if (chat.persisted) {
        const actions = document.createElement("div");
        actions.className = "history-actions";
        const rename = document.createElement("button");
        rename.type = "button"; rename.className = "history-action"; rename.textContent = "✎"; rename.title = "Rename";
        rename.addEventListener("click", () => renameConversation(chat));
        const remove = document.createElement("button");
        remove.type = "button"; remove.className = "history-action danger"; remove.textContent = "×"; remove.title = "Delete";
        remove.addEventListener("click", () => deleteConversation(chat));
        actions.append(rename, remove); row.appendChild(actions);
      }
      els.chatHistory.appendChild(row);
    });
  }

  async function renameConversation(chat) {
    const title = window.prompt("Rename this conversation", chat.title);
    if (title === null || !title.trim()) return;
    try {
      const data = await api(`/api/chats/${encodeURIComponent(chat.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: title.trim() }),
      });
      chat.title = data.title;
      renderHistory();
      showToast("Conversation renamed.");
    } catch (error) { showToast(error.message); }
  }

  async function deleteConversation(chat) {
    if (!window.confirm(`Delete “${chat.title}”? This cannot be undone.`)) return;
    try {
      await api(`/api/chats/${encodeURIComponent(chat.id)}`, { method: "DELETE" });
      chats = chats.filter(item => item.id !== chat.id);
      if (activeChatId === chat.id) activeChatId = null;
      if (!activeChatId && chats.length) activeChatId = chats[0].id;
      if (activeChatId) renderChat(activeChat()); else createNewChat(false);
      renderHistory();
      showToast("Conversation deleted.");
    } catch (error) { showToast(error.message); }
  }

  function renderMarkdown(content, target) {
    if (window.marked && window.DOMPurify) {
      const html = window.marked.parse(String(content), { gfm: true, breaks: true });
      target.innerHTML = window.DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
      target.querySelectorAll("a").forEach(link => { link.target = "_blank"; link.rel = "noopener noreferrer"; });
      target.querySelectorAll("pre code").forEach(block => { if (window.hljs) window.hljs.highlightElement(block); });
      target.querySelectorAll("pre").forEach(pre => {
        if (pre.parentElement.classList.contains("code-block-wrap")) return;
        const wrapper = document.createElement("div");
        wrapper.className = "code-block-wrap";
        pre.parentNode.insertBefore(wrapper, pre);
        wrapper.appendChild(pre);
        const copy = document.createElement("button");
        copy.type = "button"; copy.className = "code-copy-btn"; copy.textContent = "Copy code";
        copy.addEventListener("click", async () => {
          try { await copyText(pre.querySelector("code")?.textContent || pre.textContent); copy.textContent = "Copied"; }
          catch { copy.textContent = "Copy failed"; }
          setTimeout(() => { copy.textContent = "Copy code"; }, 1500);
        });
        wrapper.appendChild(copy);
      });
    } else {
      target.textContent = String(content);
    }
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
    const field = document.createElement("textarea");
    field.value = text; field.style.position = "fixed"; field.style.opacity = "0";
    document.body.appendChild(field); field.select();
    const ok = document.execCommand("copy"); field.remove();
    if (!ok) throw new Error("Clipboard access is unavailable.");
  }

  function actionButton(label, title, handler) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "message-action"; button.textContent = label; button.title = title;
    button.addEventListener("click", handler); return button;
  }

  function addMessage(messageData, options = {}) {
    const role = messageData.role;
    const row = document.createElement("article");
    row.className = `message-row ${role === "user" ? "user-row" : "assistant-row"}`;
    const avatar = document.createElement("div");
    avatar.className = `message-avatar ${role === "user" ? "user-avatar" : "ai-avatar"}`;
    avatar.textContent = role === "user" ? ((preferences.avatar || preferences.displayName || "Y").slice(0, 1).toUpperCase()) : "S";
    const body = document.createElement("div"); body.className = "message-body";
    const heading = document.createElement("div"); heading.className = "message-heading";
    const name = document.createElement("strong"); name.textContent = role === "user" ? (preferences.displayName || "You") : "Shalu AI";
    heading.appendChild(name);
    const text = document.createElement("div"); text.className = "message-text";
    if (role === "assistant") renderMarkdown(messageData.content, text); else text.textContent = messageData.content;
    body.append(heading, text);
    const actions = document.createElement("div"); actions.className = "message-actions";
    if (role === "assistant") {
      actions.appendChild(actionButton("Copy", "Copy response", async () => {
        try { await copyText(messageData.content); showToast("Response copied."); } catch (error) { showToast(error.message); }
      }));
      if (options.showRegenerate) actions.appendChild(actionButton("↻ Regenerate", "Regenerate response", () => regenerateResponse()));
      if (preferences.speechEnabled && "speechSynthesis" in window) actions.appendChild(actionButton("◖ Read aloud", "Read response aloud", () => speak(messageData.content)));
    } else if (messageData.id && activeChat()?.persisted) {
      actions.appendChild(actionButton("✎ Edit", "Edit this message", () => beginEdit(messageData)));
    }
    if (actions.childElementCount) body.appendChild(actions);
    row.append(avatar, body);
    els.messages.appendChild(row);
    return row;
  }

  function beginEdit(message) {
    if (isLoading) return;
    editingMessageId = message.id;
    els.input.value = message.content;
    els.input.focus();
    els.input.style.height = "auto";
    els.input.style.height = `${Math.min(els.input.scrollHeight, 180)}px`;
    showToast("Edit your message, then press send. Later messages will be replaced.", 4000);
  }

  function speak(text) {
    if (!("speechSynthesis" in window)) return showToast("Speech output is not supported in this browser.");
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1; window.speechSynthesis.speak(utterance);
  }

  function scrollBottom() { requestAnimationFrame(() => { els.conversation.scrollTop = els.conversation.scrollHeight; }); }

  function buildQuestion(raw) {
    let question = raw.trim();
    if (attachment) question += `\n\nPlease read the attached file “${attachment.filename}” and use its contents to answer my request.\n\n--- FILE CONTENT ---\n${attachment.text}\n--- END FILE CONTENT ---`;
    const stylePrompts = {
      concise: "Prefer concise, direct answers unless detail is requested.",
      detailed: "Give detailed explanations, examples and useful context.",
      friendly: "Use a friendly, conversational tone while staying accurate.",
      professional: "Use a clear, professional and structured tone.",
      balanced: "Balance clarity and detail naturally.",
    };
    const extra = [stylePrompts[preferences.responseStyle] || stylePrompts.balanced, preferences.customInstructions].filter(Boolean).join("\n");
    if (extra) question = `[Response preferences for this conversation: ${extra}]\n\n${question}`;
    return question;
  }

  async function streamRequest(payload) {
    activeController = new AbortController();
    const response = await fetch("/api/chat/stream", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload), signal: activeController.signal,
    });
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `AI request failed (${response.status})`);
    }
    if (!response.body) throw new Error("Streaming is not supported by this browser.");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = ""; let fullReply = ""; let streamError = null;
    const assistantRow = createStreamingMessage();
    const textNode = assistantRow.querySelector(".message-text");
    const liveText = document.createElement("span"); liveText.className = "streaming-plain"; textNode.appendChild(liveText);
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n"); buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.type === "token") { fullReply += event.content; liveText.textContent = fullReply; scrollBottom(); }
          if (event.type === "error") streamError = event.error;
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        const event = JSON.parse(buffer);
        if (event.type === "token") { fullReply += event.content; }
        if (event.type === "error") streamError = event.error;
      }
    } finally { reader.releaseLock(); }
    if (streamError) throw new Error(streamError);
    if (!fullReply) throw new Error("The response ended before any answer was received.");
    textNode.replaceChildren(); renderMarkdown(fullReply, textNode);
    assistantRow.remove();
    const chat = activeChat();
    if (chat && chat.id === payload.chat_id) {
      await loadChats(payload.chat_id);
    } else {
      await loadChats(activeChatId);
    }
    return fullReply;
  }

  function createStreamingMessage() {
    const row = document.createElement("article"); row.className = "message-row assistant-row";
    row.innerHTML = '<div class="message-avatar ai-avatar">S</div><div class="message-body"><div class="message-heading"><strong>Shalu AI</strong><span class="streaming-label">Thinking</span></div><div class="message-text"></div></div>';
    els.messages.appendChild(row); scrollBottom(); return row;
  }

  async function sendMessage(raw) {
    const rawText = raw.trim();
    if (!rawText && !attachment) return;
    if (isLoading) return;
    if (!activeChatId || !activeChat()) createNewChat(false);
    const chat = activeChat();
    const action = editingMessageId ? "edit" : "send";
    const requestText = buildQuestion(rawText || "Please summarize the attached file.");
    const visibleMessage = rawText + (attachment ? `\n\n[Attached file: ${attachment.filename}]` : "");
    const payload = { chat_id: chat.id, action, message: requestText, display_message: visibleMessage || "Please summarize the attached file." };
    if (action === "edit") payload.message_id = editingMessageId;
    if (action === "send") {
      const tempMessage = { role: "user", content: visibleMessage || "Please summarize the attached file." };
      chat.messages.push(tempMessage);
      els.welcome.hidden = true;
      addMessage(tempMessage);
    } else {
      const index = chat.messages.findIndex(item => String(item.id) === String(editingMessageId));
      if (index >= 0) chat.messages = chat.messages.slice(0, index + 1).map((item, i) => i === index ? { ...item, content: visibleMessage || "Please summarize the attached file." } : item);
      renderChat(chat);
    }
    if (!chat.persisted) chat.title = rawText.slice(0, 48) || (attachment?.filename || "New chat");
    els.input.value = ""; els.input.style.height = "auto"; editingMessageId = null;
    clearAttachment();
    setLoading(true);
    try {
      await streamRequest(payload);
    } catch (error) {
      if (error.name === "AbortError") {
        showToast("Generation stopped. Your prompt is saved.");
        await loadChats(chat.id);
      } else {
        showToast(error.message, 4200);
        await loadChats(chat.id);
      }
    } finally {
      setLoading(false); activeController = null; els.input.focus();
    }
  }

  async function regenerateResponse() {
    if (isLoading || !activeChat()?.persisted) return;
    const chat = activeChat();
    setLoading(true);
    try { await streamRequest({ chat_id: chat.id, action: "regenerate" }); showToast("A new response is ready."); }
    catch (error) { if (error.name !== "AbortError") showToast(error.message, 4200); await loadChats(chat.id); }
    finally { setLoading(false); activeController = null; }
  }

  function setLoading(value) {
    isLoading = value;
    els.send.disabled = value;
    els.stop.hidden = !value;
    els.send.classList.toggle("is-loading", value);
    els.input.disabled = value;
    if (value) els.fileStatus.textContent = "Generating…";
    else els.fileStatus.textContent = "";
  }

  function stopGeneration() { if (activeController) activeController.abort(); }

  async function handleFile(file) {
    if (!file) return;
    els.fileStatus.textContent = "Reading file…";
    const formData = new FormData(); formData.append("file", file);
    try {
      const response = await fetch("/api/files/extract", { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not read file.");
      attachment = data;
      els.attachmentName.textContent = data.filename;
      els.attachmentChip.hidden = false;
      els.fileStatus.textContent = "File ready";
      showToast("File attached. Ask a question about it.");
    } catch (error) { els.fileStatus.textContent = ""; showToast(error.message, 4200); }
    finally { els.fileInput.value = ""; }
  }

  function clearAttachment() { attachment = null; els.attachmentChip.hidden = true; els.attachmentName.textContent = ""; els.fileStatus.textContent = ""; }

  function openModal(modal) { modal.hidden = false; document.body.classList.add("modal-open"); }
  function closeModal(modal) { modal.hidden = true; if (![els.settingsModal, els.profileModal].some(item => !item.hidden)) document.body.classList.remove("modal-open"); }
  function closeSidebar() { els.sidebar.classList.remove("open"); els.scrim.classList.remove("visible"); }
  function openSidebar() { els.sidebar.classList.add("open"); els.scrim.classList.add("visible"); }

  function openSettings(tab = "general") {
    openModal(els.settingsModal);
    document.querySelectorAll(".settings-tab").forEach(button => button.classList.toggle("active", button.dataset.tab === tab));
    document.querySelectorAll(".settings-pane").forEach(pane => pane.classList.toggle("active", pane.dataset.pane === tab));
    applyPreferences();
  }

  async function exportConversation() {
    const chat = activeChat();
    if (!chat || !chat.messages.length) return showToast("There is no conversation to export.");
    const text = [`# ${chat.title}`, "", ...chat.messages.map(message => `${message.role === "user" ? (preferences.displayName || "You") : "Shalu AI"}\n${message.content}\n`)].join("\n");
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a");
    link.href = url; link.download = `${(chat.title || "shalu-ai-chat").replace(/[^a-z0-9-_]+/gi, "-").slice(0, 50)}.md`;
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    showToast("Conversation exported.");
  }

  function startVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return showToast("Voice input is not supported here. Try Chrome or Edge.");
    if (recognition) { recognition.stop(); recognition = null; $("#voiceButton").classList.remove("recording"); return; }
    recognition = new SpeechRecognition(); recognition.lang = "en-IN"; recognition.interimResults = true; recognition.continuous = false;
    recognition.onresult = event => { let text = ""; for (let i = event.resultIndex; i < event.results.length; i++) text += event.results[i][0].transcript; els.input.value = text; els.input.dispatchEvent(new Event("input")); };
    recognition.onerror = () => showToast("Couldn't capture voice. Please try again.");
    recognition.onend = () => { recognition = null; $("#voiceButton").classList.remove("recording"); };
    recognition.start(); $("#voiceButton").classList.add("recording"); showToast("Listening… speak now.");
  }

  // Main interactions
  els.form.addEventListener("submit", event => { event.preventDefault(); sendMessage(els.input.value); });
  els.input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && preferences.enterToSend) { event.preventDefault(); els.form.requestSubmit(); }
    if (event.key === "Escape" && editingMessageId) { editingMessageId = null; els.input.value = ""; showToast("Edit cancelled."); }
  });
  els.input.addEventListener("input", () => { els.input.style.height = "auto"; els.input.style.height = `${Math.min(els.input.scrollHeight, 180)}px`; });
  els.newChat.addEventListener("click", () => createNewChat());
  $("#menuButton").addEventListener("click", openSidebar);
  $("#closeSidebar").addEventListener("click", closeSidebar);
  els.scrim.addEventListener("click", closeSidebar);
  els.search.addEventListener("input", renderHistory);
  $("#clearHistoryButton").addEventListener("click", async () => {
    if (!chats.some(chat => chat.persisted)) return showToast("There are no saved conversations to clear.");
    if (!confirm("Delete every saved conversation? This cannot be undone.")) return;
    try { await api("/api/chats", { method: "DELETE" }); chats = []; activeChatId = null; createNewChat(false); renderHistory(); showToast("All conversations cleared."); }
    catch (error) { showToast(error.message); }
  });
  document.querySelectorAll(".suggestion-card").forEach(card => card.addEventListener("click", () => sendMessage(card.dataset.prompt)));
  els.stop.addEventListener("click", stopGeneration);
  $("#attachButton").addEventListener("click", () => els.fileInput.click());
  els.fileInput.addEventListener("change", event => handleFile(event.target.files[0]));
  $("#removeAttachment").addEventListener("click", clearAttachment);
  $("#voiceButton").addEventListener("click", startVoiceInput);
  $("#exportButton").addEventListener("click", exportConversation);
  $("#settingsButton").addEventListener("click", () => openSettings());
  $("#topSettingsButton").addEventListener("click", () => openSettings());
  $("#profileButton").addEventListener("click", () => { openModal(els.profileModal); applyPreferences(); });
  $("#editProfileButton").addEventListener("click", () => { closeModal(els.profileModal); openSettings("profile"); });
  document.querySelectorAll("[data-close-modal]").forEach(button => button.addEventListener("click", () => closeModal(button.closest(".modal-backdrop"))));
  [els.settingsModal, els.profileModal].forEach(modal => modal.addEventListener("click", event => { if (event.target === modal) closeModal(modal); }));
  document.querySelectorAll(".settings-tab").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll(".settings-tab").forEach(item => item.classList.toggle("active", item === button));
    document.querySelectorAll(".settings-pane").forEach(pane => pane.classList.toggle("active", pane.dataset.pane === button.dataset.tab));
  }));
  document.querySelectorAll("[data-theme-choice]").forEach(button => button.addEventListener("click", () => { preferences.theme = button.dataset.themeChoice; savePreferences(); }));
  $("#speechEnabled").addEventListener("change", event => { preferences.speechEnabled = event.target.checked; savePreferences(); });
  $("#enterToSend").addEventListener("change", event => { preferences.enterToSend = event.target.checked; savePreferences(); });
  $("#responseStyle").addEventListener("change", event => { preferences.responseStyle = event.target.value; savePreferences(); });
  $("#customInstructions").addEventListener("change", event => { preferences.customInstructions = event.target.value.trim(); savePreferences(); });
  $("#saveProfileButton").addEventListener("click", () => {
    preferences.displayName = $("#displayNameInput").value.trim() || "Shalini";
    preferences.avatar = $("#profileInitialInput").value.trim().slice(0, 2).toUpperCase() || preferences.displayName.slice(0, 1).toUpperCase();
    savePreferences(); showToast("Profile updated.");
  });
  document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); createNewChat(); }
    if ((event.ctrlKey || event.metaKey) && event.key === "/") { event.preventDefault(); els.search.focus(); }
    if (event.key === "Escape") { [els.settingsModal, els.profileModal].forEach(modal => { if (!modal.hidden) closeModal(modal); }); closeSidebar(); }
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (preferences.theme === "system") applyPreferences(); });

  applyPreferences();
  api("/api/health").then(data => { $("#aboutModel").textContent = data.model || "Configured on server"; if (!data.ai_configured) showToast("Add your Groq API key to .env to enable AI replies.", 5000); }).catch(() => {});
  loadChats();
})();
