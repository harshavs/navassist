// ============================================================
// NavAssist — Side Panel Logic
// Controls: Chat, Walkthrough, Page Info, Settings tabs
// ============================================================

// ── State ────────────────────────────────────────────────────
let pageContext = null;
let currentAiMode = "hybrid";
let activeWalkthroughSteps = [];
let currentStepIndex = -1;
let isAiLoading = false;

// ── DOM Refs ──────────────────────────────────────────────────
const chatMessages     = document.getElementById("chat-messages");
const chatInput        = document.getElementById("chat-input");
const btnSend          = document.getElementById("btn-send");
const btnClearChat     = document.getElementById("btn-clear-chat");
const btnAnalyze       = document.getElementById("btn-analyze");
const contextDot       = document.getElementById("context-dot");
const contextLabel     = document.getElementById("context-label");
const pageBanner       = document.getElementById("page-banner");
const pageTitle        = document.getElementById("page-title");
const pageUrl          = document.getElementById("page-url");
const analyzingSpinner = document.getElementById("analyzing-spinner");
const aiModeBadge      = document.getElementById("ai-mode-badge");
const chatError        = document.getElementById("chat-error");
const chatErrorText    = document.getElementById("chat-error-text");

// ── Tab Navigation ────────────────────────────────────────────
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`panel-${tab}`).classList.add("active");
    if (tab === "pageinfo" && !pageContext) {
      // Auto-offer analysis when switching to Page Info
    }
    if (tab === "settings") {
      checkOnDeviceAvailability();
    }
  });
});

// ── Init ──────────────────────────────────────────────────────
async function init() {
  // Load saved settings
  const resp = await sendMessage({ type: "GET_SETTINGS" });
  if (resp?.success && resp.settings?.aiMode) {
    setAiMode(resp.settings.aiMode);
  }

  // Set correct radio button
  document.querySelector(`input[name="ai-mode"][value="${currentAiMode}"]`).checked = true;

  // Auto-analyze the current page on open
  await analyzePage();
}

// ── Messaging ─────────────────────────────────────────────────
function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ success: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(response);
      }
    });
  });
}

// ── Page Analysis ─────────────────────────────────────────────
async function analyzePage() {
  setContextStatus("loading", "Analyzing page…");
  analyzingSpinner.classList.remove("hidden");

  const resp = await sendMessage({ type: "GET_PAGE_CONTEXT" });

  analyzingSpinner.classList.add("hidden");

  if (resp?.success && resp.context) {
    pageContext = resp.context;
    setContextStatus("active", "Page context loaded");
    updatePageBanner(pageContext);
  } else {
    setContextStatus("idle", "Could not read page");
    console.warn("[NavAssist] Page context failed:", resp?.error);
  }
}

function updatePageBanner(ctx) {
  pageBanner.classList.remove("hidden");
  pageTitle.textContent = ctx.title || "Untitled Page";
  pageUrl.textContent   = ctx.url   || "";
}

function setContextStatus(state, label) {
  contextDot.className = `dot dot-${state === "loading" ? "loading" : state === "active" ? "active" : "idle"}`;
  contextLabel.textContent = label;
}

// ── AI Mode ───────────────────────────────────────────────────
function setAiMode(mode) {
  currentAiMode = mode;
  if (mode === "hybrid") {
    aiModeBadge.classList.remove("hidden");
    aiModeBadge.textContent = "⚡ Hybrid";
  } else if (mode === "ondevice") {
    aiModeBadge.classList.remove("hidden");
    aiModeBadge.textContent = "📱 On-Device";
  } else {
    aiModeBadge.classList.remove("hidden");
    aiModeBadge.textContent = "☁️ Cloud";
  }
}

// ── Chat ──────────────────────────────────────────────────────
function addMessage(role, text) {
  // Remove welcome message on first real message
  const welcome = chatMessages.querySelector(".welcome-msg");
  if (welcome) welcome.remove();

  const msgEl = document.createElement("div");
  msgEl.className = `message ${role}`;

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;

  const time = document.createElement("span");
  time.className = "bubble-time";
  time.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  msgEl.appendChild(bubble);
  msgEl.appendChild(time);
  chatMessages.appendChild(msgEl);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return bubble;
}

function showTypingIndicator() {
  const msgEl = document.createElement("div");
  msgEl.className = "message ai";
  msgEl.id = "typing-indicator";
  const bubble = document.createElement("div");
  bubble.className = "typing-bubble";
  bubble.innerHTML = "<span></span><span></span><span></span>";
  msgEl.appendChild(bubble);
  chatMessages.appendChild(msgEl);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function removeTypingIndicator() {
  const indicator = document.getElementById("typing-indicator");
  if (indicator) indicator.remove();
}

function showChatError(text, showSetupLink = false) {
  chatError.classList.remove("hidden");
  chatErrorText.textContent = text;
  const setupLink = document.getElementById("btn-setup-link");
  if (showSetupLink) {
    setupLink.classList.remove("hidden");
  } else {
    setupLink.classList.add("hidden");
  }
  setTimeout(() => chatError.classList.add("hidden"), 6000);
}

async function sendChat(userText) {
  if (!userText.trim() || isAiLoading) return;

  isAiLoading = true;
  btnSend.disabled = true;
  chatInput.value = "";
  adjustTextareaHeight(chatInput);

  addMessage("user", userText);
  showTypingIndicator();

  const resp = await sendMessage({
    type: "AI_CHAT",
    userMessage: userText,
    pageContext: pageContext,
    mode: currentAiMode
  });

  removeTypingIndicator();
  isAiLoading = false;
  btnSend.disabled = false;

  if (resp?.success) {
    addMessage("ai", resp.response);
  } else if (resp?.error === "firebase_config_missing") {
    showChatError("Firebase not configured. Please set up your Firebase project.", true);
    addMessage("ai", "⚙️ I need Firebase to be configured first. Go to Settings → Firebase Configuration for instructions.");
  } else {
    showChatError(resp?.message || "Something went wrong. Please try again.");
    console.error("[NavAssist] Chat error:", resp?.error);
  }

  chatInput.focus();
}

// ── Chat Event Listeners ───────────────────────────────────────
btnSend.addEventListener("click", () => sendChat(chatInput.value));

chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendChat(chatInput.value);
  }
});

chatInput.addEventListener("input", () => adjustTextareaHeight(chatInput));

btnClearChat.addEventListener("click", async () => {
  chatMessages.innerHTML = "";
  // Re-add welcome message
  chatMessages.innerHTML = `
    <div class="welcome-msg">
      <div class="welcome-icon">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10" fill="url(#wGrad2)"/>
          <path d="M8 12h8M12 8l4 4-4 4" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
          <defs>
            <linearGradient id="wGrad2" x1="2" y1="2" x2="22" y2="22">
              <stop offset="0%" stop-color="#6c63ff"/>
              <stop offset="100%" stop-color="#a855f7"/>
            </linearGradient>
          </defs>
        </svg>
      </div>
      <h2>Chat cleared!</h2>
      <p>Start a new conversation.</p>
    </div>`;
  await sendMessage({ type: "CLEAR_HISTORY" });
});

// Suggestion chips
document.querySelectorAll(".chip").forEach(chip => {
  chip.addEventListener("click", () => {
    chatInput.value = chip.dataset.prompt;
    sendChat(chip.dataset.prompt);
  });
});

// Analyze button in header
btnAnalyze.addEventListener("click", analyzePage);

// ── Walkthrough ───────────────────────────────────────────────
const goalInput             = document.getElementById("goal-input");
const btnGenerateWalkthrough = document.getElementById("btn-generate-walkthrough");
const walkthroughGoalForm   = document.getElementById("walkthrough-goal-form");
const walkthroughSteps      = document.getElementById("walkthrough-steps");
const walkthroughLoading    = document.getElementById("walkthrough-loading");
const stepsList             = document.getElementById("steps-list");
const progressBar           = document.getElementById("progress-bar");
const walkthroughGoalLabel  = document.getElementById("walkthrough-goal-label");
const btnRestartWalkthrough = document.getElementById("btn-restart-walkthrough");

btnGenerateWalkthrough.addEventListener("click", async () => {
  const goal = goalInput.value.trim();
  if (!goal) {
    goalInput.focus();
    return;
  }

  if (!pageContext) {
    await analyzePage();
  }

  // Show loading state
  walkthroughGoalForm.classList.add("hidden");
  walkthroughLoading.classList.remove("hidden");
  walkthroughSteps.classList.add("hidden");

  const resp = await sendMessage({
    type: "GENERATE_WALKTHROUGH",
    goal,
    pageContext,
    mode: currentAiMode
  });

  walkthroughLoading.classList.add("hidden");

  if (resp?.success && resp.steps?.length > 0) {
    activeWalkthroughSteps = resp.steps;
    currentStepIndex = -1;
    renderWalkthroughSteps(resp.steps, goal);
    walkthroughSteps.classList.remove("hidden");
  } else {
    walkthroughGoalForm.classList.remove("hidden");
    showChatError(resp?.error || "Could not generate walkthrough. Try a different goal.");
  }
});

btnRestartWalkthrough.addEventListener("click", () => {
  walkthroughSteps.classList.add("hidden");
  walkthroughGoalForm.classList.remove("hidden");
  goalInput.value = "";
  activeWalkthroughSteps = [];
  currentStepIndex = -1;
  // Clear highlight on page
  sendMessage({ type: "CLEAR_HIGHLIGHT" });
});

function renderWalkthroughSteps(steps, goal) {
  walkthroughGoalLabel.textContent = `"${goal}"`;
  stepsList.innerHTML = "";
  progressBar.style.width = "0%";

  steps.forEach((step, i) => {
    const item = document.createElement("button");
    item.className = "step-item";
    item.id = `step-${i}`;
    item.innerHTML = `
      <div class="step-num">${i + 1}</div>
      <div class="step-text">${escapeHtml(step.instruction)}</div>
    `;
    item.addEventListener("click", () => activateStep(i));
    stepsList.appendChild(item);
  });
}

async function activateStep(index) {
  currentStepIndex = index;

  // Update UI state
  document.querySelectorAll(".step-item").forEach((el, i) => {
    el.classList.remove("active", "done");
    if (i < index) el.classList.add("done");
    if (i === index) el.classList.add("active");
  });

  // Update progress bar
  const pct = ((index + 1) / activeWalkthroughSteps.length) * 100;
  progressBar.style.width = `${pct}%`;

  // Scroll the step into view in the panel
  document.getElementById(`step-${index}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });

  // Send to service worker to highlight the element on the page
  await sendMessage({
    type: "WALKTHROUGH_STEP",
    stepIndex: index
  });
}

// ── Page Info ─────────────────────────────────────────────────
const btnAnalyzePageinfo  = document.getElementById("btn-analyze-pageinfo");
const btnRefreshPageinfo  = document.getElementById("btn-refresh-pageinfo");
const pageinfoEmpty       = document.getElementById("pageinfo-empty");
const pageinfoContent     = document.getElementById("pageinfo-content");

async function renderPageInfo() {
  if (!pageContext) {
    await analyzePage();
  }
  if (!pageContext) return;

  pageinfoEmpty.classList.add("hidden");
  pageinfoContent.classList.remove("hidden");

  // Headings
  const headingsList = document.getElementById("headings-list");
  headingsList.innerHTML = pageContext.headings?.length
    ? pageContext.headings.map(h =>
        `<div class="info-item">
          <span class="info-item-label">${h.level}</span>
          ${escapeHtml(h.text)}
        </div>`
      ).join("")
    : `<div class="info-item" style="color:var(--text-dim)">None found</div>`;

  // Nav links
  const navList = document.getElementById("nav-list");
  navList.innerHTML = pageContext.navLinks?.length
    ? pageContext.navLinks.slice(0, 15).map(l =>
        `<div class="info-item" onclick="highlightText('${escapeHtml(l.text)}')">${escapeHtml(l.text)}</div>`
      ).join("")
    : `<div class="info-item" style="color:var(--text-dim)">None found</div>`;

  // Buttons
  const btnsList = document.getElementById("buttons-list");
  btnsList.innerHTML = pageContext.buttons?.length
    ? pageContext.buttons.map(b =>
        `<div class="info-item" onclick="highlightText('${escapeHtml(b)}')">${escapeHtml(b)}</div>`
      ).join("")
    : `<div class="info-item" style="color:var(--text-dim)">None found</div>`;

  // Forms
  const formsList = document.getElementById("forms-list");
  formsList.innerHTML = pageContext.formFields?.length
    ? pageContext.formFields.map(f =>
        `<div class="info-item">
          <span class="info-item-label">${escapeHtml(f.type)}</span>
          ${escapeHtml(f.label)}
        </div>`
      ).join("")
    : `<div class="info-item" style="color:var(--text-dim)">None found</div>`;
}

// Make highlight callable from inline onclick (Page Info items)
window.highlightText = function(text) {
  sendMessage({ type: "HIGHLIGHT_ELEMENT", selector: text });
};

btnAnalyzePageinfo.addEventListener("click", renderPageInfo);
btnRefreshPageinfo.addEventListener("click", async () => {
  await analyzePage();
  await renderPageInfo();
});

// ── Settings ───────────────────────────────────────────────────
document.querySelectorAll('input[name="ai-mode"]').forEach(radio => {
  radio.addEventListener("change", async (e) => {
    setAiMode(e.target.value);
    await sendMessage({
      type: "SAVE_SETTINGS",
      settings: { aiMode: e.target.value }
    });

    // Show warning for on-device
    const warning = document.getElementById("ondevice-warning");
    if (e.target.value === "ondevice") {
      warning.classList.remove("hidden");
    } else {
      warning.classList.add("hidden");
    }
  });
});

async function checkOnDeviceAvailability() {
  const statusEl = document.getElementById("ondevice-status");
  const hybridStatusEl = document.getElementById("hybrid-status");
  statusEl.textContent = "Checking availability…";
  statusEl.className = "ondevice-status checking";
  if (hybridStatusEl) {
    hybridStatusEl.textContent = "Checking on-device support…";
    hybridStatusEl.className = "ondevice-status checking";
  }

  const resp = await sendMessage({ type: "CHECK_ONDEVICE" });
  const status = resp?.status ?? "unsupported";

  const ondeviceOption = document.getElementById("mode-ondevice");

  if (status === "readily") {
    statusEl.textContent = "✓ Available on your device";
    statusEl.className = "ondevice-status available";
    ondeviceOption.style.opacity = "1";
    document.getElementById("radio-ondevice").disabled = false;
    if (hybridStatusEl) {
      hybridStatusEl.textContent = "✓ On-device Gemini Nano available — will auto-route";
      hybridStatusEl.className = "ondevice-status available";
    }
  } else if (status === "after-download") {
    statusEl.textContent = "⬇ Available after download (~1.7GB)";
    statusEl.className = "ondevice-status available";
    ondeviceOption.style.opacity = "1";
    document.getElementById("radio-ondevice").disabled = false;
    if (hybridStatusEl) {
      hybridStatusEl.textContent = "⬇ On-device needs download — will use cloud until ready";
      hybridStatusEl.className = "ondevice-status available";
    }
  } else {
    statusEl.textContent = "✗ Not available on this device";
    statusEl.className = "ondevice-status unavailable";
    ondeviceOption.style.opacity = "0.5";
    document.getElementById("radio-ondevice").disabled = true;
    if (hybridStatusEl) {
      hybridStatusEl.textContent = "ℹ No on-device support — hybrid will use cloud";
      hybridStatusEl.className = "ondevice-status unavailable";
    }
  }

  // Firebase config check
  const fbStatusIcon = document.getElementById("firebase-status-icon");
  const fbStatusText = document.getElementById("firebase-status-text");
  const ping = await sendMessage({ type: "PING" });
  if (ping?.success) {
    fbStatusIcon.textContent = "✅";
    fbStatusText.textContent = "Firebase AI Logic connected";
  } else {
    fbStatusIcon.textContent = "❌";
    fbStatusText.textContent = "Could not connect to background service";
  }
}

// ── Helpers ────────────────────────────────────────────────────
function adjustTextareaHeight(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = Math.min(textarea.scrollHeight, 100) + "px";
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ── Boot ──────────────────────────────────────────────────────
init().catch(console.error);

// Listen for tab changes in browser to auto re-analyze
chrome.tabs?.onActivated?.addListener(() => {
  setTimeout(analyzePage, 300);
});
